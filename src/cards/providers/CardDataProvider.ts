import type { SourceCard } from '../sync/types';

export interface CatalogPage { items: unknown[]; /** 這一頁附的作品（音效、特效、樣式…） */ media?: unknown[]; totalPages: number; /** 來源說總共有幾張；不知道就是 null */ total: number | null }

/** 每個卡牌來源都實作這個介面。同步服務只認得它，不知道資料從哪裡來。 */
export interface CardDataProvider {
  readonly id: string;
  readonly name: string;
  /** page 從 1 開始 */
  fetchPage(page: number): Promise<CatalogPage>;
  /** 清單裡的這一筆是不是少了欄位，要另外抓完整資料 */
  needsDetail?(raw: unknown): boolean;
  fetchCard?(raw: unknown): Promise<unknown>;
  /** 換成內部格式。沒有對應的欄位要放進 extra，不能悄悄丟掉。 */
  normalize(raw: unknown): SourceCard;
}
