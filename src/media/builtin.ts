import type { CardStyle, Cue, Fx, FxItem, FxSlot, MusicItem, MusicSlot, Song, SoundItem, StyleItem, SynthLayer, Wave } from './types';

/* ---------- 內建音效 ---------- */
const L = (wave: Wave, from: number, to: number, dur: number, vol: number, at = 0): SynthLayer => ({ wave, from, to, at, dur, vol });
const sound = (id: string, name: string, ...layers: SynthLayer[]): SoundItem => ({ id: `b_${id}`, type: 'sound', name, updatedAt: 0, sound: { kind: 'synth', layers } });
export const BUILTIN_SOUNDS: SoundItem[] = [
  sound('card', '出牌', L('noise', 3200, 1800, 0.09, 0.32)),
  sound('march', '行軍', L('noise', 700, 500, 0.12, 0.4), L('noise', 700, 450, 0.12, 0.34, 0.14)),
  sound('hit', '擊中', L('noise', 1500, 500, 0.16, 0.6), L('triangle', 170, 60, 0.14, 0.4)),
  sound('boom', '爆炸', L('noise', 900, 90, 0.6, 0.95), L('sine', 95, 32, 0.5, 0.7)),
  sound('heal', '修復', L('sine', 523, 659, 0.16, 0.22), L('sine', 784, 1046, 0.24, 0.2, 0.12)),
  sound('counter', '警報', L('square', 620, 310, 0.22, 0.13), L('square', 620, 310, 0.22, 0.11, 0.22)),
  sound('turn', '輪到你', L('triangle', 392, 392, 0.12, 0.22), L('triangle', 523, 523, 0.2, 0.22, 0.1)),
  sound('win', '勝利號角', L('triangle', 392, 392, 0.28, 0.26), L('triangle', 494, 494, 0.28, 0.26, 0.14), L('triangle', 587, 587, 0.28, 0.26, 0.28), L('triangle', 784, 784, 0.6, 0.28, 0.42)),
  sound('lose', '撤退', L('triangle', 330, 326, 0.34, 0.24), L('triangle', 294, 290, 0.34, 0.24, 0.18), L('triangle', 247, 243, 0.34, 0.24, 0.36), L('triangle', 196, 184, 0.7, 0.24, 0.54)),
  sound('cannon', '大砲', L('noise', 2400, 120, 0.42, 0.9), L('sine', 150, 38, 0.36, 0.8)),
  sound('rifle', '步槍', L('noise', 6000, 1500, 0.08, 0.6), L('noise', 1200, 300, 0.2, 0.22, 0.05)),
  sound('mg', '機槍', L('noise', 4200, 1400, 0.06, 0.5), L('noise', 4200, 1400, 0.06, 0.5, 0.09), L('noise', 4200, 1400, 0.06, 0.5, 0.18), L('noise', 4200, 1400, 0.07, 0.5, 0.27)),
  sound('plane', '俯衝', L('sawtooth', 880, 220, 0.8, 0.16), L('sawtooth', 890, 214, 0.8, 0.14)),
  sound('engine', '引擎', L('sawtooth', 62, 84, 0.7, 0.3), L('noise', 260, 420, 0.7, 0.3)),
  sound('laser', '雷射光', L('square', 1800, 180, 0.24, 0.16), L('sine', 2400, 240, 0.24, 0.2)),
  sound('jump', '蹦', L('square', 220, 740, 0.18, 0.16)),
  sound('coin', '叮噹', L('square', 988, 988, 0.08, 0.13), L('square', 1319, 1319, 0.3, 0.13, 0.08)),
  sound('splash', '水花', L('noise', 600, 5200, 0.12, 0.4), L('noise', 4200, 500, 0.4, 0.34, 0.1)),
];
export const DEFAULT_SOUNDS: Record<Cue, string> = { card: 'b_card', move: 'b_march', hit: 'b_hit', boom: 'b_boom', heal: 'b_heal', counter: 'b_counter', turn: 'b_turn', win: 'b_win', lose: 'b_lose' };

