import { canonical, fingerprint } from './hash';
import type { CardChange, CardDb, ChangeKind, FieldChange, SourceCard, SyncReport } from './types';
import { countPools } from './cardDb';
import { mediaRefs } from './media';

const FIELDS: Array<keyof SourceCard> = ['importId', 'name', 'names', 'nation', 'type', 'cost', 'opCost', 'attack', 'defense', 'rarity', 'expansion', 'pool', 'image', 'description', 'keywords', 'rules', 'flavor', 'extra'];
const SPECIAL: Partial<Record<keyof SourceCard, ChangeKind>> = { pool: 'POOL_CHANGED', expansion: 'EXPANSION_CHANGED', description: 'EFFECT_DESCRIPTION_CHANGED', image: 'IMAGE_CHANGED' };
/** 內嵌圖片很大，紀錄裡只留長度和指紋 */
const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '（無）';
  const s = typeof v === 'string' ? v : canonical(v);
  return s.length > 160 ? (s.startsWith('data:') ? `內嵌圖片（${s.length} 字，${fingerprint(s)}）` : `${s.slice(0, 160)}…`) : s;
};

type Side = Pick<CardDb, 'cards' | 'items'>;
/** 每張卡用到的作品內容的指紋；作品改了，用到它的卡也算有改 */
function mediaPrints(s: Side): (c: SourceCard) => string {
  const prints = new Map(s.items.map((i) => [i.id, fingerprint({ ...i, updatedAt: 0 })]));
  return (c) => mediaRefs(c).map((id) => `${id}:${prints.get(id) ?? ''}`).join('、');
}
export function diffCards(from: Side, to: Side): CardChange[] {
  const before = from.cards, after = to.cards, oldMedia = mediaPrints(from), newMedia = mediaPrints(to);
  const old = new Map(before.map((c) => [c.cardId, c])), now = new Set(after.map((c) => c.cardId)), out: CardChange[] = [];
  for (const c of after) {
    const was = old.get(c.cardId);
    if (!was) { out.push({ cardId: c.cardId, name: c.name, kinds: ['NEW_CARD'], fields: [] }); continue; }
    const fields: FieldChange[] = [], kinds = new Set<ChangeKind>();
    for (const f of FIELDS) {
      if (canonical(was[f]) === canonical(c[f])) continue;
      fields.push({ field: f, before: show(was[f]), after: show(c[f]) });
      kinds.add(SPECIAL[f] ?? 'UPDATED_CARD');
    }
    if (oldMedia(was) !== newMedia(c)) { fields.push({ field: 'media', before: `${mediaRefs(was).length} 件`, after: `${mediaRefs(c).length} 件（內容有改）` }); kinds.add('UPDATED_CARD'); }
    if (fields.length) out.push({ cardId: c.cardId, name: c.name, kinds: [...kinds], fields });
  }
  for (const c of before) if (!now.has(c.cardId)) out.push({ cardId: c.cardId, name: c.name, kinds: ['REMOVED_CARD'], fields: [] });
  return out;
}
export function makeReport(from: CardDb, to: CardDb, changes: CardChange[], at: string, source: SyncReport['source'], reason: SyncReport['reason']): SyncReport {
  const added = changes.filter((c) => c.kinds.includes('NEW_CARD')).length, removed = changes.filter((c) => c.kinds.includes('REMOVED_CARD')).length;
  return { from: from.version, to: to.version, at, source, reason, counts: countPools(to.cards), added, removed, modified: changes.length - added - removed, changes };
}
