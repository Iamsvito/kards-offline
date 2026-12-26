import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { loadBuiltinCards } from '../../src/cards/CardLoader';
import { MemoryStore, openStore } from '../../src/storage/Database';
import { migrateMatch, restore, SaveManager, type MatchMeta } from '../../src/storage/SaveManager';
import { config, core, mk, newGame } from '../helpers';
import { GameEngine } from '../../src/engine/GameEngine';

const meta: MatchMeta = { mode: 'training', names: ['甲', '乙'], seats: ['human', 'normal'], startedAt: 1 };
const some = () => { const g = newGame(); for (let i = 0; i < 6; i++) g.dispatch({ type: 'END_TURN', player: g.state.active }); return g; };

describe('存檔', () => {
  it('資料庫從舊版本升級，原本的資料還在', async () => {
    const v1 = await openStore('up', 1); await v1.put('decks', { id: 'd' });
    (v1 as unknown as { db: IDBDatabase }).db.close();
    const v2 = await openStore('up', 2);
    expect(await v2.get('decks', 'd')).toEqual({ id: 'd' });
    await v2.put('replays', { id: 'r' }); expect(await v2.all('replays')).toHaveLength(1);
  });
  it('存對局、讀回來局面一模一樣；結束的對局不會再讀出來', async () => {
    const m = new SaveManager(await openStore('a'), core), g = some();
    await m.saveCurrent(g, meta);
    const r = await m.loadCurrent();
    expect(r?.restored).toMatchObject({ dropped: 0, changed: false });
    expect(r?.restored.engine.state).toEqual(g.state);
    g.dispatch({ type: 'CONCEDE', player: 0 }); await m.clearCurrent(); await m.saveReplay(g, meta);
    expect(await m.loadCurrent()).toBeNull();
    expect((await m.listReplays())[0]?.result).toMatchObject({ winner: 1, reason: 'concede' });
  });
  it('紀錄後半壞掉時救回前面；整份壞掉時改用備份', async () => {
    const store = new MemoryStore(), m = new SaveManager(store, core), g = some();
    const rec = m.record(g, meta);
    const broken = { ...rec, actions: [...rec.actions.slice(0, 5), { type: 'MOVE', player: 0, uid: 'x' } as const, ...rec.actions.slice(5)] };
    expect(restore(broken, core)?.engine.actions).toHaveLength(5);
    await m.saveCurrent(g, meta); await m.saveCurrent(g, meta);
    await store.put('matches', { id: 'current' });
    expect((await m.loadCurrent())?.record.id).toBe('backup');
  });
  it('舊版存檔會升級，不認得的版本回傳 null', () => {
    const rec = { ...new SaveManager(new MemoryStore(), core).record(some(), meta), saveVersion: 1 } as Record<string, unknown>;
    delete rec.customCards; delete rec.result;
    expect(migrateMatch(rec)).toMatchObject({ saveVersion: 2, customCards: [], result: null });
    expect(migrateMatch({ ...rec, saveVersion: 99 })).toBeNull();
    expect(migrateMatch(null)).toBeNull();
  });
  it('用到匯入卡的對局，刪掉那張卡之後還能重播', () => {
    const db = loadBuiltinCards().with([mk('x_mine', { set: 'imported' })]);
    const cfg = config(3); cfg.decks[0] = { hq: 'hq_de_1', cards: { x_mine: 39 } };
    const g = new GameEngine(cfg, db);
    const rec = new SaveManager(new MemoryStore(), core).record(g, meta);
    expect(rec.customCards.map((c) => c.id)).toEqual(['x_mine']);
    expect(restore(rec, core)?.engine.state).toEqual(g.state);
  });
});
