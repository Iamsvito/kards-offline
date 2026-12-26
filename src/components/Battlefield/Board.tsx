import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CardDatabase } from '../../cards/CardDatabase';
import { attackBlock, attackTargets } from '../../engine/CombatResolver';
import type { LineName } from '../../cards/Card';
import type { GameEvent } from '../../engine/EventBus';
import { hqOwner, locate, other, publicKredit, type GameAction, type GameState, type PlayerId, type Unit } from '../../engine/GameState';
import { moveBlock } from '../../engine/MovementResolver';
import { balancedSlot } from '../../engine/placement';
import { getHq, getTerrain, RULES } from '../../engine/rules';
import { legalActions } from '../../engine/ActionValidator';
import { useLibrary } from '../../app/libraryStore';
import { boardVars } from '../../media/style';
import { CardView } from '../Card/CardView';
import { UnitCounter } from '../Card/UnitCounter';
import { Frontline } from '../Frontline/Frontline';
import { Hand } from '../Hand/Hand';
import { HqView } from '../HQ/HqView';
import { SupportLine } from '../SupportLine/SupportLine';
import { BattleInfo, InfoSheet, type InfoKey } from './BattleInfo';
import { highlightsFor, intentFor, placingLine, selUid, type Selection } from './controls';
import { EffectsLayer, type Batch } from './EffectsLayer';
import { eventText } from './eventText';
import { usePointer } from './usePointer';
import { slotAt, useSlide } from './useSlide';

export interface BoardProps {
  state: GameState;
  db: CardDatabase;
  viewer: PlayerId;
  names: [string, string];
  events: GameEvent[];
  batch: Batch | null;
  interactive: boolean;
  /** 牌組測試和重播：雙方的牌都看得到 */
  reveal: boolean;
  confirmEnd: boolean;
  quiet: boolean;
  showHistory: boolean;
  act(a: GameAction): boolean;
  say(text: string): void;
  menu: React.ReactNode;
}
/** 戰場底圖的等高線：兩座山丘和一條河谷 */
const hill = (x: number, y: number, r: number): string => `M${x - r} ${y}C${x - r} ${y - r * 0.7} ${x + r * 0.5} ${y - r * 0.9} ${x + r * 1.1} ${y - r * 0.1}S${x - r * 0.7} ${y + r * 0.85} ${x - r} ${y}Z`;
const CONTOURS = [...[40, 75, 115, 165, 225, 300].map((r) => hill(230, 150, r)), ...[50, 90, 140, 200, 270].map((r) => hill(770, 360, r))];
const plural = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

