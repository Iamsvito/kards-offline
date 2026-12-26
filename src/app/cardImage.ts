import { isUnitType, type CardDef } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { effectText, keywordLabels } from '../cards/describe';
import { TYPE_NAMES } from '../cards/labels';
import { nations } from '../nations/NationRegistry';
import { getItem, useLibrary } from './libraryStore';
import { BUILTIN_STYLES } from '../media/builtin';
import { FONT_CSS, inkOn } from '../media/style';

/** 把一張卡畫成 PNG，給人看或列印用。長寬和螢幕上的卡相同比例。 */
const W = 750, H = 1065;
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of text) { if (ch === '\n' || g.measureText(line + ch).width > width) { out.push(line); line = ch === '\n' ? '' : ch; } else line += ch; }
  return line ? [...out, line] : out;
}
export async function cardImage(card: CardDef, db: CardDatabase): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('畫布不能用');
  const s = (getItem('style', card.look?.style) ?? getItem('style', useLibrary.getState().theme.style) ?? BUILTIN_STYLES[0])?.style;
  if (!s) throw new Error('找不到樣式');
  const nation = nations.find(card.nation)?.color ?? '#555555', family = s.font === 'sans' ? '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif' : FONT_CSS[s.font];
  const font = (px: number, bold = false): string => `${bold ? '700 ' : ''}${px}px ${family}`;
  const box = (x: number, y: number, w: number, h: number, fill: string): void => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const head = 118, art = s.layout === 'classic' ? 362 : s.layout === 'picture' ? 505 : H - head;
  box(0, 0, W, H, s.paper);
  if (card.art) {
    const im = new Image(); im.src = card.art; await im.decode();
    const aw = W - 30, k = Math.max(aw / im.width, art / im.height), sw = aw / k, sh = art / k;
    g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 30, head, aw, art);
  } else { box(30, head, W - 30, art, `${nation}44`); g.fillStyle = nation; g.font = font(220, true); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(TYPE_NAMES[card.type].slice(0, 1), W / 2, head + Math.min(art, 520) / 2); }
  box(0, 0, 30, H, nation); box(30, 0, 124, head, s.cost);
  g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = inkOn(s.cost); g.font = font(80, true); g.fillText(String(card.cost), 92, head / 2 + 4);
  g.textAlign = 'left'; g.fillStyle = s.ink; g.font = font(54, true);
  for (let px = 54; g.measureText(card.name).width > W - 190 && px > 24; px -= 2) g.font = font(px, true);
  g.fillText(card.name, 174, head / 2 + 2);
  box(W - 76, head, 76, 76, nation); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = font(46, true); g.fillText(nations.find(card.nation)?.mark ?? '', W - 38, head + 40);
  const top = s.layout === 'poster' ? 690 : head + art;
  if (s.layout === 'poster') box(30, top, W - 30, H - top, `${s.paper}e6`);
  g.textAlign = 'left'; g.fillStyle = s.ink; g.font = font(34); g.fillText(`${TYPE_NAMES[card.type]}${isUnitType(card.type) ? `　行動費 ${card.opCost}` : ''}`, 56, top + 34);
  const text = [keywordLabels(card).join('、'), effectText(card, db)].filter(Boolean).join('\n'), room = H - top - 70 - (isUnitType(card.type) ? 120 : 20);
  let px = 40, lines: string[] = [];
  for (; px >= 20; px -= 2) { g.font = font(px); lines = wrap(g, text, W - 112); if (lines.length * px * 1.4 <= room) break; }
  lines.forEach((l, i) => g.fillText(l, 56, top + 84 + i * px * 1.4));
  if (isUnitType(card.type)) for (const [x, v, bg] of [[30, card.attack, '#8d2c22'], [W - 140, card.defense, '#2b4a63']] as const) { box(x, H - 108, 140, 108, bg); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = font(78, true); g.fillText(String(v), x + 70, H - 50); }
  if (s.edge !== 'none') { const w = s.edge === 'thick' ? 20 : 10; g.strokeStyle = s.line; g.lineWidth = w; if (s.edge === 'dash') g.setLineDash([30, 18]); g.strokeRect(w / 2, w / 2, W - w, H - w); }
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('圖片沒有做成功'))), 'image/png'));
}
