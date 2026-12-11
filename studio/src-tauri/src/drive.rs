//! Google Drive storage for media.
//!
//! Sign-in uses the OAuth flow for installed apps: a one-off listener on
//! 127.0.0.1, PKCE, and the narrow `drive.file` scope, which only reaches files
//! this app created (or that the user opened with it). The refresh token is
//! kept in the OS credential store; access tokens never leave this process.
//!
//! Uploads stream from disk with a resumable session, so large videos and
//! models never pass through the web view, then each file is shared
//! "anyone with the link can view" so the public site can load it.

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;

const SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const API: &str = "https://www.googleapis.com/drive/v3";
const UPLOAD_URL: &str = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_NAME: &str = "Boinkfolio Media";
const FOLDER_MIME: &str = "application/vnd.google-apps.folder";
const KEYRING_SERVICE: &str = "memory-card-studio";
const CLIENT_USER: &str = "google-oauth-client";
const REFRESH_USER: &str = "google-refresh-token";
/// Where the public site lives; Drive API keys restricted to it accept this referrer.
const SITE_REFERRER: &str = "https://boinktm.github.io/boinkfolio/";

/// File types the site can show. Anything else is refused before it leaves the computer.
pub const MEDIA_EXTENSIONS: &[(&str, &str)] = &[
    ("png", "image/png"), ("jpg", "image/jpeg"), ("jpeg", "image/jpeg"), ("gif", "image/gif"),
    ("webp", "image/webp"), ("avif", "image/avif"), ("svg", "image/svg+xml"),
    ("mp4", "video/mp4"), ("webm", "video/webm"), ("mov", "video/quicktime"), ("m4v", "video/x-m4v"), ("ogv", "video/ogg"),
    ("mp3", "audio/mpeg"), ("wav", "audio/wav"), ("ogg", "audio/ogg"), ("oga", "audio/ogg"), ("flac", "audio/flac"),
    ("m4a", "audio/mp4"), ("aac", "audio/aac"), ("opus", "audio/opus"),
    ("glb", "model/gltf-binary"), ("gltf", "model/gltf+json"), ("obj", "model/obj"), ("fbx", "application/octet-stream"),
    ("stl", "model/stl"),
];

pub fn media_mime(name: &str) -> Option<&'static str> {
    let ext = Path::new(name).extension()?.to_str()?.to_ascii_lowercase();
    MEDIA_EXTENSIONS.iter().find(|(e, _)| *e == ext).map(|(_, mime)| *mime)
}

#[derive(Default)]
pub struct Inner {
    access: Mutex<Option<(String, Instant)>>,
    folder: Mutex<Option<String>>,
}

/// Shared with blocking workers: every network call runs off the async runtime,
/// because reqwest's blocking client must never run on a runtime thread.
#[derive(Default, Clone)]
pub struct DriveState(Arc<Inner>);

impl DriveState {
    fn forget(&self) -> Result<(), String> {
        *self.0.access.lock().map_err(|e| e.to_string())? = None;
        *self.0.folder.lock().map_err(|e| e.to_string())? = None;
        Ok(())
    }
}

/// Run blocking work with a handle to the Drive state.
async fn blocking<T: Send + 'static>(
    state: &DriveState,
    work: impl FnOnce(DriveState) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let drive = state.clone();
    tauri::async_runtime::spawn_blocking(move || work(drive)).await.map_err(|e| e.to_string())?
}

#[derive(Serialize, Deserialize, Clone)]
struct ClientConfig {
    client_id: String,
    client_secret: String,
}

