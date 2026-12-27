import type { ReactNode } from 'react';
import data from '../../../data/art/silhouettes.json';

/**
 * 每張卡自己的剪影：data/art/silhouettes.json 寫外形參數，這裡用基本圖形拼出來。
 * 畫布是 100×100，和 CardArt 的兵種剪影相同。沒有登記的卡照舊用兵種剪影。
 */
interface Tank { k: 'tank'; hull: 'flat' | 'slope' | 'high' | 'box' | 'boat'; turret: 'round' | 'box' | 'slant' | 'long' | 'open' | 'shield' | 'tiny' | 'none'; gun: number; wheels: number; big?: 1; thick?: 1; brake?: 1; quad?: 1; wheeled?: 1 }
interface Plane { k: 'plane'; wing: 'straight' | 'taper' | 'slim' | 'swept' | 'ellipse' | 'stub' | 'bi'; engines: 1 | 2 | 3 | 4; tail: 'single' | 'twin' | 'boom'; nose: 'point' | 'prop' | 'radial' | 'glass' | 'short'; slim?: 1; fat?: 1; long?: 1; jet?: 1; boat?: 1; flaps?: 1; stripes?: 1 }
interface Gun { k: 'gun'; barrel: number; up: number; mount: 'wheels' | 'spoke' | 'tracks' | 'plate'; shield?: 'low' | 'high' | 'horns' | 'pulpit'; thick?: 1; brake?: 1 }
interface Soldier { k: 'soldier'; helmet: string; gear: string }
interface Icon { k: 'icon'; icon: string }
export type Silhouette = Tank | Plane | Gun | Soldier | Icon;

