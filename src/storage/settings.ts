export interface Settings { sound: boolean; music: boolean; soundVolume: number; musicVolume: number; aiSpeed: 'slow' | 'normal' | 'fast'; confirmEnd: boolean; reduceMotion: boolean; showHistory: boolean; playerName: string; netServer: string }
export const DEFAULT_SETTINGS: Settings = { sound: true, music: true, soundVolume: 80, musicVolume: 45, aiSpeed: 'normal', confirmEnd: true, reduceMotion: false, showHistory: true, playerName: '', netServer: '' };
const KEY = 'pgo.settings';

/** 設定存在 LocalStorage；欄位缺少或壞掉就用預設值 */
export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const out: Settings = { ...DEFAULT_SETTINGS };
    for (const k of ['sound', 'music', 'confirmEnd', 'reduceMotion', 'showHistory'] as const) if (typeof raw[k] === 'boolean') out[k] = raw[k];
    for (const k of ['soundVolume', 'musicVolume'] as const) if (typeof raw[k] === 'number' && raw[k] >= 0 && raw[k] <= 100) out[k] = raw[k];
    for (const k of ['playerName', 'netServer'] as const) if (typeof raw[k] === 'string') out[k] = raw[k].slice(0, 200);
    if (raw.aiSpeed === 'slow' || raw.aiSpeed === 'normal' || raw.aiSpeed === 'fast') out.aiSpeed = raw.aiSpeed;
    return out;
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s: Settings): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 存不了就只在這次有效 */ } }
