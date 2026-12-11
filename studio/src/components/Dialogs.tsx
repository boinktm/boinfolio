import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SITE_REPO } from '../lib/content';
import type { Studio } from '../useStudio';

export function Dialog({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="scrim" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="xp-window" role="dialog" aria-modal="true" aria-label={title}>
      <div className="xp-titlebar"><span>{title}</span><button type="button" className="xp-close" aria-label="Close" onClick={onClose}>✕</button></div>
      <div className="xp-body">{children}</div>
      {footer && <div className="xp-footer">{footer}</div>}
    </div>
  </div>;
}

export function NewSaveDialog({ onCreate, onClose }: { onCreate: (title: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const submit = () => { if (title.trim()) { onCreate(title.trim()); onClose(); } };
  return <Dialog title="New save" onClose={onClose} footer={<>
    <button type="button" className="xp-button" onClick={onClose}>Cancel</button>
    <button type="button" className="xp-button primary" disabled={!title.trim()} onClick={submit}>Create</button>
  </>}>
    <label className="stack">Project name
      <input ref={input} value={title} placeholder="Mac 10 - Wireframed and Spunn'd" onChange={event => setTitle(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') submit(); }} />
    </label>
    <p className="muted">It is added at the top of the memory card. You can change everything later.</p>
  </Dialog>;
}

export function ConfirmDialog({ text, onAnswer }: { text: string; onAnswer: (yes: boolean) => void }) {
  return <Dialog title="Memory Card Studio" onClose={() => onAnswer(false)} footer={<>
    <button type="button" className="xp-button" onClick={() => onAnswer(false)}>Cancel</button>
    <button type="button" className="xp-button primary" autoFocus onClick={() => onAnswer(true)}>OK</button>
  </>}>
    <p className="confirm-text">{text}</p>
  </Dialog>;
}

export function SettingsDialog({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const { backend, root, token, account, saveToken, forgetToken, chooseRoot } = studio;
  const [value, setValue] = useState('');
  const [legacy, setLegacy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ running: boolean; error?: string; starting?: boolean }>({ running: false });

  useEffect(() => {
    if (!backend) return;
    void backend.legacyToken().then(setLegacy).catch(() => setLegacy(null));
    void backend.previewRunning().then(running => setPreview({ running })).catch(() => undefined);
  }, [backend]);

  const tokenUrl = 'https://github.com/settings/personal-access-tokens/new';

  return <Dialog title="Settings" onClose={onClose} footer={<button type="button" className="xp-button primary" onClick={onClose}>Done</button>}>
    <DriveSettings studio={studio} />

    <fieldset>
      <legend>GitHub</legend>
      {token
        ? <p>{account ? <>Connected as <b>{account.login}</b>{account.canPush ? '' : ' (read only)'}.</> : 'Checking the saved token…'} Publishing goes to <code>{SITE_REPO.owner}/{SITE_REPO.repo}</code> on <code>{SITE_REPO.branch}</code>.</p>
        : <p>Paste a fine-grained token for <code>{SITE_REPO.owner}/{SITE_REPO.repo}</code> with <b>Contents: Read and write</b> (add <b>Actions: Read</b> to see when the live site finishes updating).
          {' '}<button type="button" className="link" onClick={() => void backend?.openUrl(tokenUrl)}>Create one on GitHub</button></p>}
      <div className="row">
        <input type="password" value={value} placeholder={token ? 'Paste a new token to replace it' : 'github_pat_…'} onChange={event => setValue(event.target.value)} aria-label="GitHub token" />
        <button type="button" className="xp-button primary" disabled={!value.trim()} onClick={async () => { await saveToken(value); setValue(''); }}>Save token</button>
      </div>
      <div className="row">
        {!token && legacy && <button type="button" className="xp-button" onClick={() => void saveToken(legacy)}>Use the token from Memory Card Manager</button>}
        {token && <button type="button" className="xp-button subtle" onClick={() => void forgetToken()}>Sign out</button>}
      </div>
      <p className="muted">{backend?.desktop ? 'The token is kept in Windows Credential Manager, not in a file.' : 'Browser preview: the token is kept only until this tab closes.'}</p>
    </fieldset>

    <fieldset>
      <legend>Site folder</legend>
      <p className="path">{root ?? 'Not found'}</p>
      {backend?.desktop && <button type="button" className="xp-button" onClick={() => void chooseRoot()}>Change folder…</button>}
    </fieldset>

    {backend?.desktop && root && <fieldset>
      <legend>Local site preview</legend>
      <p>Runs the whole site on this computer with your unpublished edits, so you can check them before publishing.</p>
      <div className="row">
        <button type="button" className="xp-button" disabled={preview.starting} onClick={async () => {
          setPreview({ running: false, starting: true });
          try { const url = await backend.previewStart(root); setPreview({ running: true }); await backend.openUrl(url); }
          catch (error) { setPreview({ running: false, error: error instanceof Error ? error.message : String(error) }); }
        }}>{preview.starting ? 'Starting…' : preview.running ? 'Open local site' : 'Start local site'}</button>
        {preview.running && <button type="button" className="xp-button subtle" onClick={async () => { await backend.previewStop(); setPreview({ running: false }); }}>Stop</button>}
      </div>
      {preview.error && <p className="error-text">{preview.error}</p>}
    </fieldset>}
  </Dialog>;
}

const GOOGLE_CONSOLE = 'https://console.cloud.google.com/apis/credentials';

/** Copy text; the WebView may not offer navigator.clipboard on http://tauri.localhost. */
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* fall back below */ }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  document.execCommand('copy');
  field.remove();
}

/** Google Drive: the OAuth client Studio signs in with, the connection, and the site's public API key. */
function DriveSettings({ studio }: { studio: Studio }) {
  const { backend, drive, setDriveClient, connectDrive, driveAuthUrl, disconnectDrive, siteConfig, setSiteConfig, busy, library } = studio;
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [key, setKey] = useState(siteConfig.driveApiKey ?? '');
  const [guide, setGuide] = useState(!drive.configured);
  const keyValid = !key || /^[A-Za-z0-9_-]{20,100}$/.test(key.trim());
  const driveFiles = library.filter(item => item.source === 'drive').length;

  return <fieldset className="drive-settings">
    <legend>Google Drive media storage</legend>
    <p>Images, video, audio and 3D models upload to a <b>Boinkfolio Media</b> folder in your Drive and are shared “anyone with the link”, so they do not count toward GitHub Pages’ 1 GB limit. Studio can only see files it created or that you link.</p>

    <div className={`drive-state ${drive.connected ? 'on' : ''}`}>
      <span className="led" aria-hidden="true" />
      {drive.connected
        ? <span>Connected{drive.email ? <> as <b>{drive.email}</b></> : ''}. {driveFiles} file{driveFiles === 1 ? '' : 's'} in the library.</span>
        : drive.configured ? <span>OAuth client saved. Not connected yet.</span> : <span>Not set up.</span>}
      <span className="grow" />
      {drive.configured && !drive.connected && <button type="button" className="xp-button primary" disabled={!!busy} onClick={() => void connectDrive()}>Connect Google Drive</button>}
      {drive.connected && <button type="button" className="xp-button subtle" onClick={() => void disconnectDrive()}>Disconnect</button>}
    </div>

    {driveAuthUrl && <div className="auth-link">
      <p>Waiting for you to approve access in your browser. No sign-in page? Copy this link into the browser you use (the one signed in to Google), or open it again:</p>
      <div className="row">
        <input readOnly value={driveAuthUrl} aria-label="Google sign-in link" spellCheck={false} onFocus={event => event.currentTarget.select()} />
        <button type="button" className="xp-button primary" onClick={() => void copyText(driveAuthUrl)}>Copy link</button>
        <button type="button" className="xp-button subtle" onClick={() => void backend?.openUrl(driveAuthUrl)}>Open again</button>
      </div>
      <small className="muted">The link works for 5 minutes, and only while this window stays open.</small>
    </div>}

    <button type="button" className="link" aria-expanded={guide} onClick={() => setGuide(value => !value)}>{guide ? 'Hide' : 'Show'} the one-time setup steps</button>
    {guide && <ol className="setup-guide">
      <li>In the <button type="button" className="link" onClick={() => void backend?.openUrl(GOOGLE_CONSOLE)}>Google Cloud console</button>, create a project (any name) and enable the <b>Google Drive API</b> for it.</li>
      <li>Under <b>OAuth consent screen</b>, pick <b>External</b>, fill in the app name and your email, add yourself as a test user, then <b>Publish app</b> (“In production”). Left in “Testing”, Google signs you out every 7 days.</li>
      <li>Under <b>Credentials → Create credentials → OAuth client ID</b>, choose <b>Desktop app</b>. Paste its client ID and secret below. For desktop apps the secret is not really secret; Studio keeps it in Windows Credential Manager anyway.</li>
      <li>Click <b>Connect Google Drive</b> and approve access in your browser. Studio asks only for files it creates (<code>drive.file</code>).</li>
      <li>For the live site: <b>Create credentials → API key</b>, restrict it to the <b>Google Drive API</b> and to the websites <code>https://boinktm.github.io/*</code>, <code>http://tauri.localhost/*</code>, <code>http://127.0.0.1:5181/*</code> (Preview site) and <code>http://localhost:5173/*</code> (<code>npm run dev</code>). Google rejects a <code>*</code> port, so list the exact ones. Paste it in the site key field below. 3D models and audio stream best with it.</li>
    </ol>}

    {backend?.desktop
      ? <div className="row two">
        <input value={clientId} placeholder={drive.clientId ?? 'Client ID (…apps.googleusercontent.com)'} aria-label="Google OAuth client ID" spellCheck={false} onChange={event => setClientId(event.target.value)} />
        <input type="password" value={secret} placeholder="Client secret" aria-label="Google OAuth client secret" onChange={event => setSecret(event.target.value)} />
        <button type="button" className="xp-button" disabled={!clientId.trim() || !secret.trim()} onClick={async () => {
          if (await setDriveClient(clientId.trim(), secret.trim())) { setClientId(''); setSecret(''); }
        }}>Save client</button>
      </div>
      : <p className="muted">Browser preview: Drive is simulated here. Uploads stay in this tab. Use the desktop app for the real thing.</p>}

    <label className="stack">Site API key <small>published in <code>content/site.json</code>, so the live site can load Drive files</small>
      <span className="row">
        <input value={key} placeholder="AIza…" spellCheck={false} aria-label="Google API key for the site" aria-invalid={!keyValid} onChange={event => setKey(event.target.value)} />
        <button type="button" className="xp-button" disabled={!keyValid || key.trim() === (siteConfig.driveApiKey ?? '')} onClick={() => setSiteConfig({ driveApiKey: key.trim() || undefined })}>Save key</button>
      </span>
    </label>
    {!keyValid && <p className="error-text">That does not look like a Google API key.</p>}
    <p className="muted">This key is public by design (every visitor’s browser uses it), which is why the website restriction matters. GitHub may flag it as a leaked secret; with the restriction in place that is safe to dismiss. Without a key the site falls back to Google’s download links, which work for images and video but can be slow or blocked for big files.</p>
  </fieldset>;
}