#[derive(Serialize)]
pub struct DriveStatus {
    configured: bool,
    client_id: Option<String>,
    connected: bool,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DriveFile {
    id: String,
    name: String,
    #[serde(default)]
    mime_type: String,
    #[serde(default, deserialize_with = "size_from_string")]
    size: u64,
    #[serde(default)]
    created_time: Option<String>,
}

fn size_from_string<'de, D: serde::Deserializer<'de>>(d: D) -> Result<u64, D::Error> {
    // Drive returns sizes as strings ("12345"); be lenient with numbers too.
    let value = Value::deserialize(d)?;
    Ok(match value {
        Value::String(s) => s.parse().unwrap_or(0),
        Value::Number(n) => n.as_u64().unwrap_or(0),
        _ => 0,
    })
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    upload_id: String,
    sent: u64,
    total: u64,
}

// ---------------------------------------------------------------- keyring

fn entry(user: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, user).map_err(|e| e.to_string())
}

fn read_secret(user: &str) -> Result<Option<String>, String> {
    match entry(user)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn clear_secret(user: &str) -> Result<(), String> {
    match entry(user)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

fn client() -> Result<ClientConfig, String> {
    let text = read_secret(CLIENT_USER)?.ok_or("Add your Google OAuth client in Settings first.")?;
    serde_json::from_str(&text).map_err(|_| "The saved Google OAuth client is unreadable. Enter it again in Settings.".into())
}

// ---------------------------------------------------------------- http

fn http() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("memory-card-studio")
        .connect_timeout(Duration::from_secs(20))
        .timeout(None)
        .build()
        .map_err(|e| e.to_string())
}

/// Turn a Google error response into one plain sentence.
fn google_error(status: reqwest::StatusCode, body: &str) -> String {
    let parsed: Option<Value> = serde_json::from_str(body).ok();
    let message = parsed
        .as_ref()
        .and_then(|v| v.pointer("/error/message").or_else(|| v.get("error_description")).or_else(|| v.get("error")))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    match status.as_u16() {
        401 => "Google rejected the sign-in. Connect Google Drive again in Settings.".into(),
        403 if message.contains("storageQuota") || message.to_lowercase().contains("quota") => {
            format!("Google Drive is full or over quota: {message}")
        }
        404 => "Google Drive could not find that file. Check it exists and is shared \"Anyone with the link\".".into(),
        _ if message.is_empty() => format!("Google Drive request failed ({status})."),
        _ => format!("Google Drive: {message}"),
    }
}

fn check(response: reqwest::blocking::Response) -> Result<reqwest::blocking::Response, String> {
    if response.status().is_success() {
        return Ok(response);
    }
    let status = response.status();
    let body = response.text().unwrap_or_default();
    Err(google_error(status, &body))
}

fn send(request: reqwest::blocking::RequestBuilder) -> Result<reqwest::blocking::Response, String> {
    let response = request
        .send()
        .map_err(|e| format!("Could not reach Google. Check your internet connection. ({e})"))?;
    check(response)
}

// ---------------------------------------------------------------- tokens

fn access_token(state: &DriveState) -> Result<String, String> {
    if let Some((token, expires)) = state.0.access.lock().map_err(|e| e.to_string())?.clone() {
        if Instant::now() + Duration::from_secs(60) < expires {
            return Ok(token);
        }
    }
    let refresh = read_secret(REFRESH_USER)?.ok_or("Google Drive is not connected. Open Settings and click Connect Google Drive.")?;
    let config = client()?;
    let response = http()?
        .post(TOKEN_URL)
        .form(&[
            ("client_id", config.client_id.as_str()),
            ("client_secret", config.client_secret.as_str()),
            ("refresh_token", refresh.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .map_err(|e| format!("Could not reach Google. Check your internet connection. ({e})"))?;
    if !response.status().is_success() {
        let body = response.text().unwrap_or_default();
        if body.contains("invalid_grant") {
            // Revoked, or a "Testing" consent screen's 7-day limit ran out.
            let _ = clear_secret(REFRESH_USER);
            return Err("Google sign-in expired. Click Connect Google Drive in Settings again. (Setting the OAuth consent screen to \"In production\" stops this happening weekly.)".into());
        }
        return Err(google_error(reqwest::StatusCode::BAD_REQUEST, &body));
    }
    let data: Value = response.json().map_err(|e| e.to_string())?;
    let token = data["access_token"].as_str().ok_or("Google returned no access token.")?.to_string();
    let lifetime = data["expires_in"].as_u64().unwrap_or(3600);
    *state.0.access.lock().map_err(|e| e.to_string())? = Some((token.clone(), Instant::now() + Duration::from_secs(lifetime)));
    Ok(token)
}

fn random_url_safe(bytes: usize) -> Result<String, String> {
    let mut buffer = vec![0u8; bytes];
    getrandom::fill(&mut buffer).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buffer))
}

// ---------------------------------------------------------------- commands: setup

#[tauri::command]
pub fn drive_status() -> Result<DriveStatus, String> {
    let config = read_secret(CLIENT_USER)?.and_then(|text| serde_json::from_str::<ClientConfig>(&text).ok());
    Ok(DriveStatus {
        configured: config.is_some(),
        client_id: config.map(|c| c.client_id),
        connected: read_secret(REFRESH_USER)?.is_some(),
    })
}

#[tauri::command]
pub fn drive_set_client(state: State<'_, DriveState>, client_id: String, client_secret: String) -> Result<(), String> {
    let client_id = client_id.trim().to_string();
    let client_secret = client_secret.trim().to_string();
    if !client_id.ends_with(".apps.googleusercontent.com") || client_id.len() > 200 {
        return Err("That does not look like a Google OAuth client ID (it ends in .apps.googleusercontent.com).".into());
    }
    if client_secret.is_empty() || client_secret.len() > 200 {
        return Err("Paste the client secret too (Google shows it next to the client ID).".into());
    }
    let text = serde_json::to_string(&ClientConfig { client_id, client_secret }).map_err(|e| e.to_string())?;
    entry(CLIENT_USER)?.set_password(&text).map_err(|e| e.to_string())?;
    // A new client cannot use the old client's tokens.
    clear_secret(REFRESH_USER)?;
    state.forget()
}

/// Sign in with the system browser and keep the refresh token. Returns the account email.
#[tauri::command]
pub async fn drive_connect(app: AppHandle, state: State<'_, DriveState>) -> Result<String, String> {
    let config = client()?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}");
    let verifier = random_url_safe(48)?;
    let challenge = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let csrf = random_url_safe(24)?;
    let url = reqwest::Url::parse_with_params(AUTH_URL, &[
        ("client_id", config.client_id.as_str()),
        ("redirect_uri", redirect.as_str()),
        ("response_type", "code"),
        ("scope", SCOPE),
        ("code_challenge", challenge.as_str()),
        ("code_challenge_method", "S256"),
        ("state", csrf.as_str()),
        ("access_type", "offline"),
        ("prompt", "consent"),
    ])
    .map_err(|e| e.to_string())?;
    // Studio shows this link too: Windows may hand it to a browser that never comes to the front.
    let _ = app.emit("drive-auth-url", url.as_str());
    if let Err(e) = app.opener().open_url(url.as_str(), None::<&str>) {
        eprintln!("Could not open the browser for Google sign-in: {e}");
    }

    let code = tauri::async_runtime::spawn_blocking(move || wait_for_code(listener, &csrf))
        .await
        .map_err(|e| e.to_string())??;

    let (refresh, access, lifetime) = tauri::async_runtime::spawn_blocking(move || -> Result<(String, String, u64), String> {
        let data: Value = send(http()?.post(TOKEN_URL).form(&[
            ("client_id", config.client_id.as_str()),
            ("client_secret", config.client_secret.as_str()),
            ("code", code.as_str()),
            ("code_verifier", verifier.as_str()),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect.as_str()),
        ]))?
        .json()
        .map_err(|e| e.to_string())?;
        let refresh = data["refresh_token"].as_str().ok_or("Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and connect again.")?;
        let access = data["access_token"].as_str().ok_or("Google returned no access token.")?;
        Ok((refresh.to_string(), access.to_string(), data["expires_in"].as_u64().unwrap_or(3600)))
    })
    .await
    .map_err(|e| e.to_string())??;

    entry(REFRESH_USER)?.set_password(&refresh).map_err(|e| e.to_string())?;
    state.forget()?;
    *state.0.access.lock().map_err(|e| e.to_string())? = Some((access.clone(), Instant::now() + Duration::from_secs(lifetime)));

    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let about: Value = send(http()?.get(format!("{API}/about")).query(&[("fields", "user(emailAddress)")]).bearer_auth(&access))?
            .json()
            .map_err(|e| e.to_string())?;
        Ok(about.pointer("/user/emailAddress").and_then(Value::as_str).unwrap_or("your Google account").to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Accept connections until Google redirects back with a code (or five minutes pass).
fn wait_for_code(listener: TcpListener, csrf: &str) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(300);
    while Instant::now() < deadline {
        let (mut stream, _) = match listener.accept() {
            Ok(pair) => pair,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(150));
                continue;
            }
            Err(e) => return Err(e.to_string()),
        };
        stream.set_nonblocking(false).map_err(|e| e.to_string())?;
        stream.set_read_timeout(Some(Duration::from_secs(5))).ok();
        let mut line = String::new();
        if BufReader::new(&stream).read_line(&mut line).is_err() {
            continue;
        }
        let target = line.split_whitespace().nth(1).unwrap_or("/");
        let Ok(url) = reqwest::Url::parse(&format!("http://127.0.0.1{target}")) else { continue };
        let params: std::collections::HashMap<String, String> = url.query_pairs().into_owned().collect();
        if params.is_empty() {
            // favicon and similar: not the redirect.
            let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            continue;
        }
        let (ok, result) = if params.get("state").map(String::as_str) != Some(csrf) {
            (false, Err("The sign-in reply did not match this request. Try again.".to_string()))
        } else if let Some(code) = params.get("code") {
            (true, Ok(code.clone()))
        } else {
            let reason = params.get("error").cloned().unwrap_or_else(|| "cancelled".into());
            (false, Err(format!("Google sign-in did not finish ({reason}).")))
        };
        let page = landing_page(ok);
        let _ = stream.write_all(
            format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}", page.len())
                .as_bytes(),
        );
        return result;
    }
    Err("Sign-in timed out. Click Connect Google Drive to try again.".into())
}

