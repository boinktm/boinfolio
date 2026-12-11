import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHub } from './github';

afterEach(() => vi.unstubAllGlobals());

function fakeGitHub(responses: Record<string, unknown>) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const key = `${method} ${url.replace('https://api.github.com/repos/boinktm/boinkfolio', '')}`;
    const hit = Object.entries(responses).find(([pattern]) => key.startsWith(pattern));
    if (!hit) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(hit[1]), { status: 200 });
  }));
  return calls;
}

describe('GitHub', () => {
  it('lists only content files from main', async () => {
    fakeGitHub({
      'GET /git/ref/heads/main': { object: { sha: 'head1' } },
      'GET /git/commits/head1': { tree: { sha: 'tree1' } },
      'GET /git/trees/tree1': { truncated: false, tree: [
        { path: 'src/App.tsx', type: 'blob', sha: 'x' },
        { path: 'public/content', type: 'tree', sha: 't' },
        { path: 'public/content/projects.json', type: 'blob', sha: 'p1' },
      ] },
    });
    const snap = await new GitHub('t').snapshot();
    expect(snap).toEqual({ head: 'head1', tree: 'tree1', files: { 'public/content/projects.json': 'p1' } });
  });

  it('publishes one commit on top of main without forcing', async () => {
    const calls = fakeGitHub({
      'POST /git/blobs': { sha: 'blob1' },
      'POST /git/trees': { sha: 'tree2' },
      'POST /git/commits': { sha: 'commit2' },
      'PATCH /git/refs/heads/main': {},
    });
    const sha = await new GitHub('t').commit({
      parent: 'head1', parentTree: 'tree1', message: 'Update Ocean Fog',
      upload: { 'public/content/projects.json': 'W10K' }, remove: ['public/content/posts/old.md'],
    });
    expect(sha).toBe('commit2');
    expect(calls.map(call => call.method)).toEqual(['POST', 'POST', 'POST', 'PATCH']);
    expect(calls[1]?.body).toEqual({ base_tree: 'tree1', tree: [
      { path: 'public/content/projects.json', mode: '100644', type: 'blob', sha: 'blob1' },
      { path: 'public/content/posts/old.md', mode: '100644', type: 'blob', sha: null },
    ] });
    expect(calls[2]?.body).toEqual({ message: 'Update Ocean Fog', tree: 'tree2', parents: ['head1'] });
    expect(calls[3]?.body).toEqual({ sha: 'commit2', force: false });
  });

  it('explains a bad token in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    await expect(new GitHub('bad').check()).rejects.toThrow(/rejected the token/);
  });
});
