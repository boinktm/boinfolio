import { describe, expect, it } from 'vitest';
import { addFolder, moveFolder, moveSaveTo, removeFolder, renameFolder } from './folders';
import { displayOrder } from '../../../src/content/hud';

const list = [
  { id: 'a' }, { id: 'b', folder: 'Renders' }, { id: 'c' }, { id: 'd', folder: 'Renders' }, { id: 'e', folder: 'Audio' },
];
const folders = ['Renders', 'Audio'];
const ids = (items: { id: string }[]) => items.map(item => item.id).join('');

describe('moveSaveTo', () => {
  it('drops a save into a folder at a position', () => {
    const next = moveSaveTo(list, folders, 'a', 'Renders', 1);
    expect(next.find(item => item.id === 'a')?.folder).toBe('Renders');
    expect(ids(displayOrder(next, folders))).toBe('bad' + 'e' + 'c');
  });
  it('appends after the last save of the folder', () => {
    expect(ids(displayOrder(moveSaveTo(list, folders, 'c', 'Renders', 99), folders))).toBe('bdc' + 'e' + 'a');
  });
  it('moves a save out to the top level and drops the field', () => {
    const next = moveSaveTo(list, folders, 'b', null, 0);
    expect('folder' in next.find(item => item.id === 'b')!).toBe(false);
    expect(ids(displayOrder(next, folders))).toBe('d' + 'e' + 'bac');
  });
  it('reorders inside one folder', () => {
    expect(ids(displayOrder(moveSaveTo(list, folders, 'd', 'Renders', 0), folders))).toBe('db' + 'e' + 'ac');
  });
  it('fills an empty folder', () => {
    const next = moveSaveTo(list, [...folders, 'Empty'], 'c', 'empty', 0);
    expect(next.find(item => item.id === 'c')?.folder).toBe('Empty');
  });
  it('treats an unknown folder as the top level', () => {
    expect(moveSaveTo(list, folders, 'a', 'Nope', 0).find(item => item.id === 'a')?.folder).toBeUndefined();
  });
});

describe('folder edits', () => {
  it('adds unique, cleaned names', () => {
    expect(addFolder(folders, '  New   one ')).toEqual({ folders: [...folders, 'New one'], name: 'New one' });
    expect(addFolder(folders, 'renders').name).toBe('Renders');
    expect(addFolder(folders, '   ').name).toBeNull();
  });
  it('renames a folder and its saves', () => {
    const done = renameFolder(list, folders, 'Renders', 'Stills')!;
    expect(done.folders).toEqual(['Stills', 'Audio']);
    expect(done.list.filter(item => item.folder === 'Stills').map(item => item.id)).toEqual(['b', 'd']);
    expect(renameFolder(list, folders, 'Renders', 'audio')).toBeNull();
  });
  it('removes a folder and keeps its saves at the top level', () => {
    const done = removeFolder(list, folders, 'Renders');
    expect(done.folders).toEqual(['Audio']);
    expect(done.list.some(item => item.folder === 'Renders')).toBe(false);
    expect(done.list).toHaveLength(5);
  });
  it('reorders folders', () => {
    expect(moveFolder(folders, 'Audio', -1)).toEqual(['Audio', 'Renders']);
    expect(moveFolder(folders, 'Audio', 1)).toEqual(folders);
  });
});
