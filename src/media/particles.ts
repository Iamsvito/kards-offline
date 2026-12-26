import type { Fx, FxShape } from './types';

/** 粒子特效：模擬和繪製分開，模擬可以在測試裡跑。 */
export interface Point { x: number; y: number }
interface Particle { x: number; y: number; vx: number; vy: number; rot: number; spin: number; size: number; life: number; age: number; color: string; fx: Fx }
interface Shot { fx: Fx; from: Point; to: Point; age: number; dur: number; scale: number }
const MAX = 700;

export class ParticleField {
  private parts: Particle[] = [];
  private shots: Shot[] = [];
  private flashes: Array<{ color: string; age: number }> = [];
  /** 目前的震動幅度，單位是像素 */
  shake = 0;
  constructor(private readonly rnd: () => number = Math.random) {}

  get busy(): boolean { return this.parts.length > 0 || this.shots.length > 0 || this.flashes.length > 0 || this.shake > 0.2; }
  get size(): number { return this.parts.length; }
  /** scale 讓手機上的特效跟著單位一起縮小 */
  play(fx: Fx, to: Point, from: Point | null = null, scale = 1, delay = 0): void {
    const flying = from !== null && fx.travel !== 'none';
    const dist = flying ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
    const dur = !flying ? 0 : fx.travel === 'beam' ? 0.18 : Math.min(0.5, 0.14 + dist / 1800);
    this.shots.push({ fx, from: flying ? from : to, to, age: -delay, dur, scale });
  }
  clear(): void { this.parts = []; this.shots = []; this.flashes = []; this.shake = 0; }

