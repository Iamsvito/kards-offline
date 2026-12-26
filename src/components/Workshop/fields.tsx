import { useEffect, useRef, type ReactNode } from 'react';

export function Slider({ label, value, min, max, step = 1, text, onChange }: { label: string; value: number; min: number; max: number; step?: number; text?: string; onChange(v: number): void }) {
  return <label className="slider"><span>{label}<b>{text ?? value}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}
/** 小整數用的加減鈕，手指比較好按 */
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange(v: number): void }) {
  const set = (v: number): void => onChange(Math.max(min, Math.min(max, Math.round(v) || 0)));
  return (
    <div className="stepper" role="group" aria-label={label}><span>{label}</span>
      <div><button type="button" aria-label={`${label}減 1`} disabled={value <= min} onClick={() => set(value - 1)}>−</button>
        <input inputMode="numeric" aria-label={label} value={value} onFocus={(e) => e.target.select()} onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')))} />
        <button type="button" aria-label={`${label}加 1`} disabled={value >= max} onClick={() => set(value + 1)}>＋</button></div>
    </div>
  );
}
export function Color({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  return <label className="color"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} />{label}</label>;
}
export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange(v: T): void }) {
  return <label className="select"><span>{label}</span><select value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>;
}
export function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: readonly T[]; options: ReadonlyArray<readonly [T, string]>; onChange(v: T): void }) {
  return <fieldset className="choice"><legend>{label}</legend><div className="row">{options.map(([id, name]) => <button type="button" key={id} aria-pressed={value.includes(id)} onClick={() => onChange(id)}>{name}</button>)}</div></fieldset>;
}
export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const old = document.activeElement as HTMLElement | null; box.current?.focus(); return () => old?.focus?.(); }, []);
  return (
    <div className="modal top" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="panel studio" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <header className="row"><h2>{title}</h2><button type="button" className="quiet" onClick={onClose}>關閉</button></header>
        {children}
      </div>
    </div>
  );
}
export const errorText = (e: unknown): string => (e instanceof DOMException && e.name === 'QuotaExceededError' ? '瀏覽器的儲存空間滿了，刪掉一些作品再試' : e instanceof Error && e.message ? e.message : '沒有存成功');
/** 作品編輯畫面共用的名稱欄和存檔鈕 */
export function SaveBar({ name, onName, onSave, onCancel, error }: { name: string; onName(v: string): void; onSave(): void; onCancel(): void; error?: string | null }) {
  return (
    <div className="save-bar">
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><input aria-label="作品名稱" placeholder="取個名字" maxLength={24} value={name} onChange={(e) => onName(e.target.value)} />
        <button type="button" className="primary" disabled={!name.trim()} onClick={onSave}>存起來</button><button type="button" className="quiet" onClick={onCancel}>不存</button></div>
    </div>
  );
}
