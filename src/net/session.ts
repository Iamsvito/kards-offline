import type { CardDatabase } from '../cards/CardDatabase';
import type { GameEvent } from '../engine/EventBus';
import { GameEngine } from '../engine/GameEngine';
import type { GameAction, GameState, PlayerId } from '../engine/GameState';
import { CHAT_KEEP, cleanChat, RateLimit } from './chat';
import { checksum, parseMessage, PROTOCOL, type Entrant, type Link, type MatchSetup, type Message } from './protocol';
import { makeSetup, openMatch, whyBadEntrant, type OpenedMatch } from './setup';

/** 畫面要接的事件 */
export interface Hooks {
  /** 開新的一場，或重新同步後換成新的局面 */
  onMatch(engine: GameEngine, setup: MatchSetup, opened: OpenedMatch, me: PlayerId): void;
  onApplied(action: GameAction, events: GameEvent[], before: GameState): void;
  /** true 是接通，false 是斷線等待中 */
  onPeer(connected: boolean): void;
  onNotice(text: string): void;
  /** 對方想再打一場 */
  onAgain(): void;
  /** 對方傳來一則聊天；同一則可能來兩次，代號相同 */
  onChat(id: string, text: string): void;
  /** 對方收到了自己的這一則 */
  onHeard(id: string): void;
  /** 對方離開，或連線被拒，不會再回來 */
  onEnded(reason: string): void;
}
const PING = 4000, SILENT = 13000;
/** 大訊息（帶圖片和聲音的卡牌包）切成小段送，慢的網路才不會被誤判成斷線 */
const PART = 60_000, MAX_TEXT = 80_000_000;
/** 房主和客人共用的部分：收送訊息、心跳、目前的對局 */
abstract class Session {
  engine: GameEngine | null = null;
  setup: MatchSetup | null = null;
  protected link: Link | null = null;
  protected wantAgain = false;
  protected peerAgain = false;
  protected over = false;
  private heard = 0;
  /** 防止對方用大量訊息塞爆畫面 */
  private readonly chatIn = new RateLimit(CHAT_KEEP, 5000);
  private timer: ReturnType<typeof setInterval> | undefined;
  abstract readonly me: PlayerId;
  constructor(protected readonly core: CardDatabase, protected readonly data: string, protected readonly hooks: Hooks) {}
  protected abstract receive(m: Message, from: Link): void;

