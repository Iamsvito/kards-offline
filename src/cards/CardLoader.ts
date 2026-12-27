import history from '../../data/history/cards.json';
import type { CardDef, CardFile, EffectAction, KeywordId, TargetRequirement } from './Card';
import { BUILTIN_SETS, isUnitType } from './Card';
import { CardDatabase } from './CardDatabase';
import { validateCard } from './CardValidator';
import { TYPE_NAMES } from './labels';
import { allKeywords } from '../engine/keywords';
import { nations } from '../nations/NationRegistry';

export const CARD_SCHEMA_VERSION = 1;
const files = import.meta.glob<CardFile>(['../../data/cards/*.json', '!../../data/cards/{cards,metadata,sync-history}.json'], { eager: true, import: 'default' });

/** 內建卡牌，手寫的 <國家>.json。同步來的卡在 cards.json，由 sync/ 處理。資料有錯就直接停下來，不讓壞資料進到遊戲。 */
export function loadBuiltinCards(): CardDatabase {
  const db = new CardDatabase(Object.keys(files).sort().flatMap((k) => (files[k] as CardFile).cards.map((c) => { const flavor = (history as Record<string, string>)[c.id]; return flavor ? { ...c, flavor } : c; })));
  const bad = db.all().flatMap((c) => validateCard(c, db).map((e) => `${c.id}：${e}`));
  if (bad.length) throw new Error(`內建卡牌資料有錯：\n${bad.join('\n')}`);
  return db;
}

export interface ImportResult { cards: CardDef[]; errors: string[]; notes: string[] }

/** 匯入 JSON：{ schemaVersion, cards: [...] }，合法的卡才會收。 */
export function importJson(text: string, base: CardDatabase): ImportResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { cards: [], errors: ['檔案不是正確的 JSON'], notes: [] }; }
  const file = raw as Partial<CardFile>;
  if (!file || !Array.isArray(file.cards)) return { cards: [], errors: ['檔案裡沒有 cards 清單'], notes: [] };
  return importCards(file.cards, file.schemaVersion, base);
}
export function importCards(list: CardDef[], version: unknown, base: CardDatabase): ImportResult {
  if (version !== CARD_SCHEMA_VERSION) return { cards: [], errors: [`只支援格式版本 ${CARD_SCHEMA_VERSION}，這個檔案是 ${String(version)}`], notes: [] };
  // 匯入的卡沒有跑過自動測試，不能沿用檔案自己寫的 TESTED / VERIFIED
  const cards = list.filter((c) => typeof c === 'object' && c !== null).map((c): CardDef => ({ ...c, status: c.status === 'DATA_READY' || c.pendingText ? 'DATA_READY' : 'EFFECT_IMPLEMENTED' }));
  return accept(cards, base, []);
}
function accept(cards: CardDef[], base: CardDatabase, notes: string[]): ImportResult {
  const errors: string[] = [], ok: CardDef[] = [], seen = new Set<string>();
  const known = base.with(cards.filter((c) => typeof c?.id === 'string'));
  for (const c of cards) {
    const label = c.name || c.id || '沒有名稱的卡';
    const why = validateCard(c, known);
    if (base.has(c.id) && BUILTIN_SETS.includes(base.get(c.id).set)) why.push('代號和內建卡牌重複');
    if (seen.has(c.id)) why.push('檔案裡有重複的代號');
    seen.add(c.id);
    if (why.length) errors.push(`「${label}」沒有匯入：${why.join('、')}`); else ok.push(c);
  }
  return { cards: ok, errors, notes };
}
export const exportJson = (cards: CardDef[]): string => JSON.stringify({ schemaVersion: CARD_SCHEMA_VERSION, cards }, null, 1);

