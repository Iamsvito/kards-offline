import { dimFor } from '../media/style';
import { MAX_IMAGE_CHARS, type Picture } from '../media/types';

const MAX_SIDE = 1920, MAX_FILE = 60 * 1024 * 1024;
const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('畫布不能用');
  return [c, g];
};
function open(src: string): Promise<HTMLImageElement> { return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('瀏覽器讀不出這張圖，請用 JPG、PNG 或 WebP')); i.src = src; }); }
/** 縮成小格子，回傳第 95 百分位的亮度；只看最亮的一點會被小反光騙到 */
function brightness(i: HTMLImageElement): number {
  const [, g] = canvas(32, 18); g.drawImage(i, 0, 0, 32, 18);
  const d = g.getImageData(0, 0, 32, 18).data, all: number[] = [];
  for (let k = 0; k < d.length; k += 4) all.push((0.2126 * (d[k] as number) + 0.7152 * (d[k + 1] as number) + 0.0722 * (d[k + 2] as number)) / 255);
  all.sort((a, b) => a - b);
  return Math.round((all[Math.floor(all.length * 0.95)] as number) * 100) / 100;
}
/** 縮到螢幕夠用的大小再壓縮，太大就降低品質，最後才縮小尺寸 */
function shrink(i: HTMLImageElement): string {
  let k = Math.min(1, MAX_SIDE / Math.max(i.width, i.height));
  for (; k > 0.05; k *= 0.75) {
    const [c, g] = canvas(Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k)));
    g.fillStyle = '#18231f'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
    for (const q of [0.86, 0.75, 0.62]) {
      const webp = c.toDataURL('image/webp', q), out = webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', q);
      if (out.length <= MAX_IMAGE_CHARS) return out;
    }
  }
  throw new Error('這張圖太大，請先縮小再上傳');
}
/** 已經是內嵌圖片（例如畫板畫的）時用這個 */
export async function pictureFrom(src: string): Promise<Picture> { const bright = brightness(await open(src)); return { src, x: 50, y: 50, dim: dimFor(bright), bright }; }
export async function readPicture(f: File): Promise<Picture> {
  if (f.size > MAX_FILE) throw new Error(`檔案太大，上限 ${MAX_FILE / 1024 / 1024} MB`);
  const url = URL.createObjectURL(f);
  try { return await pictureFrom(shrink(await open(url))); } finally { URL.revokeObjectURL(url); }
}
