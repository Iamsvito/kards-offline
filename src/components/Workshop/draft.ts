import type { CardDef } from '../../cards/Card';
import { CARD_TYPES } from '../../cards/Card';

/** 還沒存的卡放在 LocalStorage，關掉頁面再回來可以接著做 */
const KEY = 'pgo.draft';
export function saveDraft(c: CardDef): void { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* 圖太大就不留草稿 */ } }
export function clearDraft(): void { try { localStorage.removeItem(KEY); } catch { /* 沒得清 */ } }
export function loadDraft(): CardDef | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CardDef | null;
    return c && typeof c.id === 'string' && typeof c.name === 'string' && CARD_TYPES.includes(c.type) ? c : null;
  } catch { return null; }
}
