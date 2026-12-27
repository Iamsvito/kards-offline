import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { validateCard } from '../../src/cards/CardValidator';
import { BUILTIN_FX, BUILTIN_MUSIC, BUILTIN_SOUNDS, BUILTIN_STYLES, DEFAULT_FX, DEFAULT_MUSIC, DEFAULT_SOUNDS } from '../../src/media/builtin';
import { fxFor, soundsFor } from '../../src/media/cues';
import { buildPack, readPack, themeRefs, type Pack } from '../../src/media/pack';
import { playlistOf, songIds, TrackOrder } from '../../src/media/playlist';
import { ParticleField } from '../../src/media/particles';
import { pictureFor } from '../../src/app/media';
import { useLibrary } from '../../src/app/libraryStore';
import { contrast, darken, dimFor, pictureContrast } from '../../src/media/style';
import { degreeToMidi } from '../../src/media/synth';
import { emptyTheme, THEME_ID, type ImageItem, type LibraryItem, type Theme } from '../../src/media/types';
import { whyBadItem } from '../../src/media/validate';
import { openStore } from '../../src/storage/Database';
import { core, lcg, mk } from '../helpers';

const builtin = [...BUILTIN_SOUNDS, ...BUILTIN_MUSIC, ...BUILTIN_FX, ...BUILTIN_STYLES];
const own = <T extends LibraryItem>(i: T, id = `u_${i.id.slice(2)}`): T => ({ ...i, id });
const wav: LibraryItem = { id: 'u_boom', type: 'sound', name: '砰', updatedAt: 1, sound: { kind: 'sample', mime: 'audio/webm', data: new Uint8Array([1, 2, 250, 0, 9]).buffer, vol: 1, start: 0, end: 0, rate: 1 } };
const pic: ImageItem = { id: 'u_sky', type: 'image', name: '天空', updatedAt: 1, image: { src: 'data:image/png;base64,AAAA', x: 50, y: 20, dim: 0.4, bright: 0.8 } };
const card = mk('w_a', { name: '我的坦克', look: { style: 'u_crayon', sounds: { enter: 'u_boom', death: 'none' }, fx: { attack: 'u_fx_hearts' } } });

