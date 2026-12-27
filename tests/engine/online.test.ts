import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardDef } from '../../src/cards/Card';
import { autoFill, emptyDeck, PRESET_DECKS } from '../../src/deck/DeckBuilder';
import type { GameAction } from '../../src/engine/GameState';
import { BUILTIN_FX } from '../../src/media/builtin';
import type { LibraryItem } from '../../src/media/types';
import { addLine, CHAT_KEEP, CHAT_MAX, cleanChat, markGot, RateLimit, type ChatLine } from '../../src/net/chat';
import { checksum, isAction, isRoomCode, newRoomCode, parseMessage, type Entrant, type Link } from '../../src/net/protocol';
import { GuestSession, HostSession, type Hooks } from '../../src/net/session';
import { customCardsOf } from '../../src/cards/links';
import { SaveManager } from '../../src/storage/SaveManager';
import { makeEntrant, mergeEntrants, whyBadEntrant } from '../../src/net/setup';
import { core, lcg, mk } from '../helpers';

/** 記憶體裡的一條線：訊息照順序、非同步送到 */
function pipe(): [Link, Link] {
  const make = (): Link & { peer?: Link; open: boolean } => ({ open: true, onText: () => undefined, onClose: () => undefined, send(t) { const p = this.peer; if (this.open && p) queueMicrotask(() => p.onText(t)); }, close() { if (!this.open) return; this.open = false; const p = this.peer as (Link & { open: boolean }) | undefined; if (p?.open) queueMicrotask(() => { p.open = false; p.onClose(); }); } });
  const a = make(), b = make(); a.peer = b; b.peer = a; return [a, b];
}
const flush = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const hooks = (): Hooks & { log: string[] } => { const log: string[] = []; return { log, onMatch: () => { log.push('match'); }, onApplied: (a) => { log.push(a.type); }, onPeer: (c) => { log.push(c ? 'up' : 'down'); }, onNotice: (t) => { log.push(`note:${t}`); }, onAgain: () => { log.push('again'); }, onChat: (id, t) => { log.push(`chat:${id}:${t}`); }, onHeard: (id) => { log.push(`heard:${id}`); }, onEnded: (r) => { log.push(`end:${r}`); } }; };
const entrant = (name: string, i: number): Entrant => makeEntrant(name, PRESET_DECKS[i]!, core, core, []);
async function connect(a = entrant('甲', 0), b = entrant('乙', 1)) {
  const hh = hooks(), gh = hooks(), host = new HostSession(core, 'v', hh, a, lcg(5)), guest = new GuestSession(core, 'v', gh, b), [x, y] = pipe();
  host.attach(x); guest.attach(y); await flush();
  return { host, guest, hh, gh, x, y };
}
type Pair = Awaited<ReturnType<typeof connect>>;
const agree = ({ host, guest }: Pair): void => { expect(checksum(guest.engine!.state)).toBe(checksum(host.engine!.state)); expect(guest.engine!.actions).toEqual(host.engine!.actions); };
async function play(p: Pair, steps: number, rnd: () => number): Promise<void> {
  for (let i = 0; i < steps && p.host.engine!.state.phase !== 'ended'; i++) {
    const s = p.host.engine!.state;
    if (s.phase === 'mulligan') { p.guest.act({ type: 'MULLIGAN', player: 1, uids: s.players[1].hand.slice(0, 2).map((c) => c.uid) }); p.host.act({ type: 'MULLIGAN', player: 0, uids: s.players[0].hand.slice(0, 1).map((c) => c.uid) }); await flush(); continue; }
    const side = s.active === 0 ? p.host : p.guest, all = side.engine!.legalActions(s.active), a = (all.length > 1 && rnd() < 0.85 ? all[Math.floor(rnd() * all.length)] : all.at(-1)) as GameAction;
    expect(side.act(a)).toBeNull(); await flush();
  }
}
beforeEach(() => { vi.useRealTimers(); });

