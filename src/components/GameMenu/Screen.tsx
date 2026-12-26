import type { ReactNode } from 'react';
import { go, type Route } from '../../app/router';

export function Screen({ title, back = 'menu', actions, children, wide = false }: { title: string; back?: Route; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`screen${wide ? ' wide' : ''}`}>
      <header className="screen-head"><button type="button" className="quiet" onClick={() => go(back)}>返回</button><h1>{title}</h1><div className="row">{actions}</div></header>
      {children}
    </div>
  );
}
/** 一組單選按鈕 */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; name: string; title?: string }>; onChange(v: T): void }) {
  return (
    <fieldset className="choice"><legend>{label}</legend>
      <div className="row">{options.map((o) => <button type="button" key={o.id} aria-pressed={value === o.id} title={o.title} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>
    </fieldset>
  );
}
