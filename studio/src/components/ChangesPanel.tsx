import { useMemo, useState } from 'react';
import { REGISTRY_PATH, SITE_URL } from '../lib/content';
import { commitUrl } from '../lib/github';
import { INCOMING, OUTGOING, type Change } from '../lib/sync';
import type { Studio } from '../useStudio';

const KIND_LABEL: Record<Change['kind'], string> = {
  added: 'New', modified: 'Edited', deleted: 'Deleted',
  incoming: 'Newer on GitHub', 'incoming-deleted': 'Deleted on GitHub', conflict: 'Changed in both places',
};

function describe(path: string, studio: Studio) {
  if (path === REGISTRY_PATH) return 'Save list (titles, details, order)';
  const post = /^public\/content\/posts\/(.+)\.md$/.exec(path);
  if (post) {
    const save = studio.registry.find(item => item.slug === post[1]);
    return `Article: ${save?.title ?? post[1]}`;
  }
  const media = /^public\/content\/media\/(.+)$/.exec(path);
  if (media) return `Media: ${media[1]}`;
  return path.replace('public/content/', '');
}

export function ChangesPanel({ studio, onSettings, confirm }: {
  studio: Studio;
  onSettings: () => void;
  confirm: (text: string) => Promise<boolean>;
}) {
  const { changes, remote, token, account, busy, deploy, publish, getLatest, refreshRemote, resolveConflict, discard, backend } = studio;
  const outgoing = changes.filter(change => OUTGOING.includes(change.kind));
  const incoming = changes.filter(change => INCOMING.includes(change.kind));
  const conflicts = changes.filter(change => change.kind === 'conflict');
  const suggested = useMemo(() => {
    const names = outgoing.map(change => describe(change.path, studio).replace(/^(Article|Media): /, '')).filter(name => !name.startsWith('Save list'));
    if (!outgoing.length) return '';
    return names.length ? `Update ${[...new Set(names)].slice(0, 3).join(', ')}${names.length > 3 ? ' and more' : ''}` : 'Update save list';
  }, [outgoing, studio]);
  const [message, setMessage] = useState('');

  if (!token) {
    return <section className="panel changes">
      <h2>Publish to the live site</h2>
      <p>Connect GitHub once to publish. Everything you edit is already saved in the site folder on this computer.</p>
      <button type="button" className="xp-button primary" onClick={onSettings}>Connect GitHub…</button>
    </section>;
  }

  return <section className="panel changes">
    <header className="panel-head">
      <div>
        <h2>Changes &amp; publish</h2>
        <p>{account ? <>Signed in as <b>{account.login}</b>. </> : null}
          {remote ? <>Compared with GitHub at {new Date(remote.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</> : 'Checking GitHub…'}</p>
      </div>
      <div className="panel-actions">
        <button type="button" className="xp-button" disabled={!!busy} onClick={() => void refreshRemote()}>Check GitHub</button>
        <button type="button" className="xp-button" disabled={!!busy || !incoming.length} onClick={() => void getLatest()}>
          Get latest{incoming.length ? ` (${incoming.length})` : ''}
        </button>
      </div>
    </header>

    {account && !account.canPush && <p className="warning">This token can read but not publish. In GitHub, give it <b>Contents: Read and write</b> on boinktm/boinkfolio.</p>}

    {deploy && <div className={`deploy hud-panel ${deploy.state}`}>
      <span className="led" aria-hidden="true" />
      <span>{deploy.state === 'waiting' ? 'Published. Waiting for GitHub Pages to start…'
        : deploy.state === 'running' ? 'Building the live site…'
        : deploy.state === 'live' ? 'Live now.' : 'The site build failed. Your content is on GitHub; open the build log to see why.'}</span>
      <span className="deploy-links">
        <button type="button" className="link" onClick={() => void backend?.openUrl(commitUrl(deploy.sha))}>Commit</button>
        {deploy.url && <button type="button" className="link" onClick={() => void backend?.openUrl(deploy.url!)}>Build log</button>}
        <button type="button" className="link" onClick={() => void backend?.openUrl(SITE_URL)}>Open live site</button>
      </span>
    </div>}

    {conflicts.length > 0 && <ChangeGroup title="Changed here and on GitHub" note="Pick which version to keep for each file." studio={studio} items={conflicts}
      actions={change => <>
        <button type="button" className="xp-button" onClick={() => void resolveConflict(change.path, 'mine')}>Keep mine</button>
        <button type="button" className="xp-button" onClick={() => void resolveConflict(change.path, 'theirs')}>Use GitHub's</button>
      </>} />}

    <ChangeGroup title="Ready to publish" note={outgoing.length ? undefined : 'Nothing new here. Edit a save and it shows up in this list.'} studio={studio} items={outgoing}
      actions={change => <button type="button" className="xp-button subtle" onClick={async () => {
        if (await confirm(`Undo your changes to “${describe(change.path, studio)}” and go back to the version on GitHub?`)) await discard(change.path);
      }}>Undo</button>} />

    {incoming.length > 0 && <ChangeGroup title="Newer on GitHub" note="Get latest brings these into the site folder. Your own edits stay." studio={studio} items={incoming} />}

    <div className="publish-box hud-panel">
      <label>Description <input value={message} placeholder={suggested || 'What changed?'} onChange={event => setMessage(event.target.value)} /></label>
      <button type="button" className="start-button" disabled={!!busy || !outgoing.length || conflicts.length > 0 || account?.canPush === false}
        onClick={async () => { await publish(message || suggested); setMessage(''); }}>
        Publish {outgoing.length ? `${outgoing.length} change${outgoing.length === 1 ? '' : 's'}` : ''}
      </button>
    </div>
  </section>;
}

function ChangeGroup({ title, note, items, studio, actions }: {
  title: string; note?: string; items: Change[]; studio: Studio; actions?: (change: Change) => React.ReactNode;
}) {
  return <div className="change-group">
    <h3>{title}</h3>
    {note && <p className="note">{note}</p>}
    {items.length > 0 && <ul>
      {items.map(change => <li key={change.path}>
        <span className={`kind ${change.kind}`}>{KIND_LABEL[change.kind]}</span>
        <span className="what" title={change.path}>{describe(change.path, studio)}</span>
        {actions && <span className="row">{actions(change)}</span>}
      </li>)}
    </ul>}
  </div>;
}