/* ---------- 試算表（CSV）：和《紙上談兵》卡牌工坊的範本同一種格式 ---------- */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\ufeff/, '');
  const head = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = [',', '\t', ';'].sort((a, b) => head.split(b).length - head.split(a).length)[0] as string;
  const rows: string[][] = [];
  let row: string[] = [], cur = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (text[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cur) quoted = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const TARGETS: Record<string, TargetRequirement> = {
  敵方單位: { side: 'enemy' }, 敵方前線單位: { side: 'enemy', filter: { line: 'front' } }, 敵方支援線單位: { side: 'enemy', filter: { line: 'support' } },
  敵方坦克: { side: 'enemy', filter: { types: ['tank'] } }, 敵方飛機: { side: 'enemy', filter: { types: ['fighter', 'bomber'] } },
  敵方坦克或飛機: { side: 'enemy', filter: { types: ['tank', 'fighter', 'bomber'] } }, 敵方單位或敵方總部: { side: 'enemy', includeHq: true },
  友方單位: { side: 'friendly' }, 另一個友方單位: { side: 'friendly', filter: { excludeSelf: true } },
  友方步兵: { side: 'friendly', filter: { types: ['infantry'] } }, 友方坦克: { side: 'friendly', filter: { types: ['tank'] } },
};
const lineFilter = (z: string): { filter?: { line: 'front' | 'support' } } => (z === '前線' ? { filter: { line: 'front' } } : z === '支援線' ? { filter: { line: 'support' } } : {});
const kwByName = (n: string): KeywordId | undefined => allKeywords().find((k) => k.name === n)?.id;
const chosen = { kind: 'chosen' } as const;
type Parsed = { a: EffectAction; needs?: 'enemy' | 'friendly' };
const TOKENS: Array<[RegExp, (m: RegExpExecArray) => Parsed | null]> = [
  [/^傷害(\d+)$/, (m) => ({ a: { action: 'DAMAGE', target: chosen, amount: Number(m[1]) }, needs: 'enemy' })],
  [/^回復(\d+)$/, (m) => ({ a: { action: 'HEAL', target: chosen, amount: Number(m[1]) }, needs: 'friendly' })],
  [/^增益\+?(\d+)\/\+?(\d+)$/, (m) => ({ a: { action: 'BUFF', target: chosen, attack: Number(m[1]), defense: Number(m[2]) }, needs: 'friendly' })],
  [/^再次行動$/, () => ({ a: { action: 'READY', target: chosen }, needs: 'friendly' })],
  [/^獲得(.+)$/, (m) => { const keyword = kwByName(m[1] ?? ''); return keyword ? { a: { action: 'SET_KEYWORD', target: chosen, keyword }, needs: 'friendly' } : null; }],
  [/^區域傷害(前線|支援線|全部)(\d+)$/, (m) => ({ a: { action: 'DAMAGE', target: { kind: 'all', side: 'enemy', ...lineFilter(m[1] ?? '') }, amount: Number(m[2]) } })],
  [/^隨機傷害(\d+)[x×*](\d+)$/i, (m) => ({ a: { action: 'DAMAGE', target: { kind: 'random', side: 'enemy', count: 1 }, amount: Number(m[1]), repeat: Number(m[2]) } })],
  [/^總部回復(\d+)$/, (m) => ({ a: { action: 'HEAL', target: { kind: 'hq', side: 'friendly' }, amount: Number(m[1]) } })],
  [/^區域增益(前線|支援線|全部)\+?(\d+)\/\+?(\d+)$/, (m) => ({ a: { action: 'BUFF', target: { kind: 'all', side: 'friendly', ...lineFilter(m[1] ?? '') }, attack: Number(m[2]), defense: Number(m[3]) } })],
  [/^抽牌(\d+)$/, (m) => ({ a: { action: 'DRAW', count: Number(m[1]) } })],
  [/^補給(\d+)$/, (m) => ({ a: { action: 'ADD_KREDIT', amount: Number(m[1]) } })],
  [/^預備隊(\d+)$/, (m) => ({ a: { action: 'SUMMON', cardId: 'tk_res', count: Number(m[1]) } })],
];
const hash = (s: string): string => { let h = 0x811c9dc5; for (const c of s) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 0x01000193); return (h >>> 0).toString(36); };

