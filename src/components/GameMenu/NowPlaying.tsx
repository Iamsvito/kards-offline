import { useSyncExternalStore } from 'react';
import { listItems, useLibrary } from '../../app/libraryStore';
import { songIds } from '../../media/playlist';
import { useApp } from '../../app/store';
import { nextTrack, nowPlaying, onTrack } from '../../media/audio';
import type { MusicSlot } from '../../media/types';

/** 正在播的歌。這個畫面的清單有兩首以上時，可以跳到下一首。 */
export function NowPlaying({ slot }: { slot: MusicSlot }) {
  const music = useSyncExternalStore(onTrack, nowPlaying), on = useApp((s) => s.settings.music), { items, theme } = useLibrary();
  const all = listItems(items, 'music'), song = all.find((i) => i.music === music);
  if (!on || !song) return null;
  const many = songIds(theme.music[slot]).filter((id) => all.some((i) => i.id === id)).length > 1;
  return <div className="row now-playing"><span>音樂：{song.name}</span>{many && <button type="button" className="quiet" onClick={nextTrack}>下一首</button>}</div>;
}
