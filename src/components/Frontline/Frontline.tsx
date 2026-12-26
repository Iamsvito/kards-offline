import type { ReactNode } from 'react';
import { RULES } from '../../engine/rules';

export function Frontline({ children, owner, droppable, count }: { children: ReactNode; owner: 'mine' | 'foe' | 'none'; droppable: boolean; count: number }) {
  return (
    <section className={`line front held-${owner}${droppable ? ' droppable' : ''}`} data-ref="line:front" aria-label="前線">
      <span className="line-label">前線　{owner === 'mine' ? '我方控制' : owner === 'foe' ? '敵方控制' : '無人控制'}　{count}/{RULES.frontSlots}</span>
      {children}
    </section>
  );
}