/* ---------- 內建音樂：譜寫成好讀的字串，載入時換成位元遮罩 ---------- */
/** 每個字是一格：. 是休止，0 到 9 是第幾列。多條譜疊在一起就是和聲 */
export const track = (...voices: string[]): number[] => {
  const rows = voices.map((v) => v.replace(/[\s|]/g, ''));
  return Array.from({ length: rows[0]?.length ?? 0 }, (_, i) => rows.reduce((m, r) => { const c = r[i]; return c === undefined || c === '.' ? m : m | (1 << Number(c)); }, 0));
};
const song = (id: string, name: string, s: Omit<Song, 'kind' | 'bars'>): MusicItem => ({ id: `b_${id}`, type: 'music', name, updatedAt: 0, music: { kind: 'song', bars: s.lead.length / 16, ...s } });
// 鼓：0 大鼓、1 小鼓、2 軍鼓滾奏、3 鈸
export const BUILTIN_MUSIC: MusicItem[] = [
  song('camp', '營地黃昏', {
    bpm: 84, root: 57, scale: 'minor', leadWave: 'triangle',
    lead: track('4...5...7.......|5...4...2.......|4...5...7...9...|8...7...5.......|4...5...7.......|5...4...2.......|2...4...5...4...|2...1...0.......'),
    bass: track('0.......4.......|5.......4.......|0.......4.......|3.......4.......|0.......4.......|5.......4.......|3.......4.......|0.......0.......'),
    drums: track('0...............|........1.......|0...............|........1.......|0...............|........1.......|0...............|........1...1...'),
  }),
  song('advance', '向前線推進', {
    bpm: 112, root: 55, scale: 'march', leadWave: 'square',
    lead: track('0..02...4...2...|0..02...4.......|3..35...7...5...|4..42...1.......|0..02...4...2...|0..02...7.......|5..54...3...1...|0...2...0.......'),
    bass: track('0...4...0...4...|0...4...0...4...|3...0...3...0...|4...1...4...1...|0...4...0...4...|0...4...0...4...|3...0...4...1...|0...4...0.......'),
    drums: track('0.......0.......|0.......0.......|0.......0.......|0.......0.......|0.......0.......|0.......0.......|0.......0.......|0.......0.......', '....1..1....1...|....1..1....1.1.|....1..1....1...|....1..1....1.1.|....1..1....1...|....1..1....1.1.|....1..1....1...|....1.1.1.1.1.1.', '................|................|................|................|3...............|................|................|................'),
  }),
  song('night', '夜間偵察', {
    bpm: 96, root: 52, scale: 'minor', leadWave: 'sine',
    lead: track('....4.......5...|....4...........|....7.......5...|....4.......2...', '................|............9...|................|................'),
    bass: track('0..0..0.0..0..0.|0..0..0.0..0..0.|5..5..5.5..5..5.|4..4..4.4..4..4.'),
    drums: track('0.......0.......|0.......0..0....|0.......0.......|0.......0..0....', '................|............2...|................|............2...'),
  }),
  song('paper', '紙上大戰', {
    bpm: 132, root: 60, scale: 'penta', leadWave: 'square',
    lead: track('0.2.4.2.5.4.2.0.|2.4.5.7.5...4...|0.2.4.2.5.4.2.0.|7.5.4.2.0.......'),
    bass: track('0...0...3...3...|4...4...3...4...|0...0...3...3...|4...4...0.......'),
    drums: track('0...0...0...0...|0...0...0...0...|0...0...0...0...|0...0...0.0.0...', '..1...1...1...1.|..1...1...1...1.|..1...1...1...1.|..1...1...1.1.1.'),
  }),
];
export const DEFAULT_MUSIC: Record<MusicSlot, string> = { menu: 'b_camp', battle: 'b_advance', results: 'b_camp' };

