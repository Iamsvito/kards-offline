import {
  BASS_ROWS, CUES, DRUM_ROWS, EDGES, FONTS, FX_SLOTS, LAYOUTS, LEAD_ROWS, MAX_BARS, MAX_IMAGE_CHARS, MAX_MUSIC_BYTES, MAX_PLAYLIST, MAX_SOUND_BYTES,
  MUSIC_SLOTS, NONE, PATTERNS, SCALES, SCREENS, SHAPES, STEPS_PER_BAR, THEME_ID, TRAVELS, WAVES,
  type LibraryItem,
} from './types';

type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown, lo: number, hi: number): boolean => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const int = (x: unknown, lo: number, hi: number): boolean => Number.isInteger(x) && num(x, lo, hi);
const oneOf = (list: readonly string[], x: unknown): boolean => typeof x === 'string' && list.includes(x);
export const isColor = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
/** 只收內嵌的點陣圖；SVG 能帶程式，所以不收 */
export const isImage = (x: unknown): x is string => typeof x === 'string' && x.length <= MAX_IMAGE_CHARS && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x);
export const isMediaId = (x: unknown): x is string => typeof x === 'string' && /^[bu]_[a-z0-9_]{1,40}$/.test(x);
export const isMediaRef = (x: unknown): x is string => x === NONE || isMediaId(x);
export const AUDIO_MIME = /^(audio\/(mpeg|mp3|wav|x-wav|wave|vnd\.wave|ogg|webm|mp4|m4a|x-m4a|aac|flac|x-flac)|video\/(webm|mp4))$/;

/** 多出來的欄位一律擋下，和卡牌檢查的作法一樣 */
const only = (o: Raw, keys: readonly string[]): boolean => Object.keys(o).every((k) => keys.includes(k));
const refs = (o: unknown, keys: readonly string[]): boolean => isObj(o) && only(o, keys) && Object.values(o).every(isMediaRef);

