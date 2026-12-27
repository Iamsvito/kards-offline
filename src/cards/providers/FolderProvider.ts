import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CardDataProvider, CatalogPage } from './CardDataProvider';
import { cardsIn, normalizeCatalogCard } from './catalogFormat';

/** 讀資料夾裡的卡牌 JSON，一個檔案一頁。只在 Node 裡用，不會進到網頁。 */
export class FolderProvider implements CardDataProvider {
  readonly id = 'folder';
  private files: Promise<string[]> | null = null;
  constructor(readonly name: string, private readonly dir: string) {}
  async fetchPage(page: number): Promise<CatalogPage> {
    const files = await (this.files ??= readdir(this.dir).then((l) => l.filter((f) => /\.json$/i.test(f)).sort()));
    const file = files[page - 1];
    if (file === undefined) return { items: [], totalPages: files.length, total: null };
    let raw: unknown;
    try { raw = JSON.parse((await readFile(join(this.dir, file), 'utf8')).replace(/^\ufeff/, '')); } catch { throw new Error(`${file} 不是正確的 JSON`); }
    return { items: cardsIn(raw, file), totalPages: files.length, total: null };
  }
  normalize = normalizeCatalogCard;
}
