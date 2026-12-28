import { expect, test } from '@playwright/test';

test('協力：工坊勾得到，落單時棋子有標示，回合開始扣士氣傷害並寫進戰報', async ({ page }, info) => {
  const err: string[] = []; page.on('pageerror', (e) => err.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
  await page.addInitScript(() => localStorage.setItem('pgo.settings', JSON.stringify({ aiSpeed: 'fast', confirmEnd: false })));
  await page.goto('/#/workshop/new'); await page.getByRole('tab', { name: '數值' }).click();
  await page.getByLabel('名稱').fill('並肩小隊');
  await page.getByRole('button', { name: '協力', exact: true }).click();
  await expect(page.locator('.studio-side .card-text')).toHaveText('協力');
  await expect(page.getByText('自己的回合開始時，場上')).toBeVisible();
  // 防禦高一點，才不會在檢查之前就被打掉
  for (let i = 0; i < 7; i++) await page.getByRole('button', { name: '防禦加 1' }).click();
  await page.getByRole('button', { name: '存成卡牌' }).click(); await expect(page.locator('.pool-card')).toHaveCount(1);
  // 開打的種子是隨機的：重開到起手就有這張卡，免得還沒抽到就輸了
  for (let i = 0; i < 40; i++) {
    await page.goto('/#/workshop/cards'); await page.getByRole('button', { name: '用我的卡開打' }).click();
    await expect(page.locator('.mulligan')).toBeVisible();
    if (await page.locator('.mulligan', { hasText: '並肩小隊' }).count()) break;
  }
  await page.locator('.mulligan .primary').click(); await expect(page.locator('.battle')).toBeVisible();
  const mine = page.locator('.support.mine .unit'), end = page.locator('.end');
  for (let i = 0; i < 6 && (await mine.count()) === 0; i++) {
    await expect(end).toBeEnabled({ timeout: 20000 });
    const card = page.locator('.hand-card.playable', { hasText: '並肩小隊' }).first();
    if (await card.count()) { await card.click(); await page.locator('.hint').getByRole('button', { name: '打出' }).click(); await expect(mine).toHaveCount(1); } else await end.click();
  }
  await expect(mine.locator('.unit-kws .unmet')).toHaveText('協力');
  await page.waitForTimeout(1200); await page.screenshot({ path: info.outputPath('alone.png') });
  await end.click(); await expect(end).toBeEnabled({ timeout: 20000 });
  await page.screenshot({ path: info.outputPath('hit.png') });
  if (!(await page.locator('.log').isVisible())) await page.getByRole('button', { name: /戰報/ }).first().click();
  await expect(page.locator('.log')).toContainText('沒有同國友軍協力，總部受到 1 點士氣傷害');
  await page.screenshot({ path: info.outputPath('log.png') });
  expect(err).toEqual([]);
});