/** 匯入試算表。看不懂的效果不會亂猜：原文留在 pendingText，那張卡標成 DATA_READY。 */
export function importCsv(text: string, base: CardDatabase): ImportResult {
  const rows = parseCsv(text), notes: string[] = [];
  const head = (rows.shift() ?? []).map((s) => s.trim());
  if (!head.includes('名稱')) return { cards: [], errors: ['第一列要有「名稱」這一欄'], notes };
  const used = new Map<string, number>();
  const cards = rows.map((r, i): CardDef => {
    const get = (col: string): string => (r[head.indexOf(col)] ?? '').trim().replace(/^'(?=[=+\-@])/, '');
    const name = get('名稱') || '新卡牌', where = `第 ${i + 2} 列「${name}」`;
    const num = (col: string, dflt: number): number => { const v = get(col); if (v === '') return dflt; const n = Number(v); if (Number.isInteger(n)) return n; notes.push(`${where}的${col}「${v}」不是整數，改用 ${dflt}`); return dflt; };
    const nationName = get('國家'), typeName = get('兵種');
    const nation = nations.all().find((n) => n.name === nationName)?.id;
    if (!nation) notes.push(`${where}的國家${nationName ? `「${nationName}」看不懂` : '沒有填'}，先用德國`);
    const type = (Object.keys(TYPE_NAMES) as CardDef['type'][]).find((t) => TYPE_NAMES[t] === typeName && t !== 'countermeasure');
    if (!type) notes.push(`${where}的兵種${typeName ? `「${typeName}」看不懂` : '沒有填'}，先用步兵`);
    const kind = type ?? 'infantry', pending: string[] = [];
    const keywords: CardDef['keywords'] = {};
    for (const tok of get('關鍵字').split('、').map((s) => s.trim()).filter(Boolean)) {
      const m = /^(.+?)\s*(\d*)$/.exec(tok), id = m ? kwByName(m[1] ?? '') : undefined;
      if (id) keywords[id] = Number(m?.[2] || 1); else pending.push(tok);
    }
    const actions: EffectAction[] = [];
    let needs: Parsed['needs'];
    for (const tok of get('效果').split('、').map((s) => s.trim()).filter(Boolean)) {
      const hit = TOKENS.map(([re, make]) => { const m = re.exec(tok); return m ? make(m) : null; }).find((x) => x);
      if (!hit || (needs && hit.needs && needs !== hit.needs)) { pending.push(tok); continue; }
      needs = hit.needs ?? needs;
      actions.push(hit.a);
    }
    const target = needs ? (TARGETS[get('目標')] ?? TARGETS[needs === 'enemy' ? '敵方單位' : '友方單位']) : undefined;
    if (get('目標') && !TARGETS[get('目標')]) pending.push(`目標：${get('目標')}`);
    if (pending.length) notes.push(`${where}有看不懂的內容，標成「效果未完成」：${pending.join('、')}`);
    const slug = `x_${hash(`${name}|${nation}|${kind}`)}`, n = used.get(slug) ?? 0;
    used.set(slug, n + 1);
    const lim = num('同名上限', 3);
    return {
      id: n ? `${slug}_${n}` : slug, name, nation: nation ?? 'germany', type: kind, cost: num('費用', 2),
      rarity: lim <= 1 ? 'legendary' : lim === 2 ? 'rare' : 'common', set: 'imported', status: pending.length ? 'DATA_READY' : 'EFFECT_IMPLEMENTED',
      ...(isUnitType(kind) ? { opCost: num('行動費', 1), attack: num('攻擊', 2), defense: num('防禦', 2), keywords } : {}),
      ...(target ? { target } : {}),
      ...(actions.length ? { effects: [{ trigger: kind === 'order' ? 'ON_PLAY' as const : 'ON_DEPLOY' as const, actions }] } : {}),
      ...(get('歷史介紹') ? { flavor: get('歷史介紹').slice(0, 400) } : {}),
      ...(pending.length ? { pendingText: pending.join('、') } : {}),
    };
  });
  return accept(cards, base, notes);
}
