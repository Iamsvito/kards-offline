import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FolderProvider } from '../../src/cards/providers/FolderProvider';
import { HttpError, jsonClient } from '../../src/cards/providers/http';
import { JsonCatalogProvider } from '../../src/cards/providers/JsonCatalogProvider';
import { CardSyncService, SyncError } from '../../src/cards/sync/CardSyncService';
import { emptyDb, metaOf, migrate, readDb, readMeta } from '../../src/cards/sync/cardDb';
import { main } from '../../src/cards/sync/cli';
import { diffCards } from '../../src/cards/sync/diff';
import { listVersions, readRepo } from '../../src/cards/sync/files';
import { gameId, missingMechanics, toGameCards, type EffectMapping } from '../../src/cards/sync/gameCards';
import { validateDeck } from '../../src/deck/DeckValidator';
import { queryCards } from '../../src/deck/DeckBuilder';
import { openMedia } from '../../src/cards/sync/media';
import type { LibraryItem } from '../../src/media/types';
import { buildPack } from '../../src/media/pack';
import { core, mk } from '../helpers';
import { dbOf, FakeProvider, fakeFetch, fx, raw, src } from './helpers';

const URL_ = 'https://cards.example/api/cards';
const quiet = { sleep: async () => undefined };
const run = (pages: unknown[][], current = emptyDb(), total?: number | null, o = {}) => new CardSyncService(new FakeProvider(pages, ...(total === undefined ? [] : [total])), o).run(current);

describe('讀取來源', () => {
  it('分頁全部讀完，只有部分欄位的卡再抓完整資料', async () => {
    const f = fakeFetch([
      { cards: [raw('a')], meta: { page: 1, total: 2, total_pages: 2 } }, { cards: [{ id: 'b', partial: true }], meta: { page: 2, total: 2, total_pages: 2 } }, raw('b', { cost: 7 }),
    ]);
    const r = await new CardSyncService(new JsonCatalogProvider('測試', URL_, jsonClient({ ...quiet, fetch: f.fetch }))).run(emptyDb());
    expect(f.urls).toEqual([`${URL_}?page=1&limit=50`, `${URL_}?page=2&limit=50`, `${URL_}/b`]);
    expect(r.db.cards.map((c) => [c.cardId, c.cost])).toEqual([['a', 2], ['b', 7]]);
    expect(r.report).toMatchObject({ from: 0, to: 1, added: 2, modified: 0, removed: 0 });
  });
  it('暫時的錯誤會重試，並照來源要求的時間等', async () => {
    const waits: number[] = [], f = fakeFetch([503, 429, 'down', { ok: 1 }]);
    expect(await jsonClient({ fetch: f.fetch, sleep: async (ms) => { waits.push(ms); } })(URL_)).toEqual({ ok: 1 });
    expect(waits).toEqual([500, 7000, 2000]);
  });
  it('一直失敗、逾時、404 都會丟出看得懂的錯誤；404 不重試', async () => {
    const f = fakeFetch([404]);
    await expect(jsonClient({ ...quiet, fetch: f.fetch })(URL_)).rejects.toMatchObject({ kind: 'status', status: 404 }); expect(f.urls).toHaveLength(1);
    await expect(jsonClient({ ...quiet, retries: 1, fetch: fakeFetch([500, 500]).fetch })(URL_)).rejects.toBeInstanceOf(HttpError);
    await expect(jsonClient({ ...quiet, retries: 0, timeoutMs: 10, fetch: fakeFetch(['hang']).fetch })(URL_)).rejects.toMatchObject({ kind: 'timeout' });
  });
  it('收到的張數和來源說的不同、內容不合法、代號重複，都整批不收', async () => {
    await expect(run([[raw('a')]], emptyDb(), 5)).rejects.toThrow('實際只收到 1 張');
    await expect(run([[raw('a'), raw('b', { cost: '貴' }), 7]])).rejects.toMatchObject({ problems: [expect.stringContaining('不是物件'), expect.stringContaining('費用')] });
    await expect(run([[raw('a')], [raw('a')]])).rejects.toMatchObject({ problems: ['代號重複：a'] });
    await expect(run([[raw('a')]], emptyDb(), 5)).rejects.toBeInstanceOf(SyncError);
  });
  it('沒有對應的欄位留在 extra', () => {
    expect(src('a', { designer: '小明', pool: 'reserve' })).toMatchObject({ pool: 'reserve', extra: { designer: '小明', status: 'EFFECT_IMPLEMENTED' } });
  });
});

