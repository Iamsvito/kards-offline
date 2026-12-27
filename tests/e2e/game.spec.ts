import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';

const fast = (p: Page) => p.addInitScript(() => localStorage.setItem('pgo.settings', JSON.stringify({ aiSpeed: 'fast', confirmEnd: false })));
const errors = (p: Page): string[] => { const e: string[] = []; p.on('pageerror', (x) => e.push(x.message)); p.on('console', (m) => { if (m.type() === 'error') e.push(m.text()); }); return e; };
const noOverflow = async (p: Page): Promise<void> => { expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); };
async function startCustom(p: Page, seed = '4242') {
  await p.goto('/#/setup/custom');
  await p.getByLabel('種子').fill(seed);
  await p.getByRole('button', { name: '我方', exact: true }).click();
  await p.getByRole('button', { name: '平原' }).click();
  await p.getByRole('button', { name: '開始對戰' }).click();
  await p.locator('.mulligan .primary').click();
  await expect(p.locator('.battle')).toBeVisible();
}

test('沒有橫向捲動，每個選單按鈕都到得了自己的畫面', async ({ page }) => {
  const err = errors(page);
  for (const [name, title] of [['訓練', '訓練'], ['自訂對戰', '自訂對戰'], ['牌組測試', '牌組測試'], ['卡牌圖鑑與匯入', '卡牌圖鑑'], ['對戰紀錄', '對戰紀錄'], ['規則', '規則'], ['設定', '設定']] as const) {
    await page.goto('/#/menu');
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(err).toEqual([]);
});

test('點牌部署、拖曳部署、重新整理後接著打', async ({ page }) => {
  const err = errors(page); await fast(page); await startCustom(page);
  const mine = page.locator('.support.mine .unit');
  for (let i = 0; i < 6 && (await mine.count()) === 0; i++) {
    await expect(page.locator('.end')).toBeEnabled();
    const card = page.locator('.hand-card.playable:has(.def)').first();
    if (await card.count()) { await card.click(); await page.locator('.hint').getByRole('button', { name: '打出' }).click(); await expect(mine).toHaveCount(1); } else await page.locator('.end').click();
  }
  const before = await mine.count(); expect(before).toBe(1);
  let dragged = false;
  for (let i = 0; i < 6 && !dragged; i++) {
    await page.locator('.end').click(); await expect(page.locator('.end')).toBeEnabled({ timeout: 20000 });
    const card = page.locator('.hand-card.playable:has(.def)').first();
    if (!(await card.count())) continue;
    const n = await mine.count(), a = (await card.boundingBox())!, b = (await page.locator('.support.mine').boundingBox())!;
    await page.mouse.move(a.x + 20, a.y + 40); await page.mouse.down(); await page.mouse.move(a.x + 20, a.y - 20, { steps: 4 }); await page.mouse.move(b.x + b.width - 12, b.y + 20, { steps: 6 });
    await expect(page.locator('.ghost')).toBeVisible(); await page.mouse.up();
    if (await page.locator('.toast').count()) { await page.locator('.legal').first().click(); }
    await expect(mine).toHaveCount(n + 1); dragged = true;
  }
  expect(dragged).toBe(true);
  const n = await mine.count();
  await page.goto('/#/menu'); await page.reload();
  await page.getByRole('button', { name: /繼續上一場/ }).click();
  await expect(mine).toHaveCount(n);
  expect(err).toEqual([]);
});

test('拖牌時牌和總部會讓位，並落在放開的位置', async ({ page }) => {
  const err = errors(page); await fast(page); await startCustom(page);
  const line = page.locator('.support.mine'), hq = line.locator('.hq');
  const order = () => line.evaluate((el) => [...el.querySelectorAll('.unit, .hq')].map((x) => (x.classList.contains('hq') ? 'H' : (x as HTMLElement).dataset.ref)));
  let placed = 0;
  for (const side of ['left', 'right'] as const) for (let i = 0; i < 12; i++) {
    await expect(page.locator('.end')).toBeEnabled({ timeout: 20000 });
    const card = page.locator('.hand-card.playable:has(.def)').first();
    if ((await line.locator('.unit').count()) >= 4 || !(await card.count())) { await page.locator('.end').click(); continue; }
    const uid = (await card.getAttribute('data-ref'))!.slice(5), old = await order();
    // 先點牌：提示列不能蓋住要點的支援線
    await card.click(); await expect(page.locator('.hint')).toBeVisible();
    const tip = (await page.locator('.hint').boundingBox())!, unit = (await hq.boundingBox())!;
    expect(tip.y).toBeGreaterThanOrEqual(unit.y + unit.height);
    await card.click(); await expect(page.locator('.hint')).toHaveCount(0);
    const a = (await card.boundingBox())!, b = (await line.boundingBox())!, h0 = (await hq.boundingBox())!;
    const x = side === 'left' ? b.x + 14 : b.x + b.width - 14;
    await page.mouse.move(a.x + 20, a.y + 40); await page.mouse.down(); await page.mouse.move(a.x + 20, a.y - 20, { steps: 4 }); await page.mouse.move(x, b.y + b.height / 2, { steps: 6 });
    await expect(line.locator('.gap')).toHaveCount(1); await page.waitForTimeout(250);
    const h1 = (await hq.boundingBox())!;
    if (side === 'left') expect(h1.x).toBeGreaterThan(h0.x + 20); else expect(h1.x).toBeLessThan(h0.x - 20);
    await page.mouse.up();
    if (await page.locator('.toast').count()) { await expect(line.locator('.gap')).toHaveCount(1); await page.locator('.legal').first().click(); }
    await expect.poll(order).toEqual(side === 'left' ? [uid, ...old] : [...old, uid]);
    await expect(line.locator('.gap')).toHaveCount(0);
    placed++; break;
  }
  // 對手的牌組是隨機的，先放的單位可能已經被打掉，所以算成功放了幾次
  expect(placed).toBe(2);
  expect(err).toEqual([]);
});

test('電腦對電腦打完整場，出現結果，重播可以一步一步看', async ({ page }) => {
  const err = errors(page); await fast(page);
  await page.goto('/#/setup/custom');
  await page.getByRole('button', { name: '電腦（觀戰）' }).click(); await page.getByRole('button', { name: '專家' }).click(); await page.getByLabel('種子').fill('7');
  await page.getByRole('group', { name: '對手牌組' }).getByRole('button', { name: /疾風突擊/ }).click(); await page.getByRole('button', { name: '對手', exact: true }).click(); // 固定對局，長度才不會每次不同
  await page.getByRole('button', { name: '開始對戰' }).click();
  await expect(page.locator('.results')).toBeVisible({ timeout: 55000 });
  await page.getByRole('button', { name: '看重播' }).click();
  await expect(page.locator('.film')).toBeVisible();
  await page.getByRole('button', { name: '下一步' }).click(); await expect(page.locator('.film span')).toContainText('2/');
  await page.getByLabel('播放位置').press('End'); await expect(page.getByRole('button', { name: '下一步' })).toBeDisabled();
  await page.goto('/#/replays'); await expect(page.locator('.list li')).toHaveCount(1);
  expect(err).toEqual([]);
});

test('對戰中看卡牌詳情：手牌、場上雙方單位、總部、戰報，暗牌看不到', async ({ page }, info) => {
  const err = errors(page); await fast(page);
  await startCustom(page);
  const sheet = page.getByRole('dialog', { name: '卡牌詳情' }), close = () => sheet.getByRole('button', { name: '關閉' }).click();
  await page.locator('.hand-card').first().click(); await page.locator('.hint').getByRole('button', { name: '詳情' }).click();
  await expect(sheet).toContainText('歷史介紹'); await noOverflow(page); await page.screenshot({ path: `test-results/shots/info-${info.project.name}.png` });
  await close(); await expect(sheet).toHaveCount(0); await page.locator('.field').click({ position: { x: 5, y: 5 } });
  // 長按：不會變成選取或出牌
  const hold = async (sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up(); };
  await hold('.hand-card'); await expect(sheet).toBeVisible(); await close();
  await hold('.hq.foe'); await expect(sheet).toContainText('敵方總部'); await page.keyboard.press('Escape'); await expect(sheet).toHaveCount(0);
  const foe = page.locator('.unit.foe');
  for (let i = 0; i < 12 && !(await foe.count()); i++) { await expect(page.locator('.end')).toBeEnabled({ timeout: 20000 }); await page.locator('.end').click(); await page.waitForTimeout(900); }
  await expect(page.locator('.end')).toBeEnabled({ timeout: 20000 });
  await foe.first().click(); const where = info.project.name === 'mobile' ? sheet : page.locator('aside');
  await expect(where).toContainText('現在'); await expect(where).toContainText('歷史介紹'); await page.screenshot({ path: `test-results/shots/foe-${info.project.name}.png` });
  if (info.project.name === 'mobile') { await close(); await page.getByRole('button', { name: '戰報' }).click(); } else await page.getByRole('button', { name: '看戰報' }).click();
  await page.locator('.log .link').first().click(); await expect(sheet).toBeVisible(); await close();
  await expect(page.locator('.log')).toContainText('敵方抽 1 張牌'); expect(err).toEqual([]);
});

test('投降後按再打一場，直接開新的一場', async ({ page }) => {
  await fast(page); await startCustom(page);
  await page.getByRole('button', { name: '選單' }).click(); await page.getByRole('button', { name: '投降' }).click();
  await page.getByRole('button', { name: '再打一場' }).click(); await expect(page.locator('.mulligan .primary')).toBeVisible(); await page.waitForTimeout(500); await expect(page.locator('.mulligan .primary')).toBeVisible();
});

test('新牌組、自動補滿、匯入 CSV，重新整理後都還在', async ({ page }) => {
  await page.goto('/#/deck-new');
  await page.locator('.nation', { hasText: '德國' }).click(); await page.getByRole('button', { name: '開始組牌' }).click();
  await expect(page.locator('.deck-side .warn')).toContainText('還差 39');
  await page.locator('.pool-card').first().click(); await expect(page.locator('.deck-side .warn')).toContainText('還差 38');
  await page.getByRole('button', { name: '自動補滿' }).click(); await expect(page.locator('.deck-side .ok')).toContainText('39/39');
  await page.goto('/#/collection');
  await page.locator('input[type=file]').setInputFiles({ name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from('名稱,國家,兵種,費用,攻擊,防禦,效果\n紙箱戰車,美國,坦克,3,2,5,抽牌1\n') });
  await expect(page.locator('.report')).toContainText('匯入 1 張卡');
  await page.reload(); await page.getByLabel('搜尋卡牌').fill('紙箱'); await expect(page.locator('.pool-card')).toHaveCount(1);
  await page.goto('/#/decks'); await expect(page.locator('.list li')).toHaveCount(13);
});

test('牌組測試：一個人操作兩邊，雙方的牌都看得到', async ({ page }) => {
  await page.goto('/#/setup/decktest'); await page.getByRole('button', { name: '開始對戰' }).click();
  await page.locator('.mulligan .primary').click(); await page.locator('.mulligan .primary').click();
  const name = page.locator('.foe-bar .who b'), a = await name.textContent();
  await expect(page.locator('.mini').first()).toBeVisible();
  await page.locator('.end').click(); if (await page.locator('.end.asking').count()) await page.locator('.end').click();
  await expect(name).not.toHaveText(a!);
});

test('反制留在手上：啟動、收回退費、對手的回合過後失效', async ({ page }) => {
  await fast(page); await page.goto('/#/setup/decktest'); await page.getByLabel('種子').fill('10'); await page.getByRole('button', { name: '甲方', exact: true }).click();
  await page.getByRole('button', { name: '開始對戰' }).click(); await page.locator('.mulligan .primary').click(); await page.locator('.mulligan .primary').click();
  const end = async () => { await page.locator('.end').click(); await page.waitForTimeout(150); };
  for (let i = 0; i < 4; i++) await end();
  const card = page.locator('.hand-card[aria-label^="反坦克伏擊"]'), kredit = page.locator('.my-info .supply');
  await expect(kredit).toHaveAttribute('aria-label', '補給 3，上限 3');
  await card.click(); await page.locator('.hint').getByRole('button', { name: '打出' }).click();
  await expect(card).toHaveAttribute('aria-label', /已啟動/); await expect(kredit).toHaveAttribute('aria-label', '補給 0，上限 3');
  await card.click(); await page.locator('.hint').getByRole('button', { name: '收回' }).click();
  await expect(card).not.toHaveAttribute('aria-label', /已啟動/); await expect(kredit).toHaveAttribute('aria-label', '補給 3，上限 3');
  await card.click(); await page.locator('.hint').getByRole('button', { name: '打出' }).click(); await expect(card).toHaveAttribute('aria-label', /已啟動/);
  await end(); await expect(page.locator('.mini.armed')).toHaveCount(1); await end();
  await expect(card).toHaveCount(1); await expect(card).not.toHaveAttribute('aria-label', /已啟動/);
});

test('斷網後重新整理還能開', async ({ page, context }) => {
  expect(await (await page.request.get('/sw.js')).text()).not.toMatch(/\/\.[a-z]/); // GitHub Pages 上沒有點開頭的檔案
  await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
  await context.setOffline(true); await page.reload();
  await expect(page.getByRole('button', { name: /^訓練/ })).toBeVisible();
});

test('單檔版直接開檔案就能玩', async ({ page }) => {
  test.skip(!existsSync('dist-single/離線戰線.html'), '先執行 npm run build:single');
  const err = errors(page);
  await page.goto(`${pathToFileURL('dist-single/離線戰線.html').href}#/setup/training`);
  await page.getByRole('button', { name: '開始對戰' }).click(); await expect(page.locator('.mull-cards')).toBeVisible();
  expect(err).toEqual([]);
});

test('圖鑑：搜尋、系列和效果狀態篩選、清除條件、完整詳情', async ({ page }, info) => {
  const err = errors(page);
  await page.goto('/#/collection');
  const cards = page.locator('.card-grid .pool-card'), search = page.getByLabel('搜尋卡牌');
  await expect(cards.first()).toBeVisible(); const total = await cards.count();
  await page.locator('input[type=file]').setInputFiles({ name: '卡.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, cards: [{ id: 'x_river', name: '巨大蠟筆', nation: 'germany', type: 'order', cost: 2, rarity: 'rare', set: '河流', status: 'DATA_READY', pendingText: '畫出一條河' }] })) });
  await expect(cards).toHaveCount(total + 1); await page.getByRole('button', { name: '知道了' }).click();
  await page.getByLabel('系列').selectOption('河流'); await expect(cards).toHaveCount(1);
  await page.getByLabel('系列').selectOption(''); await page.getByLabel('效果狀態').selectOption('DATA_READY'); await expect(cards).toHaveCount(1);
  await page.getByRole('button', { name: '巨大蠟筆' }).click();
  await expect(page.getByRole('dialog', { name: '巨大蠟筆' })).toContainText('畫出一條河'); await page.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '清除條件' }).click(); await expect(cards).toHaveCount(total + 1);
  await noOverflow(page); await page.screenshot({ path: info.outputPath('collection.png') });
  await search.fill('de_tiger'); await expect(cards).toHaveCount(1); await cards.click();
  const detail = page.getByRole('dialog', { name: '虎式戰車' });
  for (const [k, v] of [['國家', '德國'], ['類型', '坦克'], ['部署費用', '7'], ['行動費', '2'], ['攻擊', '6'], ['防禦', '7'], ['稀有度', '傳奇'], ['系列', '基本系列'], ['效果狀態', '通過自動測試'], ['編號', 'de_tiger']] as const)
    await expect(detail.locator('.card-facts div', { has: page.getByText(k, { exact: true }) }).locator('dd')).toHaveText(v);
  await expect(detail).toContainText('重甲 2'); await noOverflow(page); await page.screenshot({ path: info.outputPath('detail.png') });
  expect(err).toEqual([]);
});

test('增援系列：圖鑑列出 100 張，新牌組能對戰，被壓制的單位有標示', async ({ page }, info) => {
  const err = errors(page); await fast(page);
  await page.goto('/#/collection'); await page.getByLabel('系列').selectOption('reinforce');
  await expect(page.locator('.card-grid .pool-card')).toHaveCount(100);
  await page.goto('/#/setup/custom'); await page.getByLabel('種子').fill('77');
  await page.getByRole('group', { name: '你的牌組' }).getByText('火網壓制').click();
  await page.getByRole('group', { name: '對手牌組' }).getByText('寸土必爭').click();
  await page.getByRole('button', { name: '電腦（觀戰）' }).click();
  await page.getByRole('button', { name: '平原' }).click(); await page.getByRole('button', { name: '開始對戰' }).click();
  const pinned = page.locator('.unit:has(.pinned)').first();
  await expect(pinned).toBeVisible({ timeout: 60000 }); expect(await pinned.getAttribute('aria-label')).toContain('被壓制');
  await page.screenshot({ path: info.outputPath('pinned.png') });
  expect(err).toEqual([]);
});
