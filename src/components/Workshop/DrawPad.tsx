import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { drawShape } from '../../media/particles';
import type { FxShape } from '../../media/types';

const PAPER = '#fffdf5', MAX_UNDO = 24;
export const INKS = ['#2b2622', '#8a5a3b', '#d93a2f', '#f08a24', '#f7cf3a', '#5aa845', '#2f7f6d', '#4fa9e0', '#2b50a8', '#7a4aa5', '#ef8fb3', '#f6d3b3', '#9a9a94', '#ffffff'];
const TOOLS = [['crayon', '蠟筆'], ['marker', '彩色筆'], ['spray', '噴漆'], ['eraser', '橡皮擦'], ['fill', '填滿'], ['line', '直線'], ['rect', '方框'], ['oval', '圓圈'], ['stamp', '印章']] as const;
type Tool = (typeof TOOLS)[number][0];
const STAMPS: Array<[FxShape, string]> = [['star', '星星'], ['heart', '愛心'], ['bolt', '閃電'], ['dot', '圓點']];
const SIZES = [5, 12, 26, 54];
type XY = [number, number];

/** 蠟筆的顆粒：有小洞的圖樣，畫上去會留下紙紋 */
function crayon(g: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  const t = document.createElement('canvas'); t.width = t.height = 192;
  const c = t.getContext('2d');
  if (!c) return color;
  c.fillStyle = color;
  for (let y = 0; y < 192; y += 2) for (let x = 0; x < 192; x += 2) { const r = Math.random(); if (r < 0.18) continue; c.globalAlpha = 0.72 + r * 0.28; c.fillRect(x, y, 2, 2); }
  return g.createPattern(t, 'repeat') ?? color;
}
/** 從點到的地方往外填，碰到差很多的顏色就停；多填一圈，線條旁邊才不會留白邊 */
function flood(g: CanvasRenderingContext2D, x0: number, y0: number, color: string): void {
  const { width: W, height: H } = g.canvas, img = g.getImageData(0, 0, W, H), px = new Uint32Array(img.data.buffer), d = img.data;
  const n = Number.parseInt(color.slice(1), 16), paint = (255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16);
  const s = (y0 * W + x0) * 4, base = [d[s], d[s + 1], d[s + 2], d[s + 3]] as number[];
  const same = (i: number): boolean => Math.abs((d[i * 4] as number) - (base[0] as number)) + Math.abs((d[i * 4 + 1] as number) - (base[1] as number)) + Math.abs((d[i * 4 + 2] as number) - (base[2] as number)) + Math.abs((d[i * 4 + 3] as number) - (base[3] as number)) < 100;
  const hit = new Uint8Array(W * H), todo = [y0 * W + x0];
  hit[y0 * W + x0] = 1;
  const visit = (i: number): void => { if (!hit[i] && same(i)) { hit[i] = 1; todo.push(i); } };
  for (let i = todo.pop(); i !== undefined; i = todo.pop()) { const x = i % W; if (x > 0) visit(i - 1); if (x < W - 1) visit(i + 1); if (i >= W) visit(i - W); if (i < W * (H - 1)) visit(i + W); }
  for (let i = 0; i < hit.length; i++) if (hit[i]) { const x = i % W; px[i] = paint; if (x > 0) px[i - 1] = paint; if (x < W - 1) px[i + 1] = paint; if (i >= W) px[i - W] = paint; if (i < W * (H - 1)) px[i + W] = paint; }
  g.putImageData(img, 0, 0);
}
export function loadImage(src: string): Promise<HTMLImageElement> { return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('讀不出這張圖')); i.src = src; }); }
function output(c: HTMLCanvasElement, transparent: boolean): string {
  const webp = c.toDataURL('image/webp', 0.86);
  // Safari 不會存 WebP，會改給很大的 PNG；不透明的圖改用 JPEG
  return webp.startsWith('data:image/webp') ? webp : transparent ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88);
}