fn landing_page(ok: bool) -> String {
    let (title, text) = if ok {
        ("DRIVE // LINKED", "Google Drive is connected to Memory Card Studio. You can close this tab.")
    } else {
        ("LINK FAILED", "Google Drive was not connected. Go back to Memory Card Studio and try again.")
    };
    format!(
        "<!doctype html><meta charset=utf-8><title>{title}</title><body style=\"margin:0;display:grid;place-items:center;height:100vh;background:#02040c;color:#d9e4f5;font:15px system-ui\"><div style=\"border:1px solid #2b4a74;padding:28px 34px;max-width:420px\"><b style=\"color:#c8ff2e;letter-spacing:.18em\">{title}</b><p>{text}</p></div>"
    )
}

#[tauri::command]
pub async fn drive_disconnect(state: State<'_, DriveState>) -> Result<(), String> {
    if let Some(refresh) = read_secret(REFRESH_USER)? {
        // Best effort: also revoke on Google's side.
        let _ = tauri::async_runtime::spawn_blocking(move || {
            http().ok()?.post(REVOKE_URL).form(&[("token", refresh.as_str())]).send().ok()
        })
        .await;
    }
    clear_secret(REFRESH_USER)?;
    state.forget()
}

// ---------------------------------------------------------------- commands: files

