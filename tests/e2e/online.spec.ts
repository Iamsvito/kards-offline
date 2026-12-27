import { expect, test, type Browser, type Page } from '@playwright/test';

const errors = (p: Page): string[] => { const e: string[] = []; p.on('pageerror', (x) => e.push(x.message)); return e; };
/** 每個玩家用自己的瀏覽器環境，存檔互不相通 */
async function player(browser: Browser, opts: object, name: string): Promise<{ page: Page; err: string[] }> {
  const context = await browser.newContext(opts), page = await context.newPage(), err = errors(page);
  await page.addInitScript((n) => { if (!localStorage.getItem('pgo.settings')) localStorage.setItem('pgo.settings', JSON.stringify({ confirmEnd: false, playerName: n, netServer: 'http://127.0.0.1:9417/' })); }, name);
  return { page, err };
}
const noOverflow = async (p: Page): Promise<void> => { expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '不能橫向捲動').toBe(true); };
const openRoom = async (p: Page): Promise<string> => { await p.getByRole('button', { name: '開一間房' }).click(); const code = p.locator('.room-code'); await expect(code).toHaveText(/^[A-Z2-9]{6}$/); return (await code.textContent())!; };
const enter = async (p: Page, code: string): Promise<void> => { await p.goto('/#/online'); await p.getByLabel('房號').fill(code.toLowerCase()); await p.getByRole('button', { name: '加入', exact: true }).click(); };
const mulligan = async (a: Page, b: Page): Promise<void> => { await Promise.all([a, b].map((p) => p.locator('.mulligan .primary').click())); await Promise.all([a, b].map((p) => expect(p.locator('.battle')).toBeVisible())); };

test('兩個瀏覽器用房號對打：自製卡看得到，重新整理接得回來，打完能再打一場', async ({ browser }, info) => {
  const { viewport, userAgent, hasTouch, isMobile, deviceScaleFactor } = info.project.use, opts = { baseURL: 'http://localhost:4173', viewport, userAgent, hasTouch, isMobile, deviceScaleFactor };
  const a = await player(browser, opts, '小明'), b = await player(browser, opts, '小華');
  // 房主決定種子：固定亂數，每次都抽得到自製卡
  await a.page.addInitScript(() => { let n = 7; Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; }; });
  // 小明畫一張卡，組成牌組
  await a.page.goto('/#/workshop/new'); const pad = a.page.getByLabel('在這裡畫卡牌的圖', { exact: true }); await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!; await a.page.mouse.move(box.x + 40, box.y + 40); await a.page.mouse.down(); await a.page.mouse.move(box.x + 160, box.y + 120, { steps: 6 }); await a.page.mouse.up();
  await a.page.getByRole('tab', { name: '數值' }).click(); await a.page.getByLabel('名稱').fill('紙箱戰車'); await a.page.getByRole('button', { name: '存成卡牌' }).click();
  await a.page.getByRole('button', { name: '用我的卡組一副牌' }).click(); await expect(a.page).toHaveURL(/deck-edit/);
  await a.page.goto('/#/online'); await noOverflow(a.page);
  await a.page.locator('.deck-grid button', { hasText: '我的手繪牌組' }).click();
  await a.page.screenshot({ path: `test-results/shots/lobby-${info.project.name}.png` });
  const code = await openRoom(a.page); await noOverflow(a.page); await a.page.screenshot({ path: `test-results/shots/room-${info.project.name}.png` });
  await enter(b.page, code);
  await expect(b.page.locator('.mulligan')).toBeVisible(); await expect(a.page.locator('.mulligan')).toBeVisible();
  await mulligan(a.page, b.page);
  // 輪流結束回合，直到小明能打出自己畫的卡
  const seen = b.page.locator('.support:not(.mine) .unit');
  for (let i = 0; i < 30 && !(await seen.count()); i++) {
    const turn = (await a.page.locator('.end').isEnabled()) ? a.page : b.page;
    const card = a.page.locator('.hand-card.playable', { hasText: '紙箱戰車' }).first();
    if (turn === a.page && (await card.count())) { await card.click(); await a.page.locator('.hint').getByRole('button', { name: '打出' }).click(); await expect(seen).toHaveCount(1); break; }
    const other = turn === a.page ? b.page : a.page; await turn.locator('.end').click(); await expect(other.locator('.end')).toBeEnabled();
  }
  await expect(seen).toHaveCount(1); await expect(seen.locator('img')).toHaveCount(1); await noOverflow(b.page);
  await b.page.screenshot({ path: `test-results/shots/guest-${info.project.name}.png` });
  await expect(a.page.locator('.net-bar')).toHaveCount(0);
  // 客人重新整理
  await b.page.goto('/#/menu'); await b.page.reload(); await expect(a.page.locator('.net-bar')).toContainText('斷線', { timeout: 20000 }); await a.page.screenshot({ path: `test-results/shots/lost-${info.project.name}.png` });
  await b.page.getByRole('button', { name: /^連線對打/ }).click(); await b.page.getByRole('button', { name: '回到那場' }).click();
  await expect(seen).toHaveCount(1, { timeout: 20000 }); await expect(seen.locator('img')).toHaveCount(1); await expect(a.page.locator('.net-bar')).toHaveCount(0);
  // 房主重新整理
  await a.page.goto('/#/online'); await a.page.reload(); await a.page.getByRole('button', { name: '回到那場' }).click();
  await expect(a.page.locator('.support.mine .unit')).toHaveCount(1);
  await expect(a.page.locator('.net-bar')).toHaveCount(0, { timeout: 40000 }); await expect(b.page.locator('.net-bar')).toHaveCount(0, { timeout: 40000 });
  // 小華投降，兩邊都看到結果，再打一場
  await b.page.getByRole('button', { name: '選單' }).click(); await b.page.getByRole('button', { name: '投降' }).click();
  await expect(a.page.getByRole('heading', { name: '勝利' })).toBeVisible(); await expect(b.page.getByRole('heading', { name: '戰敗' })).toBeVisible();
  await a.page.getByRole('button', { name: '再打一場' }).click(); await b.page.getByRole('button', { name: /答應/ }).click(); await mulligan(a.page, b.page);
  await a.page.getByRole('button', { name: '選單' }).click(); await a.page.getByRole('button', { name: '投降' }).click();
  await a.page.getByRole('button', { name: '回主選單' }).click(); await expect(b.page.getByText('對方離開了')).toBeVisible();
  // 對方的卡不會留在自己的圖鑑，重播仍看得到
  await b.page.getByRole('button', { name: '回主選單' }).click(); await b.page.goto('/#/workshop/cards'); await expect(b.page.locator('.pool-card')).toHaveCount(0);
  expect(a.err).toEqual([]); expect(b.err).toEqual([]);
});

