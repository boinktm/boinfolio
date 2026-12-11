import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_TEXT, textOf, type HudContent, type TextKey } from '../content/hud';

interface SiteText {
  hud: Pick<HudContent, 'text'>;
  /** Set when Memory Card Studio is editing the page: text becomes editable in place. */
  edit?: (key: TextKey, value: string) => void;
}

const Context = createContext<SiteText>({ hud: { text: {} } });

export function SiteTextProvider({ hud, edit, children }: SiteText & { children: ReactNode }) {
  return <Context.Provider value={{ hud, edit }}>{children}</Context.Provider>;
}

/** Read a piece of the site's wording. */
export function useText() {
  const { hud, edit } = useContext(Context);
  return { t: (key: TextKey, vars?: Record<string, string | number>) => textOf(hud, key, vars), editing: Boolean(edit) };
}

type TxtTag = 'span' | 'p' | 'div' | 'h3' | 'dt' | 'dd' | 'b';

/**
 * A piece of site text. On the site it is plain text; inside the Studio editor
 * it can be clicked and typed over, and the change is saved when focus leaves.
 */
export function Txt({ k, as = 'span', className = '', vars, multiline = false, placeholder }: {
  k: TextKey; as?: TxtTag; className?: string; vars?: Record<string, string | number>; multiline?: boolean; placeholder?: string;
}) {
  const { hud, edit } = useContext(Context);
  // One element type for TypeScript; the real tag is whichever `as` names.
  const Tag = as as 'span';
  const raw = hud.text[k] ?? DEFAULT_TEXT[k];
  const lines = multiline ? 'txt-lines' : '';
  if (!edit) return <Tag className={`${className} ${lines}`.trim() || undefined}>{textOf(hud, k, vars)}</Tag>;
  // In the editor the raw text is shown (placeholders such as {count} stay visible),
  // and the element is re-created whenever the saved value changes, so React and the
  // browser's own editing never disagree about what the element holds.
  return <Tag
    key={raw}
    className={`${className} ${lines} txt-edit`.trim()}
    contentEditable="plaintext-only"
    suppressContentEditableWarning
    spellCheck
    data-txt={k}
    data-placeholder={placeholder ?? DEFAULT_TEXT[k] ?? k}
    title="Click to edit this text"
    onClick={(event: React.MouseEvent) => { event.stopPropagation(); event.preventDefault(); }}
    onPointerDown={(event: React.PointerEvent) => event.stopPropagation()}
    onKeyDown={(event: React.KeyboardEvent<HTMLElement>) => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.currentTarget.innerText = raw; event.currentTarget.blur(); }
      if (event.key === 'Enter' && !multiline) { event.preventDefault(); event.currentTarget.blur(); }
    }}
    onBlur={(event: React.FocusEvent<HTMLElement>) => {
      const value = event.currentTarget.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n');
      const next = multiline ? value.replace(/\s+$/, '') : value.replace(/\s*\n\s*/g, ' ').trim();
      if (next !== raw) edit(k, next);
    }}
  >{raw}</Tag>;
}
