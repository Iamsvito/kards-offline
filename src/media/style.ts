import type { CSSProperties } from 'react';
import type { Picture, BoardLook, CardStyle, EdgeId, FontId } from './types';

export const FONT_CSS: Record<FontId, string> = {
  sans: 'var(--sans)',
  kai: '"LXGW WenKai TC","DFKai-SB","BiauKai","Kaiti TC","STKaiti",serif',
  round: '"Huninn","Yuanti TC","jf-openhuninn","Microsoft JhengHei",sans-serif',
  ming: '"Noto Serif TC","Songti TC","PMingLiU",serif',
};
const EDGE_CSS: Record<EdgeId, { w: string; s: string; r: string }> = {
  none: { w: '0', s: 'solid', r: '5px' }, thin: { w: '1.5px', s: 'solid', r: '5px' }, thick: { w: '4px', s: 'solid', r: '3px' },
  dash: { w: '2px', s: 'dashed', r: '6px' }, soft: { w: '3px', s: 'solid', r: '14px' }, wobble: { w: '2.5px', s: 'solid', r: '14px 5px 12px 6px / 6px 13px 5px 14px' },
};
const channel = (v: number): number => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
/** WCAG 對比值，1 到 21。卡面文字低於 4.5 就提醒看不清楚 */
export const contrast = (a: string, b: string): number => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const inkOn = (bg: string): string => (contrast(bg, '#ffffff') >= contrast(bg, '#17211c') ? '#ffffff' : '#17211c');

/** 樣式換成 CSS 變數。內容都通過 validate.ts 檢查，只會是顏色和固定選項。 */
export function styleVars(s: CardStyle): CSSProperties {
  const e = EDGE_CSS[s.edge], soft = `${s.line}55`;
  const pattern = {
    none: 'none',
    lines: `repeating-linear-gradient(transparent 0 1.3em, ${soft} 1.3em 1.38em)`,
    grid: `repeating-linear-gradient(transparent 0 .9em, ${soft} .9em .98em), repeating-linear-gradient(90deg, transparent 0 .9em, ${soft} .9em .98em)`,
    dots: `radial-gradient(${soft} 18%, transparent 20%) 0 0 / .7em .7em`,
  }[s.pattern];
  return {
    '--c-paper': s.paper, '--c-ink': s.ink, '--c-cost': s.cost, '--c-on-cost': inkOn(s.cost), '--c-line': s.line, '--c-font': FONT_CSS[s.font],
    '--c-edge': `${e.w} ${e.s} ${s.line}`, '--c-radius': e.r, '--c-pattern': pattern,
  } as CSSProperties;
}
/** 桌面上的字都是淺色的，所以桌面顏色太亮時會自動壓暗到看得清楚 */
export function darken(hex: string, need = 9): string {
  const n = Number.parseInt(hex.slice(1), 16);
  for (let k = 1; k > 0; k -= 0.05) {
    const c = `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join('')}`;
    if (contrast(c, '#e6ece4') >= need) return c;
  }
  return '#18231f';
}
const TABLE = [0x18, 0x23, 0x1f];
/** 背景圖最亮的地方蓋上暗色之後，淺色文字的對比值 */
export function pictureContrast(p: Pick<Picture, 'bright' | 'dim'>): number {
  const hex = TABLE.map((t) => Math.round(p.bright * 255 * (1 - p.dim) + t * p.dim).toString(16).padStart(2, '0')).join('');
  return contrast(`#${hex}`, '#e6ece4');
}
/** 這麼亮的圖至少要多暗，字才看得清楚 */
export function dimFor(bright: number): number {
  for (let dim = 0.2; dim < 0.9; dim = Math.round((dim + 0.05) * 100) / 100) if (pictureContrast({ bright, dim }) >= 4.5) return dim;
  return 0.9;
}
export function boardVars(b: BoardLook | null): CSSProperties {
  if (!b) return {};
  const t = darken(b.table), mix = (p: number): string => `color-mix(in srgb, ${t} ${p}%, #ffffff)`;
  return { '--map': b.map, '--map-2': b.map, '--contour': b.line, '--label': inkOn(b.map), '--label-halo': b.map, '--table': t, '--table-2': mix(93), '--table-3': mix(84) } as CSSProperties;
}