fn ensure_folder(state: &DriveState, token: &str) -> Result<String, String> {
    if let Some(id) = state.0.folder.lock().map_err(|e| e.to_string())?.clone() {
        return Ok(id);
    }
    let client = http()?;
    // drive.file only sees folders this app made, so this finds ours and nothing else.
    let query = format!("name = '{FOLDER_NAME}' and mimeType = '{FOLDER_MIME}' and trashed = false");
    let found: Value = send(client.get(format!("{API}/files")).bearer_auth(token).query(&[
        ("q", query.as_str()),
        ("fields", "files(id)"),
        ("spaces", "drive"),
    ]))?
    .json()
    .map_err(|e| e.to_string())?;
    let id = match found.pointer("/files/0/id").and_then(Value::as_str) {
        Some(id) => id.to_string(),
        None => {
            let created: Value = send(client.post(format!("{API}/files")).bearer_auth(token).query(&[("fields", "id")]).json(&json!({
                "name": FOLDER_NAME,
                "mimeType": FOLDER_MIME,
                "description": "Media for the Boink portfolio site, managed by Memory Card Studio. Files here are shared publicly so the site can show them.",
            })))?
            .json()
            .map_err(|e| e.to_string())?;
            created["id"].as_str().ok_or("Google Drive did not create the media folder.")?.to_string()
        }
    };
    *state.0.folder.lock().map_err(|e| e.to_string())? = Some(id.clone());
    Ok(id)
}

