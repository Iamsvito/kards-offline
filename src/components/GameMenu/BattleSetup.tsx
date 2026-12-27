import { useState } from 'react';
import { DIFFICULTIES, DIFFICULTY_INFO, type Difficulty } from '../../ai/AIController';
import { useBattle } from '../../app/battleStore';
import { go } from '../../app/router';
import { allDecks, useApp } from '../../app/store';
import { validateDeck, type Deck } from '../../deck/DeckValidator';
import { DEFAULT_TERRAIN, TERRAINS } from '../../engine/rules';
import { nations } from '../../nations/NationRegistry';
import { MODE_NAMES, type Mode, type Seat } from '../../storage/SaveManager';
import { nationStyle } from '../Card/CardView';
import { OwnCards, UPLOAD_DECK, type OneBattle } from './OwnCards';
import { Choice, Screen } from './Screen';

const RANDOM = 'random';
const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)] as T;

export function DeckPicker({ label, value, onChange, decks, random }: { label: string; value: string; onChange(id: string): void; decks: Deck[]; random?: boolean }) {
  return (
    <fieldset className="choice"><legend>{label}</legend>
      <div className="deck-grid">
        {random && <button type="button" aria-pressed={value === RANDOM} onClick={() => onChange(RANDOM)}><b>隨機</b><span>開打才知道是哪一副</span></button>}
        {decks.map((d) => <button type="button" key={d.id} className="nation-edge" style={nationStyle(d.main)} aria-pressed={value === d.id} onClick={() => onChange(d.id)}><b>{d.name}</b><span>{nations.get(d.main).name}{d.ally ? `＋${nations.get(d.ally).name}` : ''}</span></button>)}
      </div>
    </fieldset>
  );
}

export function BattleSetup({ mode: raw }: { mode: string }) {
  const mode: Mode = raw === 'custom' || raw === 'decktest' ? raw : 'training';
  const { db: saved, userDecks, say } = useApp(), [own, setOwn] = useState<OneBattle | null>(null);
  const db = own?.db ?? saved, decks = [...(own ? [own.deck] : []), ...allDecks(userDecks)].filter((d) => validateDeck(d, db).ok);
  const [mine, setMine] = useState(decks[0]?.id ?? ''), [theirs, setTheirs] = useState(RANDOM);
  const [level, setLevel] = useState<Difficulty>('normal'), [terrain, setTerrain] = useState(DEFAULT_TERRAIN), [first, setFirst] = useState<'random' | '0' | '1'>('random');
  const [auto, setAuto] = useState<'human' | 'ai'>('human'), [seed, setSeed] = useState('');
  const start = (): void => {
    const a = decks.find((d) => d.id === mine), b = theirs === RANDOM ? pick(decks.filter((d) => d.id !== UPLOAD_DECK)) : decks.find((d) => d.id === theirs);
    if (!a || !b) { say('請先選牌組'); return; }
    if (seed && !/^\d{1,9}$/.test(seed)) { say('種子要是 1 到 9 位數字'); return; }
    const foe: Seat = mode === 'decktest' ? 'human' : level;
    const me: Seat = mode === 'custom' && auto === 'ai' ? level : 'human';
    useBattle.getState().start(
      { seed: seed ? Number(seed) : Math.floor(Math.random() * 1e9), terrain: terrain === RANDOM ? pick(TERRAINS).id : terrain, decks: [{ hq: a.hq, cards: a.cards }, { hq: b.hq, cards: b.cards }], ...(first === 'random' ? {} : { first: Number(first) as 0 | 1 }) },
      { mode, names: mode === 'decktest' ? [`甲　${a.name}`, `乙　${b.name}`] : [me === 'human' ? a.name : `${a.name}（電腦）`, b.name], seats: [me, foe], startedAt: Date.now() },
      own ? { db: own.db, items: own.items } : undefined,
    );
  };
  return (
    <Screen title={MODE_NAMES[mode]} actions={<button type="button" className="primary" onClick={start}>開始對戰</button>}>
      <OwnCards own={own} onChange={(o) => { setOwn(o); setMine(o ? o.deck.id : (allDecks(userDecks).find((d) => validateDeck(d, saved).ok)?.id ?? '')); if (!o && theirs === UPLOAD_DECK) setTheirs(RANDOM); }} />
      <DeckPicker label={mode === 'decktest' ? '甲方牌組' : '你的牌組'} value={mine} onChange={setMine} decks={decks} />
      <p className="muted">{decks.find((d) => d.id === mine)?.description} <button type="button" className="link" onClick={() => go('decks')}>編輯牌組</button></p>
      {mode !== 'decktest' && <><Choice<Difficulty> label="電腦難度" value={level} onChange={setLevel} options={DIFFICULTIES.map((d) => ({ id: d, name: DIFFICULTY_INFO[d].name }))} /><p className="muted">{DIFFICULTY_INFO[level].text}</p></>}
      {mode !== 'training' && <>
        <DeckPicker label={mode === 'decktest' ? '乙方牌組' : '對手牌組'} value={theirs} onChange={setTheirs} decks={decks} random />
        <Choice label="地形" value={terrain} onChange={setTerrain} options={[{ id: RANDOM, name: '隨機' }, ...TERRAINS.map((t) => ({ id: t.id, name: t.name, title: t.text }))]} />
        <p className="muted">{TERRAINS.find((t) => t.id === terrain)?.text ?? '每場隨機一種地形。'}</p>
        <Choice<'random' | '0' | '1'> label="先攻" value={first} onChange={setFirst} options={[{ id: 'random', name: '隨機' }, { id: '0', name: mode === 'decktest' ? '甲方' : '我方' }, { id: '1', name: mode === 'decktest' ? '乙方' : '對手' }]} />
        {mode === 'custom' && <Choice<'human' | 'ai'> label="我方由誰操作" value={auto} onChange={setAuto} options={[{ id: 'human', name: '自己' }, { id: 'ai', name: '電腦（觀戰）' }]} />}
        <label className="field-row">種子<input inputMode="numeric" placeholder="留空就隨機" value={seed} onChange={(e) => setSeed(e.target.value.trim())} /><span className="muted">同樣的種子和牌組，會洗出同樣的牌。</span></label>
      </>}
    </Screen>
  );
}
