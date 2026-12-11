//! Memory Card Studio backend.
//!
//! Everything the editor touches lives under `<site>/public/content/`. The
//! frontend only ever passes paths relative to the site folder, and every
//! command re-checks them here, so a bad path can never write outside the
//! content folder.

use base64::Engine;
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::fs;
use std::time::SystemTime;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, State};

mod drive;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const BASE64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;
const CONTENT: &str = "public/content";
const KEYRING_SERVICE: &str = "memory-card-studio";
const KEYRING_USER: &str = "github-token";
const PREVIEW_PORT: u16 = 5181;

#[derive(Default)]
struct PreviewServer(Mutex<Option<Child>>);

// ---------------------------------------------------------------- paths

fn check_relative(path: &str) -> Result<String, String> {
    let normalized = path.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains(':') {
        return Err("Path must be relative.".into());
    }
    if !(normalized == CONTENT || normalized.starts_with(&format!("{CONTENT}/"))) {
        return Err("Files can only be written under public/content/.".into());
    }
    for part in normalized.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return Err(format!("Invalid path: {path}"));
        }
        if !part
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
        {
            return Err(format!("Invalid file name: {part}"));
        }
    }
    Ok(normalized)
}

pub(crate) fn resolve(root: &str, relative: &str) -> Result<PathBuf, String> {
    let normalized = check_relative(relative)?;
    let root = Path::new(root);
    if !is_site_folder(root) {
        return Err("The selected folder is not the portfolio site.".into());
    }
    // Refuse to follow a symlink or junction anywhere under the site folder: a
    // link inside public/content could otherwise read or overwrite files
    // elsewhere on the computer (and publish them).
    let mut current = root.to_path_buf();
    for part in normalized.split('/') {
        current.push(part);
        if let Ok(meta) = fs::symlink_metadata(&current) {
            if meta.file_type().is_symlink() {
                return Err(format!("{relative} goes through a link to somewhere else; Studio will not follow it."));
            }
        }
    }
    Ok(current)
}

/// A file picked or dropped by the user, about to be copied or uploaded.
pub(crate) fn check_media_source(path: &Path) -> Result<(), String> {
    let meta = fs::metadata(path).map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
    if !meta.is_file() {
        return Err(format!("{} is not a file.", path.display()));
    }
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if drive::media_mime(name).is_none() {
        return Err(format!("{name} is not an image, video, audio or 3D file the site can show."));
    }
    Ok(())
}

fn is_site_folder(dir: &Path) -> bool {
    match fs::read_to_string(dir.join("package.json")) {
        Ok(text) => {
            let compact: String = text.chars().filter(|c| !c.is_whitespace()).collect();
            compact.contains("\"name\":\"memory-card-portfolio\"")
        }
        Err(_) => false,
    }
}

fn search_up(start: PathBuf) -> Option<PathBuf> {
    let mut current = Some(start);
    while let Some(dir) = current {
        if is_site_folder(&dir) {
            return Some(dir);
        }
        current = dir.parent().map(Path::to_path_buf);
    }
    None
}

fn git_blob_sha(bytes: &[u8]) -> String {
    let mut hasher = Sha1::new();
    hasher.update(format!("blob {}\0", bytes.len()).as_bytes());
    hasher.update(bytes);
    hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

// ---------------------------------------------------------------- site folder

#[tauri::command]
fn resolve_site_root(saved: Option<String>) -> Option<String> {
    if let Some(saved) = saved {
        if is_site_folder(Path::new(&saved)) {
            return Some(saved);
        }
    }
    let mut starts = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            starts.push(dir.to_path_buf());
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        starts.push(cwd);
    }
    if let Some(manifest) = option_env!("CARGO_MANIFEST_DIR") {
        starts.push(PathBuf::from(manifest));
    }
    starts
        .into_iter()
        .find_map(search_up)
        .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn check_site_root(root: String) -> bool {
    is_site_folder(Path::new(&root))
}

// ---------------------------------------------------------------- files

#[derive(Serialize)]
struct Entry {
    path: String,
    size: u64,
    sha: String,
    absolute: String,
}

/// Hashes keyed by (path, size, modified time), so re-listing does not re-read
/// large videos that have not changed.
#[derive(Default)]
struct ShaCache(Mutex<HashMap<PathBuf, (u64, SystemTime, String)>>);

fn walk(
    dir: &Path,
    prefix: &str,
    cache: &mut HashMap<PathBuf, (u64, SystemTime, String)>,
    out: &mut Vec<Entry>,
) -> Result<(), String> {
    if !dir.exists() {
        return Ok(());
    }
    for item in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        let name = item.file_name().to_string_lossy().into_owned();
        let kind = item.file_type().map_err(|e| e.to_string())?;
        let rel = format!("{prefix}/{name}");
        let path = item.path();
        if kind.is_dir() {
            walk(&path, &rel, cache, out)?;
        } else if kind.is_file() {
            let meta = item.metadata().map_err(|e| e.to_string())?;
            let size = meta.len();
            let modified = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
            let sha = match cache.get(&path) {
                Some((s, m, sha)) if *s == size && *m == modified => sha.clone(),
                _ => {
                    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
                    let sha = git_blob_sha(&bytes);
                    cache.insert(path.clone(), (size, modified, sha.clone()));
                    sha
                }
            };
            out.push(Entry {
                path: rel,
                size,
                sha,
                absolute: path.to_string_lossy().into_owned(),
            });
        }
    }
    Ok(())
}

