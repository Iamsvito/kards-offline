import { NONE, type Playlist } from './types';

/** 播放清單的先後順序。純資料，不碰聲音，方便測試。 */
export class TrackOrder<T> {
  private order: number[];
  private at = 0;
  constructor(readonly tracks: readonly T[], readonly shuffle: boolean, start?: number, private readonly rnd: () => number = Math.random) {
    this.order = this.deal();
    if (start === undefined) return;
    // 從指定的那首開始。隨機時把它換到最前面，其他歌這一輪都還會播到
    if (shuffle) this.order = [start, ...this.order.filter((i) => i !== start)]; else this.at = start;
  }
  get now(): T { return this.tracks[this.order[this.at] as number] as T; }
  /** 每一輪每首都播一次；重新洗牌時，不會連播同一首 */
  next(): T {
    if (++this.at >= this.order.length) {
      const last = this.order.at(-1);
      this.at = 0; this.order = this.deal();
      if (this.order.length > 1 && this.order[0] === last) this.order.push(this.order.shift() as number);
    }
    return this.now;
  }
  private deal(): number[] {
    const o = this.tracks.map((_, i) => i);
    if (this.shuffle) for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [o[i], o[j]] = [o[j] as number, o[i] as number]; }
    return o;
  }
}
/** 主題的一格音樂換成歌曲代號；預設和「不要音樂」都是空的 */
export const songIds = (v: string | Playlist | undefined): string[] => (v === undefined || v === NONE ? [] : typeof v === 'string' ? [v] : v.ids);
/** 反過來：沒有歌就回到預設，只有一首就直接寫代號 */
export const playlistOf = (ids: string[], shuffle: boolean): string | Playlist | undefined => (ids.length > 1 ? { ids, shuffle } : ids[0]);
