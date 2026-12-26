import { useState } from 'react';
import { go } from '../../app/router';
import { useApp } from '../../app/store';
import { emptyDeck } from '../../deck/DeckBuilder';
import { HQS } from '../../engine/rules';
import { nations } from '../../nations/NationRegistry';
import { nationStyle } from '../Card/CardView';
import { Screen } from '../GameMenu/Screen';

/** 新牌組：主要國家 → 盟國 → 總部 */
export function NationSelect() {
  const { saveDeck } = useApp();
  const [main, setMain] = useState<string | null>(null), [ally, setAlly] = useState<string | null>(null), [hq, setHq] = useState('');
  const hqs = HQS.filter((h) => h.nation === main);
  const create = (): void => {
    if (!main) return;
    const d = { ...emptyDeck(main), ally, hq: hq || (hqs[0]?.id ?? '') };
    void saveDeck(d).then(() => go('deck-edit', d.id));
  };
  return (
    <Screen title="選擇國家" back="decks" actions={<button type="button" className="primary" disabled={!main} onClick={create}>開始組牌</button>}>
      <fieldset className="choice"><legend>主要國家</legend><div className="nation-grid">
        {nations.mains().map((n) => <button type="button" key={n.id} className="nation" style={nationStyle(n.id)} aria-pressed={main === n.id} onClick={() => { setMain(n.id); setAlly(null); setHq(''); }}><i>{n.mark}</i><b>{n.name}</b><span>{n.motto}</span></button>)}
      </div></fieldset>
      {main && <>
        <fieldset className="choice"><legend>盟國（可以不選）</legend><div className="nation-grid small">
          <button type="button" className="nation" aria-pressed={ally === null} onClick={() => setAlly(null)}><b>不選盟國</b></button>
          {nations.alliesOf(main).map((n) => <button type="button" key={n.id} className="nation" style={nationStyle(n.id)} aria-pressed={ally === n.id} onClick={() => setAlly(n.id)}><i>{n.mark}</i><b>{n.name}</b><span>{n.motto}</span></button>)}
        </div></fieldset>
        <HqChoice main={main} value={hq || (hqs[0]?.id ?? '')} onChange={setHq} />
      </>}
    </Screen>
  );
}
export function HqChoice({ main, value, onChange }: { main: string; value: string; onChange(id: string): void }) {
  return (
    <fieldset className="choice"><legend>總部</legend><div className="deck-grid">
      {HQS.filter((h) => h.nation === main).map((h) => <button type="button" key={h.id} aria-pressed={value === h.id} onClick={() => onChange(h.id)}><b>{h.name}</b><span>防禦 {h.defense}{h.openingCards ? `，起手多 ${h.openingCards} 張牌` : ''}</span></button>)}
    </div></fieldset>
  );
}
