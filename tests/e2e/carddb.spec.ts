import { expect, test } from '@playwright/test';
import { dataOf, dbOf, src } from '../sync/helpers';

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
