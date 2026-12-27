import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initAudio, nextTrack, nowPlaying, setMusic, setPlaylist, stopMusic } from '../../src/media/audio';
import { BUILTIN_MUSIC } from '../../src/media/builtin';

/** 假的聲音輸出：時間跟著假時鐘走，所有節點都不出聲 */
const node = (): unknown => new Proxy(function () { /* 空的 */ }, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : node()), set: () => true, apply: () => node() });
class FakeContext {
  state = 'running'; sampleRate = 8000; destination = node();
  get currentTime(): number { return Date.now() / 1000; }
  constructor() { return new Proxy(this, { get: (t, k) => (k in t ? Reflect.get(t, k) : k === 'then' ? undefined : node()) }); }
}
const [a, b] = [BUILTIN_MUSIC[0]!.music, BUILTIN_MUSIC[1]!.music];
let off = (): void => undefined;
beforeEach(() => {
  vi.useFakeTimers(); const page = new EventTarget();
  vi.stubGlobal('AudioContext', FakeContext); vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page)); vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
  off = initAudio(); page.dispatchEvent(new Event('pointerdown'));
});
afterEach(() => { stopMusic(); off(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('背景音樂的播放清單', () => {
  it('內建的格子譜播滿一分鐘、播完整段才換下一首，再輪回第一首', () => {
    setPlaylist([a, b], false); expect(nowPlaying()).toBe(a);
    vi.advanceTimersByTime(59_000); expect(nowPlaying()).toBe(a);
    vi.advanceTimersByTime(35_000); expect(nowPlaying()).toBe(b);
    vi.advanceTimersByTime(90_000); expect(nowPlaying()).toBe(a);
  });
  it('只有一首就一直重複，下一首不做事', () => { setPlaylist([a], false); vi.advanceTimersByTime(300_000); nextTrack(); expect(nowPlaying()).toBe(a); });
  it('改清單時，正在播的歌還在就不中斷；不在了才換；清空就停', () => {
    setPlaylist([a, b], false); nextTrack(); expect(nowPlaying()).toBe(b);
    setPlaylist([b, a], false); expect(nowPlaying()).toBe(b);
    setPlaylist([a], false); expect(nowPlaying()).toBe(a);
    setPlaylist([], false); expect(nowPlaying()).toBeNull();
  });
  it('試聽會取代清單，回到遊戲後清單重新開始', () => { setPlaylist([a, b], false); setMusic(b); vi.advanceTimersByTime(200_000); expect(nowPlaying()).toBe(b); setPlaylist([a, b], false); expect(nowPlaying()).toBe(b); nextTrack(); expect(nowPlaying()).toBe(a); });
});
