import { parseSiteConfig, type SiteConfig } from '../content/media';

/** public/content/site.json: settings the Studio editor writes, such as the Drive API key. */
export async function loadSiteConfig(): Promise<SiteConfig> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}content/site.json`, { cache: 'no-cache' });
    if (!response.ok) return {};
    return parseSiteConfig(await response.json());
  } catch {
    return {};
  }
}
