import { defineConfig, devices } from '@playwright/test';
// PW_CHROMIUM 可以指定已經安裝好的瀏覽器；沒有就用 npx playwright install 裝的
const executablePath = process.env.PW_CHROMIUM;
const launchOptions = executablePath ? { executablePath } : {};
// 測試時兩個瀏覽器在同一台機器上，直接用本機位址互連
const args = ['--disable-features=WebRtcHideLocalIpsWithMdns'];
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120000, fullyParallel: true, workers: 3, reporter: 'list',
  use: { baseURL: 'http://localhost:4173', launchOptions: { ...launchOptions, args } },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true },
    // 連線對打的測試用本機的配對伺服器，不會連到外面
    { command: 'npx peerjs --host 127.0.0.1 --port 9417 --path /', url: 'http://127.0.0.1:9417', reuseExistingServer: true },
  ],
});
