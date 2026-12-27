import { create } from 'zustand';
import type { CardDef } from '../cards/Card';
import { BUILTIN_FX, BUILTIN_MUSIC, BUILTIN_SOUNDS, BUILTIN_STYLES } from '../media/builtin';
import { preload } from '../media/particles';
import { emptyTheme, openTheme, THEME_ID, type CardStyle, type ItemOf, type ItemType, type LibraryItem, type Theme } from '../media/types';
import { whyBadItem } from '../media/validate';
import type { Store } from '../storage/Database';

const BUILTIN = new Map<string, LibraryItem>([...BUILTIN_SOUNDS, ...BUILTIN_MUSIC, ...BUILTIN_FX, ...BUILTIN_STYLES].map((i) => [i.id, i]));
export const isBuiltin = (id: string): boolean => BUILTIN.has(id);
export const newItemId = (): string => `u_${Date.now().toString(36)}${Math.floor(Math.random() * 1e7).toString(36)}`;
let store: Store | null = null;

interface LibraryState {
  /** 使用者自己的作品，不含主題 */
  items: LibraryItem[];
  theme: Theme;
  /** 連線對戰時對方帶來的作品，只在這場用，不會存下來 */
  borrowed: LibraryItem[];
  /** 同步來的卡用到的作品，由 cardDbStore 提供，不算自己的作品 */
  shared: LibraryItem[];
  share(l: LibraryItem[]): void;
  borrow(l: LibraryItem[]): void;
  load(s: Store): Promise<void>;
  /** 存不進去時會丟出錯誤，畫面要提示 */
  save(i: LibraryItem): Promise<void>;
  saveMany(l: LibraryItem[]): Promise<void>;
  remove(id: string): Promise<void>;
  setTheme(t: Theme): Promise<void>;
}
export const useLibrary = create<LibraryState>((set, get) => ({
  items: [], borrowed: [], shared: [], theme: emptyTheme(),
  borrow(borrowed) { for (const i of borrowed) if (i.type === 'fx') preload(i.fx); set({ borrowed }); },
  share(shared) { for (const i of shared) if (i.type === 'fx') preload(i.fx); set({ shared }); },
  async load(s) {
    store = s;
    const all = (await s.all<LibraryItem>('library')).filter((i) => whyBadItem(i) === null), t = all.find((i) => i.type === 'theme');
    for (const i of all) if (i.type === 'fx') preload(i.fx);
    set({ items: all.filter((i) => i.type !== 'theme').sort((a, b) => b.updatedAt - a.updatedAt), ...(t?.type === 'theme' ? { theme: openTheme(t.theme) } : {}) });
  },
  save(i) { return get().saveMany([i]); },
  async saveMany(l) {
    for (const i of l) { const why = whyBadItem(i); if (why) throw new Error(why); }
    await store?.putMany('library', l);
    for (const i of l) if (i.type === 'fx') preload(i.fx);
    const ids = new Set(l.map((i) => i.id));
    set({ items: [...l, ...get().items.filter((i) => !ids.has(i.id))] });
  },
  async remove(id) { await store?.remove('library', id); set({ items: get().items.filter((i) => i.id !== id) }); },
  async setTheme(theme) {
    const item: LibraryItem = { id: THEME_ID, type: 'theme', name: '我的主題', updatedAt: Date.now(), theme }, why = whyBadItem(item);
    if (why) throw new Error(why);
    set({ theme });
    await store?.put('library', item);
  },
}));
const find = (s: Pick<LibraryState, 'items' | 'borrowed' | 'shared'>, id: string): LibraryItem | undefined => BUILTIN.get(id) ?? s.borrowed.find((i) => i.id === id) ?? s.items.find((i) => i.id === id) ?? s.shared.find((i) => i.id === id);
/** 自己的作品加上同步來的；同代號時用自己的。打包卡牌給別人時用 */
export function reachable(): LibraryItem[] { const { items, shared } = useLibrary.getState(), mine = new Set(items.map((i) => i.id)); return [...items, ...shared.filter((i) => !mine.has(i.id))]; }
/** 找一件作品；被刪掉或種類不對就回傳 undefined，由呼叫的地方改用預設 */
export function getItem<T extends ItemType>(type: T, id: string | null | undefined): ItemOf<T> | undefined {
  const i = id ? find(useLibrary.getState(), id) : undefined;
  return i?.type === type ? (i as ItemOf<T>) : undefined;
}
/** 某一種作品的完整清單：自己的在前，內建的在後 */
export const listItems = <T extends ItemType>(items: LibraryItem[], type: T): Array<ItemOf<T>> => [...items, ...BUILTIN.values()].filter((i): i is ItemOf<T> => i.type === type);
/** 這張卡的樣式：卡牌自己的，再來是主題的；都沒有就是 null（原本的樣子） */
export function useCardStyle(card: CardDef): CardStyle | null {
  return useLibrary((s) => {
    for (const id of [card.look?.style, s.theme.style]) { const i = id ? find(s, id) : undefined; if (i?.type === 'style') return i.style; }
    return null;
  });
}
