import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const errors = (p: Page): string[] => { const e: string[] = []; p.on('pageerror', (x) => e.push(x.message)); p.on('console', (m) => { if (m.type() === 'error') e.push(m.text()); }); return e; };
/** 在畫板上畫一筆 */
async function scribble(p: Page, label: string): Promise<void> {
  await p.getByLabel(label, { exact: true }).scrollIntoViewIfNeeded();
  const b = (await p.getByLabel(label, { exact: true }).boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3); await p.mouse.down();
  for (const [x, y] of [[0.4, 0.7], [0.6, 0.3], [0.8, 0.7]] as const) await p.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 5 });
  await p.mouse.up();
}
const noOverflow = async (p: Page): Promise<void> => { expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不能橫向捲動').toBe(true); };

test('畫一張卡：畫圖、數值、效果、聲音特效，存檔後重新整理還在，還能直接開打', async ({ page }) => {
  const err = errors(page);
  await page.goto('/#/menu'); await page.getByRole('button', { name: /^卡牌工坊/ }).click();
  await page.getByRole('button', { name: '畫一張新卡' }).click();
  await scribble(page, '在這裡畫卡牌的圖');
  await expect(page.locator('.studio-side .card-art img')).toHaveCount(1);
  await page.getByRole('button', { name: '復原' }).click(); await page.getByRole('button', { name: '重做' }).click();
  await page.getByRole('button', { name: '存成卡牌' }).click();
  await expect(page.getByRole('alert')).toContainText('名字');
  await page.getByLabel('名稱').fill('噴火暴龍'); await page.getByRole('button', { name: '坦克', exact: true }).click();
  await page.getByRole('button', { name: '攻擊加 1' }).click(); await page.getByRole('button', { name: '閃擊' }).click(); await noOverflow(page);
  await page.getByRole('tab', { name: '效果' }).click(); await page.getByRole('button', { name: '出場時打一個敵人' }).click();
  await page.getByRole('button', { name: /細調/ }).click(); await page.getByRole('button', { name: '多少加 1' }).click(); await noOverflow(page);
  await expect(page.locator('.studio-side .card-text')).toContainText('部署：對一個敵方單位造成 3 點傷害');
  await page.getByRole('tab', { name: '樣式' }).click(); await page.getByLabel('卡面樣式').selectOption({ label: '漫畫' });
  await page.getByRole('tab', { name: '聲音特效' }).click();
  await page.getByLabel('音效').first().selectOption({ label: '大砲' }); await page.getByLabel('特效').first().selectOption({ label: '星星雨' }); await noOverflow(page);
  await page.getByRole('button', { name: '存成卡牌' }).click();
  await expect(page.locator('.pool-card')).toHaveCount(1);
  await page.reload(); await expect(page.getByRole('button', { name: '噴火暴龍' })).toBeVisible();
  await page.getByRole('button', { name: '噴火暴龍' }).click();
  const img = page.waitForEvent('download'); await page.getByRole('button', { name: '存成圖片' }).click();
  expect(readFileSync(await (await img).path()).length).toBeGreaterThan(5000);
  await page.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '用我的卡開打' }).click();
  await page.locator('.mulligan .primary').click(); await expect(page.locator('.battle')).toBeVisible();
  expect(err).toEqual([]);
});

test('關掉頁面時，沒存的卡會留成草稿', async ({ page }) => {
  await page.goto('/#/workshop/new'); await page.getByRole('tab', { name: '數值' }).click(); await page.getByLabel('名稱').fill('半張卡');
  await page.waitForTimeout(700); await page.goto('/#/workshop/cards'); await page.reload();
  await page.getByRole('button', { name: '接著做「半張卡」' }).click(); await page.getByRole('tab', { name: '數值' }).click();
  await expect(page.getByLabel('名稱')).toHaveValue('半張卡');
});

test('做音效、音樂、特效、樣式，整包匯出，清掉後再匯入', async ({ page }) => {
  const err = errors(page);
  const save = async (name: string): Promise<void> => { await noOverflow(page); await page.getByLabel('作品名稱').fill(name); await page.getByRole('button', { name: '存起來' }).click(); await expect(page.locator('.list')).toContainText(name); };
  await page.goto('/#/workshop/sound'); await page.getByRole('button', { name: '做一個新的音效' }).click();
  await page.getByRole('button', { name: '隨機變一個' }).click(); await page.getByRole('button', { name: '再聽一次' }).click(); await save('我的砰');
  // 上傳一個真的 WAV
  const n = 4000, wav = Buffer.alloc(44 + n * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.sin(i / 4) * 12000), 44 + i * 2);
  await page.getByRole('button', { name: '做一個新的音效' }).click(); await page.getByLabel('選聲音檔').setInputFiles({ name: 'a.wav', mimeType: 'audio/wav', buffer: wav });
  await expect(page.locator('.waveform')).toBeVisible(); await save('我的錄音');
  await page.getByRole('tab', { name: '音樂' }).click(); await page.getByRole('button', { name: '做一個新的音樂' }).click();
  const cell = page.getByRole('button', { name: '旋律第 3 格，第 5 音', exact: true }); await cell.click(); await expect(cell).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '播放', exact: true }).click(); await expect(page.locator('.cells .now').first()).toBeAttached(); await page.getByRole('button', { name: '停止' }).click(); await save('我的歌');
  await page.getByRole('tab', { name: '特效' }).click(); await page.getByRole('button', { name: '做一個新的特效' }).click();
  await page.getByRole('button', { name: '自己畫' }).click(); await scribble(page, '畫特效的圖案'); await save('我的怪獸');
  await page.getByRole('tab', { name: '卡面樣式' }).click(); await page.getByRole('button', { name: '做一個新的卡面樣式' }).click(); await page.getByRole('button', { name: '糖果' }).click(); await save('粉紅');
  await page.getByRole('tab', { name: '套用到遊戲' }).click(); await noOverflow(page);
  await page.getByLabel('對戰中：加一首').selectOption({ label: '我的歌' }); await page.getByLabel('沒有指定樣式的卡').selectOption({ label: '粉紅' });
  await page.getByRole('button', { name: '畫一張戰場' }).click(); await scribble(page, '畫戰場的底圖'); await page.waitForTimeout(300);
  const dl = page.waitForEvent('download'); await page.getByRole('button', { name: '全部匯出' }).click(); const path = await (await dl).path();
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('paper-generals-offline'); r.onsuccess = () => { const t = r.result.transaction('library', 'readwrite'); t.objectStore('library').clear(); t.oncomplete = ok; }; }));
  await page.reload(); await page.getByRole('tab', { name: '音效' }).click(); await expect(page.locator('.list')).not.toContainText('我的砰');
  await page.getByLabel('選作品包').setInputFiles(path); await expect(page.locator('.report')).toContainText('5 件作品'); await expect(page.locator('.list')).toContainText('我的錄音');
  await page.getByRole('button', { name: '也套用這包的遊戲設定' }).click();
  await page.goto('/#/setup/training'); await page.getByRole('button', { name: '開始對戰' }).click(); await page.locator('.mulligan .primary').click();
  await expect(page.locator('.board-image')).toHaveCount(1); await expect(page.locator('.hand .card.styled').first()).toBeVisible();
  expect(err).toEqual([]);
});
