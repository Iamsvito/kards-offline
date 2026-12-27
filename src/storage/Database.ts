/** IndexedDB 的薄包裝。所有資料表和升級步驟都在這個檔案。 */
export const DB_NAME = 'paper-generals-offline';
export const DB_VERSION = 4;
export const STORES = ['decks', 'cards', 'matches', 'replays', 'library', 'carddb'] as const;
export type StoreName = (typeof STORES)[number];

/** 每個版本的升級步驟，只能往後加，不能改舊的 */
const MIGRATIONS: Record<number, (db: IDBDatabase) => void> = {
  1: (db) => { for (const s of ['decks', 'cards', 'matches'] as const) db.createObjectStore(s, { keyPath: 'id' }); },
  2: (db) => { db.createObjectStore('replays', { keyPath: 'id' }); },
  3: (db) => { db.createObjectStore('library', { keyPath: 'id' }); },
  4: (db) => { db.createObjectStore('carddb', { keyPath: 'id' }); },
};
const wrap = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error ?? new Error('IndexedDB 錯誤')); });

export interface Store {
  all<T>(s: StoreName): Promise<T[]>;
  get<T>(s: StoreName, id: string): Promise<T | undefined>;
  put(s: StoreName, value: { id: string }): Promise<void>;
  putMany(s: StoreName, values: Array<{ id: string }>): Promise<void>;
  remove(s: StoreName, id: string): Promise<void>;
  /** false 代表瀏覽器不給存，資料只留在這個分頁 */
  readonly persistent: boolean;
}

class IdbStore implements Store {
  readonly persistent = true;
  constructor(private readonly db: IDBDatabase) {}
  all<T>(s: StoreName): Promise<T[]> { return wrap(this.db.transaction(s).objectStore(s).getAll() as IDBRequest<T[]>); }
  get<T>(s: StoreName, id: string): Promise<T | undefined> { return wrap(this.db.transaction(s).objectStore(s).get(id) as IDBRequest<T | undefined>); }
  put(s: StoreName, value: { id: string }): Promise<void> { return this.putMany(s, [value]); }
  putMany(s: StoreName, values: Array<{ id: string }>): Promise<void> {
    return this.write(s, (o) => { for (const v of values) o.put(v); });
  }
  remove(s: StoreName, id: string): Promise<void> { return this.write(s, (o) => { o.delete(id); }); }
  /** 等整個交易完成才算存好；中途失敗會整批退回 */
  private write(s: StoreName, fn: (o: IDBObjectStore) => void): Promise<void> {
    return new Promise((ok, fail) => {
      const tx = this.db.transaction(s, 'readwrite');
      tx.oncomplete = () => ok();
      tx.onabort = tx.onerror = () => fail(tx.error ?? new Error('存檔失敗'));
      fn(tx.objectStore(s));
      // 馬上提交，不等回應；不然關掉頁面時還沒提交的交易會被取消
      tx.commit?.();
    });
  }
}
/** 無痕視窗等沒有 IndexedDB 的環境用；關掉分頁就會消失 */
export class MemoryStore implements Store {
  readonly persistent = false;
  private readonly data = new Map<StoreName, Map<string, { id: string }>>(STORES.map((s) => [s, new Map()]));
  private t(s: StoreName): Map<string, { id: string }> { return this.data.get(s) as Map<string, { id: string }>; }
  async all<T>(s: StoreName): Promise<T[]> { return [...this.t(s).values()] as T[]; }
  async get<T>(s: StoreName, id: string): Promise<T | undefined> { return this.t(s).get(id) as T | undefined; }
  async put(s: StoreName, v: { id: string }): Promise<void> { this.t(s).set(v.id, structuredClone(v)); }
  async putMany(s: StoreName, vs: Array<{ id: string }>): Promise<void> { for (const v of vs) await this.put(s, v); }
  async remove(s: StoreName, id: string): Promise<void> { this.t(s).delete(id); }
}
export async function openStore(name = DB_NAME, version = DB_VERSION): Promise<Store> {
  if (typeof indexedDB === 'undefined') return new MemoryStore();
  try {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = (e) => { for (let v = e.oldVersion + 1; v <= version; v++) MIGRATIONS[v]?.(req.result); };
    return new IdbStore(await wrap(req));
  } catch { return new MemoryStore(); }
}