#[tauri::command]
async fn list_content(app: tauri::AppHandle, root: String) -> Result<Vec<Entry>, String> {
    let folder = resolve(&root, CONTENT)?;
    // Let the preview show local images and videos through the asset protocol.
    let _ = app.asset_protocol_scope().allow_directory(&folder, true);
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = handle.state::<ShaCache>();
        let mut cache = state.0.lock().map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        walk(&folder, CONTENT, &mut cache, &mut out)?;
        out.sort_by(|a, b| a.path.cmp(&b.path));
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn read_text(root: String, path: String) -> Result<String, String> {
    let target = resolve(&root, &path)?;
    let bytes = fs::read(target).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[tauri::command]
async fn read_base64(root: String, path: String) -> Result<String, String> {
    let target = resolve(&root, &path)?;
    tauri::async_runtime::spawn_blocking(move || {
        fs::read(target)
            .map(|bytes| BASE64.encode(bytes))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
struct WriteOp {
    path: String,
    text: Option<String>,
    base64: Option<String>,
    delete: Option<bool>,
}

#[tauri::command]
fn write_files(root: String, files: Vec<WriteOp>) -> Result<Vec<String>, String> {
    // Validate everything first so a bad path never leaves a half-written batch.
    let mut targets = Vec::new();
    for op in &files {
        targets.push(resolve(&root, &op.path)?);
    }
    let mut done = Vec::new();
    for (op, target) in files.into_iter().zip(targets) {
        if op.delete.unwrap_or(false) {
            if target.exists() {
                fs::remove_file(&target).map_err(|e| e.to_string())?;
            }
            done.push(op.path);
            continue;
        }
        let bytes = match (op.text, op.base64) {
            (Some(text), _) => text.into_bytes(),
            (None, Some(encoded)) => BASE64
                .decode(encoded.trim())
                .map_err(|e| format!("{}: {e}", op.path))?,
            (None, None) => return Err(format!("Missing content for {}", op.path)),
        };
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&target, bytes).map_err(|e| e.to_string())?;
        done.push(op.path);
    }
    Ok(done)
}

#[tauri::command]
async fn import_media(root: String, source: String, name: String) -> Result<String, String> {
    let relative = format!("{CONTENT}/media/{name}");
    let target = resolve(&root, &relative)?;
    let source = PathBuf::from(source);
    check_media_source(&source)?;
    if drive::media_mime(&name).is_none() {
        return Err(format!("{name} is not a media file the site can show."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::copy(&source, &target).map_err(|e| e.to_string())?;
        Ok(relative)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
struct Stat {
    path: String,
    size: u64,
}

/// Sizes of files the user dropped or picked, to decide where they should be stored.
#[tauri::command]
fn stat_files(paths: Vec<String>) -> Vec<Stat> {
    paths
        .into_iter()
        .filter_map(|path| {
            let meta = fs::metadata(&path).ok()?;
            meta.is_file().then(|| Stat { size: meta.len(), path })
        })
        .collect()
}

// ---------------------------------------------------------------- token

fn keyring_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
}

#[tauri::command]
fn token_get() -> Result<Option<String>, String> {
    match keyring_entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn token_set(token: String) -> Result<(), String> {
    let token = token.trim().to_string();
    if token.is_empty() {
        return Err("The token is empty.".into());
    }
    keyring_entry()?
        .set_password(&token)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn token_clear() -> Result<(), String> {
    match keyring_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// The token the old Memory Card Manager saved, if it is on this computer.
#[tauri::command]
fn legacy_token() -> Option<String> {
    let path = dirs::data_dir()?
        .join("com.memorysystem.manager")
        .join("manager.json");
    let text = fs::read_to_string(path).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    let token = value.get("git")?.get("token")?.as_str()?.trim().to_string();
    if token.is_empty() {
        None
    } else {
        Some(token)
    }
}

// ---------------------------------------------------------------- local site preview

fn port_open(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn stop_child(child: &mut Child) {
    #[cfg(windows)]
    {
        let _ = Command::new("taskkill")
            .args(["/PID", &child.id().to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

#[tauri::command]
async fn site_preview_start(
    state: State<'_, PreviewServer>,
    root: String,
) -> Result<String, String> {
    let url = format!("http://127.0.0.1:{PREVIEW_PORT}/");
    if port_open(PREVIEW_PORT) {
        let ours = state.0.lock().map(|guard| guard.is_some()).unwrap_or(false);
        if ours {
            return Ok(url);
        }
        return Err(format!("Another program is already using port {PREVIEW_PORT}. Close it, then try Preview site again."));
    }
    let root_path = PathBuf::from(&root);
    if !is_site_folder(&root_path) {
        return Err("The selected folder is not the portfolio site.".into());
    }
    let vite = root_path.join("node_modules").join("vite").join("bin").join("vite.js");
    if !vite.exists() {
        return Err("The site's packages are not installed. Run `npm install` in the site folder once.".into());
    }
    let mut command = Command::new("node");
    command
        .arg(vite)
        .args(["--host", "127.0.0.1", "--port", &PREVIEW_PORT.to_string(), "--strictPort"])
        .current_dir(&root_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    let child = command
        .spawn()
        .map_err(|e| format!("Could not start the site. Is Node.js installed? {e}"))?;
    {
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        if let Some(mut old) = guard.take() {
            stop_child(&mut old);
        }
        *guard = Some(child);
    }
    let started = Instant::now();
    let ready = tauri::async_runtime::spawn_blocking(move || {
        while started.elapsed() < Duration::from_secs(30) {
            if port_open(PREVIEW_PORT) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        false
    })
    .await
    .map_err(|e| e.to_string())?;
    if ready {
        Ok(url)
    } else {
        Err("The local site did not start within 30 seconds.".into())
    }
}

#[tauri::command]
fn site_preview_stop(state: State<'_, PreviewServer>) -> Result<(), String> {
    if let Some(mut child) = state.0.lock().map_err(|e| e.to_string())?.take() {
        stop_child(&mut child);
    }
    Ok(())
}

#[tauri::command]
fn site_preview_running(state: State<'_, PreviewServer>) -> bool {
    state.0.lock().map(|g| g.is_some()).unwrap_or(false) && port_open(PREVIEW_PORT)
}

// ---------------------------------------------------------------- app

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(PreviewServer::default())
        .manage(ShaCache::default())
        .manage(drive::DriveState::default())
        .invoke_handler(tauri::generate_handler![
            resolve_site_root,
            check_site_root,
            list_content,
            read_text,
            read_base64,
            write_files,
            import_media,
            token_get,
            token_set,
            token_clear,
            legacy_token,
            site_preview_start,
            site_preview_stop,
            site_preview_running,
            stat_files,
            drive::drive_status,
            drive::drive_set_client,
            drive::drive_connect,
            drive::drive_disconnect,
            drive::drive_upload,
            drive::drive_list,
            drive::drive_file_info,
            drive::drive_trash
        ])
        .build(tauri::generate_context!())
        .expect("error while building Memory Card Studio")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<PreviewServer>() {
                    if let Ok(mut guard) = state.0.lock() {
                        if let Some(mut child) = guard.take() {
                            stop_child(&mut child);
                        }
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blob_sha_matches_git() {
        // `printf 'hello\n' | git hash-object --stdin`
        assert_eq!(git_blob_sha(b"hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
    }

    #[test]
    fn rejects_paths_outside_content() {
        assert!(check_relative("public/content/posts/a.md").is_ok());
        assert!(check_relative("public/content/../package.json").is_err());
        assert!(check_relative("src/App.tsx").is_err());
        assert!(check_relative("C:/Windows/x").is_err());
        assert!(check_relative("public/content/media/a b.png").is_err());
    }

    #[test]
    fn refuses_non_media_imports() {
        let dir = std::env::temp_dir().join(format!("studio-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("shot.png");
        let bad = dir.join("notes.exe");
        fs::write(&ok, b"x").unwrap();
        fs::write(&bad, b"x").unwrap();
        assert!(check_media_source(&ok).is_ok());
        assert!(check_media_source(&bad).is_err());
        assert!(check_media_source(&dir).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
