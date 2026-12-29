/** 卡牌與效果 DSL 的型別。這裡只有資料形狀，沒有規則。 */
export const UNIT_TYPES = ['infantry', 'tank', 'artillery', 'fighter', 'bomber'] as const;
export type UnitType = (typeof UNIT_TYPES)[number];
export const CARD_TYPES = [...UNIT_TYPES, 'order', 'countermeasure'] as const;
export type CardType = (typeof CARD_TYPES)[number];
export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];
export const STATUSES = ['DATA_READY', 'EFFECT_IMPLEMENTED', 'TESTED', 'VERIFIED'] as const;
export type ImplementationStatus = (typeof STATUSES)[number];

export const TRIGGERS = [
  'ON_PLAY', 'ON_DEPLOY', 'ON_ATTACK', 'ON_DEFEND', 'ON_DEATH', 'ON_MOVE', 'ON_DAMAGE',
  'ON_TURN_START', 'ON_TURN_END', 'ON_ORDER_PLAYED', 'ON_UNIT_DESTROYED', 'ON_FRONTLINE_CAPTURE',
  'ON_COUNTER', 'PASSIVE', 'DELAYED',
] as const;
export type Trigger = (typeof TRIGGERS)[number];

export const ACTIONS = [
  'DAMAGE', 'HEAL', 'BUFF', 'DEBUFF', 'DRAW', 'DISCARD', 'DESTROY', 'SUMMON', 'TRANSFORM', 'RETURN_TO_HAND',
  'ADD_KREDIT', 'REDUCE_COST', 'COPY', 'RANDOM_EFFECT', 'SET_KEYWORD', 'REMOVE_KEYWORD', 'READY', 'SUPPRESS', 'RETREAT', 'CANCEL',
] as const;
export type ActionName = (typeof ACTIONS)[number];

export const KEYWORD_IDS = ['blitz', 'fury', 'guard', 'armor', 'smoke', 'ambush', 'airborne', 'mobilize', 'bond', 'entrench', 'coop'] as const;
export type KeywordId = (typeof KEYWORD_IDS)[number];
export type KeywordMap = Partial<Record<KeywordId, number>>;

export type Side = 'friendly' | 'enemy' | 'any';
export type LineName = 'support' | 'front';

export interface TargetFilter {
  types?: UnitType[];
  nations?: string[];
  line?: LineName;
  keyword?: KeywordId;
  damaged?: boolean;
  maxCost?: number;
  excludeSelf?: boolean;
}
/** 打牌時由玩家選的目標 */
export interface TargetRequirement { side: Side; filter?: TargetFilter; includeHq?: boolean }

export type EffectTarget =
  | { kind: 'chosen' | 'self' | 'eventSource' | 'eventTarget' }
  /** 同一條線上緊鄰自己左右的友軍，總部不算 */
  | { kind: 'adjacent' }
  | { kind: 'hq'; side: 'friendly' | 'enemy' }
  | { kind: 'all'; side: Side; filter?: TargetFilter }
  | { kind: 'random'; side: Side; count: number; filter?: TargetFilter };

export interface EffectAction {
  action: ActionName;
  target?: EffectTarget;
  amount?: number;
  attack?: number;
  defense?: number;
  /** 'turn' 只能搭配攻擊力 */
  duration?: 'permanent' | 'turn';
  count?: number;
  repeat?: number;
  side?: 'friendly' | 'enemy';
  scope?: 'all' | 'random';
  keyword?: KeywordId;
  value?: number;
  cardId?: string;
  /** DRAW：只抽這種卡，牌庫裡沒有就不抽 */
  cardType?: CardType;
  options?: EffectAction[][];
}

export type Condition =
  | { type: 'CONTROLS_FRONT' }
  | { type: 'ENEMY_CONTROLS_FRONT' }
  /** 我方單位比敵方少 */
  | { type: 'FEWER_UNITS' }
  /** 我方總部防禦比敵方低 */
  | { type: 'LOWER_HQ' }
  | { type: 'HQ_AT_MOST'; amount: number }
  | { type: 'FRIENDLY_UNITS_AT_LEAST'; amount: number }
  | { type: 'MAX_KREDIT_AT_LEAST'; amount: number }
  | { type: 'HAND_AT_MOST'; amount: number };

export interface EffectDef {
  trigger: Trigger;
  actions: EffectAction[];
  /** 觸發事件屬於哪一方；沒寫就用各觸發的預設值 */
  scope?: Side;
  condition?: Condition;
  oncePerTurn?: boolean;
  priority?: number;
  /** DELAYED：幾個自己的回合之後，在回合開始時發動 */
  delay?: number;
}

export interface CounterRequirement {
  on: 'ATTACK' | 'ORDER' | 'DEPLOY' | 'MOVE';
  sourceTypes?: UnitType[];
  againstHq?: boolean;
}

/** 外觀和聲音：指到作品庫裡的作品（見 src/media）。只影響畫面和聲音，規則引擎不讀 */
export type LookSlot = 'enter' | 'attack' | 'death';
export interface CardLook { style?: string; sounds?: Partial<Record<LookSlot, string>>; fx?: Partial<Record<LookSlot, string>> }

export interface CardDef {
  id: string;
  name: string;
  nation: string;
  type: CardType;
  cost: number;
  rarity: Rarity;
  set: string;
  status: ImplementationStatus;
  opCost?: number;
  attack?: number;
  defense?: number;
  keywords?: KeywordMap;
  target?: TargetRequirement;
  effects?: EffectDef[];
  counter?: CounterRequirement;
  token?: boolean;
  /** 只給人看的故事文字；規則文字由 describe.ts 從效果產生 */
  flavor?: string;
  /** 匯入時看不懂、還沒做成效果的原文。有這個欄位的卡一定是 DATA_READY */
  pendingText?: string;
  /** 圖片路徑或 data URL；沒有就用程式畫的佔位圖 */
  art?: string;
  look?: CardLook;
}
/** 內建卡用的系列代號，匯入和同步的卡不能用 */
export const BUILTIN_SETS: readonly string[] = ['core', 'reinforce'];
export interface CardFile { schemaVersion: number; cards: CardDef[] }

export const isUnitType = (t: CardType): t is UnitType => (UNIT_TYPES as readonly string[]).includes(t);
