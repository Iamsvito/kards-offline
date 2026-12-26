import { useCallback, useEffect, useRef, useState } from 'react';
import { newItemId, useLibrary } from '../../app/libraryStore';
import { BUILTIN_FX } from '../../media/builtin';
import { ParticleField, preload } from '../../media/particles';
import type { Fx, FxItem, FxShape, FxTravel } from '../../media/types';
import { DrawPad } from './DrawPad';
import { Chips, Color, errorText, SaveBar, Slider } from './fields';

const SHAPE_NAMES: ReadonlyArray<readonly [FxShape, string]> = [['spark', '火花'], ['dot', '光點'], ['smoke', '煙'], ['star', '星星'], ['ring', '圓環'], ['heart', '愛心'], ['bolt', '閃電'], ['paper', '彩紙'], ['drawn', '自己畫']];
const TRAVEL_NAMES: ReadonlyArray<readonly [FxTravel, string]> = [['none', '直接出現'], ['straight', '直直飛'], ['arc', '拋過去'], ['beam', '光束']];
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T;
const r = (a: number, b: number): number => Math.round(a + Math.random() * (b - a));
const PALETTES = [['#ffd27a', '#f0803a', '#d9532c'], ['#9be7ff', '#3aa0ff'], ['#ffe14d', '#ff8fc7', '#7fd4ff'], ['#7fe0a2', '#d6ffe2'], ['#c792ff', '#ff6ad5'], ['#ffffff', '#cfd8dc']];
export const randomFx = (): Fx => ({ shape: pick(SHAPE_NAMES.slice(0, 8))[0], colors: pick(PALETTES), count: r(8, 40), size: r(6, 28), speed: r(40, 320), spread: pick([360, 360, 120, 60]), gravity: r(-200, 400), life: r(4, 14) / 10, spin: r(0, 8), glow: Math.random() < 0.5, travel: pick(TRAVEL_NAMES)[0], shake: pick([0, 0, 0.3, 0.6]), flash: Math.random() < 0.3 ? '#ffffff' : null, sprite: null });

