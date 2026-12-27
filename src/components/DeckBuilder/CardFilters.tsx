import { CARD_TYPES, RARITIES, STATUSES } from '../../cards/Card';
import { RARITY_NAMES, setName, STATUS_NAMES, TYPE_NAMES } from '../../cards/labels';
import type { CardQuery } from '../../deck/DeckBuilder';
import { nations } from '../../nations/NationRegistry';

/** 搜尋、篩選、排序。nationIds 是可以選的國家；給了 setIds 才會多出系列和效果狀態（圖鑑用）。 */
export function CardFilters({ q, onChange, nationIds, setIds }: { q: CardQuery; onChange(q: CardQuery): void; nationIds: string[]; setIds?: string[] }) {
  return (
    <div className="filters">
      <input type="search" aria-label="搜尋卡牌" placeholder={setIds ? '搜尋名稱、描述、編號' : '搜尋名稱、關鍵字、效果'} value={q.text ?? ''} onChange={(e) => onChange({ ...q, text: e.target.value })} />
      <select aria-label="國家" value={q.nations?.length === 1 ? q.nations[0] : ''} onChange={(e) => onChange({ ...q, nations: e.target.value ? [e.target.value] : nationIds })}><option value="">所有國家</option>{nationIds.map((n) => <option key={n} value={n}>{nations.get(n).name}</option>)}</select>
      <select aria-label="類型" value={q.types?.[0] ?? ''} onChange={(e) => onChange({ ...q, types: e.target.value ? [e.target.value] : [] })}><option value="">所有類型</option>{CARD_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAMES[t]}</option>)}</select>
      <select aria-label="費用" value={q.cost ?? ''} onChange={(e) => onChange({ ...q, cost: e.target.value === '' ? null : Number(e.target.value) })}><option value="">所有費用</option>{[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 7 ? '7 以上' : n}</option>)}</select>
      <select aria-label="稀有度" value={q.rarity ?? ''} onChange={(e) => onChange({ ...q, rarity: e.target.value || null })}><option value="">所有稀有度</option>{RARITIES.map((r) => <option key={r} value={r}>{RARITY_NAMES[r]}</option>)}</select>
      {setIds && <>
        <select aria-label="系列" value={q.set ?? ''} onChange={(e) => onChange({ ...q, set: e.target.value || null })}><option value="">所有系列</option>{setIds.map((s) => <option key={s} value={s}>{setName(s)}</option>)}</select>
        <select aria-label="效果狀態" value={q.status ?? ''} onChange={(e) => onChange({ ...q, status: e.target.value || null })}><option value="">所有效果狀態</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</select>
      </>}
      <select aria-label="排序" value={q.sort ?? 'cost'} onChange={(e) => onChange({ ...q, sort: e.target.value as NonNullable<CardQuery['sort']> })}><option value="cost">照費用排</option><option value="nation">照國家排</option><option value="type">照類型排</option><option value="rarity">照稀有度排</option></select>
    </div>
  );
}
