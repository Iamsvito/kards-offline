import type { CardDatabase } from '../../cards/CardDatabase';
import type { KeywordId } from '../../cards/Card';
import { defenseOf, isPinned, type GameState, type Unit } from '../../engine/GameState';
import { breaksMorale, keywordInfo, MECHANICS } from '../../engine/keywords';
import type { Cover } from '../Battlefield/controls';
import { attackOf, opCostOf } from '../../engine/stats';
import { useCardStyle } from '../../app/libraryStore';
import { styleVars } from '../../media/style';
import { CardArt } from './CardArt';
import { nationStyle } from './CardView';

export interface UnitProps { unit: Unit; state: GameState; db: CardDatabase; mine: boolean; ready: boolean; selected: boolean; legal: boolean; /** 正在選目標，這個單位被誰擋住 */ cover?: Cover | undefined }

/** 場上的單位棋子 */
export function UnitCounter({ unit: u, state, db, mine, ready, selected, legal, cover }: UnitProps) {
  const card = db.get(u.cardId), atk = attackOf({ s: state, db }, u), def = defenseOf(u);
  const look = useCardStyle(card), pinned = isPinned(state, u), alone = breaksMorale(state, u);
  const kws = Object.entries(u.keywords).filter(([, v]) => v) as Array<[KeywordId, number]>;
  const cls = ['unit', mine ? 'mine' : 'foe', ready && 'ready', selected && 'selected', legal && 'legal', cover && 'covered', u.sick && 'sick', u.keywords.guard && 'has-guard', u.keywords.smoke && 'has-smoke', look && 'styled'].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} style={{ ...nationStyle(u.nation), ...(look ? styleVars(look) : {}) }} data-ref={u.uid} data-drag={mine ? `unit:${u.uid}` : undefined}
      aria-label={`${mine ? '我方' : '敵方'}${card.name}，攻擊 ${atk}，防禦 ${def}${kws.length ? `，${kws.map(([k]) => keywordInfo(k).name).join('、')}` : ''}${pinned ? '，被壓制' : ''}${alone ? '，缺少同國友軍' : ''}${legal ? '，可以選' : ''}${cover ? `，被${cover.by}${cover.how}擋住` : ''}`}>
      {cover && <span className="cover">{cover.how}擋住</span>}
      <span className="unit-art"><CardArt card={card} /></span>
      <span className="unit-name">{card.name}</span>
      {(kws.length > 0 || pinned) && <span className="unit-kws">{pinned && <i className="pinned" title="暫時不能移動和攻擊">壓制</i>}{kws.map(([k, v]) => <i key={k} className={alone && MECHANICS[k].moraleMet ? 'unmet' : undefined} title={keywordInfo(k).text}>{keywordInfo(k).name}{keywordInfo(k).hasValue ? v : ''}</i>)}</span>}
      <b className={`atk${atk > (card.attack ?? 0) ? ' up' : atk < (card.attack ?? 0) ? ' down' : ''}`}>{atk}</b>
      <b className="op" title="行動費">{opCostOf({ s: state, db }, u)}</b>
      <b className={`def${u.damage > 0 ? ' down' : u.maxDefense > (card.defense ?? 0) ? ' up' : ''}`}>{def}</b>
    </button>
  );
}
