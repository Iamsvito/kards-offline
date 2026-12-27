import type { GetJson } from '../providers/http';
import { readDb, readHistory, readMeta } from './cardDb';
import type { CardDb, CardDbMeta, SyncHistory } from './types';

/** 遊戲從網站下載已經檢查過的資料庫。每個檔案都再檢查一次，指紋不合就不收。 */
export class PublishedDb {
  constructor(private readonly base: string, private readonly get: GetJson) {}
  async meta(): Promise<CardDbMeta> { return readMeta(await this.get(`${this.base}metadata.json`)); }
  async db(meta: CardDbMeta): Promise<CardDb> { return readDb(await this.get(`${this.base}cards.json`), meta); }
  async history(): Promise<SyncHistory> { return readHistory(await this.get(`${this.base}sync-history.json`)); }
}
