import type { CardDef } from '../../cards/Card';
import { silhouette } from './silhouettes';

/**
 * 佔位插圖：在一小塊等高線地圖上畫剪影。有自己剪影的卡用自己的（silhouettes.tsx），其他用兵種的。全部是程式畫的原創圖形，
 * 等高線由卡牌代號決定，所以每張卡的底圖都不一樣。
 */
const SHAPES: Record<CardDef['type'], React.ReactNode> = {
  infantry: <><path d="M33 47c0-11 7-18 17-18s17 7 17 18l4 3H29z" /><path d="M37 53h26v5c0 8-6 13-13 13s-13-5-13-13z" opacity=".75" /><path d="M24 90c1-12 10-17 26-17s25 5 26 17z" /></>,
  tank: <><path d="M14 66h72l-7 15a5 5 0 0 1-4 3H25a5 5 0 0 1-4-3z" /><path d="M22 52h56l6 11H16z" opacity=".8" /><path d="M36 38h23l7 11H31z" /><path d="M62 41h32v4H64z" /></>,
  artillery: <><path d="M38 60 86 26l4 5-46 38z" /><circle cx="40" cy="70" r="15" fill="none" stroke="currentColor" strokeWidth="6" /><circle cx="40" cy="70" r="4" /><path d="m36 74-26 12 2 5 32-11z" /></>,
  fighter: <><path d="M46 14h8l3 20 33 13v8l-33-2-3 22 11 7v6l-15-3-15 3v-6l11-7-3-22-33 2v-8l33-13z" /></>,
  bomber: <><path d="M46 12h8l3 24 37 8v9H57l-2 25 15 7v6H30v-6l15-7-2-25H6v-9l37-8z" /><path d="M20 38h6v12h-6zM74 38h6v12h-6z" /></>,
  order: <><path d="M20 24h50l10 10v46H20z" opacity=".35" /><path d="M29 40h34v4H29zM29 50h42v4H29zM29 60h28v4H29z" /><circle cx="66" cy="70" r="9" /></>,
  countermeasure: <><path d="M50 16 80 27v23c0 18-12 28-30 36-18-8-30-18-30-36V27z" opacity=".35" /><path d="M35 40h10l5 8 5-8h10L55 53l10 14H55l-5-8-5 8H35l10-14z" /></>,
};
function contours(id: string): string[] {
  let h = 7;
  for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  const r = (n: number): number => ((h >>> (n * 3)) & 31) / 31;
  const cx = 20 + r(0) * 60, cy = 20 + r(1) * 60;
  return [14, 26, 38, 52, 68].map((s, i) => {
    const w = s * (1 + r(i + 2) * 0.5), t = s * (0.8 + r(i + 3) * 0.4);
    return `M${cx - w} ${cy}C${cx - w} ${cy - t} ${cx + w * 0.6} ${cy - t * 1.2} ${cx + w} ${cy}S${cx - w} ${cy + t * 1.1} ${cx - w} ${cy}Z`;
  });
}
export function CardArt({ card }: { card: CardDef }) {
  if (card.art) return <img className="art" src={card.art} alt="" draggable={false} />;
  return (
    <svg className="art" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g className="art-lines">{contours(card.id).map((d) => <path key={d} d={d} />)}</g>
      <g className="art-shape" fill="currentColor">{silhouette(card.id) ?? SHAPES[card.type]}</g>
    </svg>
  );
}