test('房號打錯或房間不存在時說清楚，取消開房間會回到原畫面', async ({ browser }) => {
  const { page } = await player(browser, { baseURL: 'http://localhost:4173' }, '');
  await page.goto('/#/online'); await page.getByLabel('房號').fill('ab'); await page.getByRole('button', { name: '加入', exact: true }).click(); await expect(page.locator('.toast')).toContainText('6 個');
  await page.getByLabel('房號').fill('ZZZZZZ'); await page.getByRole('button', { name: '加入', exact: true }).click(); await expect(page.locator('p.warn')).toContainText('找不到這個房間', { timeout: 15000 });
  await openRoom(page); await page.getByRole('button', { name: '取消' }).click(); await expect(page.getByRole('button', { name: '開一間房' })).toBeVisible();
});

test('對戰時可以聊天：未讀提示、斷線補送、不看對方訊息、重新整理還在', async ({ browser }, info) => {
  const { viewport, userAgent, hasTouch, isMobile, deviceScaleFactor } = info.project.use, opts = { baseURL: 'http://localhost:4173', viewport, userAgent, hasTouch, isMobile, deviceScaleFactor };
  const a = await player(browser, opts, '小明'), b = await player(browser, opts, '小華'), shot = (p: Page, n: string) => p.screenshot({ path: `test-results/shots/chat-${n}-${info.project.name}.png` });
  const open = (p: Page) => p.locator('.chat-button').click(), send = async (p: Page, t: string): Promise<void> => { await p.getByLabel('訊息', { exact: true }).fill(t); await p.getByRole('button', { name: '傳送' }).click(); await expect(p.getByLabel('訊息', { exact: true })).toHaveValue(''); };
  await a.page.goto('/#/online'); await enter(b.page, await openRoom(a.page));
  // 換牌時就能聊
  await expect(a.page.locator('.mulligan')).toBeVisible(); await open(a.page); await send(a.page, '你好，<b>請多指教</b>');
  await expect(b.page.locator('.chat-peek')).toContainText('<b>請多指教</b>'); await expect(b.page.locator('.badge')).toHaveText('1'); await shot(b.page, 'mulligan');
  await expect(a.page.locator('.chat-lines .mine small')).not.toContainText('傳送中');
  // 視窗開著進到戰場也不會關，打到一半的字還在；遊戲照樣能操作
  await a.page.getByLabel('訊息', { exact: true }).fill('打到一半'); await b.page.locator('.mulligan .primary').click();
  if (isMobile) await a.page.getByRole('button', { name: '關閉' }).click();
  await a.page.locator('.mulligan .primary').click(); await expect(a.page.locator('.battle')).toBeVisible(); await expect(b.page.locator('.battle')).toBeVisible();
  if (!isMobile) await expect(a.page.getByLabel('訊息', { exact: true })).toHaveValue('打到一半'); else await open(a.page);
  await open(b.page); await expect(b.page.locator('.badge')).toHaveCount(0); await expect(b.page.locator('.chat-lines .foe')).toHaveCount(1);
  await b.page.getByLabel('訊息', { exact: true }).fill('請多指教！'); await b.page.keyboard.press('Enter'); await expect(a.page.locator('.chat-lines .foe')).toContainText('請多指教！');
  await noOverflow(a.page); await noOverflow(b.page); await shot(b.page, 'battle');
  expect(await b.page.locator('.chat').evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll('button, input, .chat-lines p')].every((x) => { const c = x.getBoundingClientRect(); return c.right <= r.right && c.left >= r.left && c.bottom <= r.bottom; }); }), '內容不能超出聊天視窗').toBe(true);
  const first = (await a.page.locator('.end').isEnabled()) ? a.page : b.page, second = first === a.page ? b.page : a.page; await first.locator('.end').click(); await expect(second.locator('.end')).toBeEnabled();
  // 不看對方訊息
  await b.page.getByRole('button', { name: '不看對方訊息' }).click(); await expect(b.page.locator('.chat-lines .foe')).toHaveCount(0); await b.page.getByRole('button', { name: '關閉' }).click();
  await send(a.page, '看得到嗎'); await expect(a.page.locator('.chat-lines .mine').last().locator('small')).not.toContainText('傳送中'); await expect(b.page.locator('.chat-peek')).toHaveCount(0); await expect(b.page.locator('.badge')).toHaveCount(0);
  await open(b.page); await b.page.getByRole('button', { name: '恢復顯示' }).click(); await expect(b.page.locator('.chat-lines .foe')).toHaveCount(2);
  // 對方斷線時傳的，接回來會補送；之前的聊天也還在
  await b.page.goto('/#/menu'); await b.page.reload(); await expect(a.page.locator('.net-bar')).toContainText('斷線', { timeout: 20000 });
  await send(a.page, '等你回來'); await expect(a.page.locator('.chat-lines .mine').last()).toContainText('等對方接回來');
  await b.page.goto('/#/online'); await b.page.getByRole('button', { name: '回到那場' }).click(); await expect(b.page.locator('.battle')).toBeVisible({ timeout: 20000 });
  await expect(b.page.locator('.badge')).toHaveText('1'); await open(b.page); await expect(b.page.locator('.chat-lines .foe')).toHaveCount(3); await expect(b.page.locator('.chat-lines .mine')).toHaveCount(1); await expect(a.page.locator('.chat-lines .mine').last()).not.toContainText('等對方');
  // 結算畫面還能聊；對方離開後不能再傳
  await b.page.keyboard.press('Escape'); await expect(b.page.locator('.chat')).toHaveCount(0); await b.page.getByRole('button', { name: '選單' }).click(); await b.page.getByRole('button', { name: '投降' }).click();
  await expect(b.page.getByRole('heading', { name: '戰敗' })).toBeVisible(); await expect(a.page.getByRole('heading', { name: '勝利' })).toBeVisible();
  await send(a.page, '打得好'); await expect(b.page.locator('.chat-peek')).toContainText('打得好'); await shot(b.page, 'results'); await shot(a.page, 'results-open');
  await b.page.getByRole('button', { name: '回主選單' }).click(); await expect(a.page.locator('.chat')).toContainText('對方離開了'); await expect(a.page.getByLabel('訊息', { exact: true })).toHaveCount(0); await expect(b.page.locator('.chat, .chat-button')).toHaveCount(0);
  expect(a.err).toEqual([]); expect(b.err).toEqual([]);
});
