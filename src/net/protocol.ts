import type { Deck } from '../deck/DeckValidator';
import type { MatchConfig } from '../engine/GameEngine';
import type { GameAction, GameState } from '../engine/GameState';
import { CHAT_MAX } from './chat';
import type { Pack } from '../media/pack';

/** 連線對打的訊息。房主負責排定行動的順序，雙方各自用同一套引擎算出一樣的局面。 */
export const PROTOCOL = 1;
export interface Entrant { name: string; deck: Deck; pack: Pack }
export interface MatchSetup { id: string; config: MatchConfig; names: [string, string]; pack: Pack; startedAt: number }

export type GuestMessage =
  | { t: 'join'; protocol: number; data: string; me: Entrant }
  | { t: 'rejoin'; protocol: number; data: string; id: string }
  | { t: 'try'; k: number; action: GameAction }
  | { t: 'resync' };
export type HostMessage =
  | { t: 'match'; setup: MatchSetup; actions: GameAction[] }
  | { t: 'refuse'; reason: string }
  | { t: 'act'; n: number; action: GameAction; sum: string }
  | { t: 'no'; reason: string };
/** say 是聊天，heard 是告訴對方這一則收到了。舊版遊戲不認得，會直接忽略 */
export type SharedMessage = { t: 'ping' } | { t: 'again' } | { t: 'bye' } | { t: 'say'; id: string; text: string } | { t: 'heard'; id: string };
export type Message = GuestMessage | HostMessage | SharedMessage;

/** 一條已經接通的線。測試用記憶體裡的管子，正式用 WebRTC（peer.ts）。 */
export interface Link { send(text: string): void; onText: (text: string) => void; onClose: () => void; close(): void }

type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown, max = 60): x is string => typeof x === 'string' && x.length <= max;
/** 引擎會檢查規則，這裡只確保對方送來的形狀正確，不會讓程式出錯 */
export function isAction(a: unknown): a is GameAction {
  if (!isObj(a) || (a.player !== 0 && a.player !== 1)) return false;
  switch (a.type) {
    case 'MULLIGAN': return Array.isArray(a.uids) && a.uids.length <= 20 && a.uids.every((u) => isStr(u));
    case 'PLAY_CARD': return isStr(a.uid) && (a.target === undefined || isStr(a.target)) && (a.at === undefined || Number.isInteger(a.at));
    case 'MOVE': return isStr(a.uid) && (a.at === undefined || Number.isInteger(a.at));
    case 'ATTACK': return isStr(a.uid) && isStr(a.target);
    case 'END_TURN': case 'CONCEDE': return true;
    default: return false;
  }
}
const isDeck = (d: unknown): d is Deck => isObj(d) && isStr(d.name, 40) && isStr(d.main) && (d.ally === null || isStr(d.ally)) && isStr(d.hq) && isObj(d.cards) && Object.keys(d.cards).length <= 60 && Object.values(d.cards).every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 40);
const isPackShape = (p: unknown): p is Pack => isObj(p) && Array.isArray(p.cards) && Array.isArray(p.items) && p.cards.length <= 200 && p.items.length <= 400;
const isConfig = (c: unknown): c is MatchConfig => isObj(c) && Number.isInteger(c.seed) && isStr(c.terrain) && (c.first === 0 || c.first === 1) && Array.isArray(c.decks) && c.decks.length === 2 && c.decks.every((d) => isObj(d) && isStr(d.hq) && isObj(d.cards));

export function parseMessage(text: string): Message | null {
  let m: unknown;
  try { m = JSON.parse(text); } catch { return null; }
  if (!isObj(m)) return null;
  const ok = (): boolean => {
    switch (m.t) {
      case 'ping': case 'again': case 'bye': case 'resync': return true;
      case 'join': return isStr(m.data) && isObj(m.me) && isStr(m.me.name, 24) && isDeck(m.me.deck) && isPackShape(m.me.pack);
      case 'rejoin': return isStr(m.data) && isStr(m.id);
      case 'try': return Number.isInteger(m.k) && isAction(m.action);
      case 'act': return Number.isInteger(m.n) && isAction(m.action) && isStr(m.sum);
      case 'say': return isStr(m.id) && isStr(m.text, CHAT_MAX * 2);
      case 'heard': return isStr(m.id);
      case 'no': case 'refuse': return isStr(m.reason, 400);
      case 'match': return isObj(m.setup) && isStr(m.setup.id) && typeof m.setup.startedAt === 'number' && Array.isArray(m.setup.names) && m.setup.names.length === 2 && m.setup.names.every((n) => isStr(n, 80)) && isConfig(m.setup.config) && isPackShape(m.setup.pack) && Array.isArray(m.actions) && m.actions.every(isAction);
      default: return false;
    }
  };
  return ok() ? (m as unknown as Message) : null;
}
export const hashText = (s: string): string => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/** 局面的檢查碼：兩邊每一步都比對，不一樣就重新同步 */
export const checksum = (s: GameState): string => hashText(JSON.stringify(s));

/** 房號：不用容易看錯的 0、O、1、I、L */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode(): string { const r = crypto.getRandomValues(new Uint32Array(6)); return Array.from(r, (n) => LETTERS[n % LETTERS.length]).join(''); }
export const cleanRoomCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const isRoomCode = (s: string): boolean => s.length === 6 && [...s].every((c) => LETTERS.includes(c));
