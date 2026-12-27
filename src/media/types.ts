/**
 * 作品庫的型別：聲音、音樂、特效、卡面樣式、背景圖片和遊戲主題。
 * 這裡全部是資料，不影響規則；規則引擎不會讀這個資料夾。
 */
export const WAVES = ['sine', 'triangle', 'square', 'sawtooth', 'noise'] as const;
export type Wave = (typeof WAVES)[number];

/** 合成音效的一層；一個音效最多疊四層 */
export interface SynthLayer { wave: Wave; from: number; to: number; at: number; dur: number; vol: number }
export interface SynthSound { kind: 'synth'; layers: SynthLayer[] }
/** 錄音或上傳的聲音。start、end 是秒，end 0 代表播到底；rate 改變高低和快慢 */
export interface SampleSound { kind: 'sample'; mime: string; data: ArrayBuffer; vol: number; start: number; end: number; rate: number }
export type Sound = SynthSound | SampleSound;

export const SCALES = ['major', 'minor', 'penta', 'march'] as const;
export type ScaleId = (typeof SCALES)[number];
export const LEAD_ROWS = 10, BASS_ROWS = 7, DRUM_ROWS = 4, STEPS_PER_BAR = 16, MAX_BARS = 8;
/** 格子譜。每一格是一個位元遮罩：第 n 個位元代表第 n 列有音 */
export interface Song {
  kind: 'song'; bpm: number; bars: number; root: number; scale: ScaleId;
  leadWave: Exclude<Wave, 'noise'>;
  lead: number[]; bass: number[]; drums: number[];
}
export interface MusicFile { kind: 'file'; mime: string; data: ArrayBuffer; vol: number }
export type Music = Song | MusicFile;

export const SHAPES = ['spark', 'dot', 'smoke', 'star', 'ring', 'heart', 'bolt', 'paper', 'drawn'] as const;
export type FxShape = (typeof SHAPES)[number];
export const TRAVELS = ['none', 'straight', 'arc', 'beam'] as const;
export type FxTravel = (typeof TRAVELS)[number];
export interface Fx {
  shape: FxShape; colors: string[]; count: number; size: number; speed: number;
  /** 0 到 360 度，360 是往四面八方 */
  spread: number;
  /** 正的往下掉，負的往上飄 */
  gravity: number; life: number; spin: number; glow: boolean;
  /** 攻擊時怎麼從攻擊者飛到目標 */
  travel: FxTravel;
  shake: number; flash: string | null;
  /** shape 是 drawn 時用的圖 */
  sprite: string | null;
}

export const FONTS = ['sans', 'kai', 'round', 'ming'] as const;
export type FontId = (typeof FONTS)[number];
export const EDGES = ['none', 'thin', 'thick', 'dash', 'soft', 'wobble'] as const;
export type EdgeId = (typeof EDGES)[number];
export const PATTERNS = ['none', 'lines', 'grid', 'dots'] as const;
export type PatternId = (typeof PATTERNS)[number];
export const LAYOUTS = ['classic', 'picture', 'poster'] as const;
export type LayoutId = (typeof LAYOUTS)[number];
export interface CardStyle { layout: LayoutId; paper: string; ink: string; cost: string; line: string; font: FontId; edge: EdgeId; pattern: PatternId }

export const CUES = ['card', 'move', 'hit', 'boom', 'heal', 'counter', 'turn', 'win', 'lose'] as const;
export type Cue = (typeof CUES)[number];
export const FX_SLOTS = ['enter', 'attack', 'death', 'heal'] as const;
export type FxSlot = (typeof FX_SLOTS)[number];
export const MUSIC_SLOTS = ['menu', 'battle', 'results'] as const;
export type MusicSlot = (typeof MUSIC_SLOTS)[number];
/** 依序或隨機播放的歌單；只放一首歌時直接寫代號 */
export interface Playlist { ids: string[]; shuffle: boolean }
export const MAX_PLAYLIST = 30;
/** 哪個畫面用哪張背景圖片。all 給沒有另外指定的畫面用 */
export const SCREENS = ['all', 'menu', 'decks', 'setup', 'battle', 'results'] as const;
export type ScreenSlot = (typeof SCREENS)[number];
/** 背景圖片。x、y 是裁切時要留住的位置（百分比）；dim 是蓋上去的暗色，0 到 0.9；bright 是圖裡最亮處的亮度，0 到 1 */
export interface Picture { src: string; x: number; y: number; dim: number; bright: number }
/** 戰場的顏色和底圖 */
export interface BoardLook { table: string; map: string; line: string; image: string | null }

/** 指到作品庫裡的東西；NONE 是刻意不要，沒寫就用內建預設 */
export const NONE = 'none';
export interface Theme {
  music: Partial<Record<MusicSlot, string | Playlist>>;
  sounds: Partial<Record<Cue, string>>;
  fx: Partial<Record<FxSlot, string>>;
  /** 沒有指定樣式的卡用這個 */
  style: string | null;
  board: BoardLook | null;
  /** 1.9.0 加入；更早的主題沒有這一欄，讀進來時由 openTheme 補上 */
  screens: Partial<Record<ScreenSlot, string>>;
}

interface Base<T extends string> { id: string; type: T; name: string; updatedAt: number }
export type SoundItem = Base<'sound'> & { sound: Sound };
export type MusicItem = Base<'music'> & { music: Music };
export type FxItem = Base<'fx'> & { fx: Fx };
export type StyleItem = Base<'style'> & { style: CardStyle };
export type ImageItem = Base<'image'> & { image: Picture };
export type ThemeItem = Base<'theme'> & { theme: Theme };
export type LibraryItem = SoundItem | MusicItem | FxItem | StyleItem | ImageItem | ThemeItem;
export type ItemType = LibraryItem['type'];
export type ItemOf<T extends ItemType> = Extract<LibraryItem, { type: T }>;
/** 使用者的作品一律用 u_ 開頭，內建的用 b_，兩邊不會撞在一起 */
export const THEME_ID = 'u_theme';
export const emptyTheme = (): Theme => ({ music: {}, sounds: {}, fx: {}, style: null, board: null, screens: {} });
export const openTheme = (t: Theme): Theme => ({ ...emptyTheme(), ...t });

export const MAX_SOUND_BYTES = 3 * 1024 * 1024, MAX_MUSIC_BYTES = 20 * 1024 * 1024, MAX_IMAGE_CHARS = 1_500_000;
