import { create } from 'zustand';
import type { Deck } from '../deck/DeckValidator';
import type { GameAction, PlayerId } from '../engine/GameState';
import type { LibraryItem } from '../media/types';
import { addLine, cleanChat, markGot, RateLimit, type ChatLine } from '../net/chat';
import { joinRoom, NET_TEXT, NetFailure, openRoom, type Joined, type Room } from '../net/peer';
import { newRoomCode, type Entrant, type MatchSetup } from '../net/protocol';
import { GuestSession, HostSession, type Hooks } from '../net/session';
import { makeEntrant, openMatch, whyBadEntrant } from '../net/setup';
import { dataHash, type MatchMeta } from '../storage/SaveManager';
import { useBattle } from './battleStore';
import { reachable, useLibrary } from './libraryStore';
import { go } from './router';
import { coreDb, getSaves, useApp } from './store';

type Phase = 'idle' | 'opening' | 'waiting' | 'joining' | 'playing' | 'ended';
/** 存在瀏覽器裡的連線對局：重新整理後可以回到同一間房 */
export interface OnlineRecord { id: 'online'; role: 'host' | 'guest'; room: string; setup: MatchSetup; actions: GameAction[]; mine: Entrant; guest: Entrant | null; savedAt: number; chat?: ChatLine[]; muted?: boolean }
interface OnlineState {
  phase: Phase;
  room: string;
  /** 對方現在連得上嗎 */
  peer: boolean;
  problem: string | null;
  mineAgain: boolean;
  peerAgain: boolean;
  chat: ChatLine[];
  /** 還沒看過的對方訊息有幾則 */
  unread: number;
  chatOpen: boolean;
  /** 不看對方的訊息。只在這間房有效，對方不會知道 */
  muted: boolean;
  host(name: string, deck: Deck): void;
  join(code: string, name: string, deck: Deck): void;
  resume(r: OnlineRecord): void;
  act(a: GameAction): boolean;
  again(): void;
  /** 送出聊天；成功回傳 true，輸入框才清空 */
  sendChat(text: string): boolean;
  openChat(open: boolean): void;
  mute(muted: boolean): void;
  /** 不打了：告訴對方，並清掉存檔 */
  leave(): void;
  /** 先離開畫面，存檔留著，之後可以回來 */
  pause(): void;
}
let session: HostSession | GuestSession | null = null, room: Room | null = null, joined: Joined | null = null, retry: ReturnType<typeof setTimeout> | undefined, mine: Entrant | null = null, epoch = 0;
const chatOut = new RateLimit(8, 5000);
const NO_CHAT = { chat: [] as ChatLine[], unread: 0, chatOpen: false, muted: false };
const say = (t: string): void => useApp.getState().say(t);
const text = (e: unknown): string => (e instanceof NetFailure ? NET_TEXT[e.kind] : e instanceof Error ? e.message : '連線失敗');
const closeAll = (): void => { epoch++; clearTimeout(retry); room?.close(); room = null; joined?.destroy(); joined = null; session = null; };
export const loadOnline = async (): Promise<OnlineRecord | null> => {
  const r = await getSaves().store.get<OnlineRecord>('matches', 'online');
  // 房主離線一天以上的房間，對方多半不在了
  return r && r.setup && Array.isArray(r.actions) && Date.now() - r.savedAt < 24 * 3600_000 ? r : null;
};
const forget = (): void => { void getSaves().store.remove('matches', 'online').catch(() => undefined); };

