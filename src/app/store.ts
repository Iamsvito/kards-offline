import { create } from 'zustand';
import type { CardDef } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { importCsv, importJson, loadBuiltinCards, type ImportResult } from '../cards/CardLoader';
import { PRESET_DECKS } from '../deck/DeckBuilder';
import type { Deck } from '../deck/DeckValidator';
import { openStore } from '../storage/Database';
import { SaveManager } from '../storage/SaveManager';
import { loadSettings, saveSettings, type Settings } from '../storage/settings';
import { buildPack, cardRefs, isPack, readPack } from '../media/pack';
import { THEME_ID, type LibraryItem, type Theme } from '../media/types';
import { useCardDb } from './cardDbStore';
import { reachable, useLibrary } from './libraryStore';

export const coreDb = loadBuiltinCards();
/** 內建卡、同步來的卡、自製卡疊在一起；同代號時後面的為準 */
const merged = (custom: CardDef[]): CardDatabase => coreDb.with(useCardDb.getState().cards).with(custom);
let saves: SaveManager | null = null;
export const getSaves = (): SaveManager => { if (!saves) throw new Error('存檔還沒準備好'); return saves; };

interface AppState {
  ready: boolean;
  persistent: boolean;
  db: CardDatabase;
  customCards: CardDef[];
  userDecks: Deck[];
  settings: Settings;
  toast: { id: number; text: string } | null;
  init(): Promise<void>;
  say(text: string): void;
  setSettings(s: Partial<Settings>): void;
  saveDeck(d: Deck): Promise<void>;
  deleteDeck(id: string): Promise<void>;
  /** 工坊存卡：新增或覆蓋一張 */
  saveCard(c: CardDef): Promise<void>;
  /** 匯入作品包或一般卡牌 JSON；theme 是包裡附的主題，還沒套用 */
  importPack(text: string): Promise<ImportResult & { items: number; theme: Theme | null }>;
  exportPack(name: string, cards: CardDef[] | null): string;
  importCards(text: string, kind: 'json' | 'csv'): Promise<ImportResult>;
  deleteCard(id: string): Promise<void>;
}
let toastId = 0;
export const useApp = create<AppState>((set, get) => ({
  ready: false, persistent: true, db: coreDb, customCards: [], userDecks: [], settings: loadSettings(), toast: null,
  async init() {
    const store = await openStore();
    saves = new SaveManager(store, coreDb);
    const [customCards, userDecks] = await Promise.all([saves.listCards(), saves.listDecks(), useLibrary.getState().load(store), useCardDb.getState().load(store, coreDb)]);
    set({ ready: true, persistent: store.persistent, customCards, userDecks, db: merged(customCards) });
  },
  say(text) { const id = ++toastId; set({ toast: { id, text } }); setTimeout(() => { if (get().toast?.id === id) set({ toast: null }); }, 2600); },
  setSettings(s) { const settings = { ...get().settings, ...s }; saveSettings(settings); set({ settings }); },
  async saveDeck(d) {
    set({ userDecks: [...get().userDecks.filter((x) => x.id !== d.id), d] });
    try { await getSaves().saveDeck(d); } catch { get().say('牌組沒有存成功，請先複製牌組代碼備份'); }
  },
  async deleteDeck(id) { set({ userDecks: get().userDecks.filter((x) => x.id !== id) }); await getSaves().deleteDeck(id); },
  async saveCard(c) {
    await getSaves().saveCards([c]);
    const customCards = [...get().customCards.filter((x) => x.id !== c.id), c];
    set({ customCards, db: merged(customCards) });
  },
  async importPack(text) {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return { cards: [], errors: ['檔案不是正確的 JSON'], notes: [], items: 0, theme: null }; }
    if (!isPack(raw)) return { ...(await get().importCards(text, 'json')), items: 0, theme: null };
    const r = readPack(raw, get().db);
    if (r.items.length) await useLibrary.getState().saveMany(r.items);
    await addCards(r.cards);
    return { cards: r.cards, errors: r.errors, notes: r.notes, items: r.items.length, theme: r.theme };
  },
  exportPack(name, cards) {
    const lib = useLibrary.getState();
    const theme = { id: THEME_ID, type: 'theme' as const, name: '我的主題', updatedAt: Date.now(), theme: lib.theme };
    return JSON.stringify(buildPack(name, cards ?? get().customCards, cards ? reachable() : [...lib.items, theme, ...usedShared(get().customCards)], cards === null));
  },
  async importCards(text, kind) {
    const r = kind === 'json' ? importJson(text, get().db) : importCsv(text, get().db);
    await addCards(r.cards);
    return r;
  },
  async deleteCard(id) {
    await getSaves().deleteCard(id);
    const customCards = get().customCards.filter((c) => c.id !== id);
    set({ customCards, db: merged(customCards) });
  },
}));
async function addCards(cards: CardDef[]): Promise<void> {
  if (!cards.length) return;
  await getSaves().saveCards(cards);
  const ids = new Set(cards.map((c) => c.id)), customCards = [...useApp.getState().customCards.filter((c) => !ids.has(c.id)), ...cards];
  useApp.setState({ customCards, db: merged(customCards) });
}
/** 拿同步來的卡改成自己的之後，匯出時要帶上它用到、但不在自己作品庫裡的作品 */
function usedShared(cards: CardDef[]): LibraryItem[] { const need = new Set(cards.flatMap(cardRefs)), mine = new Set(useLibrary.getState().items.map((i) => i.id)); return useLibrary.getState().shared.filter((i) => need.has(i.id) && !mine.has(i.id)); }
useCardDb.subscribe((now, was) => {
  if (now.items !== was.items) useLibrary.getState().share(now.items);
  if (now.cards !== was.cards) useApp.setState((s) => ({ db: merged(s.customCards) })); });
export const allDecks = (user: Deck[]): Deck[] => [...user, ...PRESET_DECKS];
export const isPreset = (id: string): boolean => PRESET_DECKS.some((d) => d.id === id);