describe('連線對打', () => {
  it('同時換牌、整場打完，兩邊每一步的局面都一樣', async () => {
    for (let k = 0; k < 4; k++) { const p = await connect(entrant('甲', k), entrant('乙', k + 1)); await play(p, 3000, lcg(k + 9)); expect(p.host.engine!.state.phase).toBe('ended'); agree(p); expect(p.gh.log).not.toContain('down'); p.host.leave(); }
  });
  it('客人不能操作房主的牌，也不能在別人的回合行動；重複送出只算一次', async () => {
    const p = await connect(); await play(p, 1, lcg(1));
    const n = p.host.engine!.actions.length, active = p.host.engine!.state.active;
    p.guest['tries'] = 100;
    p.y.send(JSON.stringify({ t: 'try', k: 91, action: { type: 'END_TURN', player: 0 } })); p.y.send(JSON.stringify({ t: 'try', k: 92, action: { type: 'PLAY_CARD', player: 1, uid: { x: 1 } } })); await flush();
    expect(p.host.engine!.actions).toHaveLength(n); expect(p.gh.log.at(-1)).toContain('不能操作');
    if (active === 0) { expect(p.guest.act({ type: 'END_TURN', player: 1 })).toBe('還沒輪到你'); p.host.act({ type: 'END_TURN', player: 0 }); await flush(); }
    const m = p.host.engine!.actions.length; expect(p.guest.act({ type: 'END_TURN', player: 1 })).toBeNull(); expect(p.guest.act({ type: 'END_TURN', player: 1 })).toBe(''); await flush();
    expect(p.host.engine!.actions).toHaveLength(m + 1); agree(p);
  });
  it('每則訊息都送到兩次，結果還是一樣', async () => {
    const hh = hooks(), gh = hooks(), host = new HostSession(core, 'v', hh, entrant('甲', 0), lcg(5)), guest = new GuestSession(core, 'v', gh, entrant('乙', 1)), [x, y] = pipe();
    for (const l of [x, y]) { const send = l.send.bind(l); l.send = (t) => { send(t); send(t); }; }
    host.attach(x); guest.attach(y); await flush(); const p = { host, guest, hh, gh, x, y };
    await play(p, 3000, lcg(21)); agree(p); expect(host.engine!.state.phase).toBe('ended'); expect(gh.log.join()).not.toContain('end:'); expect(gh.log.join()).not.toContain('note:');
  });
  it('斷線後房主照樣能走，客人接回來就補上漏掉的步驟', async () => {
    const p = await connect(); await play(p, 8, lcg(3)); p.y.close(); p.y.onClose(); await flush();
    expect(p.hh.log).toContain('down'); expect(p.guest.act({ type: 'CONCEDE', player: 1 })).toContain('連線中斷');
    if (p.host.engine!.state.active === 0) p.host.act({ type: 'END_TURN', player: 0 });
    const [x, y] = pipe(); p.host.attach(x); p.guest.attach(y); await flush(); agree(p); expect(p.gh.log.at(-1)).toBe('up'); await play(p, 10, lcg(4)); agree(p);
  });
  it('兩邊都重新整理過，還能從存檔接著打', async () => {
    const p = await connect(); await play(p, 12, lcg(6)); const { setup } = p.host, actions = [...p.host.engine!.actions];
    const hh = hooks(), gh = hooks(), host = new HostSession(core, 'v', hh, entrant('甲', 0)), guest = new GuestSession(core, 'v', gh, null), [x, y] = pipe();
    host.restore(setup!, actions, p.host.opponent); host.attach(x); guest.attach(y, setup!.id); await flush();
    const q = { host, guest, hh, gh, x, y }; agree(q); await play(q, 2000, lcg(8)); agree(q); expect(host.engine!.state.phase).toBe('ended');
  });
  it('局面對不上時自動重新同步', async () => {
    const p = await connect(); await play(p, 3, lcg(2)); p.guest.engine!.state = { ...p.guest.engine!.state, turn: 99 };
    p.host.act({ type: p.host.engine!.state.active === 0 ? 'END_TURN' : 'CONCEDE', player: 0 }); await flush(); agree(p);
  });
  it('第三個人、版本不同、牌組不合規則都會被擋下，不影響原本的對局', async () => {
    const p = await connect(), knock = async (g: GuestSession, l: Link) => { const [x, y] = pipe(); void l; p.host.attach(x); g.attach(y); await flush(); };
    const h3 = hooks(); await knock(new GuestSession(core, 'v', h3, entrant('丙', 2)), p.x); expect(h3.log.at(-1)).toContain('已經有人');
    const hv = hooks(); await knock(new GuestSession(core, 'old', hv, entrant('丙', 2)), p.x); expect(hv.log.at(-1)).toContain('版本');
    const hr = hooks(), g = new GuestSession(core, 'v', hr, null); { const [x, y] = pipe(); p.host.attach(x); g.attach(y, 'wrong'); await flush(); } expect(hr.log.at(-1)).toContain('不在了');
    expect(p.host.connected).toBe(true); await play(p, 6, lcg(1)); agree(p);
    const bad = entrant('丁', 0); bad.deck = { ...bad.deck, cards: { de_mg: 40 } }; expect(whyBadEntrant(bad, core)).toContain('牌組不合規則');
  });
  it('雙方都按再打一場，就用新的種子重開', async () => {
    const p = await connect(), id = p.host.setup!.id; p.guest.again(); await flush(); expect(p.hh.log).toContain('again'); p.host.again(); await flush();
    expect(p.host.setup!.id).not.toBe(id); expect(p.guest.setup!.id).toBe(p.host.setup!.id); agree(p);
    p.host.again(); await flush(); p.guest.again(); await flush(); agree(p); p.guest.leave(); await flush(); expect(p.hh.log.at(-1)).toBe('end:對方離開了');
  });
  it('很大的卡牌包切成小段送，也能組回來', async () => {
    const a = entrant('甲', 0); a.pack = { ...a.pack, author: '長'.repeat(200_000) } as Entrant['pack'];
    const hh = hooks(), gh = hooks(), host = new HostSession(core, 'v', hh, a, lcg(5)), guest = new GuestSession(core, 'v', gh, entrant('乙', 1)), [x, y] = pipe();
    let n = 0; const send = x.send.bind(x); x.send = (t) => { n++; expect(t.length).toBeLessThan(61_000); send(t); };
    host.attach(x); guest.attach(y); await flush(); expect(n).toBeGreaterThan(3); expect(gh.log).toEqual(['match', 'up']); expect(guest.setup).toEqual(host.setup);
  });
  it('開場訊息沒收到就斷線，再報到一次還進得去', async () => {
    const p = await connect(), gh = hooks(), again = new GuestSession(core, 'v', gh, entrant('乙', 1)), [x, y] = pipe();
    p.y.close(); await flush(); p.host.attach(x); again.attach(y); await flush(); expect(gh.log).toEqual(['match', 'up']); expect(again.setup!.id).toBe(p.host.setup!.id);
  });
  it('很久沒有回應會當成斷線', async () => {
    vi.useFakeTimers(); const p = await connect(); p.y.onText = () => undefined; p.x.send = () => undefined; p.y.send = () => undefined;
    await vi.advanceTimersByTimeAsync(20000); expect(p.hh.log).toContain('down'); vi.useRealTimers();
  });
});
describe('連線聊天', () => {
  it('雙向都送得到，對方會回報收到，對局不受影響', async () => {
    const p = await connect(); await play(p, 4, lcg(1)); const sum = checksum(p.host.engine!.state);
    p.host.chat('a1', '你好'); p.guest.chat('b1', '請多指教'); await flush();
    expect(p.gh.log).toContain('chat:a1:你好'); expect(p.hh.log).toContain('heard:a1'); expect(p.hh.log).toContain('chat:b1:請多指教'); expect(p.gh.log).toContain('heard:b1');
    expect(checksum(p.host.engine!.state)).toBe(sum); agree(p); await play(p, 6, lcg(2)); agree(p);
  });
  it('沒進房的人傳的話不會出現', async () => {
    const p = await connect(), [x, y] = pipe(); p.host.attach(x); y.send(JSON.stringify({ t: 'say', id: 'z', text: '嗨' })); await flush(); expect(p.hh.log.join()).not.toContain('chat:');
  });
  it('斷線時沒有回報收到；接回來重送就收到', async () => {
    const p = await connect(); p.y.close(); await flush(); p.host.chat('a1', '在嗎'); await flush(); expect(p.hh.log).not.toContain('heard:a1');
    const [x, y] = pipe(); p.host.attach(x); p.guest.attach(y); await flush(); p.host.chat('a1', '在嗎'); await flush(); expect(p.hh.log).toContain('heard:a1'); expect(p.gh.log).toContain('chat:a1:在嗎');
  });
  it('大量訊息會被擋下，不會當機也不會斷線', async () => {
    const p = await connect(); for (let i = 0; i < CHAT_KEEP + 100; i++) p.guest.chat(`b${i}`, '洗版'); await flush();
    expect(p.hh.log.filter((l) => l.startsWith('chat:'))).toHaveLength(CHAT_KEEP); expect(p.host.connected).toBe(true); await play(p, 4, lcg(3)); agree(p);
  });
  it('文字會整理成一行、限制長度，不會切壞表情符號', () => {
    expect(cleanChat('  a\n\tb\u0000\u202e  ')).toBe('a b'); expect(cleanChat(' \n ')).toBe('');
    expect([...cleanChat('😀'.repeat(300))]).toHaveLength(CHAT_MAX); expect(parseMessage(JSON.stringify({ t: 'say', id: 'a', text: '😀'.repeat(CHAT_MAX) }))).not.toBeNull();
    for (const m of [{ t: 'say', id: 'a', text: 'x'.repeat(5000) }, { t: 'say', id: 'a' }, { t: 'say', id: {}, text: 'a' }, { t: 'heard' }]) expect(parseMessage(JSON.stringify(m))).toBeNull();
  });
  it('重複的一則只留一次，超過上限丟掉最舊的', () => {
    const line = (id: string, mine = false): ChatLine => ({ id, mine, text: id, at: 0, got: false }), one = addLine([], line('a'));
    expect(addLine(one, line('a'))).toBe(one); expect(addLine(one, line('a', true))).toHaveLength(2);
    let many: ChatLine[] = []; for (let i = 0; i < CHAT_KEEP + 5; i++) many = addLine(many, line(`${i}`)); expect(many).toHaveLength(CHAT_KEEP); expect(many[0]!.id).toBe('5');
    expect(markGot([line('a'), line('a', true)], 'a').map((l) => l.got)).toEqual([false, true]);
    const r = new RateLimit(2, 100); expect([r.take(0), r.take(1), r.take(2), r.take(150)]).toEqual([true, true, false, true]);
  });
});
describe('自製卡帶進連線對戰', () => {
  const fx: LibraryItem = { ...BUILTIN_FX[0]!, id: 'u_fx' }, other: LibraryItem = { ...BUILTIN_FX[1]!, id: 'u_fx' };
  const mine: CardDef[] = [mk('w_a', { name: '我的', set: 'workshop', status: 'EFFECT_IMPLEMENTED', look: { fx: { enter: 'u_fx' } }, effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'SUMMON', cardId: 'w_tok', count: 1 }] }] }), mk('w_tok', { name: '小兵', set: 'workshop', status: 'EFFECT_IMPLEMENTED' })];
  const theirs = mine.map((c) => ({ ...c, name: `${c.name}改`, attack: 7 }));
  const side = (name: string, cards: CardDef[], lib: LibraryItem[]) => { const db = core.with(cards), d = emptyDeck('germany'); return makeEntrant(name, autoFill({ ...d, cards: { w_a: 3 } }, db), db, core, lib); };
  it('會叫出來的卡也一起帶；沒用到的不帶', () => {
    const db = core.with([...mine, mk('w_z')]); expect(customCardsOf({ cards: { w_a: 1, de_mg: 3 } }, db, core).map((c) => c.id).sort()).toEqual(['w_a', 'w_tok']);
  });
  it('會叫出來的自製卡也存進對戰紀錄，重播找得到', async () => {
    const p = await connect(side('甲', mine, [fx])), rec = new SaveManager({} as never, core).record(p.host.engine!, { mode: 'online', names: ['甲', '乙'], seats: ['human', 'remote'], startedAt: 1 });
    expect(rec.customCards.map((c) => c.id).sort()).toEqual(['w_a', 'w_tok']);
  });
  it('代號一樣、內容不同時，兩邊各用各的，能打完整場', async () => {
    const a = side('甲', mine, [fx]), b = side('乙', theirs, [other]), m = mergeEntrants(a, b);
    expect(m.pack.cards.length).toBeGreaterThanOrEqual(4); expect(m.pack.items).toHaveLength(2); expect(m.decks[1].cards.w_a).toBeUndefined();
    const guestCard = m.pack.cards.find((c) => c.name === '我的改')!; expect(guestCard.id).not.toBe('w_a'); expect(guestCard.look?.fx?.enter).not.toBe('u_fx');
    expect(m.pack.cards.find((c) => c.id === guestCard.effects![0]!.actions[0]!.cardId)?.name).toBe('小兵改');
    const p = await connect(a, b); await play(p, 3000, lcg(12)); agree(p); expect(p.host.engine!.state.phase).toBe('ended');
  });
  it('內容相同就不重複帶', () => { const a = side('甲', mine, [fx]), m = mergeEntrants(a, side('乙', mine, [{ ...fx, updatedAt: 99 }])); expect(m.pack.items).toHaveLength(1); expect(m.decks[1].cards.w_a).toBe(3); });
});
describe('訊息檢查', () => {
  it('亂七八糟的訊息不會讓程式出錯', () => {
    for (const t of ['', 'null', '[]', '{}', '{"t":"x"}', '{"t":"try"}', '{"t":"act","n":"1"}', '{"t":"join","data":"v","me":{}}', '{"t":"match","setup":{},"actions":[]}']) expect(parseMessage(t), t).toBeNull();
    for (const a of [null, { type: 'END_TURN' }, { type: 'MULLIGAN', player: 0, uids: 'x' }, { type: 'MOVE', player: 1, uid: 'a', at: 'b' }, { type: '__proto__', player: 0 }]) expect(isAction(a)).toBe(false);
  });
  it('房號 6 碼，沒有容易看錯的字', () => { for (let i = 0; i < 200; i++) { const c = newRoomCode(); expect(isRoomCode(c)).toBe(true); expect(c).not.toMatch(/[01OIL]/); } });
});