const nums = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function tank(t: Tank): ReactNode {
  const r = t.big ? 7 : 4.5, y = 79, gap = 64 / Math.max(1, t.wheels - 1), hulls = { flat: 'M10 60h78l4 8-4 8H12l-4-8z', slope: 'M8 62 22 54h56l16 12-6 10H12z', high: 'M10 58h80v18H12z', box: 'M8 54h82v12l-4 10H12L8 66z', boat: 'M4 56h92l-10 18-6 4H22z' };
  const cab = t.hull === 'high' ? 'M20 34h46l12 24H16z' : 'M24 40h36l24 15H18z', drop = t.turret === 'none' || t.hull === 'slope' || t.hull === 'box' ? 0 : t.hull === 'boat' ? 3 : 7,
    gunY = drop + (t.turret === 'none' ? (t.hull === 'high' ? 46 : 48) : 43), from = t.turret === 'none' ? 66 : t.turret === 'tiny' ? 52 : 58, h = t.thick ? 8 : 4.5;
  const turrets: Record<Tank['turret'], ReactNode> = {
    round: <path d="M28 54c0-13 6-19 17-19s18 6 18 19z" />, box: <path d="M28 35h30l5 5v14H28z" />, slant: <path d="M24 42l10-7h22l10 12-4 7H28z" />, long: <path d="M16 38h40l9 6-3 10H16z" />,
    open: <path d="M26 38l4-5 5 5h20l6 16H26z" />, shield: <path d="M34 30h22l8 24H34l6-12z" />, tiny: <path d="M40 42h14v12H40z" />, none: <path d={cab} />,
  };
  return <>
    <path d={hulls[t.hull]} />{t.hull === 'boat' && t.turret === 'none' && <path d="M50 44h22l6 12H50zM14 50h30v6H14z" opacity=".75" />}<g opacity=".85" transform={`translate(0 ${drop})`}>{turrets[t.hull === 'boat' && t.turret === 'none' ? 'tiny' : t.turret]}</g>
    {t.gun > 0 && !t.quad && <path d={`M${from} ${gunY - h / 2}h${Math.min(t.gun, 99 - from)}v${h}H${from}z`} />}
    {t.brake && <path d={`M${Math.min(from + t.gun, 99) - 6} ${gunY - h / 2 - 2}h6v${h + 4}h-6z`} />}
    {t.quad && nums(4).map((i) => <path key={i} d={`M54 ${32 + drop + i * 4}l34-${12 - i}v2.4L54 ${35 + drop + i * 4}z`} />)}
    {nums(t.wheels).map((i) => <circle key={i} cx={18 + i * gap} cy={y} r={r} />)}
    {!t.wheeled && <path d={`M12 ${y - r - 2}h76a${r + 2} ${r + 2} 0 0 1 0 ${2 * r + 4}H12a${r + 2} ${r + 2} 0 0 1 0-${2 * r + 4}z`} fill="none" stroke="currentColor" strokeWidth="2.5" />}
  </>;
}
function plane(p: Plane): ReactNode {
  const w = p.slim ? 3.5 : p.fat ? 7 : 5, top = p.nose === 'short' ? 22 : 12, end = p.long ? 92 : 86, wy = p.jet ? 46 : 38;
  const wings: Record<Plane['wing'], ReactNode> = {
    straight: <path d={`M6 ${wy}h88v13H6z`} />, taper: <path d={`M50 ${wy - 4} 96 ${wy + 5}v6L50 ${wy + 15} 4 ${wy + 11}v-6z`} />, slim: <path d={`M50 ${wy} 99 ${wy + 4}v4L50 ${wy + 10} 1 ${wy + 8}v-4z`} />,
    swept: <path d={`M50 ${wy - 14} 94 ${wy + 12}v7L50 ${wy + 8} 6 ${wy + 19}v-7z`} />, ellipse: <ellipse cx="50" cy={wy + 5} rx="44" ry="10" />, stub: <path d={`M50 ${wy - 3} 82 ${wy + 3}v8L50 ${wy + 13} 18 ${wy + 11}v-8z`} />,
    bi: <><path d={`M10 ${wy - 8}h80v10H10z`} /><path d={`M16 ${wy + 9}h68v8H16z`} opacity=".7" /><path d={`M24 ${wy}h3v12h-3zM73 ${wy}h3v12h-3z`} /></>,
  };
  const pods = p.engines === 2 ? [28, 72] : p.engines === 3 ? [26, 74] : p.engines === 4 ? [16, 33, 67, 84] : [], prop = (x: number, y: number): ReactNode => <path key={`p${x}`} d={`M${x - 9} ${y}h18v2.4h-18z`} opacity=".8" />;
  const spin = p.nose === 'prop' || p.nose === 'radial';
  return <>
    {wings[p.wing]}
    {p.tail === 'boom'
      ? <><path d={`M50 20l6 10v24l-6 8-6-8V30z`} /><path d="M25 30h6v54h-6zM69 30h6v54h-6zM22 80h56v6H22z" /></>
      : <><path d={`M${50 - w} ${top + 8}Q50 ${top - 6} ${50 + w} ${top + 8}L${50 + w} 56 ${52} ${end}h-4L${50 - w} 56z`} />
        {p.tail === 'twin' ? <path d={`M30 ${end - 10}h40v6H30zM27 ${end - 16}h5v16h-5zM68 ${end - 16}h5v16h-5z`} /> : <path d={`M50 ${end - 14} 68 ${end - 6}v5H32v-5z`} />}</>}
    {p.nose === 'radial' && <circle cx="50" cy={top + 5} r={w + 2.5} />}
    {p.nose === 'glass' && <circle cx="50" cy={top + 5} r={w + 1} opacity=".6" />}
    {pods.map((x) => <path key={x} d={p.jet ? `M${x - 5} ${wy - 4}h10v24l-5 5-5-5z` : `M${x - 4} ${wy - 9}q4-5 8 0v18h-8z`} />)}
    {!p.jet && pods.map((x) => prop(x, wy - 12))}{(spin || p.engines === 3) && prop(50, top - 2)}
    {p.boat && <path d="M2 50h7v14H2zM91 50h7v14h-7z" />}
    {p.flaps && <path d="M12 55h30v4H12zM58 55h30v4H58z" opacity=".6" />}
    {p.stripes && <path d={`M40 ${end - 24}h20v4H40zM42 ${end - 17}h16v3H42z`} opacity=".7" />}
  </>;
}
function gun(g: Gun): ReactNode {
  const h = g.thick ? 9 : 5, bx = g.mount === 'plate' ? 34 : 44, by = g.mount === 'tracks' ? 48 : 60;
  return <>
    <g transform={`rotate(${-g.up} ${bx} ${by})`}><path d={`M${bx - 16} ${by - h / 2 - 1.5}h22v${h + 3}h-22z`} /><path d={`M${bx} ${by - h / 2}h${g.barrel + 8}v${h}H${bx}z`} />{g.brake && <path d={`M${bx + g.barrel + 2} ${by - h / 2 - 2.5}h7v${h + 5}h-7z`} />}</g>
    {g.mount === 'tracks' && <><path d="M10 58h76l6 9-6 9H14l-8-9z" /><path d="M14 72h70a8 8 0 0 1 0 16H14a8 8 0 0 1 0-16z" opacity=".7" /></>}
    {(g.mount === 'wheels' || g.mount === 'spoke') && <><path d="M40 60 6 84l3 5 38-20z" /><circle cx="48" cy="72" r="14" {...LINE} strokeWidth={g.mount === 'spoke' ? 4 : 7} />{g.mount === 'spoke' ? <path d="M48 58v28M34 72h28M38 62l20 20M58 62 38 82" {...LINE} strokeWidth="2" /> : <circle cx="48" cy="72" r="4" />}</>}
    {g.mount === 'plate' && <><path d="M50 44 74 88M44 48 56 88" {...LINE} strokeWidth="4" /><path d="M10 82h34l4 7H6z" /></>}
    {g.shield === 'low' && <path d="M50 40h6l3 28h-7z" />}{g.shield === 'high' && <path d="M22 34h30l8 25H16z" opacity=".75" />}
    {g.shield === 'pulpit' && <><path d="M18 42h40v17H18z" opacity=".75" /><path d="M54 30h13v28H54z" /><path d="M62 24h16v3H62z" /></>}
    {g.shield === 'horns' && <path d="M40 62 34 28h5l7 32zM50 62 48 26h5l3 34z" opacity=".8" />}
  </>;
}
const HELMETS: Record<string, ReactNode> = {
  steel: <path d="M32 36c0-12 7-19 18-19s18 7 18 19l5 7H62l-2-5H40l-2 5H27z" />, brodie: <path d="M24 36c10-3 9-15 26-15s16 12 26 15l3 4H21z" />, m1: <path d="M31 39c-1-14 7-21 19-21s20 7 19 21l3 2H28z" />,
  su: <path d="M31 38c0-13 7-22 19-22s19 9 19 22l2 5-6-2H35l-6 2z" />, field: <path d="M33 38c-1-11 5-18 17-18s18 7 17 18l8 3-2 3H33zM33 38h5v15h-6zM62 40h5v13h-6z" />, beret: <path d="M30 33c4-12 30-17 42-7 4 5 2 10-4 11H33z" />,
  fur: <path d="M31 22h38l3 17H28z" />, hood: <path d="M50 14c-16 0-24 14-23 32 0 10 5 17 9 19l5-9V38h18v18l5 9c4-2 9-9 9-19 1-18-7-32-23-32z" />, officer: <path d="M26 26c12-9 36-9 48 0l-6 9H32zM32 35h36l5 5c-14 4-32 4-46 0z" />,
  slouch: <path d="M34 32c0-10 6-14 16-14s16 4 16 14l16-5c-2 9-10 13-32 13S20 40 18 31z" />, sailor: <path d="M31 27c10-6 28-6 38 0v11H31zM69 34l11 14-5 2-9-12z" />, scarf: <path d="M31 40c-3-16 6-25 19-25s22 9 19 25l5 20-9 4-3-24H38l-3 24-9-4z" />,
};
const GEAR: Record<string, ReactNode> = {
  rifle: <path d="M80 14h4v52l4 20h-9l-1-20z" />, mg: <><path d="M58 62h40v5H58zM62 58h16v13H62z" /><path d="M70 70 60 92M72 70l12 22" {...LINE} strokeWidth="3.5" /></>, launcher: <path d="M14 78 90 26l3 4-76 52zM40 62l8 14-4 2-8-13z" />,
  bike: <><circle cx="24" cy="84" r="11" {...LINE} strokeWidth="4" /><circle cx="78" cy="84" r="11" {...LINE} strokeWidth="4" /><path d="M24 84 40 68h26l12 16M66 68l4-9h8" {...LINE} strokeWidth="4" /></>,
  horse: <path d="M66 96V70l-8-6 4-14 16-12 3-7 4 6 6 16 7 9-4 6-10-3v31z" />, ski: <path d="M12 94 80 20l4 3-68 74zM22 97 92 32l3 4-66 63z" opacity=".85" />, satchel: <><path d="M62 66h28v22H62z" /><path d="M66 66c0-9 20-9 20 0" {...LINE} strokeWidth="3" /><path d="M75 60V46l7-5" {...LINE} strokeWidth="3" /></>,
  chute: <path d="M6 24C10 4 90 4 94 24c-8-5-14-5-20 0-7-5-13-5-18 0-6-5-12-5-18 0-6-5-12-5-18 0-5-4-9-4-14 0zM8 24l26 40 2-1L20 25zM92 24 66 64l-2-1 16-38z" opacity=".55" />, cross: <path d="M70 58h10v10h10v10H80v10H70V78H60V68h10z" />,
  binocular: <path d="M54 48h10v-4h8v4h4v-4h8v4h2l4 20H76l-1-9h-2l-1 9H58z" transform="translate(-20 -2)" />, flame: <><path d="M14 60h12v32H14z" /><path d="M60 68h18v4H60z" /><path d="M78 76c-3-14 6-14 5-28 8 6 6 12 11 14 6 8 0 20-16 14z" /></>,
  blade: <path d="M66 86c4-8 8-10 10-20s8-18 16-20c-2 12 0 16-6 26-4 6-10 8-14 16z" />, whistle: <><path d="M62 70h22a9 9 0 1 1-9 9H62z" /><path d="M66 62l-4-8M76 60l2-9M86 64l7-6" {...LINE} strokeWidth="3" /></>, map: <path d="M54 62l14 5 12-5 14 5v24l-14-5-12 5-14-5z" />,
  lantern: <><path d="M68 66h18l3 24H65z" /><path d="M70 66c0-12 14-12 14 0" {...LINE} strokeWidth="3" /></>,
};
const soldier = (s: Soldier): ReactNode => <><path d="M37 38h26v10c0 9-6 15-13 15s-13-6-13-15z" opacity=".7" /><path d="M20 96c0-20 12-31 30-31s30 11 30 31z" opacity=".85" />{HELMETS[s.helmet]}<g>{GEAR[s.gear]}</g></>;