describe('作品庫', () => {
  it('內建作品都通過同一套檢查，預設值都找得到', () => {
    for (const i of builtin) expect(whyBadItem(own(i)), i.name).toBeNull();
    const ids = new Set(builtin.map((i) => i.id)); expect(ids.size).toBe(builtin.length);
    for (const id of [...Object.values(DEFAULT_FX), ...Object.values(DEFAULT_MUSIC), ...Object.values(DEFAULT_SOUNDS)]) expect(ids.has(id), id).toBe(true);
    for (const s of BUILTIN_STYLES) expect(contrast(s.style.paper, s.style.ink), s.name).toBeGreaterThan(4.5);
  });
  it('壞資料會被擋下', () => {
    const fx = own(BUILTIN_FX[0]!), style = own(BUILTIN_STYLES[1]!);
    const bad: unknown[] = [
      null, { ...fx, id: 'b_fx_dust' }, { ...fx, extra: 1 }, { ...fx, name: '' }, { ...fx, fx: { ...fx.fx, count: 9999 } }, { ...fx, fx: { ...fx.fx, colors: ['red;}'] } },
      { ...fx, fx: { ...fx.fx, sprite: 'data:image/svg+xml;base64,AAAA' } }, { ...fx, fx: { ...fx.fx, sprite: 'https://example.com/a.png' } },
      { ...style, style: { ...style.style, paper: 'url(x)' } }, { ...style, style: { ...style.style, font: 'x' } },
      { ...wav, sound: { ...(wav as { sound: object }).sound, mime: 'text/html' } }, { ...wav, sound: { ...(wav as { sound: object }).sound, data: 'abc' } },
      { ...own(BUILTIN_MUSIC[0]!), music: { ...BUILTIN_MUSIC[0]!.music, bpm: 0 } }, { ...own(BUILTIN_MUSIC[0]!), music: { ...BUILTIN_MUSIC[0]!.music, lead: [1] } },
      { id: THEME_ID, type: 'theme', name: 'x', updatedAt: 0, theme: { ...emptyTheme(), sounds: { hit: '../x' } } }, { id: 'u_x', type: 'theme', name: 'x', updatedAt: 0, theme: emptyTheme() },
      { ...pic, image: { ...pic.image, src: 'https://example.com/a.png' } }, { ...pic, image: { ...pic.image, src: 'data:image/svg+xml;base64,AAAA' } }, { ...pic, image: { ...pic.image, dim: 1 } }, { ...pic, image: { ...pic.image, css: 'x' } },
      ...[{ screens: { menu: 'url(x)' } }, { screens: { nowhere: 'u_a' } }, { music: { menu: { ids: [], shuffle: false } } }, { music: { menu: { ids: ['u_a', 'u_a'], shuffle: false } } }, { music: { menu: { ids: ['none'], shuffle: false } } }, { music: { menu: { ids: ['u_a'] } } }]
        .map((t) => ({ id: THEME_ID, type: 'theme', name: 'x', updatedAt: 0, theme: { ...emptyTheme(), ...t } })),
    ];
    bad.forEach((b, i) => expect(whyBadItem(b), `第 ${i} 筆`).not.toBeNull());
  });
  it('卡牌外觀只收作品代號', () => {
    expect(validateCard(card, core)).toEqual([]);
    for (const look of [{ style: 'x' }, { sounds: { hit: 'u_a' } }, { fx: { enter: 'javascript:1' } }, { css: 'x' }]) expect(validateCard({ ...card, look }, core)).not.toEqual([]);
    expect(validateCard({ ...card, art: 'data:image/png;base64,AA"onerror=' }, core)).not.toEqual([]);
  });
  it('舊資料庫升級後多了作品庫，聲音檔原樣存回來', async () => {
    const v2 = await openStore('lib', 2); await v2.put('cards', { id: 'c' }); (v2 as unknown as { db: IDBDatabase }).db.close();
    const s = await openStore('lib'); await s.put('library', wav);
    expect(await s.get('cards', 'c')).toEqual({ id: 'c' });
    const back = await s.get<typeof wav>('library', 'u_boom');
    expect([...new Uint8Array((back as unknown as { sound: { data: ArrayBuffer } }).sound.data)]).toEqual([1, 2, 250, 0, 9]);
  });
});
describe('作品包', () => {
  const lib = [own(BUILTIN_STYLES[1]!), own(BUILTIN_FX[7]!), wav, own(BUILTIN_MUSIC[0]!)];
  it('單張卡只帶用到的作品，匯出再匯入完全一樣', () => {
    const text = JSON.stringify(buildPack('測試', [card], lib, false)), r = readPack(JSON.parse(text) as Pack, core);
    expect(r.errors).toEqual([]); expect(r.items.map((i) => i.id).sort()).toEqual(['u_boom', 'u_crayon', 'u_fx_hearts']);
    expect(r.items.find((i) => i.id === 'u_boom')).toEqual(wav);
    expect(r.cards[0]).toMatchObject({ id: 'w_a', look: card.look, status: 'EFFECT_IMPLEMENTED' });
  });
  it('整包帶主題，但不會自動套用；壞的那件不影響其他件', () => {
    const theme = { ...emptyTheme(), music: { battle: 'u_camp' } };
    const p = buildPack('全部', [card, { ...card, id: 'BAD ID' }], [...lib, { id: THEME_ID, type: 'theme', name: '我的主題', updatedAt: 1, theme }], true);
    p.items.push({ id: 'u_evil', type: 'fx', name: '壞', updatedAt: 0, fx: { shape: 'x' } }, null);
    const r = readPack(JSON.parse(JSON.stringify(p)) as Pack, core);
    expect(r.items).toHaveLength(4); expect(r.theme).toEqual(theme); expect(r.cards).toHaveLength(1); expect(r.errors).toHaveLength(3);
    expect(readPack({ ...p, version: 9 }, core).errors[0]).toContain('版本');
  });
});
describe('背景圖片和主題', () => {
  const old = { music: { battle: 'u_camp' }, sounds: {}, fx: {}, style: null, board: null };
  it('1.8.0 存的主題讀得進來，原本的設定都在', async () => {
    const s = await openStore('old-theme'); await s.put('library', { id: THEME_ID, type: 'theme', name: '我的主題', updatedAt: 1, theme: old } as { id: string });
    await useLibrary.getState().load(s); expect(useLibrary.getState().theme).toEqual({ ...old, screens: {} });
    const p = { ...buildPack('舊', [], [], true), items: [{ id: THEME_ID, type: 'theme', name: '我的主題', updatedAt: 1, theme: old }] };
    expect(readPack(p, core)).toMatchObject({ errors: [], theme: { ...old, screens: {} } });
  });
  it('播放清單和背景圖片跟著整包匯出再匯入', () => {
    const theme: Theme = { ...emptyTheme(), music: { menu: { ids: ['u_camp', 'b_camp'], shuffle: true } }, screens: { all: 'u_sky', battle: 'none' } };
    const r = readPack(JSON.parse(JSON.stringify(buildPack('全部', [], [pic, { id: THEME_ID, type: 'theme', name: '我的主題', updatedAt: 1, theme }], true))) as Pack, core);
    expect(r.errors).toEqual([]); expect(r.items).toEqual([pic]); expect(r.theme).toEqual(theme);
    expect(themeRefs(theme).sort()).toEqual(['b_camp', 'u_camp', 'u_sky']);
  });
  it('每個畫面先用自己的圖，沒有就用「所有畫面」的；可以單獨不要；圖被刪掉不會壞', () => {
    const other = { ...pic.image, x: 0 }, find = (id: string) => ({ u_sky: pic.image, u_other: other })[id], t: Theme = { ...emptyTheme(), screens: { all: 'u_sky', menu: 'u_other', battle: 'none', results: 'u_deleted' } };
    expect(pictureFor('menu', t, find)).toBe(other); expect(pictureFor('settings', t, find)).toBe(pic.image); expect(pictureFor('collection', t, find)).toBe(pic.image);
    expect(pictureFor('battle', t, find)).toBeNull(); expect(pictureFor('replay', t, find)).toBeNull(); expect(pictureFor('results', t, find)).toBe(pic.image);
    expect(pictureFor('menu', emptyTheme(), find)).toBeNull();
  });
  it('再亮的圖，自動調暗後字都看得清楚；暗的圖不會多壓', () => {
    for (let b = 0; b <= 1; b += 0.05) expect(pictureContrast({ bright: b, dim: dimFor(b) }), String(b)).toBeGreaterThanOrEqual(4.5);
    expect(dimFor(0.1)).toBe(0.2);
  });
});
describe('播放清單的順序', () => {
  it('照順序播，播完從頭；可以從指定的那首開始', () => {
    const o = new TrackOrder(['a', 'b', 'c'], false); expect([o.now, o.next(), o.next(), o.next()]).toEqual(['a', 'b', 'c', 'a']);
    const m = new TrackOrder(['a', 'b', 'c'], false, 1); expect([m.now, m.next(), m.next()]).toEqual(['b', 'c', 'a']);
  });
  it('隨機時每一輪每首一次，換輪也不會連播同一首', () => {
    for (let seed = 1; seed < 60; seed++) {
      const o = new TrackOrder(['a', 'b', 'c', 'd'], true, seed % 2 ? 2 : undefined, lcg(seed)), all = [o.now]; for (let i = 0; i < 39; i++) all.push(o.next());
      if (seed % 2) expect(all[0]).toBe('c');
      for (let i = 0; i < 40; i += 4) expect([...all.slice(i, i + 4)].sort()).toEqual(['a', 'b', 'c', 'd']);
      all.forEach((x, i) => { if (i) expect(x).not.toBe(all[i - 1]); });
    }
  });
  it('一首、多首、沒有歌的寫法互換', () => {
    expect([playlistOf([], true), playlistOf(['u_a'], true), playlistOf(['u_a', 'u_b'], true)]).toEqual([undefined, 'u_a', { ids: ['u_a', 'u_b'], shuffle: true }]);
    expect([songIds(undefined), songIds('none'), songIds('u_a'), songIds({ ids: ['u_a', 'u_b'], shuffle: false })]).toEqual([[], [], ['u_a'], ['u_a', 'u_b']]);
  });
});
describe('音效和特效的挑選', () => {
  const find = (id: string) => (id === 'w_a' ? card : core.find(id)), t = emptyTheme();
  it('沒有自訂時用預設，一次行動只播最重要的一個', () => {
    expect(soundsFor([{ type: 'ATTACK', player: 0, uid: 'a', cardId: 'de_mg', target: 'b' }, { type: 'DAMAGE', player: 1, target: 'b', amount: 1 }, { type: 'DEATH', player: 1, uid: 'b', cardId: 'de_mg' }], 0, find, t)).toEqual([{ ref: 'b_boom', delay: 0 }]);
    expect(soundsFor([{ type: 'GAME_OVER', player: 1 }], 0, find, t)[0]?.ref).toBe('b_lose');
    expect(soundsFor([], 0, find, t)).toEqual([]);
  });
  it('卡牌自己的聲音優先；設成無聲就真的沒聲音；主題可以換掉預設', () => {
    expect(soundsFor([{ type: 'DEPLOY', player: 0, uid: 'a', cardId: 'w_a' }], 0, find, t)).toEqual([{ ref: 'u_boom', delay: 0 }]);
    expect(soundsFor([{ type: 'DEATH', player: 0, uid: 'a', cardId: 'w_a' }], 0, find, t)).toEqual([]);
    expect(soundsFor([{ type: 'MOVE', player: 0, uid: 'a', cardId: 'de_mg' }], 0, find, { ...t, sounds: { move: 'u_boom' } })[0]?.ref).toBe('u_boom');
  });
  it('特效畫在對的地方：攻擊從攻擊者飛到目標，指令畫在每個被打到的目標', () => {
    expect(fxFor([{ type: 'ATTACK', player: 0, uid: 'a', cardId: 'w_a', target: 'hq1' }], find, t)).toEqual([{ ref: 'u_fx_hearts', at: 'hq1', from: 'a', delay: 0 }]);
    const order = mk('w_o', { type: 'order', look: { fx: { enter: 'b_fx_thunder' } } }), f2 = (id: string) => (id === 'w_o' ? order : find(id));
    const r = fxFor([{ type: 'ORDER', player: 0, cardId: 'w_o' }, { type: 'DAMAGE', player: 1, target: 'x', amount: 1 }, { type: 'DAMAGE', player: 1, target: 'y', amount: 1 }], f2, t);
    expect(r.map((c) => c.at)).toEqual(['x', 'y']);
    expect(fxFor([{ type: 'ORDER', player: 0, cardId: 'w_o' }], f2, t)[0]?.at).toBe('center');
    expect(fxFor([{ type: 'DEATH', player: 0, uid: 'a', cardId: 'de_mg' }], find, { ...t, fx: { death: 'none' } })).toEqual([]);
  });
});
describe('特效、音階和顏色', () => {
  it('粒子會散開、結束，而且有數量上限', () => {
    for (const i of BUILTIN_FX) {
      const f = new ParticleField(lcg(3)); f.play(i.fx, { x: 100, y: 100 }, { x: 0, y: 0 });
      let peak = 0, steps = 0; while (f.busy && steps++ < 400) { f.step(1 / 60); peak = Math.max(peak, f.size); }
      expect(peak, i.name).toBe(i.fx.count); expect(f.busy, `${i.name} 沒有結束`).toBe(false);
    }
    const f = new ParticleField(lcg(1)); for (let k = 0; k < 40; k++) f.play({ ...BUILTIN_FX[0]!.fx, count: 80 }, { x: 0, y: 0 }); f.step(0.01);
    expect(f.size).toBeLessThanOrEqual(700);
  });
  it('音階往上一列一定更高', () => { for (const s of ['major', 'minor', 'penta', 'march'] as const) for (let d = 1; d < 10; d++) expect(degreeToMidi(60, s, d)).toBeGreaterThan(degreeToMidi(60, s, d - 1)); });
  it('桌面顏色太亮會壓暗到字看得清楚', () => { for (const c of ['#ffffff', '#ffe4ec', '#ff0000', '#101010']) expect(contrast(darken(c), '#e6ece4')).toBeGreaterThanOrEqual(8.9); });
});
