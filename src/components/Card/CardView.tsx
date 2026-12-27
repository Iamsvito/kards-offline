import type { CSSProperties } from 'react';
import { isUnitType, type CardDef } from '../../cards/Card';
import type { CardDatabase } from '../../cards/CardDatabase';
import { effectText, keywordLabels } from '../../cards/describe';
import { RARITY_NAMES, setName, STATUS_NAMES, TYPE_NAMES } from '../../cards/labels';
import { allKeywords } from '../../engine/keywords';
import { nations } from '../../nations/NationRegistry';
import { useCardStyle } from '../../app/libraryStore';
import { styleVars } from '../../media/style';
import type { CardStyle } from '../../media/types';
import { CardArt } from './CardArt';

export const nationStyle = (id: string): CSSProperties => ({ '--nation': nations.find(id)?.color ?? '#555' }) as CSSProperties;

/** 一張完整的卡。cost 給了就顯示目前費用（可能被效果降低）。 */
export function CardView({ card, db, cost, size = 'md', style }: { card: CardDef; db: CardDatabase; cost?: number; size?: 'sm' | 'md' | 'lg'; style?: CardStyle }) {
  const now = cost ?? card.cost, unit = isUnitType(card.type), kws = keywordLabels(card), own = useCardStyle(card), look = style ?? own;
  return (
    <div className={`card card-${size} rarity-${card.rarity}${look ? ` styled layout-${look.layout}` : ''}${card.art ? ' has-art' : ''}`} style={{ ...nationStyle(card.nation), ...(look ? styleVars(look) : {}) }}>
      <div className="card-head">
        <b className={`cost${now < card.cost ? ' cheaper' : ''}`} title="部署費用">{now}</b>
        <span className="card-name">{card.name}</span>
      </div>
      <div className="card-art"><CardArt card={card} /><i className="mark">{nations.find(card.nation)?.mark}</i></div>
      <div className="card-type">{TYPE_NAMES[card.type]}{unit && <span title="行動費">行動 {card.opCost}</span>}</div>
      <div className="card-text">{kws.length > 0 && <strong>{kws.join('、')}</strong>}{kws.length > 0 && card.effects?.length ? '　' : ''}{effectText(card, db)}</div>
      {unit && <div className="card-stats"><b className="atk" title="攻擊">{card.attack}</b><b className="def" title="防禦">{card.defense}</b></div>}
    </div>
  );
}
/** 圖鑑詳情頁的完整資料表 */
function CardFacts({ card, db }: { card: CardDef; db: CardDatabase }) {
  const kws = keywordLabels(card), text = effectText(card, db);
  const facts: Array<[string, React.ReactNode]> = [
    ['國家', nations.find(card.nation)?.name ?? card.nation], ['類型', TYPE_NAMES[card.type]], ['部署費用', card.cost],
    ...(isUnitType(card.type) ? [['行動費', card.opCost], ['攻擊', card.attack], ['防禦', card.defense]] as Array<[string, React.ReactNode]> : []),
    ['稀有度', card.token ? '衍生單位' : RARITY_NAMES[card.rarity]], ['系列', setName(card.set)], ['效果狀態', STATUS_NAMES[card.status]], ['編號', card.id],
  ];
  return <>
    <h2>{card.name}</h2>
    <dl className="card-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div><strong>卡牌描述</strong><p>{[kws.join('、'), text].filter(Boolean).join('。') || '沒有特殊效果'}</p></div>
  </>;
}
/** 卡牌說明：大張的卡 + 關鍵字解釋。full 會列出完整資料，圖鑑用 */
export function CardDetail({ card, db, cost, full = false, children }: { card: CardDef; db: CardDatabase; cost?: number; full?: boolean; children?: React.ReactNode }) {
  const kws = allKeywords().filter((k) => card.keywords?.[k.id] || effectText(card, db).includes(`「${k.name}`));
  return (
    <div className="card-detail">
      <CardView card={card} db={db} size="lg" {...(cost !== undefined ? { cost } : {})} />
      <div className="card-notes">
        {full ? <CardFacts card={card} db={db} /> : <p className="muted">{nations.find(card.nation)?.name}・{TYPE_NAMES[card.type]}・{card.token ? '衍生單位' : RARITY_NAMES[card.rarity]}・{STATUS_NAMES[card.status]}</p>}
        {kws.map((k) => <p key={k.id}><strong>{k.name}</strong>　{k.text.replace('N', String(card.keywords?.[k.id] ?? 'N'))}</p>)}
        {children}
        {card.flavor && <div className="flavor"><strong>{card.set === 'workshop' ? '小故事' : '歷史介紹'}</strong><p>{card.flavor}</p></div>}
      </div>
    </div>
  );
}