  private burst(s: Shot): void {
    const { fx } = s, r = this.rnd;
    // 朝上噴，有飛行方向時順著方向噴
    const flying = fx.travel === 'straight' || fx.travel === 'beam';
    const aim = flying && s.dur > 0 ? Math.atan2(s.to.y - s.from.y, s.to.x - s.from.x) : -Math.PI / 2;
    const n = Math.min(fx.count, MAX - this.parts.length);
    for (let i = 0; i < n; i++) {
      const a = aim + (r() - 0.5) * fx.spread * (Math.PI / 180), v = fx.speed * s.scale * (0.35 + r() * 0.8);
      this.parts.push({
        x: s.to.x, y: s.to.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: fx.shape === 'paper' || fx.spin ? r() * 6.28 : 0, spin: (r() - 0.5) * 2 * fx.spin,
        size: fx.size * s.scale * (0.6 + r() * 0.7), life: fx.life * (0.65 + r() * 0.5), age: fx.shape === 'ring' ? -i * 0.1 : 0, color: fx.colors[i % fx.colors.length] as string, fx,
      });
    }
    if (fx.flash) this.flashes.push({ color: fx.flash, age: 0 });
    this.shake = Math.max(this.shake, fx.shake * 14 * s.scale);
  }
  step(dt: number): void {
    const landed: Shot[] = [];
    this.shots = this.shots.filter((s) => { s.age += dt; if (s.age < s.dur || s.age < 0) return true; landed.push(s); return false; });
    for (const s of landed) this.burst(s);
    for (const p of this.parts) {
      p.age += dt;
      if (p.age < 0) continue;
      const drag = p.fx.shape === 'smoke' ? 2.6 : p.fx.shape === 'paper' ? 1.8 : 1.1;
      p.vx -= p.vx * drag * dt; p.vy += (p.fx.gravity - p.vy * drag) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
    }
    this.parts = this.parts.filter((p) => p.age < p.life);
    for (const f of this.flashes) f.age += dt;
    this.flashes = this.flashes.filter((f) => f.age < 0.22);
    this.shake *= Math.exp(-7 * dt); if (this.shake < 0.2) this.shake = 0;
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number): void {
    g.clearRect(0, 0, w, h);
    for (const f of this.flashes) { g.globalAlpha = 0.3 * (1 - f.age / 0.22); g.fillStyle = f.color; g.fillRect(0, 0, w, h); }
    for (const s of this.shots) if (s.age >= 0) drawShot(g, s);
    for (const p of this.parts) {
      if (p.age < 0) continue;
      const k = p.age / p.life;
      g.save();
      g.globalAlpha = p.fx.shape === 'smoke' ? 0.75 * (1 - k) : k > 0.6 ? (1 - k) / 0.4 : 1;
      if (p.fx.glow) glowDot(g, p);
      g.translate(p.x, p.y);
      g.rotate(p.fx.shape === 'spark' ? Math.atan2(p.vy, p.vx) : p.rot);
      drawShape(g, p.fx.shape, p.size * (p.fx.shape === 'smoke' ? 0.7 + k * 0.9 : p.fx.shape === 'ring' ? 0.15 + k * 0.95 : 1), p.color, p.fx.sprite, p.rot);
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
function glowDot(g: CanvasRenderingContext2D, p: Particle): void {
  if (p.fx.shape === 'ring') return;
  const a = g.globalAlpha; g.fillStyle = p.color; for (const [r, k] of [[1.7, 0.14], [1.1, 0.24]] as const) { g.globalAlpha = a * k; g.beginPath(); g.arc(p.x, p.y, p.size * r, 0, 7); g.fill(); } g.globalAlpha = a;
}
function drawShot(g: CanvasRenderingContext2D, s: Shot): void {
  if (s.dur === 0) return;
  const k = Math.min(1, s.age / s.dur), c = s.fx.colors[0] as string, size = Math.max(4, Math.min(20, s.fx.size)) * s.scale;
  g.save(); g.lineCap = 'round';
  if (s.fx.travel === 'beam') {
    for (const [w, col, al] of [[size * 1.8, c, 0.35], [size * 0.8, '#ffffff', 0.95]] as const) { g.globalAlpha = al; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(s.from.x, s.from.y); g.lineTo(s.from.x + (s.to.x - s.from.x) * Math.min(1, k * 2), s.from.y + (s.to.y - s.from.y) * Math.min(1, k * 2)); g.stroke(); }
    g.restore(); return;
  }
  const lift = s.fx.travel === 'arc' ? Math.min(160, Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) * 0.45) : 0;
  const at = (t: number): Point => ({ x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t - Math.sin(t * Math.PI) * lift });
  for (let i = 6; i >= 0; i--) {
    const p = at(Math.max(0, k - i * 0.035)); g.globalAlpha = 1 - i / 7;
    if (i === 0 && s.fx.shape === 'drawn' && s.fx.sprite) { g.save(); g.translate(p.x, p.y); drawShape(g, 'drawn', size * 1.8, c, s.fx.sprite, 0); g.restore(); continue; }
    g.fillStyle = s.fx.colors[Math.min(i, s.fx.colors.length - 1)] as string; g.beginPath(); g.arc(p.x, p.y, size * (0.62 - i * 0.06), 0, 7); g.fill();
  }
  g.restore();
}
const images = new Map<string, HTMLImageElement>();
function imageOf(src: string): HTMLImageElement | null {
  let i = images.get(src);
  if (!i) { if (images.size > 40) images.clear(); i = new Image(); i.src = src; images.set(src, i); }
  return i.complete && i.naturalWidth > 0 ? i : null;
}
/** 先把圖載好，第一次播放才不會是空的 */
export const preload = (fx: Fx): void => { if (fx.sprite) imageOf(fx.sprite); };
export function drawShape(g: CanvasRenderingContext2D, shape: FxShape, s: number, color: string, sprite: string | null, rot: number): void {
  g.fillStyle = color; g.strokeStyle = color;
  g.beginPath();
  switch (shape) {
    case 'spark': g.lineCap = 'round'; g.lineWidth = Math.max(1.5, s * 0.3); g.moveTo(-s, 0); g.lineTo(s * 0.4, 0); g.stroke(); return;
    case 'dot': case 'smoke': g.arc(0, 0, s, 0, 7); break;
    case 'ring': g.lineWidth = Math.max(2, s * 0.1); g.arc(0, 0, s, 0, 7); g.stroke(); return;
    case 'star': for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? s * 0.45 : s; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } break;
    case 'heart': g.moveTo(0, s * 0.9); g.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.7, -s * 1.2, 0, -s * 0.35); g.bezierCurveTo(s * 0.7, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9); break;
    case 'bolt': g.moveTo(s * 0.2, -s); g.lineTo(-s * 0.5, s * 0.15); g.lineTo(-s * 0.05, s * 0.15); g.lineTo(-s * 0.25, s); g.lineTo(s * 0.5, -s * 0.2); g.lineTo(s * 0.05, -s * 0.2); break;
    // 彩紙翻面：寬度跟著角度變
    case 'paper': g.rect(-s * 0.5 * Math.abs(Math.cos(rot * 1.7)) - 0.5, -s * 0.7, s * Math.abs(Math.cos(rot * 1.7)) + 1, s * 1.4); break;
    case 'drawn': { const im = sprite ? imageOf(sprite) : null; if (im) { const k = (s * 2) / Math.max(im.naturalWidth, im.naturalHeight); g.drawImage(im, (-im.naturalWidth * k) / 2, (-im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k); return; } g.arc(0, 0, s * 0.6, 0, 7); break; }
  }
  g.closePath(); g.fill();
}
