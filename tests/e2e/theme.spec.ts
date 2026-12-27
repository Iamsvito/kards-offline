import { expect, test, type Page } from '@playwright/test';

const errors = (p: Page): string[] => { const e: string[] = []; p.on('pageerror', (x) => e.push(x.message)); p.on('console', (m) => { if (m.type() === 'error') e.push(m.text()); }); return e; };
const noOverflow = async (p: Page): Promise<void> => { expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不能橫向捲動').toBe(true); };
/** 一段正弦波的 WAV */
function wav(name: string, seconds: number, hz: number): { name: string; mimeType: string; buffer: Buffer } {
  const n = Math.round(8000 * seconds), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i * hz * 6.283) / 8000) * 9000), 44 + i * 2);
  return { name, mimeType: 'audio/wav', buffer: b };
}
/** 在瀏覽器裡畫一張漸層的大圖 */
async function photo(page: Page, name: string, w: number, h: number, from: string, to: string): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const url = await page.evaluate(([w, h, a, b]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 397) % w, (i * 211) % h, 30, 0, 7); g.fill(); } return c.toDataURL('image/jpeg', 0.9); }, [w, h, from, to] as [number, number, string, string]);
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(url.split(',')[1]!, 'base64') };
}

test('背景圖片：上傳、每個畫面、戰場、重新整理還在、壞檔案會說明', async ({ page }, info) => {
  const err = errors(page);
  await page.goto('/#/workshop/image');
  await page.getByLabel('選多張圖片').setInputFiles([await photo(page, '夕陽.jpg', 4000, 2200, '#ff7a3c', '#4a1f6b'), await photo(page, '海邊.jpg', 1200, 1800, '#c8ecff', '#1c6ea4'), { name: '壞掉.png', mimeType: 'image/png', buffer: Buffer.from('not an image') }]);
  await expect(page.locator('.list li')).toHaveCount(2); await expect(page.getByRole('alert').filter({ hasText: '壞掉' })).toContainText('讀不出這張圖');
  await page.locator('.list li', { hasText: '夕陽' }).getByRole('button', { name: '修改' }).click();
  await page.getByLabel('調暗').fill('0'); await expect(page.locator('.lab .warn')).toContainText('太亮'); await page.getByLabel('調暗').fill('55'); await noOverflow(page);
  await page.screenshot({ path: info.outputPath('editor.png'), fullPage: true }); await page.getByRole('button', { name: '存起來' }).click();
  await page.getByRole('tab', { name: '套用到遊戲' }).click();
  await page.getByLabel(/^所有畫面/).selectOption({ label: '海邊' }); await page.getByLabel('主選單的背景').selectOption({ label: '夕陽' }); await page.getByLabel('結算畫面的背景').selectOption({ label: '不要背景圖片' });
  await page.getByLabel('選戰場圖片').setInputFiles(await photo(page, '草原.jpg', 2000, 1000, '#8fbf6a', '#d9c98a')); await expect(page.getByAltText('目前的戰場圖片')).toBeVisible(); await noOverflow(page);
  await page.screenshot({ path: info.outputPath('theme.png'), fullPage: true });
  await page.reload();
  const bg = page.locator('.backdrop img'), src = async (): Promise<string> => (await bg.getAttribute('src'))!;
  await expect(bg).toHaveCount(1); const sea = await src(); expect(await bg.evaluate((i: HTMLImageElement) => Math.max(i.naturalWidth, i.naturalHeight))).toBeLessThanOrEqual(1920);
  await page.goto('/#/menu'); await expect(page.getByRole('button', { name: /^訓練/ })).toBeVisible(); expect(await src()).not.toBe(sea); await page.screenshot({ path: info.outputPath('menu.png') });
  for (const r of ['collection', 'settings', 'setup/training']) { await page.goto(`/#/${r}`); await expect(page.locator('.screen')).toBeVisible(); expect(await src(), r).toBe(sea); await page.screenshot({ path: info.outputPath(`${r.replace('/', '-')}.png`) }); }
  await page.getByRole('button', { name: '開始對戰' }).click(); await page.locator('.mulligan .primary').click();
  await expect(page.locator('.board-image')).toHaveCount(1); await expect(bg).toHaveCount(1); expect(await page.locator('.battle').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await page.waitForTimeout(500); await page.screenshot({ path: info.outputPath('battle.png') });
  await page.getByRole('button', { name: '選單', exact: true }).click(); await page.getByRole('button', { name: '投降' }).click();
  await expect(page.locator('.results')).toBeVisible(); await expect(bg).toHaveCount(0);
  // 刪掉正在用的圖，畫面照常
  await page.goto('/#/workshop/image'); const row = page.locator('.list li', { hasText: '海邊' }); await row.getByRole('button', { name: '刪除' }).click(); await row.getByRole('button', { name: /確定刪除/ }).click();
  await expect(bg).toHaveCount(0); await page.goto('/#/menu'); await expect(bg).toHaveCount(1);
  expect(err).toEqual([]);
});

test('播放清單：一次上傳多首、排順序、自動換歌、下一首、壞檔案不影響別首', async ({ page }) => {
  const err = errors(page);
  await page.goto('/#/workshop/theme');
  const menu = page.getByRole('group', { name: '主選單', exact: true });
  await menu.getByLabel('主選單：選音樂檔').setInputFiles([wav('第一首.wav', 2, 330), wav('第二首.wav', 2.5, 440), { name: '壞歌.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('nope') }]);
  await expect(menu.locator('li')).toHaveCount(2); await expect(menu.getByRole('alert')).toContainText('壞歌');
  await menu.getByRole('button', { name: '把「第二首」往上移' }).click(); await expect(menu.locator('li').first()).toContainText('第二首'); await noOverflow(page);
  await page.reload(); await expect(menu.locator('li')).toHaveCount(2); await expect(menu.locator('li').first()).toContainText('第二首');
  await page.goto('/#/settings'); const now = page.locator('.now-playing');
  await page.getByRole('heading', { name: '設定' }).click(); await expect(now).toContainText('第二首');
  await expect(now).toContainText('第一首', { timeout: 8000 }); // 播完自動換
  await expect(now).toContainText('第二首', { timeout: 8000 }); // 播完一輪從頭
  await page.getByRole('button', { name: '下一首' }).click(); await expect(now).toContainText('第一首');
  await page.goto('/#/workshop/theme'); await menu.getByRole('button', { name: '拿掉「第二首」' }).click(); await page.goto('/#/settings');
  await expect(now).toContainText('第一首'); await expect(page.getByRole('button', { name: '下一首' })).toHaveCount(0);
  await page.waitForTimeout(3000); await expect(now).toContainText('第一首'); // 只有一首就一直重複
  await page.goto('/#/workshop/theme'); await menu.getByRole('button', { name: '不放音樂' }).click(); await page.goto('/#/settings'); await expect(now).toHaveCount(0);
  await page.goto('/#/workshop/theme'); await menu.getByRole('button', { name: '用預設' }).click(); await page.goto('/#/settings'); await expect(now).toContainText('營');
  expect(err).toEqual([]);
});