export function Board(p: BoardProps) {
  const { state: s, db, viewer: me, interactive } = p, foe = other(me);
  const root = useRef<HTMLDivElement>(null), board = useLibrary((x) => x.theme.board);
  const [sel, setSel] = useState<Selection>(null);
  // inspect 顯示在側欄；sheet 是放大的視窗，手機沒有側欄所以都用它
  const [inspect, setInspect] = useState<InfoKey | null>(null);
  const [sheet, setSheet] = useState<InfoKey | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const [asking, setAsking] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const v = useMemo(() => ({ s, db }), [s, db]);
  const myTurn = interactive && s.phase === 'main' && s.active === me;
  const hl = highlightsFor(v, me, myTurn ? sel : null);

  useEffect(() => { setAsking(false); }, [s]);
  useEffect(() => { setSel(null); setInspect(null); setSheet(null); }, [me]);

  // 選好位置、還在等玩家選目標時，空位會先留著
  const [kept, setKept] = useState<{ s: GameState; sel: Selection; slot: number } | null>(null);
  const spot = kept && kept.s === s && kept.sel === sel ? kept.slot : null;
  const destOf = (source: Selection): LineName | null => (myTurn ? placingLine(v, me, source) : null);
  // 讓位時牌會移動，所以用「還沒讓位」時的中心點判斷，空位才不會來回跳
  const centers = (line: LineName): number[] => {
    const el = root.current?.querySelector<HTMLElement>(line === 'front' ? '.line.front' : '.line.support.mine');
    if (!el) return [];
    const box = el.getBoundingClientRect(), items = [...el.querySelectorAll<HTMLElement>(':scope > .unit, :scope > .hq')];
    const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 0, widths = items.map((i) => i.offsetWidth);
    let x = box.left + (box.width - widths.reduce((a, w) => a + w, 0) - gap * Math.max(0, items.length - 1)) / 2;
    return widths.map((w) => { const c = x + w / 2; x += w + gap; return c; });
  };
  const slotFor = (source: Selection, x: number | null): number | undefined => {
    const line = destOf(source);
    if (!line) return undefined;
    return x === null ? balancedSlot(s, me, line) : slotAt(centers(line), x);
  };
  const tryAct = (source: Selection, ref: string, slot?: number): boolean => {
    let r = intentFor(v, me, source, ref);
    if (r && typeof r === 'object' && slot !== undefined && (r.type === 'PLAY_CARD' || r.type === 'MOVE')) r = { ...r, at: slot };
    if (r === null) return false;
    if (typeof r === 'string') { p.say(r); return true; }
    if (p.act(r)) { setSel(null); setInspect(null); }
    return true;
  };
  const show = (ref: string): void => {
    setInspect(ref.startsWith('hand:') ? ref : `ref:${ref}`);
  };
  /** 沒有側欄可以看時（手機，或關掉戰報），直接放大 */
  const hasSide = (): boolean => { const el = root.current?.querySelector('aside'); return !!el && getComputedStyle(el).position !== 'fixed' && el.clientWidth > 60; };
  const look = (ref: string): void => { if (hasSide()) show(ref); else setSheet(ref.startsWith('hand:') ? ref : `ref:${ref}`); };
  const awaitTarget = (source: Selection, x: number | null): void => { const slot = slotFor(source, x); setSel(source); setKept(slot === undefined ? null : { s, sel: source, slot }); p.say('請選一個亮起的目標'); };
  // 碰到線上自己的牌或總部，等於碰到那條線
  const lineUnder = (ref: string): string => {
    if (ref === `hq${me}`) return 'line:support';
    const at = locate(s, ref);
    return at?.owner === me ? `line:${at.line}` : ref;
  };
  const { drag, over } = usePointer(root, {
    tap(raw, x) {
      // 選了單位卡之後點線上的牌，是要放在它旁邊，不是改選它
      const ref = raw && sel?.startsWith('hand:') && !hl.refs.has(raw) && lineUnder(raw) === `line:${destOf(sel)}` ? lineUnder(raw) : raw;
      if (!ref) { setSel(null); setInspect(null); return; }
      if (ref.startsWith('hand:')) { setSel(sel === ref ? null : ref); if (sel === ref) setInspect(null); else if (myTurn) show(ref); else look(ref); return; }
      if (myTurn && sel && ref !== selUid(sel)) {
        const own = locate(s, ref)?.owner === me && !hl.refs.has(ref);
        if (sel.startsWith('hand:') && hl.refs.size > 0 && !hl.refs.has(ref) && destOf(sel) && ref.startsWith('line:')) { awaitTarget(sel, x); return; }
        if (!own && tryAct(sel, ref, spot ?? slotFor(sel, hl.refs.has(ref) ? null : x))) return;
      }
      const u = locate(s, ref);
      if (u || hqOwner(ref) !== null) {
        // 自己的單位點了是要指揮它，詳情放在提示列的按鈕；其他的點了就直接看
        const command = myTurn && u?.owner === me;
        if (command) show(ref); else look(ref);
        setSel(command && sel !== `unit:${ref}` ? `unit:${ref}` : null);
      } else { setSel(null); setInspect(null); }
    },
    hold(ref) { setSel(null); setSheet(ref.startsWith('hand:') ? ref : `ref:${ref}`); },
    dragStart(source) { setSel(source); setInspect(null); },
    drop(source, raw, x) {
      if (!myTurn) { if (interactive) p.say('還沒輪到你'); setSel(null); return; }
      if (!raw || raw === source || raw === selUid(source)) { setSel(null); return; }
      const legal = highlightsFor(v, me, source).refs, ref = legal.has(raw) ? raw : lineUnder(raw);
      // 拖到線上但牌需要目標：保留選取，讓玩家接著點目標
      const needsTarget = source.startsWith('hand:') && highlightsFor(v, me, source).refs.size > 0;
      if (needsTarget && ref.startsWith('line:')) { awaitTarget(source, x); return; }
      tryAct(source, ref, slotFor(source, legal.has(ref) ? null : x));
      if (!needsTarget) setSel(null);
    },
  });
  const unit = (u: Unit) => {
    const mine = u.owner === me;
    const ready = myTurn && mine && ((!attackBlock(v, u) && attackTargets(v, u).length > 0) || !moveBlock(v, u));
    return <UnitCounter key={u.uid} unit={u} state={s} db={db} mine={mine} ready={ready} selected={sel === `unit:${u.uid}`} legal={hl.refs.has(u.uid)} cover={hl.covered.get(u.uid)} />;
  };
  // 拖到戰場上時，在會落下的位置留一個空位
  const dest = destOf(sel);
  const hover = drag && dest && over !== null && !hl.refs.has(over) && over !== selUid(drag.source) && !over.startsWith('hand:')
    && (drag.source.startsWith('hand:') || lineUnder(over) === `line:${dest}`);
  const gapAt = hover ? slotAt(centers(dest), drag.x) : spot;
  const withGap = (items: React.ReactNode[], line: LineName): React.ReactNode[] =>
    (dest === line && gapAt !== null ? [...items.slice(0, gapAt), <span key="gap" className="gap" />, ...items.slice(gapAt)] : items);
  const supportRow = (id: PlayerId): React.ReactNode[] => {
    const pl = s.players[id], row: React.ReactNode[] = pl.support.map(unit);
    row.splice(pl.hqIndex, 0, <HqView key="hq" player={pl} id={id} mine={id === me} legal={hl.refs.has(`hq${id}`)} cover={hl.covered.get(`hq${id}`)} />);
    return row;
  };
  useSlide(root, p.quiet);
  const left = myTurn ? legalActions(v, me).length - 1 : 0;
  const endTurn = (): void => { if (p.confirmEnd && left > 0 && !asking) { setAsking(true); return; } setSel(null); p.act({ type: 'END_TURN', player: me }); };
  const mine = s.players[me], their = s.players[foe];
  const owner = s.front.owner === null ? 'none' : s.front.owner === me ? 'mine' : 'foe';
  const handSel = sel?.startsWith('hand:') ? mine.hand.find((c) => `hand:${c.uid}` === sel) : undefined;
  const terrain = getTerrain(s.terrain);
  // events 陣列會原地增加，所以用長度判斷有沒有新事件
  const count = p.events.length;
  const log = useMemo(() => p.events.slice(0, count).map((e) => ({ e, text: eventText(e, db, me, p.reveal) })).filter((x) => x.text), [p.events, count, db, me, p.reveal]);
  const logEnd = useRef<HTMLDivElement>(null);
  useEffect(() => { logEnd.current?.scrollTo({ top: logEnd.current.scrollHeight }); }, [log, drawer]);

  return (
    <div className={`battle terrain-${s.terrain}${sel && myTurn ? ' picking' : ''}${p.showHistory ? '' : ' no-log'}${board ? ' own-board' : ''}`} style={boardVars(board)} ref={root}>
      <header className="foe-bar">
        <div className="who"><b>{p.names[foe]}</b><span>{getHq(their.hqId).name}</span></div>
        <div className="backs" aria-label={`敵方手牌 ${their.hand.length} 張`}>
          {p.reveal ? their.hand.map((c) => <span key={c.uid} className={`mini${c.paid === undefined ? '' : ' armed'}`}>{db.get(c.cardId).name}{c.paid !== undefined && '（已啟動）'}</span>) : plural(their.hand.length).map((i) => <i key={i} />)}
        </div>
        <Piles state={s} id={foe} />
        <Supply now={p.reveal ? their.kredit : publicKredit(their)} max={their.maxKredit} />
      </header>

      <main className="field">
        {board?.image && <img className="board-image" src={board.image} alt="" draggable={false} />}
        <svg className="contours" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">{CONTOURS.map((d) => <path key={d} d={d} />)}</svg>
        <SupportLine mine={false} droppable={false} count={their.support.length}>{supportRow(foe)}</SupportLine>
        <Frontline owner={owner} droppable={hl.front} count={s.front.units.length}>{withGap(s.front.units.map(unit), 'front')}</Frontline>
        <SupportLine mine droppable={hl.support} count={mine.support.length}>{withGap(supportRow(me), 'support')}</SupportLine>
        <EffectsLayer root={root} batch={p.batch} viewer={me} db={db} quiet={p.quiet} />
      </main>

      <aside className={`side${drawer ? ' open' : ''}`}>
        <p className="terrain" title={terrain.text}><b>{terrain.name}</b>{terrain.text}</p>
        {inspect && !drag
          ? <><BattleInfo info={inspect} s={s} db={db} viewer={me} /><button type="button" className="quiet" onClick={() => setInspect(null)}>看戰報</button></>
          : <div className="log" ref={logEnd} role="log" aria-label="戰報">{log.map(({ e, text }, i) => <p key={i} className={`${e.type === 'TURN_START' ? 'turn' : ''} ${e.player === me ? 'mine' : 'foe'}`}>{linked(text ?? '', e, db, setSheet)}</p>)}</div>}
      </aside>

      <footer className="my-bar">
        <div className="my-info">
          <Supply now={mine.kredit} max={mine.maxKredit} big />
          <Piles state={s} id={me} />
        </div>
        <Hand state={s} db={db} player={me} selected={handSel?.uid ?? null} interactive={myTurn} />
        <div className="controls">
          {interactive && <button type="button" className={`end${asking ? ' asking' : ''}${myTurn && left === 0 ? ' done' : ''}`} disabled={!myTurn} onClick={endTurn}>{!myTurn ? '對手回合' : asking ? '還有行動，確定結束？' : '結束回合'}</button>}
          <div className="row"><button type="button" className="quiet log-toggle" onClick={() => { setInspect(null); setDrawer(!drawer); }}>{drawer ? '收起' : '戰報'}</button>{p.menu}</div>
        </div>
      </footer>

      {sel !== null && !drag && myTurn && hl.hint && <p className="hint" role="status">{hl.hint}<button type="button" className="plain" onClick={() => setSheet(sel.startsWith('hand:') ? sel : `ref:${selUid(sel)}`)}>詳情</button>{handSel && hl.refs.size === 0 && (hl.support || hl.front) && <button type="button" onClick={() => tryAct(sel, 'line:support', slotFor(sel, null))}>{handSel.paid === undefined ? '打出' : '收回'}</button>}</p>}
      {sheet && <InfoSheet close={closeSheet}><BattleInfo info={sheet} s={s} db={db} viewer={me} /></InfoSheet>}
      {drag && <DragGhost drag={drag} card={handSel ? db.get(handSel.cardId) : null} db={db} valid={over !== null && (hl.refs.has(over) || gapAt !== null || (!dest && over.startsWith('line:') && hl.support))} />}
    </div>
  );
}
function DragGhost({ drag, card, db, valid }: { drag: { x: number; y: number; fromX: number; fromY: number }; card: Parameters<typeof CardView>[0]['card'] | null; db: CardDatabase; valid: boolean }) {
  if (card) return <div className={`ghost${valid ? ' valid' : ''}`} style={{ left: drag.x, top: drag.y }}><CardView card={card} db={db} size="sm" /></div>;
  return <svg className={`aim${valid ? ' valid' : ''}`}><line x1={drag.fromX} y1={drag.fromY} x2={drag.x} y2={drag.y} /><circle cx={drag.x} cy={drag.y} r="13" /></svg>;
}
function Supply({ now, max, big = false }: { now: number; max: number; big?: boolean }) {
  return (
    <div className={`supply${big ? ' big' : ''}`} aria-label={`補給 ${now}，上限 ${max}`}>
      <b>{now}</b><span>/{max} 補給</span>
      {big && <i className="pips">{plural(RULES.kreditMax).map((i) => <i key={i} className={i < now ? 'on' : i < max ? 'spent' : ''} />)}</i>}
    </div>
  );
}
const Piles = ({ state, id }: { state: GameState; id: PlayerId }) => <div className="piles"><span>牌庫 <b>{state.players[id].deck.length}</b></span><span>棄牌 <b>{state.players[id].discard.length}</b></span></div>;
/** 戰報裡提到的牌可以點開看。看不到的牌（對手抽到什麼）在文字裡本來就沒有名字，所以不會變成按鈕。 */
function linked(text: string, e: GameEvent, db: CardDatabase, open: (k: InfoKey) => void): React.ReactNode {
  const ids = [e.cardId, e.targetCardId].filter((x): x is string => !!x && db.has(x));
  return text.split(/(「[^」]*」)/).map((part, i) => {
    const id = ids.find((x) => part === `「${db.get(x).name}」`);
    return id ? <button type="button" key={i} className="link" onClick={() => open(`card:${id}`)}>{part}</button> : part;
  });
}