/* ---------- 內建特效 ---------- */
const BASE_FX: Fx = { shape: 'spark', colors: ['#ffd27a', '#f0803a'], count: 16, size: 10, speed: 170, spread: 360, gravity: 0, life: 0.6, spin: 0, glow: true, travel: 'none', shake: 0, flash: null, sprite: null };
const fx = (id: string, name: string, over: Partial<Fx>): FxItem => ({ id: `b_fx_${id}`, type: 'fx', name, updatedAt: 0, fx: { ...BASE_FX, ...over } });
export const BUILTIN_FX: FxItem[] = [
  fx('dust', '揚起塵土', { shape: 'smoke', colors: ['#b9ad92', '#8f866f'], count: 9, size: 20, speed: 70, gravity: -30, life: 0.7, glow: false }),
  fx('shot', '開火', { colors: ['#fff1b8', '#ffb347', '#d9532c'], count: 14, size: 9, speed: 210, life: 0.45, travel: 'straight' }),
  fx('boom', '大爆炸', { shape: 'smoke', colors: ['#ffdf80', '#f0803a', '#5b4a42'], count: 26, size: 28, speed: 170, life: 0.9, shake: 0.5, flash: '#fff3c9' }),
  fx('heal', '修復', { shape: 'star', colors: ['#7fe0a2', '#d6ffe2'], count: 10, size: 12, speed: 60, gravity: -140, life: 0.9 }),
  fx('shell', '砲彈落下', { shape: 'smoke', colors: ['#ffcf6b', '#8a5a3b', '#4b4038'], count: 20, size: 22, speed: 200, spread: 160, gravity: 260, life: 0.8, glow: false, travel: 'arc', shake: 0.35 }),
  fx('beam', '光束', { shape: 'dot', colors: ['#9be7ff', '#3aa0ff'], count: 18, size: 8, speed: 150, life: 0.5, travel: 'beam', flash: '#d8f4ff' }),
  fx('stars', '星星雨', { shape: 'star', colors: ['#ffe14d', '#ff8fc7', '#7fd4ff'], count: 24, size: 16, speed: 230, gravity: 320, life: 1.2, spin: 5, glow: false }),
  fx('hearts', '愛心', { shape: 'heart', colors: ['#ff5d7e', '#ffb0c4'], count: 12, size: 18, speed: 90, gravity: -120, life: 1.1, glow: false }),
  fx('thunder', '閃電', { shape: 'bolt', colors: ['#fff27a', '#ffffff'], count: 7, size: 34, speed: 120, life: 0.4, flash: '#ffffff', shake: 0.3 }),
  fx('confetti', '彩紙', { shape: 'paper', colors: ['#e2463b', '#f2c230', '#3f9a58', '#3677c9'], count: 34, size: 11, speed: 280, spread: 120, gravity: 420, life: 1.5, spin: 9, glow: false }),
  fx('ring', '衝擊波', { shape: 'ring', colors: ['#ffffff', '#9fc9ff'], count: 3, size: 70, speed: 0, life: 0.55 }),
];
export const DEFAULT_FX: Record<FxSlot, string> = { enter: 'b_fx_dust', attack: 'b_fx_shot', death: 'b_fx_boom', heal: 'b_fx_heal' };

/* ---------- 內建卡面樣式 ---------- */
const style = (id: string, name: string, s: CardStyle): StyleItem => ({ id: `b_${id}`, type: 'style', name, updatedAt: 0, style: s });
export const BUILTIN_STYLES: StyleItem[] = [
  style('staff', '參謀圖卡', { layout: 'classic', paper: '#f1f4ec', ink: '#17211c', cost: '#e2ad35', line: '#93a78b', font: 'sans', edge: 'none', pattern: 'none' }),
  style('crayon', '圖畫紙', { layout: 'picture', paper: '#fbf4dd', ink: '#3b2f2a', cost: '#f5b83d', line: '#4a3a32', font: 'kai', edge: 'wobble', pattern: 'none' }),
  style('notebook', '筆記本', { layout: 'picture', paper: '#fdfdf6', ink: '#22397a', cost: '#ff9c8f', line: '#8db3e2', font: 'round', edge: 'thin', pattern: 'lines' }),
  style('chalk', '黑板', { layout: 'picture', paper: '#2d4a3e', ink: '#f6f2e2', cost: '#f3d36b', line: '#dcd8c2', font: 'kai', edge: 'dash', pattern: 'none' }),
  style('comic', '漫畫', { layout: 'picture', paper: '#ffffff', ink: '#111111', cost: '#ffd500', line: '#111111', font: 'ming', edge: 'thick', pattern: 'dots' }),
  style('candy', '糖果', { layout: 'picture', paper: '#ffe4ec', ink: '#6b2347', cost: '#8edad3', line: '#f08db0', font: 'round', edge: 'soft', pattern: 'grid' }),
  style('poster', '海報', { layout: 'poster', paper: '#1d2430', ink: '#ffffff', cost: '#e8563f', line: '#1d2430', font: 'sans', edge: 'thick', pattern: 'none' }),
];
