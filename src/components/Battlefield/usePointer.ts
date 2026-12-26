import { useEffect, useRef, useState, type RefObject } from 'react';

/** 按住多久算長按 */
const HOLD = 450;
export interface Drag { source: string; x: number; y: number; fromX: number; fromY: number }
const refAt = (x: number, y: number): string | null => (document.elementFromPoint(x, y)?.closest('[data-ref]') as HTMLElement | null)?.dataset.ref ?? null;

/** 點選和拖曳共用一套指標事件，滑鼠和觸控行為一致；鍵盤的 Enter / 空白鍵走 click。 */
export function usePointer(root: RefObject<HTMLElement | null>, on: { tap(ref: string | null, x: number | null): void; dragStart(source: string): void; hold(ref: string): void; drop(source: string, ref: string | null, x: number): void }): { drag: Drag | null; over: string | null } {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const cb = useRef(on);
  useEffect(() => { cb.current = on; });
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let press: { x: number; y: number; source: string | null; id: number } | null = null, active = false, swallow = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hold = (ref: string): void => { clearTimeout(timer); press = null; swallow = true; cb.current.hold(ref); };
    const down = (e: PointerEvent): void => {
      swallow = false; clearTimeout(timer);
      if ((e.target as Element).closest('.modal, aside')) return;
      if (e.button !== 0) return;
      const t = (e.target as Element).closest('[data-drag]') as HTMLElement | null;
      press = { x: e.clientX, y: e.clientY, source: t?.dataset.drag ?? null, id: e.pointerId };
      active = false;
      const ref = (e.target as Element).closest<HTMLElement>('[data-ref]')?.dataset.ref;
      if (ref && !ref.startsWith('line:')) timer = setTimeout(() => { if (press && !active) hold(ref); }, HOLD);
    };
    const move = (e: PointerEvent): void => {
      if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) clearTimeout(timer);
      if (!press?.source || e.pointerId !== press.id) return;
      if (!active && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) { active = true; cb.current.dragStart(press.source); }
      if (active) { setDrag({ source: press.source, x: e.clientX, y: e.clientY, fromX: press.x, fromY: press.y }); setOver(refAt(e.clientX, e.clientY)); }
    };
    const up = (e: PointerEvent): void => {
      clearTimeout(timer);
      if (press && active && press.source) { swallow = true; cb.current.drop(press.source, refAt(e.clientX, e.clientY), e.clientX); }
      press = null; active = false; setDrag(null); setOver(null);
    };
    const cancel = (): void => { clearTimeout(timer); press = null; active = false; setDrag(null); setOver(null); };
    // 右鍵也能看詳情；觸控長按時擋掉瀏覽器自己的選單
    const menu = (e: MouseEvent): void => {
      const ref = (e.target as Element).closest<HTMLElement>('[data-ref]')?.dataset.ref;
      if (!ref || ref.startsWith('line:')) return;
      e.preventDefault();
      if (!swallow) hold(ref);
    };
    const click = (e: MouseEvent): void => {
      if (swallow) { swallow = false; return; }
      // 結束回合、打出這類一般按鈕自己處理，不算點在戰場上
      if ((e.target as Element).closest('button:not([data-ref]), aside, .modal')) return;
      cb.current.tap((e.target as Element).closest<HTMLElement>('[data-ref]')?.dataset.ref ?? null, e.detail === 0 ? null : e.clientX);
    };
    el.addEventListener('pointerdown', down); el.addEventListener('click', click); el.addEventListener('contextmenu', menu);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    return () => {
      clearTimeout(timer); el.removeEventListener('contextmenu', menu);
      el.removeEventListener('pointerdown', down); el.removeEventListener('click', click);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel);
    };
  }, [root]);
  return { drag, over };
}
