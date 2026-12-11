/**
 * Three-way comparison between the site folder on this computer ("local"),
 * GitHub ("remote") and the last state both agreed on ("base"). Every value is
 * a git blob sha, so identical content always compares equal.
 */
export type ShaMap = Readonly<Record<string, string>>;

export type ChangeKind =
  | 'added' | 'modified' | 'deleted'               // yours, waiting to publish
  | 'incoming' | 'incoming-deleted'                 // on GitHub, not here yet
  | 'conflict';                                     // changed in both places

export interface Change {
  path: string;
  kind: ChangeKind;
  local?: string;
  remote?: string;
}

export const OUTGOING: readonly ChangeKind[] = ['added', 'modified', 'deleted'];
export const INCOMING: readonly ChangeKind[] = ['incoming', 'incoming-deleted'];

export function compare(local: ShaMap, remote: ShaMap, base: ShaMap): Change[] {
  const paths = new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)]);
  const changes: Change[] = [];
  for (const path of [...paths].sort()) {
    const l = local[path];
    const r = remote[path];
    const b = base[path];
    if (l === r) continue;
    const known = path in base;
    const localChanged = known ? l !== b : l !== undefined;
    const remoteChanged = known ? r !== b : r !== undefined;
    let kind: ChangeKind;
    if (!known && l !== undefined && r !== undefined) kind = 'conflict';  // never synced; can't tell which is newer
    else if (localChanged && remoteChanged) kind = 'conflict';
    else if (localChanged) kind = l === undefined ? 'deleted' : r === undefined ? 'added' : 'modified';
    else kind = r === undefined ? 'incoming-deleted' : 'incoming';
    changes.push({ path, kind, local: l, remote: r });
  }
  return changes;
}

/** The base to remember after files are brought in line with GitHub. */
export function acceptRemote(base: ShaMap, remote: ShaMap, paths: readonly string[]): Record<string, string> {
  const next: Record<string, string> = { ...base };
  for (const path of paths) {
    const sha = remote[path];
    if (sha === undefined) delete next[path];
    else next[path] = sha;
  }
  return next;
}

/** The base to remember after local files were published (GitHub now has them). */
export function acceptLocal(base: ShaMap, local: ShaMap, paths: readonly string[]): Record<string, string> {
  return acceptRemote(base, local, paths);
}

/** First sync: remember every file that already matches on both sides. */
export function seedBase(local: ShaMap, remote: ShaMap): Record<string, string> {
  const base: Record<string, string> = {};
  for (const [path, sha] of Object.entries(local)) if (remote[path] === sha) base[path] = sha;
  return base;
}
