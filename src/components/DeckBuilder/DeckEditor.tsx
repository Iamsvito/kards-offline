import { useEffect, useMemo, useState } from 'react';
import { go } from '../../app/router';
import { useApp } from '../../app/store';
import { addCard, autoFill, queryCards, removeCard, setAlly, type CardQuery } from '../../deck/DeckBuilder';
import { cardFits, copyLimit, DECK_CARDS, validateDeck, type Deck } from '../../deck/DeckValidator';
import { nations } from '../../nations/NationRegistry';
import { CardDetail, CardView, nationStyle } from '../Card/CardView';
import { Screen } from '../GameMenu/Screen';
import { CardFilters } from './CardFilters';
import { HqChoice } from './NationSelect';

export function DeckEditor({ id }: { id: string }) {
  const { db, userDecks, saveDeck, say } = useApp();
  const deck = userDecks.find((d) => d.id === id);
  const ids = useMemo(() => (deck ? [deck.main, ...(deck.ally ? [deck.ally] : [])] : []), [deck]);
  const [q, setQ] = useState<CardQuery>({}), [focus, setFocus] = useState<string | null>(null), [setup, setSetup] = useState(false);
  useEffect(() => { if (!deck) go('decks'); }, [deck]);
  const cards = useMemo(() => queryCards(db, { ...q, nations: q.nations?.length === 1 && ids.includes(q.nations[0] ?? '') ? q.nations : ids }), [db, q, ids]);
  if (!deck) return null;
  const save = (d: Deck): void => { void saveDeck(d); };
  const add = (c: string): void => { const r = addCard(deck, c, db); if (r.reason) say(r.reason); else save(r.deck); };
  const report = validateDeck(deck, db);
  const rows = Object.entries(deck.cards).map(([cid, n]) => ({ cid, n, card: db.find(cid) })).sort((a, b) => (a.card?.cost ?? 0) - (b.card?.cost ?? 0) || a.cid.localeCompare(b.cid));
  const curve = Array.from({ length: 8 }, (_, i) => rows.reduce((s, r) => s + (r.card && Math.min(7, r.card.cost) === i ? r.n : 0), 0)), top = Math.max(1, ...curve);
  const f = focus ? db.find(focus) : undefined;
  return (
    <Screen wide title="編輯牌組" back="decks" actions={<><button type="button" className="quiet" onClick={() => setSetup(!setup)}>{setup ? '回到選牌' : '盟國和總部'}</button><button type="button" onClick={() => { save(autoFill(deck, db)); }} disabled={report.total >= DECK_CARDS}>自動補滿</button></>}>
      <div className="editor">
        <section className="pool">
          {setup ? <>
            <fieldset className="choice"><legend>盟國</legend><div className="row"><button type="button" aria-pressed={deck.ally === null} onClick={() => save(setAlly(deck, null, db))}>不選</button>{nations.alliesOf(deck.main).map((n) => <button type="button" key={n.id} aria-pressed={deck.ally === n.id} onClick={() => save(setAlly(deck, n.id, db))}>{n.name}</button>)}</div></fieldset>
            <p className="muted">換盟國時，原本盟國的卡會從牌組拿掉。</p>
            <HqChoice main={deck.main} value={deck.hq} onChange={(hq) => save({ ...deck, hq })} />
          </> : <>
            <CardFilters q={q} onChange={setQ} nationIds={ids} />
            <div className="card-grid">{cards.map((c) => {
              const n = deck.cards[c.id] ?? 0, full = n >= copyLimit(c) || cardFits(deck, c) !== null;
              return <button type="button" key={c.id} className={`pool-card${full ? ' full' : ''}`} aria-label={`加入${c.name}，目前 ${n} 張`} onMouseEnter={() => setFocus(c.id)} onFocus={() => setFocus(c.id)} onClick={() => add(c.id)}><CardView card={c} db={db} size="md" /><span className="count">{n}/{copyLimit(c)}</span></button>;
            })}</div>
            {cards.length === 0 && <p className="empty">沒有符合的卡，換個條件試試。</p>}
          </>}
        </section>
        <aside className="deck-side">
          <input className="deck-name" aria-label="牌組名稱" maxLength={24} value={deck.name} onChange={(e) => save({ ...deck, name: e.target.value })} />
          <p className={report.ok ? 'ok' : 'warn'}>{report.ok ? '可以出戰' : report.errors[0]}<b>{report.total}/{DECK_CARDS}</b></p>
          <div className="curve" aria-label="費用分布">{curve.map((n, i) => <span key={i}><i style={{ height: `${(n / top) * 100}%` }} /><b>{n || ''}</b><small>{i === 7 ? '7+' : i}</small></span>)}</div>
          <ul className="deck-rows">{rows.map(({ cid, n, card }) => <li key={cid}><button type="button" className="nation-edge" style={nationStyle(card?.nation ?? '')} aria-label={`拿掉一張${card?.name ?? cid}`} onMouseEnter={() => setFocus(cid)} onClick={() => save(removeCard(deck, cid))}><b>{card?.cost ?? '？'}</b><span>{card?.name ?? cid}</span><i>×{n}</i></button></li>)}</ul>
          {f && <div className="focus"><CardDetail card={f} db={db} /></div>}
        </aside>
      </div>
    </Screen>
  );
}
