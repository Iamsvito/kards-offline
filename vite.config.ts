import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const CARD_DB = ['cards.json', 'metadata.json', 'sync-history.json'];
/** 把同步好的卡牌資料庫一起放上網站，給單檔版和舊版遊戲下載 */
const cardDb: Plugin = {
  name: 'card-db',
  configureServer(server) { server.middlewares.use('/card-db', (req, res, next) => { const f = CARD_DB.find((x) => req.url?.split('?')[0] === `/${x}`); if (!f) { next(); return; } res.setHeader('content-type', 'application/json'); res.end(readFileSync(join('data/cards', f))); }); },
  generateBundle() { for (const f of CARD_DB) this.emitFile({ type: 'asset', fileName: `card-db/${f}`, source: readFileSync(join('data/cards', f)) }); },
};

const walk = (dir: string, base = ''): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]));

/** 建置完成後產生 sw.js：第一次開啟就把整個遊戲存起來，之後沒網路也能玩 */
const offline = (out: string): Plugin => ({
  name: 'offline-sw', apply: 'build',
  closeBundle() {
    // card-db 要每次都問網站，存起來就永遠看不到新版。
    // GitHub Pages 不會發佈點開頭的檔案；清單裡只要有一個抓不到，離線功能就會整個裝不起來
    const files = walk(out).filter((f) => f !== 'sw.js' && !f.startsWith('card-db/') && !f.endsWith('.txt') && !/(^|\/)\./.test(f));
    const h = createHash('sha256');
    for (const f of files) h.update(f).update(readFileSync(join(out, f)));
    const sw = readFileSync('src/app/sw.template.js', 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)]));
    writeFileSync(join(out, 'sw.js'), sw);
  },
});
/** 單檔版：把程式和樣式都放進一個 HTML，點兩下就能玩，不需要伺服器 */
const singleFile = (out: string): Plugin => ({
  name: 'single-file', apply: 'build', enforce: 'post',
  closeBundle() {
    let html = readFileSync(join(out, 'index.html'), 'utf8');
    const icon = Buffer.from(readFileSync('public/assets/icons/icon.svg')).toString('base64');
    html = html.replace(/<link rel="manifest"[^>]*>\s*/, '').replace('./assets/icons/icon.svg', () => `data:image/svg+xml;base64,${icon}`);
    html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (_, f: string) => `<style>${readFileSync(join(out, f), 'utf8')}</style>`);
    let js = '';
    html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/g, (_, f: string) => { js += readFileSync(join(out, f), 'utf8'); return ''; });
    html = html.replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script></body>`);
    for (const f of readdirSync(out)) rmSync(join(out, f), { recursive: true });
    writeFileSync(join(out, '離線戰線.html'), html);
  },
});

export default defineConfig(({ mode }) => {
  const single = mode === 'single', outDir = single ? 'dist-single' : 'dist';
  return {
    base: './',
    plugins: [react(), ...(single ? [singleFile(outDir)] : [cardDb, offline(outDir)])],
    build: { outDir, emptyOutDir: true },
    test: { include: ['tests/**/*.test.ts'], exclude: ['tests/e2e/**', 'tests/balance/**'] },
  };
});
