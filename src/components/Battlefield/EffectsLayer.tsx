import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { CardDatabase } from '../../cards/CardDatabase';
import type { GameEvent } from '../../engine/EventBus';
import type { PlayerId } from '../../engine/GameState';
import { eventFx, playEvents } from '../../app/media';
import { ParticleField, type Point } from '../../media/particles';
import type { Fx } from '../../media/types';
import { CardView } from '../Card/CardView';

export interface Batch { id: number; events: GameEvent[] }
interface Float { key: string; x: number; y: number; text: string; kind: 'hurt' | 'heal' | 'buff' | 'block' }
interface Strike { key: string; x1: number; y1: number; x2: number; y2: number; foe: boolean }

/** 行動結果的動畫：攻擊線、飄起的數字、翻開的牌。只讀事件，不影響規則。 */
export function EffectsLayer({ root, batch, viewer, db, quiet }: { root: RefObject<HTMLElement | null>; batch: Batch | null; viewer: PlayerId; db: CardDatabase; quiet: boolean }) {
  const pos = useRef(new Map<string, { x: number; y: number }>());
  const [floats, setFloats] = useState<Float[]>([]);
  const [strikes, setStrikes] = useState<Strike[]>([]);
  const [shown, setShown] = useState<{ id: number; cardId: string; label: string } | null>(null);
  const seen = useRef<number | null>(null);
  const layer = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const particles = useParticles(canvas, root);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const box = (layer.current ?? el).getBoundingClientRect();
    // 已經離場的單位用上一次的位置，數字才會飄在它原本的地方
    const old = new Map(pos.current);
    pos.current = new Map([...el.querySelectorAll<HTMLElement>('.unit[data-ref], .hq[data-ref]')].map((n) => {
      const r = n.getBoundingClientRect();
      return [n.dataset.ref as string, { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 }];
    }));
    if (!batch || batch.id === seen.current) return;
    seen.current = batch.id;
    const at = (ref: string | undefined) => (ref === undefined ? undefined : (old.get(ref) ?? pos.current.get(ref)));
    const f: Float[] = [], s: Strike[] = [], stack = new Map<string, number>();
    batch.events.forEach((e, i) => {
      const p = at(e.target), key = `${batch.id}-${i}`;
      const add = (text: string, kind: Float['kind']): void => {
        if (!p || !e.target) return;
        const n = stack.get(e.target) ?? 0; stack.set(e.target, n + 1);
        f.push({ key, x: p.x + (n % 2 ? 26 : 0), y: p.y - Math.floor(n / 2) * 24, text, kind });
      };
      if (e.type === 'DAMAGE') add(e.amount ? `-${e.amount}` : '擋下', e.amount ? 'hurt' : 'block');
      if (e.type === 'MORALE') add(`士氣 -${e.amount}`, 'hurt');
      if (e.type === 'HEAL') add(`+${e.amount}`, 'heal');
      if (e.type === 'STATS') add(`${(e.attack ?? 0) >= 0 ? '+' : ''}${e.attack}/${(e.defense ?? 0) >= 0 ? '+' : ''}${e.defense}`, 'buff');
      if (e.type === 'ATTACK') { const a = at(e.uid); if (a && p) s.push({ key, x1: a.x, y1: a.y, x2: p.x, y2: p.y, foe: e.player !== viewer }); }
    });
    playEvents(batch.events, viewer, db);
    if (!quiet) for (const c of eventFx(batch.events, db)) {
      // 剛出場的單位只有新位置，陣亡的只有舊位置，其他用行動前的位置
      const to = c.at === 'center' ? { x: box.width / 2, y: box.height / 2 } : at(c.at), from = c.from !== undefined ? at(c.from) : undefined;
      if (to) particles(c.fx, to, from ?? null, c.delay);
    }
    const reveal = batch.events.find((e) => e.type === 'COUNTER_FIRED') ?? batch.events.find((e) => e.type === 'ORDER' && e.player !== viewer);
    if (reveal?.cardId) setShown({ id: batch.id, cardId: reveal.cardId, label: reveal.type === 'ORDER' ? '敵方指令' : reveal.player === viewer ? '我方反制' : '敵方反制' });
    setFloats(f); setStrikes(quiet ? [] : s);
    const t = setTimeout(() => { setFloats([]); setStrikes([]); }, 1100), t2 = setTimeout(() => setShown(null), 1500);
    return () => { clearTimeout(t); if (reveal) clearTimeout(t2); };
  }, [batch, db, particles, quiet, root, viewer]);

  return (
    <div className="fx" ref={layer} aria-hidden="true">
      <svg>{strikes.map((s) => <line key={s.key} className={s.foe ? 'foe' : 'mine'} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} pathLength={1} />)}</svg>
      <canvas ref={canvas} />
      {floats.map((f) => <b key={f.key} className={`float ${f.kind}`} style={{ left: f.x, top: f.y }}>{f.text}</b>)}
      {shown && <div key={shown.id} className="reveal"><span>{shown.label}</span><CardView card={db.get(shown.cardId)} db={db} size="md" /></div>}
    </div>
  );
}

/** 粒子畫布：有東西在飛才會跑動畫迴圈，平常不耗電 */
function useParticles(canvas: RefObject<HTMLCanvasElement | null>, root: RefObject<HTMLElement | null>): (fx: Fx, to: Point, from: Point | null, delay: number) => void {
  const field = useRef<ParticleField | null>(null), frame = useRef(0);
  useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);
  return useCallback((fx, to, from, delay) => {
    const c = canvas.current, g = c?.getContext('2d');
    if (!c || !g) return;
    field.current ??= new ParticleField();
    const f = field.current, unit = root.current?.querySelector<HTMLElement>('.hq')?.offsetHeight ?? 110;
    f.play(fx, to, from, Math.max(0.55, Math.min(1.1, unit / 115)), delay);
    if (frame.current) return;
    let last = performance.now();
    const shaken = root.current?.querySelector<HTMLElement>('.field') ?? null;
    const loop = (now: number): void => {
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      f.step(Math.min(0.05, (now - last) / 1000)); last = now;
      f.draw(g, w, h);
      if (shaken) shaken.style.translate = f.shake ? `${(Math.random() - 0.5) * f.shake}px ${(Math.random() - 0.5) * f.shake}px` : '';
      frame.current = f.busy ? requestAnimationFrame(loop) : 0;
    };
    frame.current = requestAnimationFrame(loop);
  }, [canvas, root]);
}
