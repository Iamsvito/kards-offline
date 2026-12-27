import type { ChangeKind } from './types';

export const CHANGE_NAMES: Record<ChangeKind, string> = {
  NEW_CARD: '新卡', UPDATED_CARD: '內容修改', REMOVED_CARD: '移除', POOL_CHANGED: '卡池改變', EXPANSION_CHANGED: '系列改變', EFFECT_DESCRIPTION_CHANGED: '效果說明改變', IMAGE_CHANGED: '圖片改變',
};
export const FIELD_NAMES: Record<string, string> = {
  importId: '匯入代號', name: '名稱', names: '各語言名稱', nation: '國家', type: '兵種', cost: '費用', opCost: '行動費', attack: '攻擊', defense: '防禦', rarity: '稀有度',
  expansion: '系列', pool: '卡池', image: '圖片', description: '效果說明', keywords: '關鍵字', rules: '效果', flavor: '介紹', extra: '其他欄位', media: '音效、特效和樣式',
};
