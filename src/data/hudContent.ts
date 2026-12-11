import { emptyHud, HUD_PATH, parseHud, type HudContent } from '../content/hud';

/** public/content/hud.json: the site's wording, fonts, folders, In Progress table and globe. */
export async function loadHud(): Promise<HudContent> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${HUD_PATH}`, { cache: 'no-cache' });
    if (!response.ok) return emptyHud();
    return parseHud(await response.json());
  } catch {
    return emptyHud();
  }
}