  protected use(link: Link): void {
    const old = this.link;
    this.link = link; this.heard = Date.now();
    if (old && old !== link) { old.onClose = () => undefined; old.close(); }
    this.listen(link);
    clearInterval(this.timer);
    this.timer = setInterval(() => { if (!this.link) return; if (Date.now() - this.heard > SILENT) this.lost(this.link); else this.send({ t: 'ping' }); }, PING);
  }
  protected listen(link: Link): void {
    let parts: string[] = [], size = 0;
    link.onText = (raw) => {
      if (link === this.link) this.heard = Date.now();
      let text = raw;
      if (raw[0] === '+' || raw[0] === '=') {
        size += raw.length;
        if (size > MAX_TEXT) { parts = []; size = 0; link.close(); return; }
        parts.push(raw.slice(1));
        if (raw[0] === '+') return;
        text = parts.join(''); parts = []; size = 0;
      }
      const m = parseMessage(text); if (!m || this.over) return; if (m.t === 'ping') return; this.receive(m, link);
    };
    link.onClose = () => { if (link === this.link) this.lost(link); };
  }
  private lost(link: Link): void { clearInterval(this.timer); this.link = null; link.onClose = () => undefined; link.close(); if (!this.over) this.hooks.onPeer(false); }
  protected send(m: Message, to: Link | null = this.link): void {
    if (!to) return;
    const text = JSON.stringify(m);
    try {
      if (text.length <= PART) to.send(text);
      else for (let i = 0; i < text.length; i += PART) to.send((i + PART < text.length ? '+' : '=') + text.slice(i, i + PART));
    } catch { /* 斷線會由 onClose 處理 */ }
  }
  /** 送出一則聊天。斷線時不送，接回來後由畫面那邊重送還沒收到的 */
  chat(id: string, text: string): void { this.send({ t: 'say', id, text }); }
  /** 雙方都一樣的訊息；處理掉就回傳 true */
  protected common(m: Message): boolean {
    if (m.t === 'say') { const text = cleanChat(m.text); if (text && this.chatIn.take()) { this.send({ t: 'heard', id: m.id }); this.hooks.onChat(m.id, text); } return true; }
    if (m.t === 'heard') { this.hooks.onHeard(m.id); return true; }
    return false;
  }
  protected begin(setup: MatchSetup, actions: readonly GameAction[]): void {
    const opened = openMatch(setup, this.core), engine = GameEngine.replay(setup.config, actions, opened.db);
    this.engine = engine; this.setup = setup; this.wantAgain = this.peerAgain = false;
    this.hooks.onMatch(engine, setup, opened, this.me);
  }
  protected apply(a: GameAction): string | null {
    const e = this.engine; if (!e) return '對局還沒開始';
    const before = e.state, r = e.dispatch(a);
    if (!r.ok) return r.reason ?? '不能這樣做';
    this.hooks.onApplied(a, r.events, before);
    return null;
  }
  get connected(): boolean { return this.link !== null; }
  abstract act(a: GameAction): string | null;
  /** 自己按下再打一場 */
  abstract again(): void;
  /** 主動離開，告訴對方不用等了 */
  leave(): void { if (this.over) return; this.send({ t: 'bye' }); this.over = true; clearInterval(this.timer); const l = this.link; this.link = null; if (l) { l.onClose = () => undefined; setTimeout(() => l.close(), 250); } }
  protected end(reason: string): void { this.over = true; clearInterval(this.timer); this.link?.close(); this.link = null; this.hooks.onEnded(reason); }
}

export class HostSession extends Session {
  readonly me = 0;
  private guest: Entrant | null = null;
  /** 這條線上處理過的最後一個行動編號；同一則訊息偶爾會送到兩次，不能重複執行 */
  private lastTry = 0;
  constructor(core: CardDatabase, data: string, hooks: Hooks, private readonly mine: Entrant, private readonly rnd: () => number = Math.random) { super(core, data, hooks); }
  /** 有人連進來。還沒確認身分前，不會影響正在打的對局 */
  attach(link: Link): void { this.listen(link); }
  /** 重新整理頁面後，用存下來的紀錄接著當房主 */
  restore(setup: MatchSetup, actions: readonly GameAction[], guest: Entrant | null): void { this.guest = guest; this.begin(setup, actions); this.hooks.onPeer(false); }
  get opponent(): Entrant | null { return this.guest; }
  private refuse(link: Link, reason: string): void { this.send({ t: 'refuse', reason }, link); setTimeout(() => link.close(), 500); }
  protected receive(m: Message, from: Link): void {
    if (m.t === 'join' || m.t === 'rejoin') {
      if (from === this.link) return;
      if (m.protocol !== PROTOCOL || m.data !== this.data) { this.refuse(from, '兩邊的遊戲版本不一樣，請都用同一版'); return; }
      if (m.t === 'rejoin') {
        if (!this.setup || !this.engine || m.id !== this.setup.id) { this.refuse(from, '這場對局已經不在了'); return; }
        this.use(from); this.lastTry = 0; this.send({ t: 'match', setup: this.setup, actions: [...this.engine.actions] }); this.hooks.onPeer(true); return;
      }
      // 開場訊息送到一半就斷線的人會再報到一次，讓他接著打
      if (this.guest && !this.link && this.setup && this.engine && JSON.stringify(m.me) === JSON.stringify(this.guest)) { this.use(from); this.lastTry = 0; this.send({ t: 'match', setup: this.setup, actions: [...this.engine.actions] }); this.hooks.onPeer(true); return; }
      if (this.guest) { this.refuse(from, '這個房間已經有人了'); return; }
      const why = whyBadEntrant(m.me, this.core);
      if (why) { this.refuse(from, why); return; }
      this.guest = m.me; this.use(from); this.lastTry = 0; this.start(); this.hooks.onPeer(true); return;
    }
    if (from !== this.link) return;
    if (this.common(m)) return;
    if (m.t === 'try') {
      if (m.k <= this.lastTry) return;
      this.lastTry = m.k;
      const why = m.action.player === 1 ? this.commit(m.action) : '不能操作對方的牌';
      if (why) this.send({ t: 'no', reason: why });
    } else if (m.t === 'resync' && this.setup && this.engine) this.send({ t: 'match', setup: this.setup, actions: [...this.engine.actions] });
    else if (m.t === 'again') { this.peerAgain = true; if (this.wantAgain) this.start(); else this.hooks.onAgain(); }
    else if (m.t === 'bye') this.end('對方離開了');
  }
  private start(): void {
    if (!this.guest) return;
    try { const setup = makeSetup(this.mine, this.guest, this.rnd); this.begin(setup, []); this.send({ t: 'match', setup, actions: [] }); } catch (e) { const why = e instanceof Error ? e.message : '對局開不起來'; this.send({ t: 'refuse', reason: why }); this.end(why); }
  }
  private commit(a: GameAction): string | null {
    const why = this.apply(a);
    if (!why && this.engine) this.send({ t: 'act', n: this.engine.actions.length - 1, action: a, sum: checksum(this.engine.state) });
    return why;
  }
  act(a: GameAction): string | null { return this.commit(a); }
  again(): void { this.wantAgain = true; if (this.peerAgain) this.start(); else this.send({ t: 'again' }); }
}

