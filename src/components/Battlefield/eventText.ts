import type { CardDatabase } from '../../cards/CardDatabase';
import type { GameEvent } from '../../engine/EventBus';
import { hqOwner, type PlayerId } from '../../engine/GameState';
import { keywordInfo } from '../../engine/keywords';

/** 把事件寫成戰報。viewer 看不到的資訊（對手抽到或蓋下什麼）不會寫出來。 */
export function eventText(e: GameEvent, db: CardDatabase, viewer: PlayerId, reveal: boolean): string | null {
  const who = e.player === viewer ? '我方' : '敵方';
  const name = (id: string | undefined): string => (id ? `「${db.find(id)?.name ?? id}」` : '');
  const open = reveal || e.player === viewer;
  const target = (): string => { const h = e.target === undefined ? null : hqOwner(e.target); return h !== null ? `${h === viewer ? '我方' : '敵方'}總部` : name(e.targetCardId); };
  const n = e.amount ?? 0;
  switch (e.type) {
    case 'TURN_START': return `── 第 ${e.turn} 回合，${who}，補給 ${n} ──`;
    case 'DRAW': return open ? `${who}抽到${name(e.cardId)}` : `${who}抽 1 張牌`;
    case 'BURN': return `${who}手牌滿了，${name(e.cardId)}進棄牌堆`;
    case 'FATIGUE': return `${who}牌庫空了，總部損失 ${n}`;
    case 'MORALE': return `${who}${name(e.cardId)}沒有同國友軍協力，總部受到 ${n} 點士氣傷害`;
    case 'DEPLOY': return `${who}部署${name(e.cardId)}`;
    case 'SUMMON': return `${who}增援${name(e.cardId)}`;
    case 'MOVE': return `${who}${name(e.cardId)}${e.target === 'front' ? '推進到前線' : '退回支援線'}`;
    case 'ATTACK': return `${who}${name(e.cardId)}攻擊${target()}`;
    case 'DAMAGE': return n > 0 ? `${target()}受到 ${n} 點傷害` : `${target()}擋下了傷害`;
    case 'HEAL': return `${target()}回復 ${n}`;
    case 'STATS': return `${name(e.targetCardId)} ${(e.attack ?? 0) >= 0 ? '+' : ''}${e.attack}/${(e.defense ?? 0) >= 0 ? '+' : ''}${e.defense}`;
    case 'DEATH': return `${who}${name(e.cardId)}被擊毀`;
    case 'ORDER': return `${who}打出指令${name(e.cardId)}`;
    case 'COUNTER_SET': return open ? `${who}啟動反制${name(e.cardId)}` : null;
    case 'COUNTER_UNSET': return open ? `${who}收回反制${name(e.cardId)}` : null;
    case 'COUNTER_FIRED': return `${who}翻開反制${name(e.cardId)}`;
    case 'CANCELLED': return `${who}的行動被取消`;
    case 'FRONT_CAPTURED': return `${who}佔領前線`;
    case 'KEYWORD_ADDED': return `${name(e.targetCardId)}獲得「${e.keyword ? keywordInfo(e.keyword).name : ''}」`;
    case 'KEYWORD_REMOVED': return `${name(e.targetCardId)}失去「${e.keyword ? keywordInfo(e.keyword).name : ''}」`;
    case 'KREDIT': return `${who}多 ${n} 點補給`;
    case 'TRANSFORM': return `${who}的單位變成${name(e.targetCardId)}`;
    case 'RETURN': return `${name(e.cardId)}回到${who}手上`;
    case 'DISCARD': return `${who}棄掉${name(e.cardId)}`;
    case 'COPY': return open ? `${who}得到${name(e.cardId)}的複製卡` : `${who}得到一張複製卡`;
    case 'DELAY_SET': return `${name(e.cardId)}會在 ${n} 個回合後發動`;
    case 'DELAY_FIRED': return `${name(e.cardId)}發動`;
    case 'LOOP_GUARD': return '連鎖太長，已經停止';
    case 'SUPPRESSED': return `${who}${name(e.targetCardId)}被壓制`;
    case 'RETREAT': return `${who}${name(e.targetCardId)}後撤到支援線`;
    case 'GAME_START': case 'TURN_END': case 'READY': case 'COST_REDUCED': case 'GAME_OVER': return null;
  }
}