function badSound(s: unknown): string | null {
  if (!isObj(s)) return '聲音格式不對';
  if (s.kind === 'synth') {
    const ok = only(s, ['kind', 'layers']) && Array.isArray(s.layers) && s.layers.length >= 1 && s.layers.length <= 4
      && (s.layers as unknown[]).every((l) => isObj(l) && only(l, ['wave', 'from', 'to', 'at', 'dur', 'vol']) && oneOf(WAVES, l.wave) && num(l.from, 20, 12000) && num(l.to, 20, 12000) && num(l.at, 0, 2) && num(l.dur, 0.02, 2) && num(l.vol, 0, 1));
    return ok ? null : '合成音效的數值不對';
  }
  if (s.kind !== 'sample') return '聲音種類不認得';
  if (!only(s, ['kind', 'mime', 'data', 'vol', 'start', 'end', 'rate']) || typeof s.mime !== 'string' || !AUDIO_MIME.test(s.mime)) return '聲音檔的格式不支援';
  if (!(s.data instanceof ArrayBuffer) || s.data.byteLength === 0 || s.data.byteLength > MAX_SOUND_BYTES) return '聲音檔太大或是空的';
  return num(s.vol, 0, 2) && num(s.start, 0, 600) && num(s.end, 0, 600) && num(s.rate, 0.25, 4) ? null : '聲音的數值不對';
}
function badMusic(m: unknown): string | null {
  if (!isObj(m)) return '音樂格式不對';
  if (m.kind === 'file') {
    if (!only(m, ['kind', 'mime', 'data', 'vol']) || typeof m.mime !== 'string' || !AUDIO_MIME.test(m.mime)) return '音樂檔的格式不支援';
    if (!(m.data instanceof ArrayBuffer) || m.data.byteLength === 0 || m.data.byteLength > MAX_MUSIC_BYTES) return '音樂檔太大或是空的';
    return num(m.vol, 0, 2) ? null : '音量不對';
  }
  if (m.kind !== 'song' || !only(m, ['kind', 'bpm', 'bars', 'root', 'scale', 'leadWave', 'lead', 'bass', 'drums'])) return '音樂種類不認得';
  if (!int(m.bpm, 40, 240) || !int(m.bars, 1, MAX_BARS) || !int(m.root, 36, 84) || !oneOf(SCALES, m.scale) || m.leadWave === 'noise' || !oneOf(WAVES, m.leadWave)) return '曲子的設定不對';
  const track = (t: unknown, rows: number): boolean => Array.isArray(t) && t.length === (m.bars as number) * STEPS_PER_BAR && t.every((x) => int(x, 0, 2 ** rows - 1));
  return track(m.lead, LEAD_ROWS) && track(m.bass, BASS_ROWS) && track(m.drums, DRUM_ROWS) ? null : '曲子的音符不對';
}
function badFx(f: unknown): string | null {
  if (!isObj(f) || !only(f, ['shape', 'colors', 'count', 'size', 'speed', 'spread', 'gravity', 'life', 'spin', 'glow', 'travel', 'shake', 'flash', 'sprite'])) return '特效格式不對';
  if (!oneOf(SHAPES, f.shape) || !oneOf(TRAVELS, f.travel)) return '特效的形狀或飛行方式不認得';
  if (!Array.isArray(f.colors) || f.colors.length < 1 || f.colors.length > 5 || !f.colors.every(isColor)) return '特效的顏色不對';
  if (!(f.flash === null || isColor(f.flash)) || typeof f.glow !== 'boolean') return '特效的閃光設定不對';
  if (!(f.sprite === null || isImage(f.sprite))) return '特效的圖片不對';
  return int(f.count, 1, 80) && num(f.size, 2, 80) && num(f.speed, 0, 600) && num(f.spread, 0, 360) && num(f.gravity, -800, 800) && num(f.life, 0.15, 2.5) && num(f.spin, 0, 12) && num(f.shake, 0, 1) ? null : '特效的數值不對';
}
function badStyle(s: unknown): string | null {
  const ok = isObj(s) && only(s, ['layout', 'paper', 'ink', 'cost', 'line', 'font', 'edge', 'pattern']) && oneOf(LAYOUTS, s.layout) && oneOf(FONTS, s.font) && oneOf(EDGES, s.edge) && oneOf(PATTERNS, s.pattern)
    && [s.paper, s.ink, s.cost, s.line].every(isColor);
  return ok ? null : '卡面樣式的設定不對';
}
function badImage(p: unknown): string | null {
  const ok = isObj(p) && only(p, ['src', 'x', 'y', 'dim', 'bright']) && isImage(p.src) && num(p.x, 0, 100) && num(p.y, 0, 100) && num(p.dim, 0, 0.9) && num(p.bright, 0, 1);
  return ok ? null : '背景圖片太大或格式不對';
}
const isPlaylist = (p: unknown): boolean => isObj(p) && only(p, ['ids', 'shuffle']) && typeof p.shuffle === 'boolean' && Array.isArray(p.ids) && p.ids.length >= 1 && p.ids.length <= MAX_PLAYLIST && p.ids.every(isMediaId) && new Set(p.ids).size === p.ids.length;
function badTheme(t: unknown): string | null {
  if (!isObj(t) || !only(t, ['music', 'sounds', 'fx', 'style', 'board', 'screens'])) return '主題格式不對';
  if (!isObj(t.music) || !only(t.music, MUSIC_SLOTS) || !Object.values(t.music).every((v) => isMediaRef(v) || isPlaylist(v))) return '主題裡的音樂不對';
  if (t.screens !== undefined && !refs(t.screens, SCREENS)) return '主題裡的背景圖片不對';
  if ( !refs(t.sounds, CUES) || !refs(t.fx, FX_SLOTS) || !(t.style === null || isMediaId(t.style))) return '主題裡的引用不對';
  const b = t.board;
  return b === null || (isObj(b) && only(b, ['table', 'map', 'line', 'image']) && [b.table, b.map, b.line].every(isColor) && (b.image === null || isImage(b.image))) ? null : '戰場外觀的設定不對';
}

/** 檢查一件作品。回傳 null 代表合法，否則是原因。存進作品庫和匯入都要先過這一關。 */
export function whyBadItem(raw: unknown): string | null {
  if (!isObj(raw)) return '不是物件';
  if (!isMediaId(raw.id) || !raw.id.startsWith('u_')) return '代號不對';
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0 || raw.name.length > 24) return '名稱要有 1 到 24 個字';
  if (!num(raw.updatedAt, 0, 1e15)) return '時間不對';
  const body = raw.type as string;
  if (!oneOf(['sound', 'music', 'fx', 'style', 'image', 'theme'], body) || !only(raw, ['id', 'type', 'name', 'updatedAt', body])) return '作品種類不認得，或有多餘的欄位';
  if ((raw.id === THEME_ID) !== (body === 'theme')) return '代號和種類不符';
  return { sound: badSound, music: badMusic, fx: badFx, style: badStyle, image: badImage, theme: badTheme }[body as LibraryItem['type']](raw[body]);
}
