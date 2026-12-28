import { useEffect, type ReactNode } from 'react';
import type { CardDatabase } from '../../cards/CardDatabase';
import { guardsOf, interceptorsOf } from '../../engine/CombatResolver';
import { defenseOf, hqOwner, isPinned, locate, type GameState, type PlayerId, type Unit } from '../../engine/GameState';
import { allKeywords, breaksMorale, moraleLoss } from '../../engine/keywords';
import { getHq } from '../../engine/rules';
import { attackOf, cardCostOf, maxAttacksOf, opCostOf } from '../../engine/stats';
import { nations } from '../../nations/NationRegistry';
import { CardDetail } from '../Card/CardView';

/**
 * 對戰中要看的東西。場上單位和總部用 "ref:"（看得到現在的數值），
 * 手牌用 "hand:"，戰報和反制裡的牌用 "card:"。
 */
export type InfoKey = string;

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
/** 場上單位現在的狀態，和卡面不同的地方會標出來 */
function UnitState({ u, s, db }: { u: Unit; s: GameState; db: CardDatabase }) {
  const v = { s, db }, card = db.get(u.cardId), atk = attackOf(v, u), hp = defenseOf(u), op = opCostOf(v, u);
  const kws = allKeywords().filter((k) => u.keywords[k.id]), gained = kws.filter((k) => !card.keywords?.[k.id]), lost = allKeywords().filter((k) => card.keywords?.[k.id] && !u.keywords[k.id]);
  const guards = guardsOf(s, u.uid);
  const status = u.owner !== s.active ? null : u.sick ? '剛部署，下個回合才能行動' : u.attacks >= maxAttacksOf(u) ? '這回合已經攻擊過' : u.moved ? '這回合已經移動過' : null;
  return (
    <div className="now">
      <p><strong>現在</strong>　攻擊 {atk}{atk !== card.attack && `（卡面 ${card.attack}，${signed(atk - (card.attack ?? 0))}）`}、防禦 {hp}/{u.maxDefense}{u.maxDefense !== card.defense && `（卡面 ${card.defense}）`}、行動費 {op}{op !== card.opCost && `（卡面 ${card.opCost}）`}</p>
      {gained.map((k) => <p key={k.id}><strong>獲得「{k.name}」</strong>　{k.text.replace('N', String(u.keywords[k.id]))}</p>)}
      {lost.length > 0 && <p>已失去{lost.map((k) => `「${k.name}」`).join('')}</p>}
      <Protection s={s} db={db} target={u.uid} guards={guards} />
      {isPinned(s, u) && <p>被壓制：第 {u.pinned} 回合結束前不能移動和攻擊，還是會反擊和守備</p>}
      {breaksMorale(s, u) && <p>場上沒有其他同國友軍：{u.owner === s.active ? '下次輪到這一方時' : '這一方的回合一開始'}，總部會受到士氣傷害</p>}
      {status && <p>{status}</p>}
    </div>
  );
}
const names = (us: Unit[], db: CardDatabase): string => us.map((g) => `「${db.get(g.cardId).name}」`).join('和');
/** 現在是誰在保護這個目標、擋得住什麼 */
function Protection({ s, db, target, guards }: { s: GameState; db: CardDatabase; target: string; guards: Unit[] }) {
  const fighters = interceptorsOf(s, target);
  return <>
    {guards.length > 0 && <p>旁邊的{names(guards, db)}在守備，擋住步兵、坦克和戰鬥機；火砲和轟炸機照樣能打</p>}
    {fighters.length > 0 && <p>同一條線的{names(fighters, db)}會攔截轟炸機</p>}
  </>;
}
export function BattleInfo({ info, s, db, viewer }: { info: InfoKey; s: GameState; db: CardDatabase; viewer: PlayerId }): ReactNode {
  const id = info.slice(info.indexOf(':') + 1);
  if (info.startsWith('hand:')) {
    const c = s.players[viewer].hand.find((x) => x.uid === id);
    return c ? <CardDetail card={db.get(c.cardId)} db={db} cost={cardCostOf({ s, db }, viewer, c)} /> : null;
  }
  if (info.startsWith('card:')) { const c = db.find(id); return c ? <CardDetail card={c} db={db} /> : null; }
  const u = locate(s, id)?.unit;
  if (u) return <CardDetail card={db.get(u.cardId)} db={db}><UnitState u={u} s={s} db={db} /></CardDetail>;
  const owner = hqOwner(id);
  if (owner === null) return null;
  const pl = s.players[owner], hq = getHq(pl.hqId), guards = guardsOf(s, id);
  return (
    <div className="card-notes">
      <h2>{hq.name}</h2>
      <p className="muted">{owner === viewer ? '我方' : '敵方'}總部・{nations.get(hq.nation).name}</p>
      <p>防禦 {Math.max(0, pl.hq)}/{hq.defense}。歸零就輸了。</p>
      {(pl.morale > 0 || moraleLoss(s, owner) > 0) && <p>士氣傷害已經觸發 {pl.morale} 次，下一次是 {pl.morale + 1} 點。{moraleLoss(s, owner) > 0 && `照現在的場面，這一方下個回合開始時會受到 ${moraleLoss(s, owner)} 點。`}</p>}
      <Protection s={s} db={db} target={id} guards={guards} />
      {guards.length === 0 && <p>旁邊沒有守備單位</p>}
    </div>
  );
}
/** 放大的說明視窗，手機和電腦共用 */
export function InfoSheet({ close, children }: { close(): void; children: ReactNode }) {
  useEffect(() => { const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, [close]);
  return (
    <div className="modal info-sheet" onClick={close}>
      <div className="panel detail" role="dialog" aria-label="卡牌詳情" onClick={(e) => e.stopPropagation()}>
        {children}
        <button type="button" className="primary" autoFocus onClick={close}>關閉</button>
      </div>
    </div>
  );
}
