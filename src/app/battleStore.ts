import { create } from 'zustand';
import { AIController } from '../ai/AIController';
import type { CardDatabase } from '../cards/CardDatabase';
import type { GameEvent } from '../engine/EventBus';
import { GameEngine, type MatchConfig } from '../engine/GameEngine';
import type { GameAction, GameState, PlayerId } from '../engine/GameState';
import type { MatchMeta, Restored } from '../storage/SaveManager';
import type { LibraryItem } from '../media/types';
import { useLibrary } from './libraryStore';
import { useOnline } from './onlineStore';
import { go } from './router';
import { getSaves, useApp } from './store';

interface BattleState {
  engine: GameEngine | null;
  meta: MatchMeta | null;
  /** 引擎目前的局面；每次行動後換成新物件，React 才會重畫 */
  state: GameState | null;
  /** 最近一次行動的事件，給動畫用 */
  last: { id: number; action: GameAction; events: GameEvent[]; before: GameState } | null;
  /** own：只有這場用得到的卡和作品，不會寫進資料庫 */
  start(config: MatchConfig, meta: MatchMeta, own?: { db: CardDatabase; items: LibraryItem[] }): void;
  resume(r: Restored, meta: MatchMeta): void;
  /** 送出行動；不合法就回傳原因並提示 */
  act(a: GameAction): boolean;
  leave(): void;
  /** 連線對戰：引擎由連線那邊持有，這裡只負責顯示 */
  openOnline(engine: GameEngine, meta: MatchMeta): void;
  applied(a: GameAction, events: GameEvent[], before: GameState): void;
}
const DELAY = { slow: 1700, normal: 1000, fast: 350 };
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

export const useBattle = create<BattleState>((set, get) => {
  /** 輪到電腦就排一個行動；每次只走一步，玩家看得清楚 */
  const schedule = (): void => {
    clearTimeout(timer);
    const { engine, meta } = get();
    if (!engine || !meta || engine.state.phase === 'ended') return;
    const s = engine.state;
    const seat = s.phase === 'mulligan' ? ([0, 1] as const).find((p) => !s.players[p].mulliganed && meta.seats[p] !== 'human') : s.active;
    if (seat === undefined) return;
    const level = meta.seats[seat];
    if (level === 'human' || level === 'remote') return;
    timer = setTimeout(() => {
      if (get().engine !== engine) return;
      get().act(new AIController(seat, level, engine.db, engine.config.seed + seat * 11 + 1).next(engine.state));
    }, s.phase === 'mulligan' ? 50 : DELAY[useApp.getState().settings.aiSpeed]);
  };
  const open = (engine: GameEngine, meta: MatchMeta): void => { set({ engine, meta, state: engine.state, last: null }); go('battle'); schedule(); };
  return {
    engine: null, meta: null, state: null, last: null,
    start(config, meta, own) { useOnline.getState().pause(); useLibrary.getState().borrow(own?.items ?? []); open(new GameEngine(config, own?.db ?? useApp.getState().db), meta); },
    resume(r, meta) { useOnline.getState().pause(); open(r.engine, meta); },
    act(a) {
      const { engine, meta } = get();
      if (!engine || !meta) return false;
      if (meta.mode === 'online') return useOnline.getState().act(a);
      const before = engine.state, r = engine.dispatch(a);
      if (!r.ok) { useApp.getState().say(r.reason ?? '不能這樣做'); return false; }
      set({ state: engine.state, last: { id: ++seq, action: a, events: r.events, before } });
      const saves = getSaves();
      if (engine.state.phase === 'ended') void saves.saveReplay(engine, meta).then(() => saves.clearCurrent()).catch(() => useApp.getState().say('對局紀錄沒有存成功'));
      else void saves.saveCurrent(engine, meta).catch(() => undefined);
      schedule();
      return true;
    },
    openOnline(engine, meta) { clearTimeout(timer); open(engine, meta); },
    applied(a, events, before) {
      const { engine, meta } = get();
      if (!engine || meta?.mode !== 'online') return;
      set({ state: engine.state, last: { id: ++seq, action: a, events, before } });
      if (engine.state.phase === 'ended') void getSaves().saveReplay(engine, meta).catch(() => useApp.getState().say('對局紀錄沒有存成功'));
    },
    leave() { clearTimeout(timer); set({ engine: null, meta: null, state: null, last: null }); },
  };
});
/** 這場對局畫面下方是誰。牌組測試由一個人操作兩邊，跟著回合切換。 */
export function viewerOf(meta: MatchMeta, s: GameState): PlayerId {
  if (meta.mode === 'decktest') return s.phase === 'mulligan' ? (s.players[0].mulliganed ? 1 : 0) : s.active;
  return meta.seats[1] === 'human' && meta.seats[0] !== 'human' ? 1 : 0;
}
