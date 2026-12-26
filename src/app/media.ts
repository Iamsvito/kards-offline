import { useEffect } from 'react';
import type { CardDatabase } from '../cards/CardDatabase';
import type { GameEvent } from '../engine/EventBus';
import type { PlayerId } from '../engine/GameState';
import { initAudio, playSound, setMusic, setVolumes } from '../media/audio';
import { DEFAULT_FX, DEFAULT_MUSIC, DEFAULT_SOUNDS } from '../media/builtin';
import { fxFor, soundsFor, type FxCue } from '../media/cues';
import { NONE, type Fx, type MusicSlot } from '../media/types';
import { getItem, useLibrary } from './libraryStore';
import type { Route } from './router';
import { useApp } from './store';

/** 播放這次行動的音效 */
export function playEvents(events: GameEvent[], viewer: PlayerId, db: CardDatabase): void {
  for (const c of soundsFor(events, viewer, (id) => db.find(id), useLibrary.getState().theme)) playRef(c.ref, c.delay);
}
/** 作品被刪掉時改用內建的，不會變成沒聲音 */
export function playRef(ref: string, delay = 0): () => void {
  const s = getItem('sound', ref) ?? getItem('sound', DEFAULT_SOUNDS.card);
  return s ? playSound(s.sound, delay) : () => undefined;
}
export function eventFx(events: GameEvent[], db: CardDatabase): Array<FxCue & { fx: Fx }> {
  return fxFor(events, (id) => db.find(id), useLibrary.getState().theme).flatMap((c) => {
    const f = getItem('fx', c.ref) ?? getItem('fx', c.from !== undefined ? DEFAULT_FX.attack : DEFAULT_FX.enter);
    return f ? [{ ...c, fx: f.fx }] : [];
  });
}
/** 工坊裡要試聽，所以不放背景音樂 */
const slotOf = (r: Route): MusicSlot | null => (r === 'workshop' ? null : r === 'battle' || r === 'replay' ? 'battle' : r === 'results' ? 'results' : 'menu');
export function useMediaRuntime(route: Route): void {
  const { sound, music, soundVolume, musicVolume } = useApp((s) => s.settings);
  const theme = useLibrary((s) => s.theme), items = useLibrary((s) => s.items), slot = slotOf(route);
  useEffect(() => initAudio(), []);
  // 工坊的試聽不受「背景音樂關閉」影響，但會跟著音量
  useEffect(() => setVolumes(music || route === 'workshop' ? (musicVolume / 100) ** 1.5 : 0, sound || route === 'workshop' ? (soundVolume / 100) ** 1.5 : 0), [sound, music, soundVolume, musicVolume, route]);
  useEffect(() => {
    if (!slot || !music) { setMusic(null); return; }
    const ref = theme.music[slot] ?? DEFAULT_MUSIC[slot];
    setMusic(ref === NONE ? null : ((getItem('music', ref) ?? getItem('music', DEFAULT_MUSIC[slot]))?.music ?? null));
  }, [slot, music, theme, items]);
}