export const useOnline = create<OnlineState>((set, get) => {
  const save = (): void => {
    const s = session;
    if (!s?.setup || !s.engine || !mine) return;
    if (s.engine.state.phase === 'ended') { forget(); return; }
    const r: OnlineRecord = { id: 'online', role: s.me === 0 ? 'host' : 'guest', room: get().room, setup: s.setup, actions: [...s.engine.actions], mine, guest: s instanceof HostSession ? s.opponent : null, savedAt: Date.now(), chat: get().chat, muted: get().muted };
    void getSaves().store.put('matches', r).catch(() => undefined);
  };
  const enter = (setup: MatchSetup, me: PlayerId, items: LibraryItem[]): void => {
    if (!session?.engine) return;
    const meta: MatchMeta = { mode: 'online', names: setup.names, seats: me === 0 ? ['human', 'remote'] : ['remote', 'human'], startedAt: setup.startedAt };
    useLibrary.getState().borrow(items);
    useBattle.getState().openOnline(session.engine, meta);
    set({ phase: 'playing', mineAgain: false, peerAgain: false, problem: null });
  };
  const hooks = (n: number): Hooks => {
    const on = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A): void => { if (n === epoch) fn(...a); };
    return {
      onMatch: on((_e, setup, opened, me) => { enter(setup, me, opened.items); save(); }),
      onApplied: on((a, events, before) => { useBattle.getState().applied(a, events, before); save(); }),
      onChat: on((id, t) => {
        const { chat, chatOpen, muted, unread } = get(), next = addLine(chat, { id, mine: false, text: t, at: Date.now(), got: true });
        if (next === chat) return;
        set({ chat: next, unread: chatOpen || muted ? unread : unread + 1 }); save();
      }),
      onHeard: on((id) => { set({ chat: markGot(get().chat, id) }); save(); }),
      onPeer: on((peer) => { set({ peer }); if (peer) for (const l of get().chat) if (l.mine && !l.got) session?.chat(l.id, l.text); if (!peer && session?.me === 1) reach(n, 500); }),
      onNotice: on(say), onAgain: on(() => set({ peerAgain: true })),
      onEnded: on((reason) => { const was = get().phase; if (was !== 'playing') closeAll(); clearTimeout(retry); set({ phase: was === 'playing' ? 'ended' : 'idle', problem: reason, peer: false }); if (was === 'playing') forget(); }),
    };
  };
  /** 客人斷線後一直試著接回同一間房 */
  const reach = (n: number, wait: number): void => {
    clearTimeout(retry);
    retry = setTimeout(() => {
      if (n !== epoch) return;
      joined?.destroy(); joined = null;
      joinRoom(get().room, useApp.getState().settings.netServer, 10000).then((j) => { if (n !== epoch || !(session instanceof GuestSession)) { j.destroy(); return; } joined = j; session.attach(j.link, session.setup?.id ?? resumeId); }).catch(() => { if (n === epoch) reach(n, 3000); });
    }, wait);
  };
  let resumeId: string | null = null;
  const startHost = (code: string, h: HostSession, restoring: boolean, tries = 0): void => {
    const n = epoch;
    room = openRoom(code, useApp.getState().settings.netServer, {
      ready() { if (n === epoch) set({ room: code, ...(restoring ? {} : { phase: 'waiting' as const }) }); },
      join(l) { if (n === epoch) h.attach(l); else l.close(); },
      error(e) {
        if (n !== epoch) return;
        room?.close();
        // 重新整理後，配對伺服器可能還留著舊的房號，等它放掉
        if (restoring || (e === 'taken' && tries < 5)) { retry = setTimeout(() => { if (n === epoch) startHost(restoring ? code : newRoomCode(), h, restoring, tries + 1); }, restoring ? 3000 : 200); return; }
        closeAll(); set({ phase: 'idle', problem: NET_TEXT[e] });
      },
    });
  };
  const prepare = (name: string, deck: Deck): boolean => {
    closeAll();
    const { db } = useApp.getState(), me = makeEntrant(name, deck, db, coreDb, reachable()), why = whyBadEntrant(me, coreDb);
    if (why) { set({ phase: 'idle', problem: why }); return false; }
    mine = me; return true;
  };
  return {
    phase: 'idle', room: '', peer: false, problem: null, mineAgain: false, peerAgain: false, ...NO_CHAT,
    host(name, deck) {
      if (!prepare(name, deck) || !mine) return;
      const h = new HostSession(coreDb, dataHash(coreDb), hooks(epoch), mine); session = h;
      set({ phase: 'opening', problem: null, room: '', ...NO_CHAT }); startHost(newRoomCode(), h, false);
    },
    join(code, name, deck) {
      if (!prepare(name, deck) || !mine) return;
      const n = epoch, g = new GuestSession(coreDb, dataHash(coreDb), hooks(n), mine); session = g; resumeId = null;
      set({ phase: 'joining', problem: null, room: code, ...NO_CHAT });
      joinRoom(code, useApp.getState().settings.netServer).then((j) => { if (n !== epoch) { j.destroy(); return; } joined = j; g.attach(j.link); }).catch((e: unknown) => { if (n !== epoch) return; closeAll(); set({ phase: 'idle', problem: text(e) }); });
    },
    resume(r) {
      closeAll(); mine = r.mine; const n = epoch;
      set({ room: r.room, problem: null, peer: false, ...NO_CHAT, chat: r.chat ?? [], muted: r.muted ?? false });
      try {
        if (r.role === 'host') { const h = new HostSession(coreDb, dataHash(coreDb), hooks(n), r.mine); session = h; h.restore(r.setup, r.actions, r.guest); startHost(r.room, h, true); }
        else { openMatch(r.setup, coreDb); resumeId = r.setup.id; session = new GuestSession(coreDb, dataHash(coreDb), hooks(n), r.mine); set({ phase: 'joining' }); go('online'); reach(n, 0); }
      } catch (e) { closeAll(); forget(); set({ phase: 'idle', problem: text(e) }); }
    },
    act(a) { const why = session?.act(a); if (why) say(why); return why === null; },
    again() { set({ mineAgain: true }); session?.again(); },
    sendChat(raw) {
      const t = cleanChat(raw);
      if (!t || !session || get().phase !== 'playing') return false;
      if (!chatOut.take()) { say('傳太快了，等一下再傳'); return false; }
      const line: ChatLine = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, mine: true, text: t, at: Date.now(), got: false };
      set({ chat: addLine(get().chat, line) }); session.chat(line.id, t); save();
      return true;
    },
    openChat(chatOpen) { set({ chatOpen, ...(chatOpen ? { unread: 0 } : {}) }); },
    mute(muted) { set({ muted, unread: 0 }); save(); },
    leave() { session?.leave(); const old = { room, joined }; room = null; joined = null; setTimeout(() => { old.room?.close(); old.joined?.destroy(); }, 600); closeAll(); forget(); useLibrary.getState().borrow([]); set({ phase: 'idle', peer: false, problem: null, room: '', ...NO_CHAT }); },
    pause() { closeAll(); useLibrary.getState().borrow([]); set({ phase: 'idle', peer: false, problem: null, ...NO_CHAT }); },
  };
});