/** 畫板。onChange 在每畫完一筆時給出圖片；清空時給空字串。要換一張圖時，外面換 key。 */
export function DrawPad({ initial, width, height, transparent = false, label, onChange }: { initial?: string | undefined; width: number; height: number; transparent?: boolean; label: string; onChange(url: string): void }) {
  const say = useApp((s) => s.say);
  const el = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), file = useRef<HTMLInputElement>(null);
  const undo = useRef<ImageData[]>([]), redo = useRef<ImageData[]>([]), stroke = useRef<{ id: number; from: XY; last: XY; mid: XY; ink: string | CanvasPattern } | null>(null);
  const [tool, setTool] = useState<Tool>('crayon'), [color, setColor] = useState<string>(INKS[0] as string), [size, setSize] = useState(12), [stamp, setStamp] = useState<FxShape>('star'), [mirror, setMirror] = useState(false);
  const [, bump] = useState(0);
  const ctx = (c = el.current): CanvasRenderingContext2D => { const g = c?.getContext('2d', { willReadFrequently: true }); if (!g) throw new Error('畫布不能用'); return g; };
  const blank = (g: CanvasRenderingContext2D): void => { g.clearRect(0, 0, width, height); if (!transparent) { g.fillStyle = PAPER; g.fillRect(0, 0, width, height); } };
  const shot = (): ImageData => ctx().getImageData(0, 0, width, height);
  const keep = (): void => { undo.current.push(shot()); if (undo.current.length > MAX_UNDO) undo.current.shift(); redo.current = []; bump((n) => n + 1); };
  const emit = (): void => { if (el.current) onChange(output(el.current, transparent)); bump((n) => n + 1); };
  const put = async (src: string, asPhoto: boolean): Promise<void> => {
    const i = await loadImage(src), g = ctx();
    if (asPhoto) keep();
    // 橫的填滿，直的整張放進去，才不會切掉頭
    const k = (i.width / i.height >= (width / height) * 0.75 && !transparent ? Math.max : Math.min)(width / i.width, height / i.height);
    blank(g); g.drawImage(i, (width - i.width * k) / 2, (height - i.height * k) / 2, i.width * k, i.height * k);
    if (asPhoto) emit();
  };
  useEffect(() => { blank(ctx()); if (initial) void put(initial, false).catch(() => undefined); /* 只在放上畫面時載入一次 */ }, []);

  const at = (e: { clientX: number; clientY: number }): XY => { const r = (el.current as HTMLCanvasElement).getBoundingClientRect(); return [((e.clientX - r.left) * width) / r.width, ((e.clientY - r.top) * height) / r.height]; };
  /** 開了對稱就左右各畫一次 */
  const twice = (g: CanvasRenderingContext2D, fn: () => void): void => { g.save(); fn(); g.restore(); if (mirror) { g.save(); g.translate(width, 0); g.scale(-1, 1); fn(); g.restore(); } };
  const setup = (g: CanvasRenderingContext2D, ink: string | CanvasPattern): void => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = ink; g.lineWidth = tool === 'eraser' ? size * 1.8 : size; g.globalCompositeOperation = tool === 'eraser' && transparent ? 'destination-out' : 'source-over'; };
  const free = tool === 'crayon' || tool === 'marker' || tool === 'eraser';
  const draw = (p: XY): void => {
    const s = stroke.current; if (!s) return;
    const g = ctx();
    if (tool === 'spray') twice(g, () => { setup(g, color); for (let i = 0; i < 14 + size; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * size * 1.3; g.globalAlpha = 0.5; g.fillRect(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, 2.4, 2.4); } });
    else if (free) {
      const m: XY = [(s.last[0] + p[0]) / 2, (s.last[1] + p[1]) / 2];
      twice(g, () => { setup(g, s.ink); g.beginPath(); g.moveTo(...s.mid); g.quadraticCurveTo(...s.last, ...m); g.stroke(); });
      s.mid = m;
    } else shape(ctx(over.current), s.from, p, true);
    s.last = p;
  };
  const shape = (g: CanvasRenderingContext2D, a: XY, b: XY, preview: boolean): void => {
    if (preview) g.clearRect(0, 0, width, height);
    twice(g, () => {
      setup(g, color); g.beginPath();
      if (tool === 'line') { g.moveTo(...a); g.lineTo(...b); }
      if (tool === 'rect') g.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      if (tool === 'oval') g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, 7);
      g.stroke();
    });
  };
  const down = (e: React.PointerEvent): void => {
    if (stroke.current || e.button !== 0) return;
    e.preventDefault();
    const p = at(e), g = ctx();
    keep();
    if (tool === 'fill') { flood(g, Math.max(0, Math.min(width - 1, Math.floor(p[0]))), Math.max(0, Math.min(height - 1, Math.floor(p[1]))), color); emit(); return; }
    if (tool === 'stamp') { twice(g, () => { g.translate(...p); drawShape(g, stamp, size * 1.6 + 8, color, null, 0); }); emit(); return; }
    stroke.current = { id: e.pointerId, from: p, last: p, mid: p, ink: tool === 'crayon' ? crayon(g, color) : tool === 'eraser' ? PAPER : color };
    try { el.current?.setPointerCapture(e.pointerId); } catch { /* 沒有也能畫 */ }
    if (free) draw([p[0] + 0.1, p[1]]); else draw(p);
  };
  const move = (e: React.PointerEvent): void => { if (stroke.current?.id !== e.pointerId) return; const list = e.nativeEvent.getCoalescedEvents?.() ?? []; for (const x of list.length ? list : [e]) draw(at(x)); };
  const up = (e: React.PointerEvent): void => {
    const s = stroke.current; if (s?.id !== e.pointerId) return;
    if (!free && tool !== 'spray') { ctx(over.current).clearRect(0, 0, width, height); shape(ctx(), s.from, s.last, false); }
    stroke.current = null; emit();
  };
  const swap = (from: ImageData[], to: ImageData[]): void => { const s = from.pop(); if (!s) return; to.push(shot()); ctx().putImageData(s, 0, 0); emit(); };
  const photo = async (f: File): Promise<void> => { const url = URL.createObjectURL(f); try { await put(url, true); } catch { say('這個檔案不是圖片，或瀏覽器讀不出來'); } finally { URL.revokeObjectURL(url); } };

  return (
    <div className="pad">
      <div className="pad-tools" role="group" aria-label="畫圖工具">{TOOLS.map(([id, name]) => <button type="button" key={id} aria-pressed={tool === id} onClick={() => setTool(id)}>{name}</button>)}</div>
      <div className={`pad-paper${transparent ? ' checker' : ''}`} style={{ aspectRatio: `${width}/${height}` }}>
        <canvas ref={el} width={width} height={height} aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <canvas ref={over} width={width} height={height} className="over" aria-hidden="true" />
      </div>
      {tool === 'stamp' && <div className="row" role="group" aria-label="印章形狀">{STAMPS.map(([id, name]) => <button type="button" key={id} aria-pressed={stamp === id} onClick={() => setStamp(id)}>{name}</button>)}</div>}
      <div className="inks" role="group" aria-label="顏色">
        {INKS.map((c) => <button type="button" key={c} style={{ background: c }} aria-label={`顏色 ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} />)}
        <input type="color" aria-label="自己調顏色" value={color} onChange={(e) => setColor(e.target.value)} />
      </div>
      <div className="row">
        {SIZES.map((s, i) => <button type="button" key={s} className="nib" aria-label={`粗細 ${i + 1}`} aria-pressed={size === s} onClick={() => setSize(s)}><i style={{ width: 5 + i * 6, height: 5 + i * 6 }} /></button>)}
        <button type="button" aria-pressed={mirror} onClick={() => setMirror(!mirror)}>左右對稱</button>
      </div>
      <div className="row">
        <button type="button" disabled={!undo.current.length} onClick={() => swap(undo.current, redo.current)}>復原</button>
        <button type="button" disabled={!redo.current.length} onClick={() => swap(redo.current, undo.current)}>重做</button>
        <button type="button" onClick={() => { keep(); blank(ctx()); onChange(''); bump((n) => n + 1); }}>清空</button>
        <button type="button" onClick={() => file.current?.click()}>放照片</button>
        <input ref={file} type="file" accept="image/*" hidden aria-label="選照片" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void photo(f); }} />
      </div>
    </div>
  );
}