struct Counting<R> {
    inner: R,
    sent: u64,
    total: u64,
    last: Instant,
    report: Box<dyn Fn(u64, u64) + Send>,
}

impl<R: Read> Read for Counting<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.inner.read(buf)?;
        self.sent += n as u64;
        if self.last.elapsed() > Duration::from_millis(200) || self.sent == self.total {
            self.last = Instant::now();
            (self.report)(self.sent, self.total);
        }
        Ok(n)
    }
}

/// Upload one file from disk into the media folder and share it publicly.
#[tauri::command]
pub async fn drive_upload(
    app: AppHandle,
    state: State<'_, DriveState>,
    root: String,
    source: Option<String>,
    relative: Option<String>,
    name: String,
    upload_id: String,
) -> Result<DriveFile, String> {
    let path: PathBuf = match (source, relative) {
        (Some(source), _) => PathBuf::from(source),
        (None, Some(relative)) => crate::resolve(&root, &relative)?,
        (None, None) => return Err("Nothing to upload.".into()),
    };
    crate::check_media_source(&path)?;
    let mime = media_mime(&name).ok_or("That file type cannot be shown on the site.")?;
    if name.len() > 180 || !name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_')) {
        return Err(format!("Invalid file name: {name}"));
    }
    blocking(&state, move |drive| {
        let token = access_token(&drive)?;
        let folder = ensure_folder(&drive, &token)?;
        let file = File::open(&path).map_err(|e| e.to_string())?;
        let total = file.metadata().map_err(|e| e.to_string())?.len();
        let client = http()?;
        let session = send(
            client
                .post(UPLOAD_URL)
                .bearer_auth(&token)
                .query(&[("uploadType", "resumable"), ("fields", "id,name,mimeType,size,createdTime")])
                .header("X-Upload-Content-Type", mime)
                .header("X-Upload-Content-Length", total.to_string())
                .json(&json!({ "name": name, "parents": [folder] })),
        )?;
        let location = session
            .headers()
            .get("location")
            .and_then(|v| v.to_str().ok())
            .ok_or("Google Drive did not start the upload.")?
            .to_string();
        let progress_app = app.clone();
        let id = upload_id.clone();
        let body = Counting {
            inner: file,
            sent: 0,
            total,
            last: Instant::now(),
            report: Box::new(move |sent, total| {
                let _ = progress_app.emit("drive-progress", Progress { upload_id: id.clone(), sent, total });
            }),
        };
        let uploaded: DriveFile = send(
            client
                .put(&location)
                .header("Content-Type", mime)
                .body(reqwest::blocking::Body::sized(body, total)),
        )?
        .json()
        .map_err(|e| e.to_string())?;
        // Anyone with the link can view: this is what lets the public site load it.
        send(
            client
                .post(format!("{API}/files/{}/permissions", uploaded.id))
                .bearer_auth(&token)
                .query(&[("fields", "id")])
                .json(&json!({ "role": "reader", "type": "anyone" })),
        )?;
        Ok(uploaded)
    })
    .await
}