describe('比對差異', () => {
  it('新增、移除、一般修改和特別的修改都分得出來', () => {
    const before = [src('a'), src('b'), src('gone')];
    const after = [src('a', { nation: 'japan', cost: 3 }), src('b', { pool: 'reserve', set: 'two', description: '新的說明', art: `data:image/png;base64,${'A'.repeat(500)}` }), src('new')];
    const d = new Map(diffCards(dbOf(1, ...before), dbOf(2, ...after)).map((c) => [c.cardId, c]));
    expect(d.get('a')).toMatchObject({ kinds: ['UPDATED_CARD'], fields: [{ field: 'nation', before: 'germany', after: 'japan' }, { field: 'cost', before: '2', after: '3' }] });
    expect(new Set(d.get('b')?.kinds)).toEqual(new Set(['POOL_CHANGED', 'EXPANSION_CHANGED', 'EFFECT_DESCRIPTION_CHANGED', 'IMAGE_CHANGED']));
    expect(d.get('b')?.fields.find((f) => f.field === 'image')?.after).toMatch(/^內嵌圖片/);
    expect(d.get('new')?.kinds).toEqual(['NEW_CARD']); expect(d.get('gone')?.kinds).toEqual(['REMOVED_CARD']);
    expect(diffCards(dbOf(1, ...before), dbOf(1, ...structuredClone(before)))).toEqual([]);
  });
  it('沒有變動時版本不變；一次少掉一半以上要特別允許', async () => {
    const many = Array.from({ length: 10 }, (_, i) => raw(`c${i}`)), { db } = await run([many]);
    expect(await run([many], db)).toMatchObject({ changed: false, db: { version: 1 } });
    await expect(run([many.slice(0, 2)], db)).rejects.toThrow('來源可能有問題');
    expect((await run([many.slice(0, 2)], db, 2, { allowLargeRemoval: true })).report.removed).toBe(8);
  });
});

describe('資料庫格式', () => {
  it('舊格式一步一步升級；太新或缺步驟就拒絕', () => {
    const steps = { 1: (d: Record<string, unknown>) => ({ ...d, a: 1 }), 2: (d: Record<string, unknown>) => ({ ...d, b: d.a }) };
    expect(migrate({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 1 });
    expect(() => migrate({ schemaVersion: 1 }, {}, 2)).toThrow('不知道怎麼');
    expect(() => migrate({ schemaVersion: 9 })).toThrow('比遊戲新');
  });
  it('版本 1 的資料升級後多了空的作品清單，舊的版本資訊也讀得懂；作品不完整也不收', () => {
    const { items: _i, ...rest } = dbOf(3, src('a')), old = { ...rest, schemaVersion: 1 }, { itemsHash: _h, ...m } = metaOf(dbOf(3, src('a')), null, { id: 'x', name: 'x' });
    expect(readDb(old, readMeta({ ...m, schemaVersion: 1 }))).toEqual(dbOf(3, src('a')));
    const db = { ...dbOf(3, src('a')), items: [fx('u_boom')] as never[] }, meta = metaOf(db, null, { id: 'x', name: 'x' });
    expect(readDb(structuredClone(db), meta)).toEqual(db); expect(() => readDb({ ...db, items: [] }, meta)).toThrow('不完整');
  });
  it('指紋不合就不收', () => {
    const db = dbOf(3, src('a')), meta = metaOf(db, null, { id: 'x', name: 'x' });
    expect(readDb(structuredClone(db), meta)).toEqual(db);
    expect(() => readDb(dbOf(3, src('a', { cost: 9 })), meta)).toThrow('不完整');
  });
});

describe('效果對應', () => {
  const hit = { effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'DRAW', count: 1 }] }] };
  it('沒有做的效果留著原文、記下缺什麼，不能放進牌組', () => {
    const [g] = toGameCards([src('a', { description: '召喚一隻恐龍' })], {}, core);
    expect(g).toMatchObject({ status: 'EFFECT_UNMAPPED', missing: ['效果「召喚一隻恐龍」'], card: { status: 'DATA_READY', pendingText: '召喚一隻恐龍' } });
    const db = core.with(g?.card ? [g.card] : []);
    expect(validateDeck({ id: 'd', name: 'd', main: 'germany', ally: null, hq: 'hq_de_1', cards: { [gameId('a')]: 1 } }, db).errors.join()).toContain('效果還沒完成');
  });
  it('基本資料不合用、關鍵字不認得、反制沒有效果、效果格式亂寫，都不會當成能用', () => {
    const l = toGameCards([src('n', { nation: 'atlantis' }), src('k', { keywords: { laser: 1 } }), src('c', { type: 'countermeasure', opCost: undefined, attack: undefined, defense: undefined }), src('bad', { effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'EXPLODE' }] }] }), src('worse', { effects: [null] })], {}, core);
    expect(l.map((g) => [g.source.cardId, g.status, g.card !== null])).toEqual([['n', 'DATA_IMPORTED', false], ['k', 'EFFECT_UNMAPPED', true], ['c', 'EFFECT_UNMAPPED', true], ['bad', 'EFFECT_UNMAPPED', true], ['worse', 'EFFECT_UNMAPPED', true]]);
    expect(missingMechanics(l).map((m) => m.what)).toContain('關鍵字「laser」');
  });
  it('自帶遊戲格式的效果可以直接用；叫出同一份目錄的卡時代號跟著換', () => {
    const l = toGameCards([src('boss', { effects: [{ trigger: 'ON_DEPLOY', actions: [{ action: 'SUMMON', cardId: 'pup', count: 1 }] }] }), src('pup', { token: true }), src('todo', { ...hit, status: 'DATA_READY', pendingText: '還有一半' })], {}, core);
    expect(l[0]).toMatchObject({ status: 'EFFECT_IMPLEMENTED', card: { effects: [{ actions: [{ cardId: 's_pup' }] }] } });
    expect(l[1]?.card).toMatchObject({ id: 's_pup', token: true }); expect(l[2]?.status).toBe('EFFECT_UNMAPPED');
  });
  it('人工對應：同步後保留；說明改了就停用，等人重新確認', async () => {
    const map: Record<string, EffectMapping> = { a: { forDescription: '抽一張牌', status: 'EFFECT_TESTED', art: 'assets/cards/a.png', ...hit } as EffectMapping }, kept = structuredClone(map);
    const one = (await run([[raw('a', { description: '抽一張牌' })]])).db, two = (await run([[raw('a', { description: '抽一張牌', cost: 5 })]], one)).db, three = (await run([[raw('a', { description: '抽兩張牌' })]], two)).db;
    expect(toGameCards(two.cards, map, core)[0]).toMatchObject({ status: 'EFFECT_TESTED', card: { cost: 5, status: 'TESTED', art: 'assets/cards/a.png', effects: hit.effects } });
    expect(toGameCards(three.cards, map, core)[0]).toMatchObject({ status: 'EFFECT_UNMAPPED', card: { pendingText: '抽兩張牌', art: 'assets/cards/a.png' } });
    expect(map).toEqual(kept);
  });
});

