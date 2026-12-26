/** 可序列化的決定性亂數（mulberry32）。狀態存在 GameState.rng，引擎禁止用 Math.random。 */
export interface RngHolder { rng: number }

export function nextRandom(h: RngHolder): number {
  h.rng = (h.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(h.rng ^ (h.rng >>> 15), 1 | h.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randomInt = (h: RngHolder, n: number): number => Math.floor(nextRandom(h) * n);
export function shuffle<T>(h: RngHolder, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(h, i + 1);
    [arr[i], arr[j]] = [arr[j] as T, arr[i] as T];
  }
  return arr;
}
/** 從陣列取出 n 個不重複的項目 */
export function sample<T>(h: RngHolder, arr: readonly T[], n: number): T[] {
  return shuffle(h, [...arr]).slice(0, n);
}
export function hashSeed(a: number, b: number): number {
  let h = (a >>> 0) ^ Math.imul((b + 0x9e3779b9) | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) | 0;
}
