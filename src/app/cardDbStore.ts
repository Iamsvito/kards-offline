import { create } from 'zustand';
import bundledCards from '../../data/cards/cards.json';
import bundledMeta from '../../data/cards/metadata.json';
import bundledHistory from '../../data/cards/sync-history.json';
import mappingFile from '../../data/effects/mappings.json';
import type { CardDef } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { HttpError, jsonClient, type GetJson } from '../cards/providers/http';
import { diffCards, makeReport } from '../cards/sync/diff';
import { toGameCards, type EffectMappings, type GameCard } from '../cards/sync/gameCards';
import { openMedia } from '../cards/sync/media';
import { PublishedDb } from '../cards/sync/published';
import type { CardDbMeta, SyncReport } from '../cards/sync/types';
import type { LibraryItem } from '../media/types';
import { CardDbStorage, type Snapshot } from '../storage/CardDbStorage';
import type { Store } from '../storage/Database';

/** 單檔版沒有自己的網站，去網頁版拿 */
const BASE = import.meta.env.MODE === 'single' ? 'https://iamsvito.github.io/kards-offline/card-db/' : './card-db/';
const DAY = 24 * 60 * 60 * 1000;
export const bundled = { db: bundledCards, meta: bundledMeta, history: bundledHistory } as unknown as Snapshot['data'];
const mappings = (mappingFile as unknown as { mappings: EffectMappings }).mappings;

export type SyncStatus = 'idle' | 'checking' | 'syncing' | 'done' | 'error';
interface CardDbState {
  cards: CardDef[];
  /** 同步來的卡用到的作品 */
  items: LibraryItem[];
  gameCards: GameCard[];
  meta: CardDbMeta;
  /** 目前這版和上一次使用的版本差在哪 */
  report: SyncReport | null;
  history: SyncReport[];
  /** 這台裝置留著的版本，新的在前 */
  versions: number[];
  lastChecked: number | null;
  /** 網站上有更新的版本號；沒有就是 null */
  available: number | null;
  status: SyncStatus;
  message: string;
  load(s: Store, core: CardDatabase): Promise<void>;
  /** 只讀很小的版本資訊，看有沒有新版 */
  check(): Promise<void>;
  sync(): Promise<void>;
  /** 換到留著的某一版；不給就是上一版 */
  restore(version?: number): Promise<void>;
}
let storage: CardDbStorage | null = null, core: CardDatabase | null = null, get: GetJson = jsonClient({ retries: 2, timeoutMs: 12000 });
export const setCardDbClient = (g: GetJson): void => { get = g; };

export function explain(e: unknown): string {
  if (!(e instanceof HttpError)) return e instanceof Error ? e.message : '發生沒有預期的錯誤';
  return e.kind === 'offline' ? '連不上網站，請確認網路後再試' : e.kind === 'status' && e.status === 404 ? '網站上還沒有卡牌資料庫' : e.message;
}
export const useCardDb = create<CardDbState>((set, state) => {
  const show = (s: Snapshot): Partial<CardDbState> => {
    const gameCards = toGameCards(s.data.db.cards, mappings, core as CardDatabase, s.data.db.items);
    return { items: openMedia(s.data.db.items), gameCards, cards: gameCards.flatMap((g) => (g.card ? [g.card] : [])), meta: s.data.meta, history: s.data.history.entries, report: s.report };
  };
  const checked = async (): Promise<void> => { const lastChecked = Date.now(); set({ lastChecked }); try { await storage?.setChecked(lastChecked); } catch { /* 只是少記一次檢查時間 */ } };
  const busy = (): boolean => state().status === 'syncing' || state().status === 'checking';
  return {
    cards: [], items: [], gameCards: [], meta: bundled.meta, report: null, history: [], versions: [], lastChecked: null, available: null, status: 'idle', message: '',
    async load(s, c) {
      core = c; storage = new CardDbStorage(s);
      const r = await storage.open(bundled);
      set({ ...show(r.active), versions: r.versions, lastChecked: r.lastChecked, message: r.recovered ? '存在這台裝置的卡牌資料壞了，已改用遊戲內附的版本' : '' });
      if (navigator.onLine && Date.now() - (r.lastChecked ?? 0) > DAY) void state().check();
    },
    async check() {
      if (busy()) return;
      set({ status: 'checking' });
      try { const m = await new PublishedDb(BASE, get).meta(); set({ status: 'idle', available: m.version > state().meta.version ? m.version : null }); await checked(); }
      // 開遊戲時的檢查失敗不用打擾玩家，按「立即同步」才顯示原因
      catch { set({ status: 'idle' }); }
    },
    async sync() {
      if (busy() || !storage) return;
      const site = new PublishedDb(BASE, get), say = (message: string): void => set({ status: 'syncing', message });
      try {
        say('檢查版本');
        const meta = await site.meta(), now = state().meta;
        if (meta.version === now.version && meta.hash === now.hash) { await checked(); set({ status: 'done', message: '已經是最新版', available: null }); return; }
        if (meta.version < now.version) { await checked(); set({ status: 'done', message: `網站上是第 ${meta.version} 版，比這裡的舊，沒有更新`, available: null }); return; }
        say('下載卡牌資料');
        const [db, history] = await Promise.all([site.db(meta), site.history()]);
        say('檢查並儲存');
        const before = await storage.active(), changes = diffCards(before.data.db, db);
        const snap: Snapshot = { data: { db, meta, history }, report: makeReport(before.data.db, db, changes, new Date().toISOString(), meta.source, 'sync') };
        const next = show(snap);
        // 存好了才換掉畫面上的資料；存不進去就維持原樣
        const versions = await storage.use(snap);
        set({ ...next, versions, status: 'done', available: null, message: `更新到第 ${db.version} 版：新增 ${snap.report?.added ?? 0}、修改 ${snap.report?.modified ?? 0}、移除 ${snap.report?.removed ?? 0}` });
        await checked();
      } catch (e) { set({ status: 'error', message: `沒有更新：${explain(e)}。原本的卡牌資料沒有變動。` }); }
    },
    async restore(version) {
      if (busy() || !storage) return;
      try {
        const now = state().meta.version, target = version ?? state().versions.find((v) => v < now);
        if (target === undefined) { set({ status: 'error', message: '這台裝置沒有更舊的版本' }); return; }
        const snap = await storage.switchTo(target);
        set({ ...show(snap), status: 'done', message: `已換到第 ${target} 版` });
      } catch (e) { set({ status: 'error', message: `沒有還原：${explain(e)}。原本的卡牌資料沒有變動。` }); }
    },
  };
});
