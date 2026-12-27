import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dataOf, dbOf, fx, raw, src } from '../sync/helpers';
import { BUILTIN_STYLES } from '../../src/media/builtin';

// 服務工作執行緒會繞過 page.route，所以關掉
test.use({ serviceWorkers: 'block' });
test('設定頁：同步、查看變更、圖鑑出現新卡、還原、斷網時資料還在', async ({ page }, info) => {
  let data = dataOf(dbOf(1001, src('a', { name: '紙箱戰車', cost: 2 }))), down = false;
  await page.route('**/card-db/*.json', (r) => {
    if (down) return r.abort();
    const f = r.request().url(); return r.fulfill({ json: f.includes('metadata') ? data.meta : f.includes('history') ? data.history : data.db });
  });
  await page.goto('/#/settings');
  const db = page.getByRole('region', { name: '卡牌資料庫' }), sync = db.getByRole('button', { name: '立即同步' });
  await sync.click(); await expect(db.getByRole('status')).toContainText('更新到第 1001 版：新增 1');
  data = dataOf(dbOf(1002, src('a', { name: '紙箱戰車', cost: 5 }), src('b', { name: '巨大蠟筆', description: '畫出一條河' })));
  await sync.click(); await expect(db.getByRole('status')).toContainText('新增 1、修改 1');
  await db.getByRole('button', { name: '查看變更' }).click(); await expect(db).toContainText('費用：2 → 5'); await expect(db).toContainText('效果還沒做 1 張');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await db.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath('card-db.png'), fullPage: true });
  await page.goto('/#/collection'); await expect(page.getByRole('button', { name: '紙箱戰車' })).toBeVisible();
  await page.goto('/#/settings'); down = true;
  await sync.click(); await expect(db.getByRole('status')).toContainText('原本的卡牌資料沒有變動'); await expect(db).toContainText('第 1002 版');
  await db.getByRole('button', { name: '還原上一版' }).click(); await db.getByRole('button', { name: '確定換回第 1001 版' }).click();
  await expect(db.getByRole('status')).toContainText('已換到第 1001 版');
  await page.reload(); await expect(db).toContainText('第 1001 版');
});
test('對戰前上傳的卡只有那一場能用', async ({ page }, info) => {
  const file = (...cards: unknown[]) => ({ name: '我的卡.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, cards })) });
  await page.goto('/#/setup/training');
  const own = page.getByRole('region', { name: '這場用自己的卡' }), input = own.locator('input[type=file]');
  await input.setInputFiles({ name: '壞.json', mimeType: 'application/json', buffer: Buffer.from('{') }); await expect(own.getByRole('alert')).toContainText('不是正確的 JSON');
  await input.setInputFiles(file(...Array.from({ length: 13 }, (_, i) => raw(`w_t${i}`, { name: `紙箱戰車${i}` }))));
  await expect(own.getByRole('status')).toContainText('已加入 13 張卡'); await expect(page.getByRole('button', { name: /^上傳的卡/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('upload.png') });
  await page.getByRole('button', { name: '開始對戰' }).click(); await expect(page.locator('.mull-cards')).toContainText('紙箱戰車');
  await page.locator('.mulligan .primary').click(); await expect(page.locator('.battle')).toBeVisible();
  // 打到一半關掉也接得回來
  await page.reload(); await expect(page.locator('.battle, .menu')).toBeVisible();
  await page.goto('/#/menu'); await page.getByRole('button', { name: /^繼續上一場/ }).click(); await expect(page.locator('.battle')).toContainText('紙箱戰車');
  await page.goto('/#/collection'); await expect(page.locator('.card-grid')).toBeVisible(); await expect(page.getByRole('button', { name: /紙箱戰車/ })).toHaveCount(0);
  await page.goto('/#/setup/training'); await expect(page.getByRole('button', { name: /^上傳的卡/ })).toHaveCount(0);
});
test('自製樣式跟著卡走：匯出上傳用只帶用到的作品，另一台裝置同步後看得到', async ({ page }) => {
  const base = BUILTIN_STYLES[0]; if (base?.type !== 'style') throw new Error('沒有內建樣式');
  const style = { ...base, id: 'u_mine', name: '我的樣式', updatedAt: 1, style: { ...base.style, paper: '#12ab34' } }, card = raw('w_car', { name: '紙箱戰車', look: { style: 'u_mine' } });
  await page.route('**/card-db/*.json', (r) => {
    const d = dataOf({ ...dbOf(1001, src('w_car', card)), items: [style] as never[] }), f = r.request().url(); return r.fulfill({ json: f.includes('metadata') ? d.meta : f.includes('history') ? d.history : d.db });
  });
  await page.goto('/#/settings'); await page.getByRole('button', { name: '立即同步' }).click(); await expect(page.getByRole('region', { name: '卡牌資料庫' }).getByRole('status')).toContainText('新增 1');
  await page.goto('/#/collection'); const shown = page.getByRole('button', { name: '紙箱戰車' }).locator('.card');
  await expect(shown).toBeVisible(); expect(await shown.evaluate((e) => e.outerHTML)).toMatch(/#12ab34|18, 171, 52/);
  await page.goto('/#/workshop/cards');
  await page.getByLabel('選作品包').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'paper-generals-pack', version: 1, name: 'p', schemaVersion: 1, cards: [card], items: [style, fx('u_unused')] })) });
  await expect(page.getByRole('status')).toContainText('匯入 1 張卡、2 件作品');
  const file = page.waitForEvent('download'); await page.getByRole('button', { name: '匯出上傳用' }).click();
  const out = JSON.parse(readFileSync(await (await file).path(), 'utf8')) as { cards: unknown[]; items: Array<{ id: string }> };
  expect(out.cards).toHaveLength(1); expect(out.items.map((i) => i.id)).toEqual(['u_mine']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
