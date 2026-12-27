import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCardDbClient, useCardDb } from '../../src/app/cardDbStore';
import { getItem, reachable, useLibrary } from '../../src/app/libraryStore';
import { HttpError } from '../../src/cards/providers/http';
import { CardDbStorage } from '../../src/storage/CardDbStorage';
import { MemoryStore, openStore, type Store } from '../../src/storage/Database';
import { core } from '../helpers';
import { dataOf, dbOf, fx, src } from '../sync/helpers';

const v = (n: number, cost: number) => dataOf(dbOf(n, src('a', { cost })));
describe('瀏覽器裡的卡牌資料庫', () => {
  it('從版本 3 升級，原本的資料還在', async () => {
    const old = await openStore('cdb', 3); await old.put('decks', { id: 'd' }); (old as unknown as { db: IDBDatabase }).db.close();
    const now = await openStore('cdb'); expect(await now.get('decks', 'd')).toEqual({ id: 'd' });
    expect((await new CardDbStorage(now).open(v(1, 1))).active.data.db.version).toBe(1);
  });
  it('還原後重開仍是舊版；遊戲內附了更新的版本才換過去；資料壞掉改用內附的', async () => {
    const store = new MemoryStore(), a = new CardDbStorage(store);
    await a.open(v(1, 1)); await a.use({ data: v(2, 2), report: null });
    expect((await a.switchTo(1)).data.db.cards[0]?.cost).toBe(1);
    expect((await new CardDbStorage(store).open(v(1, 1))).active.data.db.version).toBe(1);
    expect(await new CardDbStorage(store).open(v(3, 3))).toMatchObject({ active: { data: { db: { version: 3 } } }, versions: [3, 2, 1] });
    await store.put('carddb', { id: 'v-3' });
    expect(await new CardDbStorage(store).open(v(3, 3))).toMatchObject({ recovered: true, active: { data: { db: { version: 3 } } } });
  });
});
describe('遊戲裡的立即同步', () => {
  let store: Store;
  const s = () => useCardDb.getState();
  const site = (d: ReturnType<typeof v>, broken = false) => setCardDbClient(async (u) => (u.endsWith('metadata.json') ? d.meta : u.endsWith('cards.json') ? (broken ? { ...d.db, cards: [] } : d.db) : d.history));
  beforeEach(async () => {
    vi.stubGlobal('navigator', { onLine: false }); store = new MemoryStore();
    useCardDb.setState({ status: 'idle', available: null }); await s().load(store, core);
  });
  it('更新、已是最新、還原上一版', async () => {
    site(v(1001, 4)); await s().sync();
    expect(s()).toMatchObject({ status: 'done', meta: { version: 1001 }, report: { added: 1 } }); expect(s().cards[0]).toMatchObject({ id: 's_a', cost: 4 });
    await s().sync(); expect(s().message).toBe('已經是最新版');
    site(v(1002, 6)); await s().check(); expect(s().available).toBe(1002); await s().sync(); expect(s().cards[0]?.cost).toBe(6);
    await s().restore(); expect(s()).toMatchObject({ meta: { version: 1001 }, cards: [{ cost: 4 }] });
    await s().load(store, core); expect(s().meta.version).toBe(1001);
  });
  it('卡牌帶來的特效找得到，但不算自己的作品；自己有同代號的就用自己的；還原後跟著收回', async () => {
    const d = dataOf({ ...dbOf(1001, src('a', { look: { fx: { enter: 'u_boom' } } })), items: [fx('u_boom')] as never[] });
    site(d); await s().sync(); useLibrary.getState().share(s().items);
    expect(s().cards[0]?.look).toEqual({ fx: { enter: 'u_boom' } }); expect(getItem('fx', 'u_boom')?.name).toBe('爆炸'); expect(useLibrary.getState().items).toEqual([]); expect(reachable()).toHaveLength(1);
    useLibrary.setState({ items: [{ ...fx('u_boom'), name: '我的' }] as never[] }); expect(getItem('fx', 'u_boom')?.name).toBe('我的'); expect(reachable()).toHaveLength(1); useLibrary.setState({ items: [] });
    await s().restore(); expect(s().items).toEqual([]);
  });
  it('沒有網路、內容不完整、存不進去時，原本的資料不變', async () => {
    site(v(1001, 4)); await s().sync();
    const same = () => { expect(s()).toMatchObject({ status: 'error', meta: { version: 1001 }, cards: [{ cost: 4 }] }); expect(s().message).toContain('沒有變動'); };
    setCardDbClient(async () => { throw new HttpError('offline', 'x'); }); await s().sync(); same();
    site(v(1002, 6), true); await s().sync(); same();
    site(v(1002, 6)); vi.spyOn(store, 'putMany').mockRejectedValue(new Error('空間滿了')); await s().sync(); same();
    vi.restoreAllMocks(); await s().load(store, core); expect(s().meta.version).toBe(1001);
  });
});
