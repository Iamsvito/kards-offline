import { Peer, type DataConnection, type PeerOptions } from 'peerjs';
import type { Link } from './protocol';

/**
 * WebRTC 連線。配對伺服器只負責讓兩邊找到對方（房號就是對方的名字），
 * 接上之後對戰資料直接在兩個瀏覽器之間傳。預設用 PeerJS 的免費公用伺服器，設定裡可以換成自己的。
 */
const PREFIX = 'paper-generals-';
export function serverOptions(custom: string): PeerOptions {
  if (!custom.trim()) return {};
  const u = new URL(/^https?:\/\//.test(custom.trim()) ? custom.trim() : `https://${custom.trim()}`);
  return { host: u.hostname, port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), path: u.pathname || '/', secure: u.protocol === 'https:' };
}
function link(c: DataConnection): Link {
  const l: Link = { onText: () => undefined, onClose: () => undefined, send: (t) => { void c.send(t); }, close: () => c.close() };
  let closed = false;
  const close = (): void => { if (closed) return; closed = true; l.onClose(); };
  c.on('data', (d) => { if (typeof d === 'string') l.onText(d); }); c.on('close', close); c.on('error', close);
  c.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') close(); });
  return l;
}
export type NetError = 'taken' | 'missing' | 'server' | 'browser' | 'blocked';
const kind = (e: { type?: string }): NetError => (e.type === 'unavailable-id' ? 'taken' : e.type === 'peer-unavailable' ? 'missing' : e.type === 'browser-incompatible' ? 'browser' : 'server');

export interface Room { close(): void }
/** 開房間並一直等人進來；配對伺服器斷線時自動重連，不影響已經接通的對戰 */
export function openRoom(code: string, server: string, on: { ready(): void; join(l: Link): void; error(e: NetError): void }): Room {
  let peer: Peer | null = null, dead = false, ready = false, retry: ReturnType<typeof setTimeout> | undefined;
  const again = (ms: number): void => { clearTimeout(retry); retry = setTimeout(() => { if (dead) return; if (peer && !peer.destroyed) { try { peer.reconnect(); } catch { start(); } } else start(); }, ms); };
  const start = (): void => {
    peer?.destroy();
    const p = new Peer(PREFIX + code, serverOptions(server)); peer = p;
    p.on('open', () => { if (dead || p !== peer) return; ready = true; on.ready(); });
    p.on('connection', (c) => { c.once('open', () => { if (dead) c.close(); else on.join(link(c)); }); });
    p.on('disconnected', () => { if (!dead && p === peer && ready) again(2000); });
    p.on('error', (e) => { if (dead || p !== peer) return; const k = kind(e as { type?: string }); if (k === 'missing') return; if (ready) again(4000); else on.error(k); });
  };
  start();
  return { close() { dead = true; clearTimeout(retry); peer?.destroy(); } };
}
export interface Joined { link: Link; destroy(): void }
export function joinRoom(code: string, server: string, timeout = 15000): Promise<Joined> {
  return new Promise((ok, fail) => {
    const p = new Peer(serverOptions(server)); let done = false;
    const stop = (e: NetError): void => { if (done) return; done = true; clearTimeout(t); p.destroy(); fail(new NetFailure(e)); };
    let found = false;
    const t = setTimeout(() => stop(found ? 'blocked' : 'server'), timeout);
    p.on('error', (e) => stop(kind(e as { type?: string })));
    p.on('open', () => {
      found = true;
      const c = p.connect(PREFIX + code, { reliable: true, serialization: 'binary' });
      c.on('error', () => stop('blocked'));
      c.on('open', () => { if (done) { p.destroy(); return; } done = true; clearTimeout(t); ok({ link: link(c), destroy: () => p.destroy() }); });
    });
  });
}
export class NetFailure extends Error { constructor(readonly kind: NetError) { super(kind); } }
export const NET_TEXT: Record<NetError, string> = {
  taken: '這個房號正在使用中', missing: '找不到這個房間。確認房號，也請對方不要關掉畫面', server: '連不上配對伺服器。確認網路，或等一下再試',
  browser: '這個瀏覽器不支援連線對打，請換 Chrome、Edge 或 Safari', blocked: '找到房間了，但兩邊的網路接不起來。換一個網路再試，例如改用手機熱點',
};