/** 預覽舞台：左邊是攻擊的一方，右邊是目標。外面改 tick 就重播一次 */
export function FxStage({ fx, tick, height = 200 }: { fx: Fx | null; tick: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), field = useRef(new ParticleField()), frame = useRef(0), latest = useRef(fx);
  latest.current = fx;
  const run = useCallback(() => {
    const c = ref.current, g = c?.getContext('2d'), f = latest.current;
    if (!c || !g || !f) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const to = { x: f.travel === 'none' ? w / 2 : w * 0.76, y: h * 0.55 }, from = f.travel === 'none' ? null : { x: w * 0.17, y: h * 0.55 };
    field.current.clear(); field.current.play(f, to, from);
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    const loop = (now: number): void => {
      const p = field.current; p.step(Math.min(0.05, (now - last) / 1000)); last = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); p.draw(g, w, h);
      c.style.translate = p.shake ? `${(Math.random() - 0.5) * p.shake}px ${(Math.random() - 0.5) * p.shake}px` : '';
      if (p.busy) frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
  }, []);
  useEffect(() => { if (fx) preload(fx); }, [fx]);
  useEffect(() => { if (tick > 0) run(); }, [tick, run]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return <div className="fx-stage" style={{ height }}>{fx?.travel !== 'none' && <i className="from">攻擊者</i>}<i className={fx?.travel === 'none' ? 'mid' : 'to'}>目標</i><canvas ref={ref} aria-label="特效預覽" /></div>;
}
export function FxEditor({ item, onDone }: { item: FxItem | null; onDone(id: string | null): void }) {
  const save = useLibrary((s) => s.save);
  const [name, setName] = useState(item?.name ?? ''), [fx, setFx] = useState<Fx>(item?.fx ?? { ...(BUILTIN_FX[1] as FxItem).fx }), [tick, setTick] = useState(1), [pad, setPad] = useState(0), [error, setError] = useState<string | null>(null);
  const change = (v: Partial<Fx>): void => { setFx({ ...fx, ...v }); setTick((t) => t + 1); };
  const load = (f: Fx): void => { setFx(structuredClone(f)); setPad((p) => p + 1); setTick((t) => t + 1); };
  const done = async (): Promise<void> => {
    if (fx.shape === 'drawn' && !fx.sprite) { setError('先在下面畫一個圖案'); return; }
    const id = item?.id ?? newItemId();
    try { await save({ id, type: 'fx', name: name.trim(), updatedAt: Date.now(), fx }); onDone(id); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="lab">
      <FxStage fx={fx} tick={tick} />
      <div className="row big"><button type="button" className="primary" onClick={() => setTick(tick + 1)}>再看一次</button><button type="button" onClick={() => load(randomFx())}>隨機變一個</button></div>
      <fieldset className="choice"><legend>從現成的開始改</legend><div className="row">{BUILTIN_FX.map((b) => <button type="button" key={b.id} onClick={() => load(b.fx)}>{b.name}</button>)}</div></fieldset>
      <Chips label="形狀" value={[fx.shape]} options={SHAPE_NAMES} onChange={(shape) => change({ shape })} />
      {fx.shape === 'drawn' && <DrawPad key={pad} label="畫特效的圖案" width={256} height={256} transparent initial={fx.sprite ?? undefined} onChange={(sprite) => change({ sprite: sprite || null })} />}
      <Chips label="攻擊時怎麼過去" value={[fx.travel]} options={TRAVEL_NAMES} onChange={(travel) => change({ travel })} />
      <fieldset className="choice"><legend>顏色</legend><div className="row">
        {fx.colors.map((c, i) => <Color key={i} label={`第 ${i + 1} 色`} value={c} onChange={(v) => change({ colors: fx.colors.map((x, k) => (k === i ? v : x)) })} />)}
        {fx.colors.length < 5 && <button type="button" className="quiet" onClick={() => change({ colors: [...fx.colors, '#ffffff'] })}>加顏色</button>}
        {fx.colors.length > 1 && <button type="button" className="quiet" onClick={() => change({ colors: fx.colors.slice(0, -1) })}>少一色</button>}
      </div></fieldset>
      <div className="form-grid">
        <Slider label="數量" value={fx.count} min={1} max={80} onChange={(count) => change({ count })} />
        <Slider label="大小" value={fx.size} min={2} max={80} onChange={(size) => change({ size })} />
        <Slider label="噴多遠" value={fx.speed} min={0} max={600} step={10} onChange={(speed) => change({ speed })} />
        <Slider label="散多開" value={fx.spread} min={0} max={360} step={10} text={fx.spread >= 350 ? '四面八方' : `${fx.spread} 度`} onChange={(spread) => change({ spread })} />
        <Slider label="往下掉或往上飄" value={fx.gravity} min={-800} max={800} step={20} text={fx.gravity > 20 ? '往下掉' : fx.gravity < -20 ? '往上飄' : '不動'} onChange={(gravity) => change({ gravity })} />
        <Slider label="停留多久" value={fx.life} min={0.2} max={2.5} step={0.1} text={`${fx.life} 秒`} onChange={(life) => change({ life })} />
        <Slider label="轉圈" value={fx.spin} min={0} max={12} onChange={(spin) => change({ spin })} />
        <Slider label="畫面震動" value={fx.shake} min={0} max={1} step={0.1} text={fx.shake ? `${Math.round(fx.shake * 10)}` : '不震'} onChange={(shake) => change({ shake })} />
      </div>
      <div className="row"><button type="button" aria-pressed={fx.glow} onClick={() => change({ glow: !fx.glow })}>發光</button><button type="button" aria-pressed={fx.flash !== null} onClick={() => change({ flash: fx.flash ? null : '#ffffff' })}>畫面閃一下</button>{fx.flash && <Color label="閃光的顏色" value={fx.flash} onChange={(flash) => change({ flash })} />}</div>
      <SaveBar name={name} onName={setName} error={error} onCancel={() => onDone(null)} onSave={() => void done()} />
    </div>
  );
}
