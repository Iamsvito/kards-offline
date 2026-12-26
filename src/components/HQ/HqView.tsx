import type { PlayerState, PlayerId } from '../../engine/GameState';
import { getHq } from '../../engine/rules';
import { nations } from '../../nations/NationRegistry';
import type { Cover } from '../Battlefield/controls';
import { nationStyle } from '../Card/CardView';

export function HqView({ player, id, mine, legal, cover }: { player: PlayerState; id: PlayerId; mine: boolean; legal: boolean; cover?: Cover | undefined }) {
  const hq = getHq(player.hqId);
  return (
    <button type="button" className={`hq ${mine ? 'mine' : 'foe'}${legal ? ' legal' : ''}${cover ? ' covered' : ''}${player.hq <= 7 ? ' danger' : ''}`} style={nationStyle(hq.nation)} data-ref={`hq${id}`}
      aria-label={`${mine ? '我方' : '敵方'}總部 ${hq.name}，防禦 ${player.hq}${legal ? '，可以選' : ''}${cover ? `，被${cover.by}${cover.how}擋住` : ''}`}>
      {cover && <span className="cover">{cover.how}擋住</span>}
      <i className="hq-flag">{nations.get(hq.nation).mark}</i>
      <span className="hq-name">{hq.name}</span>
      <b className="hq-def">{Math.max(0, player.hq)}</b>
    </button>
  );
}
