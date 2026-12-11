/**
 * Save folders. A save's folder is its `folder` field; hud.json keeps the list of
 * folders and their order, so empty folders exist too. The registry's order is
 * the order within each folder.
 */
import { cleanFolder, groupByFolder } from '../../../src/content/hud';

interface Foldered { id: string; folder?: string }

const sameFolder = (a: string | undefined, b: string | null) => (a ?? null)?.toLowerCase() === b?.toLowerCase() || (!a && b === null);

/**
 * Move a save into a folder (null for none) so it sits at `index` among that
 * folder's saves, keeping everything else in place.
 */
export function moveSaveTo<T extends Foldered>(list: readonly T[], folders: readonly string[], id: string, folder: string | null, index: number): T[] {
  const item = list.find(save => save.id === id);
  if (!item) return [...list];
  const known = folder === null ? null : folders.find(name => name.toLowerCase() === folder.toLowerCase()) ?? null;
  const moved = { ...item } as T;
  if (known) moved.folder = known; else delete moved.folder;
  const rest = list.filter(save => save.id !== id);
  // The folder's saves as the site groups them (a save whose folder is unknown shows at the root).
  const group = groupByFolder(rest, folders).find(entry => entry.folder === known)?.items ?? [];
  const at = Math.max(0, Math.min(index, group.length));
  let position: number;
  if (at < group.length) position = rest.indexOf(group[at]!);
  else if (group.length) position = rest.indexOf(group[group.length - 1]!) + 1;
  else position = rest.length;
  const next = [...rest];
  next.splice(position, 0, moved);
  return next;
}

/** Add a folder name; returns the list unchanged (and the existing name) when it is taken or empty. */
export function addFolder(folders: readonly string[], wanted: string): { folders: string[]; name: string | null } {
  const name = cleanFolder(wanted);
  if (!name) return { folders: [...folders], name: null };
  const taken = folders.find(item => item.toLowerCase() === name.toLowerCase());
  if (taken) return { folders: [...folders], name: taken };
  return { folders: [...folders, name], name };
}

export function renameFolder<T extends Foldered>(list: readonly T[], folders: readonly string[], from: string, wanted: string): { list: T[]; folders: string[] } | null {
  const name = cleanFolder(wanted);
  if (!name || folders.some(item => item !== from && item.toLowerCase() === name.toLowerCase())) return null;
  return {
    folders: folders.map(item => (item === from ? name : item)),
    list: list.map(save => (sameFolder(save.folder, from) ? { ...save, folder: name } : save)),
  };
}

/** Delete a folder; its saves move to the top level. */
export function removeFolder<T extends Foldered>(list: readonly T[], folders: readonly string[], name: string): { list: T[]; folders: string[] } {
  return {
    folders: folders.filter(item => item !== name),
    list: list.map(save => {
      if (!sameFolder(save.folder, name)) return save;
      const copy = { ...save };
      delete copy.folder;
      return copy;
    }),
  };
}

export function moveFolder(folders: readonly string[], name: string, offset: number): string[] {
  const from = folders.indexOf(name);
  const to = from + offset;
  if (from === -1 || to < 0 || to >= folders.length) return [...folders];
  const next = [...folders];
  next.splice(from, 1);
  next.splice(to, 0, name);
  return next;
}