/// Files in the app's media folder.
#[tauri::command]
pub async fn drive_list(state: State<'_, DriveState>) -> Result<Vec<DriveFile>, String> {
    blocking(&state, |drive| {
        let token = access_token(&drive)?;
        let folder = ensure_folder(&drive, &token)?;
        let client = http()?;
        let mut files = Vec::new();
        let mut page: Option<String> = None;
        loop {
            let query = format!("'{folder}' in parents and trashed = false");
            let mut params = vec![
                ("q", query),
                ("fields", "nextPageToken, files(id,name,mimeType,size,createdTime)".into()),
                ("pageSize", "1000".into()),
                ("orderBy", "createdTime desc".into()),
            ];
            if let Some(next) = &page {
                params.push(("pageToken", next.clone()));
            }
            let data: Value = send(client.get(format!("{API}/files")).bearer_auth(&token).query(&params))?.json().map_err(|e| e.to_string())?;
            if let Some(list) = data.get("files") {
                files.extend(serde_json::from_value::<Vec<DriveFile>>(list.clone()).map_err(|e| e.to_string())?);
            }
            page = data.get("nextPageToken").and_then(Value::as_str).map(str::to_string);
            if page.is_none() {
                break;
            }
        }
        Ok(files)
    })
    .await
}

/// Details of a file someone pasted a link to. Tries the signed-in account,
/// then the site's public API key (for files shared from elsewhere in Drive).
#[tauri::command]
pub async fn drive_file_info(state: State<'_, DriveState>, id: String, api_key: Option<String>) -> Result<DriveFile, String> {
    if id.len() < 10 || id.len() > 200 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("That is not a Google Drive file id.".into());
    }
    blocking(&state, move |drive| {
        let token = access_token(&drive).ok();
        let client = http()?;
        let url = format!("{API}/files/{id}");
        let fields = [("fields", "id,name,mimeType,size,createdTime")];
        if let Some(token) = &token {
            if let Ok(response) = send(client.get(&url).bearer_auth(token).query(&fields)) {
                return response.json().map_err(|e| e.to_string());
            }
        }
        let key = api_key.ok_or("Studio cannot see that file. Add the site's Drive API key in Settings, and share the file \"Anyone with the link\".")?;
        send(client.get(&url).query(&fields).query(&[("key", key.as_str())]).header("Referer", SITE_REFERRER))?
            .json()
            .map_err(|e| e.to_string())
    })
    .await
}

/// Move one of the app's files to the Drive bin.
#[tauri::command]
pub async fn drive_trash(state: State<'_, DriveState>, id: String) -> Result<(), String> {
    if !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("That is not a Google Drive file id.".into());
    }
    blocking(&state, move |drive| {
        let token = access_token(&drive)?;
        send(http()?.patch(format!("{API}/files/{id}")).bearer_auth(&token).query(&[("fields", "id")]).json(&json!({ "trashed": true })))?;
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_site_media_types() {
        assert_eq!(media_mime("shot.WEBP"), Some("image/webp"));
        assert_eq!(media_mime("mac10.glb"), Some("model/gltf-binary"));
        assert_eq!(media_mime("loop.flac"), Some("audio/flac"));
        assert_eq!(media_mime("setup.exe"), None);
        assert_eq!(media_mime("noext"), None);
    }

    #[test]
    fn explains_google_errors() {
        let body = r#"{"error":{"code":403,"message":"The user's Drive storage quota has been exceeded."}}"#;
        assert!(google_error(reqwest::StatusCode::FORBIDDEN, body).contains("over quota"));
        assert!(google_error(reqwest::StatusCode::UNAUTHORIZED, "").contains("Connect Google Drive again"));
    }
}