const ICONS: Record<string, ReactNode> = {
  wrench: <><path d="M72 14a19 19 0 0 0-23 25L16 72a9 9 0 0 0 13 13l33-33a19 19 0 0 0 24-24L74 40l-11-3-3-11z" /></>, back: <path d="M46 18 14 48l32 30V60c18-2 30 4 40 20 0-26-14-44-40-44z" />, wedge: <path d="M50 10 88 84 50 62 12 84zM50 30v24l18 11z" fillRule="evenodd" />,
  burst: <path d="m50 8 8 24 22-13-12 22 26 7-26 9 14 22-24-12-6 25-9-25-23 13 13-23-25-7 25-9-14-21 23 12z" />, truck: <><path d="M8 34h48v34H8zM60 44h18l14 14v10H60z" /><circle cx="24" cy="74" r="9" /><circle cx="74" cy="74" r="9" /></>,
  truckball: <><path d="M8 44h46v26H8zM58 50h16l14 12v8H58z" /><circle cx="24" cy="76" r="8" /><circle cx="72" cy="76" r="8" /><circle cx="72" cy="26" r="15" /></>, cross: <><path d="M10 84 86 22M90 84 14 22" {...LINE} strokeWidth="7" /><circle cx="50" cy="53" r="13" /></>,
  bridge: <><path d="M4 46h34l-6 10H4zM96 46H66l5 12h25z" /><path d="M8 84C10 62 30 60 32 56M92 84c-2-22-18-24-21-26" {...LINE} strokeWidth="6" /><path d="m52 24 4 14 12-6-7 12 11 8-14 0-5 14-5-14-13 2 10-10-7-11 12 4z" /></>,
  wall: <path d="M8 34h24v14H8zM36 34h28v14H36zM68 34h24v14H68zM8 52h12v14H8zM24 52h24v14H24zM52 52h24v14H52zM80 52h12v14H80zM8 70h24v14H8zM36 70h28v14H36zM68 70h24v14H68z" />, depth: <><path d="M14 86 50 66l36 20V74L50 54 14 74z" /><path d="M14 62 50 42l36 20V50L50 30 14 50z" opacity=".75" /><path d="M14 38 50 18l36 20V26L50 6 14 26z" opacity=".5" /></>,
  shells: <>{[14, 40, 66].map((x) => <path key={x} d={`M${x} 88V44c0-14 5-22 10-30 5 8 10 16 10 30v44zM${x} 74h20v5H${x}z`} fillRule="evenodd" />)}</>, factory: <path d="M8 88V48l20 12V48l20 12V48l20 12V16h10l4 72zM20 68h10v8H20zM42 68h10v8H42z" fillRule="evenodd" />,
  snow: <path d="M50 8v84M14 29l72 42M86 29 14 71M40 14l10 10 10-10M40 86l10-10 10 10M14 42l13-4-3-13M86 58l-13 4 3 13M86 42l-13-4 3-13M14 58l13 4-3 13" {...LINE} />, scope: <><circle cx="50" cy="50" r="32" {...LINE} strokeWidth="6" /><path d="M50 6v32M50 62v32M6 50h32M62 50h32" {...LINE} strokeWidth="3.5" /><circle cx="50" cy="50" r="4" /></>,
  landing: <><path d="M8 40h50v24H16zM58 40l26 24H58z" /><path d="M4 78c10-8 16-8 24 0s16 8 24 0 16-8 24 0 14 8 20 0" {...LINE} /></>, fuze: <><path d="M36 90V50c0-16 6-28 14-38 8 10 14 22 14 38v40z" /><path d="M22 26c-8 12-8 24 0 36M78 26c8 12 8 24 0 36M12 18c-12 18-12 34 0 52M88 18c12 18 12 34 0 52" {...LINE} strokeWidth="4" /></>,
  islands: <><path d="M6 76c2-12 18-14 24 0zM40 58c2-12 18-14 24 0zM70 38c2-12 18-14 24 0z" /><path d="M18 58C20 30 44 24 78 24" {...LINE} strokeWidth="4" strokeDasharray="8 8" /><path d="M72 14l12 10-13 9z" /></>, tents: <><path d="M30 30 58 84H4zM30 52 20 84h20z" fillRule="evenodd" /><path d="M72 40 98 84H64L52 62z" opacity=".75" /></>,
  curtain: <>{nums(6).map((i) => <path key={i} d={`M${10 + i * 15} ${14 + (i % 2) * 10}v${50 - (i % 2) * 8}`} {...LINE} strokeWidth="6" />)}<path d="M4 76h92v8H4z" /></>, radio: <><path d="M16 46h50v40H16zM24 54h20v12H24zM54 56a5 5 0 1 1 0 10 5 5 0 0 1 0-10z" fillRule="evenodd" /><path d="M58 46V12M70 14c8 8 8 18 0 26M80 8c13 12 13 26 0 38" {...LINE} strokeWidth="4" /></>,
  dunes: <><path d="M4 76c18-24 30-24 46-6 12-18 30-18 46 6v12H4z" /><circle cx="72" cy="28" r="12" opacity=".7" /><path d="M20 40h26v10H20zM26 32h12v8H26z" opacity=".55" /></>, shop: <path d="M12 20h76l6 20H6zM14 46h72v42H14zM22 54h26v18H22zM58 54h18v34H58z" fillRule="evenodd" />,
  pier: <><path d="M4 42h92v9H4zM12 51h10v24H12zM44 51h10v24H44zM76 51h10v24H76zM60 24h20v18H60z" /><path d="M4 86c10-8 16-8 24 0s16 8 24 0 16-8 24 0 14 8 20 0" {...LINE} strokeWidth="4" /></>, radar: <><path d="M22 22a40 40 0 0 0 54 54zM46 50 64 32" /><path d="M46 50 66 30" {...LINE} strokeWidth="4" /><circle cx="68" cy="28" r="6" /><path d="M40 66 28 92h44L58 72z" /></>,
  shieldback: <path d="M50 8 86 20v26c0 22-14 34-36 46-22-12-36-24-36-46V20zM52 34 30 50l22 16V56h20V44H52z" fillRule="evenodd" />, ship: <><path d="M4 62h92L84 82H16zM30 48h34v14H30zM38 34h8v14h-8zM52 38h7v10h-7z" /><path d="M66 54h20v3H66zM12 56h18v3H12z" /></>,
  planes: <>{[[50, 8], [20, 44], [80, 44]].map(([x = 0, y = 0]) => <path key={x} transform={`translate(${x - 20} ${y}) scale(.4)`} d="M46 6h8l4 26 38 13v9l-38-3-3 25 13 8v7l-18-4-18 4v-7l13-8-3-25-38 3v-9l38-13z" />)}</>, waves: <>{[14, 38, 62].map((x, i) => <path key={x} d={`M${x} 16l28 34-28 34h-10l22-34L${x - 10} 16z`} opacity={0.5 + i * 0.25} />)}</>,
  turn: <><path d="M26 88V48c0-30 44-30 44 0v14" {...LINE} strokeWidth="11" strokeLinecap="butt" /><path d="M52 58h36L70 82z" /></>, torpedo: <><path d="M10 38h58c14 0 22 6 24 12-2 6-10 12-24 12H10zM4 30h8v40H4z" /><path d="M14 78h52M24 88h34" {...LINE} strokeWidth="3.5" /></>,
  hill: <><path d="M4 86 40 26c6-8 14-8 20 0l36 60z" opacity=".7" /><path d="M62 60h18v14H62z" /><path d="M6 24c14-10 26-8 36-2" {...LINE} strokeWidth="4" strokeDasharray="7 7" /></>,
};
const TABLE = data as unknown as Record<string, Silhouette | undefined>;
export const hasSilhouette = (id: string): boolean => Object.hasOwn(TABLE, id);
/** 這張卡自己的剪影；沒有就回傳 null */
export function silhouette(id: string): ReactNode {
  const a = hasSilhouette(id) ? TABLE[id] : undefined;
  if (!a) return null;
  switch (a.k) {
    case 'tank': return tank(a);
    case 'plane': return plane(a);
    case 'gun': return gun(a);
    case 'soldier': return soldier(a);
    case 'icon': return ICONS[a.icon] ?? null;
  }
}