export class GuestSession extends Session {
  readonly me = 1;
  private waiting = false;
  private resyncs = 0;
  private tries = 0;
  constructor(core: CardDatabase, data: string, hooks: Hooks, private readonly mine: Entrant | null) { super(core, data, hooks); }
  /** 接上房主。已經開打過就回到原本那場 */
  attach(link: Link, matchId: string | null = this.setup?.id ?? null): void {
    this.use(link); this.waiting = false; this.tries = 0;
    if (matchId) this.send({ t: 'rejoin', protocol: PROTOCOL, data: this.data, id: matchId });
    else if (this.mine) this.send({ t: 'join', protocol: PROTOCOL, data: this.data, me: this.mine });
  }
  protected receive(m: Message): void {
    if (this.common(m)) return;
    if (m.t === 'match') {
      this.waiting = false;
      try { this.begin(m.setup, m.actions); this.hooks.onPeer(true); } catch (e) { this.leave(); this.hooks.onEnded(e instanceof Error ? e.message : '對局讀不出來'); }
    } else if (m.t === 'refuse') this.end(m.reason);
    else if (m.t === 'no') { this.waiting = false; this.hooks.onNotice(m.reason); }
    else if (m.t === 'act') {
      if (!this.engine) return;
      if (m.n < this.engine.actions.length) return;
      const mine = m.action.player === 1;
      if (m.n !== this.engine.actions.length || this.apply(m.action) !== null || checksum(this.engine.state) !== m.sum) { this.resync(); return; }
      if (mine) this.waiting = false;
      this.resyncs = 0;
    } else if (m.t === 'again') { this.peerAgain = true; this.hooks.onAgain(); }
    else if (m.t === 'bye') this.end('對方離開了');
  }
  /** 局面對不上就向房主要整份紀錄；連續幾次都對不上才放棄 */
  private resync(): void { if (++this.resyncs > 3) { this.leave(); this.hooks.onEnded('兩邊的局面一直對不上，請重新開房間'); return; } this.send({ t: 'resync' }); }
  /** 先在自己這邊檢查，合法才送給房主；畫面等房主確認後才更新 */
  act(a: GameAction): string | null {
    if (!this.engine) return '對局還沒開始';
    if (!this.link) return '連線中斷，等接上再繼續';
    if (this.waiting) return '';
    const test = new GameEngine(this.engine.config, this.engine.db); test.state = this.engine.state;
    const r = test.dispatch(a);
    if (!r.ok) return r.reason ?? '不能這樣做';
    this.waiting = true; this.send({ t: 'try', k: ++this.tries, action: a });
    return null;
  }
  again(): void { this.wantAgain = true; this.send({ t: 'again' }); }
}
