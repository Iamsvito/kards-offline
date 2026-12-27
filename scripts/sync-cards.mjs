// 同步卡牌資料庫。
//   node scripts/sync-cards.mjs                        從 data/sync/source.json 的來源更新
//   node scripts/sync-cards.mjs --dry-run              只看差異，不寫檔
//   node scripts/sync-cards.mjs --rollback [版本]      退回舊版，不寫版本就是上一版
//   node scripts/sync-cards.mjs --allow-large-removal  允許一次移除一半以上的卡
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
// 用 Vite 載入，這樣和遊戲用的是同一套 TypeScript 和卡牌檢查
const vite = await createServer({ root, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let code = 1;
try { code = await (await vite.ssrLoadModule('/src/cards/sync/cli.ts')).main(process.argv.slice(2), root); } finally { await vite.close(); }
process.exit(code);
