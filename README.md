# 紙上談兵：離線戰線

二戰題材的單人卡牌對戰，在瀏覽器裡離線玩。這是原創遊戲：名稱、263 張卡的數值和效果、圖示、介面、部分規則都是自己的，不含其他遊戲的卡牌資料或素材。資料夾叫 `kards-offline` 只是沿用專案一開始的代稱。

## 馬上玩

點兩下 `離線戰線.html`（在你電腦上，它放在這個資料夾的上一層），用瀏覽器打開就能玩，不用安裝任何東西，也不用網路。牌組和對局存在那個瀏覽器裡；搬動檔案位置或換瀏覽器後，可能會看不到原本的存檔，重要的牌組請用「複製代碼」備份。

## 卡牌工坊

主選單的「卡牌工坊」可以畫卡、錄音效、作曲、做特效和卡面樣式，再從「套用到遊戲」決定整個遊戲用哪些。

- **背景圖片**：在「套用到遊戲」上傳 JPG、PNG 或 WebP。可以全部畫面用同一張，也能每個畫面分開換；戰場的圖另外上傳。圖片會自動縮小和調暗，要自己調就按「修改」。
- **背景音樂**：主選單、對戰中、結算畫面各有一張清單，最多 30 首。一次可以上傳多首（MP3、WAV、OGG、M4A，每首 20 MB 以內），能排順序或隨機播放。在設定和對戰選單可以跳下一首。

作品存在這個瀏覽器裡，換電腦或清除瀏覽器資料前，先按「全部匯出」備份。

## 連線對打

1. 一個人在主選單按「連線對打」，選牌組，按「開一間房」，拿到 6 碼房號。
2. 另一個人輸入房號，按「加入」。
3. 斷線或重新整理時，回到「連線對打」按「回到那場」。對局存在各自的瀏覽器，24 小時內有效。

- 換牌、對戰和結算時都可以按「聊天」傳文字給對方，一則最多 200 字。對方斷線時傳的，接回來會自動補送。「不看對方訊息」只影響自己的畫面，對方不會知道。
- 聊天內容直接在兩台裝置之間傳，只跟著這場對局存在瀏覽器裡，不會進重播，離開房間就刪除。
- 兩邊要用同一版遊戲，而且都要有網路。單人模式照樣離線可玩。
- 牌組裡的自製卡會連圖片、聲音和特效傳給對方，只在這場使用。
- 雙方找到彼此要靠 [PeerJS](https://peerjs.com) 的免費公用伺服器（不用註冊）。它停擺時不能連線；「進階」可以改成自己架的伺服器：`npx peerjs --port 9000 --path /`。
- 接通後兩台裝置直接互傳資料，對方有辦法看到你的 IP 位址。手牌也沒有加密，懂程式的人看得到，所以只和認識的人玩。
- 有些公司、學校或行動網路會擋直接連線，換一個網路再試。

## 開發

需要 Node.js 22 以上。PowerShell 請把 `npm` 打成 `npm.cmd`。

| 指令 | 用途 |
|---|---|
| `npm install` | 第一次先安裝套件 |
| `npm run dev` | 開發用伺服器，改檔案會自動更新 |
| `npm test` | 規則、效果、牌組、電腦對手、存檔的自動測試 |
| `npm run test:e2e` | 瀏覽器測試（先執行 `npm run build`、`npm run build:single` 和 `npx playwright install chromium`） |
| `npm run build` | 網站版，輸出到 `dist/` |
| `npm run build:single` | 單檔版，輸出 `dist-single/離線戰線.html` |
| `npm run balance` | 讓電腦互打，印出各牌組勝率；可用 `GAMES`、`LEVEL` 環境變數調整 |

## 放到 GitHub Pages

這個資料夾的內容要放在儲存庫的最上層。

1. 儲存庫要是公開的；私人儲存庫要付費方案才能用 Pages。就算儲存庫是私人的，發佈出去的網站任何人都打得開。
2. 在儲存庫的 Settings → Pages，把 Source 設成 GitHub Actions。
3. 推到 `main`，或在 Actions → Deploy 按 Run workflow，就會測試、建置、發佈（`.github/workflows/deploy.yml`）。

網站版第一次打開後會存在裝置裡，之後沒有網路也能玩。網站版和單檔版的牌組、作品各自分開存，要搬過去就用「全部匯出」和匯入。

目前的網址：<https://iamsvito.github.io/kards-offline/>（2026-12-27 第一次發佈）。

## 新增卡牌到遊戲

- 每台裝置都要有：用 `tools/上傳卡牌到GitHub.bat` 把工坊匯出的檔案送上 GitHub，說明在 [catalog/](catalog/README.md)。
- 只用一場：在對戰設定畫面按「從電腦上傳卡牌」。

## 常改的地方

- 卡牌：`data/cards/*.json`，格式見 [CARD_SCHEMA.md](docs/CARD_SCHEMA.md)，效果範例在 `data/effects/examples.json`
- 遊戲數值、地形、總部：`data/rules/`
- 國家：`src/nations/nations.json`
- 現成牌組：`data/decks/presets.json`
- 卡圖：放進 `public/assets/cards/`，在卡牌資料寫 `"art": "assets/cards/檔名.png"`。單檔版只支援內嵌圖片（data URL）

改完執行 `npm test`。

## 文件

[架構](docs/ARCHITECTURE.md)・[規則](docs/GAME_RULES.md)・[卡牌格式](docs/CARD_SCHEMA.md)・[效果系統](docs/EFFECT_SYSTEM.md)・[卡牌同步](docs/CARD_SYNC.md)・[電腦對手](docs/AI_DESIGN.md)・[測試](docs/TESTING.md)・[需求清單](docs/REQUIREMENTS.md)・[進度](docs/PROGRESS.md)
