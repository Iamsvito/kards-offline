import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeText } from '../../app/readText';
import type { CardDatabase } from '../CardDatabase';
import { importCsv } from '../CardLoader';
import type { CardDataProvider, CatalogPage } from './CardDataProvider';
import { cardsIn, mediaIn, normalizeCatalogCard } from './catalogFormat';

/** 讀資料夾裡的卡牌檔，一個檔案一頁。JSON 是工坊或圖鑑匯出的檔案，CSV 是卡牌範本的格式。只在 Node 裡用，不會進到網頁。 */
export class FolderProvider implements CardDataProvider {
  readonly id = 'folder';
  private files: Promise<string[]> | null = null;
  constructor(readonly name: string, private readonly dir: string, private readonly core: CardDatabase) {}
  async fetchPage(page: number): Promise<CatalogPage> {
    const files = await (this.files ??= readdir(this.dir).then((l) => l.filter((f) => /\.(json|csv)$/i.test(f)).sort()));
    const file = files[page - 1];
    if (file === undefined) return { items: [], totalPages: files.length, total: null };
    const text = decodeText(await readFile(join(this.dir, file)));
    if (/\.csv$/i.test(file)) {
      const r = importCsv(text, this.core);
      if (r.errors.length) throw new Error(`${file}：${r.errors.join('；')}`);
      return { items: r.cards, totalPages: files.length, total: null };
    }
    let raw: unknown;
    try { raw = JSON.parse(text.replace(/^\ufeff/, '')); } catch { throw new Error(`${file} 不是正確的 JSON`); }
    return { items: cardsIn(raw, file), media: mediaIn(raw), totalPages: files.length, total: null };
  }
  normalize = normalizeCatalogCard;
}
