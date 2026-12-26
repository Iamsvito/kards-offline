import type { ReactNode } from 'react';
import { RULES } from '../../engine/rules';

/** 支援線：總部和單位排在一起，牌放進來時全部會讓位 */
export function SupportLine({ children, mine, droppable, count }: { children: ReactNode; mine: boolean; droppable: boolean; count: number }) {
  return (
    <section className={`line support ${mine ? 'mine' : 'foe'}${droppable ? ' droppable' : ''}`} data-ref={mine ? 'line:support' : 'line:foe'} aria-label={`${mine ? '我方' : '敵方'}支援線，${count} 個單位`}>
      <span className="line-label">支援線　{count}/{RULES.supportUnitSlots}</span>
      {children}
    </section>
  );
}
