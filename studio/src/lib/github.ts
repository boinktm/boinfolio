import { CONTENT_DIR, SITE_REPO } from './content';
import type { ShaMap } from './sync';

const API = 'https://api.github.com';
const REPO = `${API}/repos/${SITE_REPO.owner}/${SITE_REPO.repo}`;

export class GitHubError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function explain(status: number, body: string): string {
  if (status === 401) return 'GitHub rejected the token. Open Settings and paste a new one.';
  if (status === 403) {
    if (/rate limit/i.test(body)) return 'GitHub rate limit reached. Try again in a few minutes.';
    return 'GitHub refused the request. The token needs Contents: Read and write on boinktm/boinkfolio.';
  }
  if (status === 404) return 'GitHub could not find boinktm/boinkfolio with this token. Check the token can access that repo.';
  if (status === 409 || status === 422) return 'GitHub changed while publishing. Click Publish again.';
  return `GitHub request failed (${status}).`;
}

export class GitHub {
  constructor(private readonly token: string) {}

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetch(path.startsWith('http') ? path : `${REPO}${path}`, {
        ...init,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new GitHubError('Could not reach GitHub. Check your internet connection.', 0);
    }
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new GitHubError(explain(response.status, body), response.status);
    }
    return response.json() as Promise<T>;
  }

  /** Who the token belongs to, and whether it can publish. */
  async check(): Promise<{ login: string; canPush: boolean }> {
    const user = await this.call<{ login: string }>(`${API}/user`);
    const repo = await this.call<{ permissions?: { push?: boolean } }>('');
    return { login: user.login, canPush: Boolean(repo.permissions?.push) };
  }

  /** The newest commit on main and the sha of every file under public/content. */
  async snapshot(): Promise<{ head: string; tree: string; files: ShaMap }> {
    const ref = await this.call<{ object: { sha: string } }>(`/git/ref/heads/${SITE_REPO.branch}`);
    const commit = await this.call<{ tree: { sha: string } }>(`/git/commits/${ref.object.sha}`);
    const tree = await this.call<{ truncated: boolean; tree: { path: string; type: string; sha: string }[] }>(
      `/git/trees/${commit.tree.sha}?recursive=1`,
    );
    if (tree.truncated) throw new GitHubError('The repository is too large to list in one go.', 0);
    const files: Record<string, string> = {};
    for (const item of tree.tree) {
      if (item.type === 'blob' && item.path.startsWith(`${CONTENT_DIR}/`)) files[item.path] = item.sha;
    }
    return { head: ref.object.sha, tree: commit.tree.sha, files };
  }

  async blob(sha: string): Promise<string> {
    const data = await this.call<{ content: string; encoding: string }>(`/git/blobs/${sha}`);
    return data.content.replace(/\n/g, '');
  }

  /**
   * One commit on top of main. `upload` maps path → base64 content, `remove`
   * lists paths to delete. Fails (409/422) rather than overwrite if main moved.
   */
  async commit(options: {
    parent: string; parentTree: string; message: string;
    upload: Record<string, string>; remove: readonly string[];
  }): Promise<string> {
    const entries: { path: string; mode: '100644'; type: 'blob'; sha: string | null }[] = [];
    for (const [path, content] of Object.entries(options.upload)) {
      const blob = await this.call<{ sha: string }>('/git/blobs', {
        method: 'POST', body: JSON.stringify({ content, encoding: 'base64' }),
      });
      entries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const path of options.remove) entries.push({ path, mode: '100644', type: 'blob', sha: null });
    const tree = await this.call<{ sha: string }>('/git/trees', {
      method: 'POST', body: JSON.stringify({ base_tree: options.parentTree, tree: entries }),
    });
    const commit = await this.call<{ sha: string }>('/git/commits', {
      method: 'POST', body: JSON.stringify({ message: options.message, tree: tree.sha, parents: [options.parent] }),
    });
    await this.call(`/git/refs/heads/${SITE_REPO.branch}`, {
      method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }),
    });
    return commit.sha;
  }

  /** The GitHub Pages deploy run for a commit, if GitHub has started one. */
  async deployRun(sha: string): Promise<{ status: string; conclusion: string | null; url: string } | null> {
    const data = await this.call<{ workflow_runs: { status: string; conclusion: string | null; html_url: string }[] }>(
      `/actions/runs?head_sha=${sha}&per_page=5`,
    );
    const run = data.workflow_runs[0];
    return run ? { status: run.status, conclusion: run.conclusion, url: run.html_url } : null;
  }
}

export const commitUrl = (sha: string) => `https://github.com/${SITE_REPO.owner}/${SITE_REPO.repo}/commit/${sha}`;
