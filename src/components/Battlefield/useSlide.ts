import { useLayoutEffect, useRef, type RefObject } from 'react';

/** 線上的牌和總部換位置時，從原本的地方滑過去。移動到一半又改變時，從目前看到的地方接著滑。 */
export function useSlide(root: RefObject<HTMLElement | null>, quiet: boolean): void {
  const old = useRef(new Map<string, { line: Element | null; x: number }>());
  const running = useRef(new Map<string, Animation>());
  useLayoutEffect(() => {
    const now = new Map<string, { line: Element | null; x: number }>();
    const still = quiet || matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const el of root.current?.querySelectorAll<HTMLElement>('.line > .unit, .line > .hq') ?? []) {
      const key = el.dataset.ref ?? '', x = el.offsetLeft + el.offsetWidth / 2, line = el.parentElement, was = old.current.get(key);
      now.set(key, { line, x });
      if (still || !was || was.line !== line || Math.abs(was.x - x) < 1) continue;
      const moving = Number.parseFloat(getComputedStyle(el).translate) || 0;
      running.current.get(key)?.cancel();
      running.current.set(key, el.animate({ translate: [`${was.x + moving - x}px 0`, '0 0'] }, { duration: 180, easing: 'ease-out' }));
    }
    old.current = now;
  });
}
/** 依畫面上的水平位置，算出要插在線上第幾個。centers 是還沒讓位前每個東西的中心。 */
export const slotAt = (centers: number[], x: number): number => centers.filter((c) => c < x).length;