describe('儲存庫裡的同步程式', () => {
  const setup = async () => {
    const root = await mkdtemp(join(tmpdir(), 'sync-'));
    for (const d of ['catalog', 'data/cards', 'data/sync', 'data/effects']) await mkdir(join(root, d), { recursive: true });
    await writeFile(join(root, 'data/sync/source.json'), JSON.stringify({ provider: 'folder', name: '目錄', path: 'catalog' }));
    await writeFile(join(root, 'data/effects/mappings.json'), JSON.stringify({ schemaVersion: 1, mappings: {} }));
    const put = (...cards: unknown[]) => writeFile(join(root, 'catalog/a.json'), JSON.stringify({ cards }));
    const go = async (...args: string[]) => { const out: string[] = []; const code = await main(args, root, {}, (s) => out.push(s)); return { code, text: out.join('\n') }; };
    return { root, put, go, repo: () => readRepo(join(root, 'data/cards')) };
  };
  it('更新、失敗不動資料、還原', async () => {
    const t = await setup();
    await t.put(raw('a')); expect((await t.go()).code).toBe(0);
    await t.put(raw('a', { cost: 4 }), raw('b')); await t.go();
    expect((await t.repo()).meta).toMatchObject({ version: 2, added: 1, modified: 1, counts: { total: 2, active: 2 } });
    const file = join(t.root, 'data/cards/cards.json'), good = await readFile(file, 'utf8');
    await t.put(raw('a'), raw('a')); expect(await t.go()).toMatchObject({ code: 1, text: expect.stringContaining('代號重複') });
    expect(await readFile(file, 'utf8')).toBe(good);
    expect((await t.go('--rollback')).code).toBe(0);
    const r = await t.repo();
    expect(r.db).toMatchObject({ version: 3, cards: [{ cardId: 'a', cost: 2 }] }); expect(r.history.entries.map((e) => [e.to, e.reason])).toEqual([[3, 'rollback'], [2, 'sync'], [1, 'sync']]);
    expect(await listVersions(join(t.root, 'data/cards'))).toEqual([2, 1]);
  });
  it('工坊「全部匯出」的作品包和 CSV 範本都能直接放；看不懂的效果標成沒做', async () => {
    const t = await setup(), pack = buildPack('我的作品包', [mk('w_car', { set: 'workshop', status: 'EFFECT_IMPLEMENTED', look: { style: 'b_crayon', sounds: { enter: 'u_gone' } } })], [], true);
    await writeFile(join(t.root, 'catalog/我的作品包.json'), JSON.stringify(pack)); await writeFile(join(t.root, 'catalog/卡.csv'), '名稱,國家,兵種,費用,效果\n怪獸,德國,步兵,3,噴火');
    expect((await t.go()).code).toBe(0);
    const g = toGameCards((await t.repo()).db.cards, {}, core);
    expect(g.map((x) => x.status).sort()).toEqual(['EFFECT_IMPLEMENTED', 'EFFECT_UNMAPPED']);
    expect(g.find((x) => x.source.cardId === 'w_car')?.card?.look).toEqual({ style: 'b_crayon' });
    // 同一台裝置的工坊已經有這張時，清單不會出現兩張；代號和內建卡一樣的不收
    const db = core.with([mk('w_car'), mk('s_w_car')]); expect(queryCards(db, {}).filter((c) => c.id.endsWith('w_car')).map((c) => c.id)).toEqual(['w_car']);
    expect(toGameCards([src('jp_inf')], {}, core)[0]).toMatchObject({ card: null, missing: ['代號和內建卡重複'] });
  });
  it('卡牌用到的音效和特效跟著同步；沒用到的不收；作品改了，卡也算有改', async () => {
    const t = await setup(), sound = (byte: number) => ({ id: 'u_mine', type: 'sound', name: '砰', updatedAt: byte, sound: { kind: 'sample', mime: 'audio/wav', data: new Uint8Array([byte, 2, 3]).buffer, vol: 1, start: 0, end: 1, rate: 1 } }) as unknown as LibraryItem;
    const car = mk('w_car', { status: 'EFFECT_IMPLEMENTED', look: { style: 'u_gone', sounds: { enter: 'u_mine' }, fx: { death: 'u_boom' } } });
    const put = (...items: LibraryItem[]) => writeFile(join(t.root, 'catalog/我的卡牌.json'), JSON.stringify(buildPack('x', [car], items, true)));
    await put(sound(1), fx('u_boom') as unknown as LibraryItem, fx('u_other') as unknown as LibraryItem);
    const first = await t.go(); expect(first).toMatchObject({ code: 0, text: expect.stringContaining('不在檔案裡') });
    const { db } = await t.repo(); expect(db.items.map((i) => i.id)).toEqual(['u_boom', 'u_mine']);
    expect(toGameCards(db.cards, {}, core, db.items)[0]?.card?.look).toEqual({ sounds: { enter: 'u_mine' }, fx: { death: 'u_boom' } });
    const s = openMedia(db.items).find((i) => i.id === 'u_mine'); expect(s?.type === 'sound' && s.sound.kind === 'sample' && [...new Uint8Array(s.sound.data)]).toEqual([1, 2, 3]);
    await put(sound(9), fx('u_boom') as unknown as LibraryItem); expect((await t.go()).text).toContain('音效、特效和樣式');
    await put({ ...sound(9), sound: { kind: 'sample' } } as unknown as LibraryItem); expect(await t.go()).toMatchObject({ code: 1 }); expect((await t.repo()).db.version).toBe(2);
  });
  it('只看差異時不寫檔；空資料夾也正常', async () => {
    const t = await setup();
    expect(await new CardSyncService(new FolderProvider('x', join(t.root, 'catalog'), core)).fetchAll()).toEqual({ cards: [], items: [], notes: [] });
    await t.put(raw('a')); expect((await t.go('--dry-run')).text).toContain('新增 1'); expect((await t.repo()).db.version).toBe(0);
  });
  it('專案裡的資料庫是完整的，對應檔裡的卡都存在而且能用', async () => {
    const { db } = await readRepo('data/cards'), { mappings } = JSON.parse(await readFile('data/effects/mappings.json', 'utf8')) as { mappings: Record<string, EffectMapping> };
    const game = new Map(toGameCards(db.cards, mappings, core).map((g) => [g.source.cardId, g]));
    for (const [id, m] of Object.entries(mappings)) if (game.get(id)?.source.description === m.forDescription) expect(game.get(id)?.missing, id).toEqual([]);
  });
});
