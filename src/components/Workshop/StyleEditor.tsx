import { useState } from 'react';
import { newItemId, useLibrary } from '../../app/libraryStore';
import { useApp } from '../../app/store';
import type { CardDef } from '../../cards/Card';
import { BUILTIN_STYLES } from '../../media/builtin';
import { contrast } from '../../media/style';
import type { CardStyle, EdgeId, FontId, LayoutId, PatternId, StyleItem } from '../../media/types';
import { CardView } from '../Card/CardView';
import { Chips, Color, errorText, SaveBar } from './fields';

const LAYOUT_NAMES: ReadonlyArray<readonly [LayoutId, string]> = [['classic', '圖小、字多'], ['picture', '圖大一點'], ['poster', '整張都是圖']];
const FONT_NAMES: ReadonlyArray<readonly [FontId, string]> = [['sans', '黑體'], ['kai', '楷書'], ['round', '圓體'], ['ming', '明體']];
const EDGE_NAMES: ReadonlyArray<readonly [EdgeId, string]> = [['none', '沒有'], ['thin', '細線'], ['thick', '粗線'], ['dash', '虛線'], ['soft', '圓角'], ['wobble', '手繪']];
const PATTERN_NAMES: ReadonlyArray<readonly [PatternId, string]> = [['none', '素面'], ['lines', '橫線'], ['grid', '方格'], ['dots', '圓點']];

export function StyleEditor({ item, sample, onDone }: { item: StyleItem | null; sample?: CardDef | undefined; onDone(id: string | null): void }) {
  const save = useLibrary((s) => s.save), db = useApp((s) => s.db);
  const [name, setName] = useState(item?.name ?? ''), [style, setStyle] = useState<CardStyle>(item?.style ?? { ...(BUILTIN_STYLES[1] as StyleItem).style }), [error, setError] = useState<string | null>(null);
  const set = (v: Partial<CardStyle>): void => setStyle({ ...style, ...v });
  const cards = [sample ?? db.get('de_mg'), db.collectible().find((c) => c.type === 'order')].filter((c) => c !== undefined);
  const done = async (): Promise<void> => { const id = item?.id ?? newItemId(); try { await save({ id, type: 'style', name: name.trim(), updatedAt: Date.now(), style }); onDone(id); } catch (e) { setError(errorText(e)); } };
  return (
    <div className="lab">
      <div className="style-preview">{cards.map((c, i) => <CardView key={i} card={c} db={db} size="md" style={style} />)}</div>
      {contrast(style.paper, style.ink) < 4.5 && <p className="warn" role="status">底色和文字太接近，字會看不清楚。</p>}
      <fieldset className="choice"><legend>從現成的開始改</legend><div className="row">{BUILTIN_STYLES.map((b) => <button type="button" key={b.id} onClick={() => setStyle({ ...b.style })}>{b.name}</button>)}</div></fieldset>
      <Chips label="排法" value={[style.layout]} options={LAYOUT_NAMES} onChange={(layout) => set({ layout })} />
      <fieldset className="choice"><legend>顏色</legend><div className="row"><Color label="底色" value={style.paper} onChange={(paper) => set({ paper })} /><Color label="文字" value={style.ink} onChange={(ink) => set({ ink })} /><Color label="費用" value={style.cost} onChange={(cost) => set({ cost })} /><Color label="邊框和花紋" value={style.line} onChange={(line) => set({ line })} /></div></fieldset>
      <Chips label="字體（電腦裡沒有的字體會改用黑體）" value={[style.font]} options={FONT_NAMES} onChange={(font) => set({ font })} />
      <Chips label="邊框" value={[style.edge]} options={EDGE_NAMES} onChange={(edge) => set({ edge })} />
      <Chips label="花紋" value={[style.pattern]} options={PATTERN_NAMES} onChange={(pattern) => set({ pattern })} />
      <SaveBar name={name} onName={setName} error={error} onCancel={() => onDone(null)} onSave={() => void done()} />
    </div>
  );
}
