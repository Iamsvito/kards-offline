# 測試

- `tests/engine`：回合、補給、抽牌、牌庫抽空、勝負；210 場隨機對局檢查不變量，並抽樣確認重播完全一致
- `tests/engine/placement.test.ts`：插入位置、總部讓位、離場靠攏、錯誤位置、沒有位置的舊紀錄
- `tests/combat`：移動、前線、攻擊限制、攔截、反擊、每個關鍵字、每種地形
- `tests/effects`：每種動作、每種觸發、條件、優先順序、連鎖、無限連鎖、反制；每張內建卡實際打出一次；資料檢查和匯入
- `tests/effects/effectForm.test.ts`：製卡表單每種卡、時機、動作、目標的組合都合法
- `tests/storage/media.test.ts`、`workshop.test.ts`：作品檢查、作品包、音效和特效的挑選、隨機作品
- `tests/e2e/workshop.spec.ts`：畫卡到開打、草稿、整包匯出再匯入
- `tests/e2e/theme.spec.ts`：背景圖片在每個畫面、播放清單自動換歌、壞檔案
- `tests/sync`、`tests/storage/carddb.test.ts`、`tests/e2e/carddb.spec.ts`：分頁、重試、壞資料、重複、差異、還原、升級、效果對應、斷網
- `tests/engine/newcards.test.ts`：增援系列每國 20 張、剪影不重複、全部新卡組成的牌組亂打 100 場
- `tests/engine/coop.test.ts`、`tests/e2e/coop.spec.ts`：協力的條件、士氣傷害遞增和累計、電腦對手避免落單、工坊勾選到實際扣血
- `tests/deck`：牌組限制、編輯、代碼、搜尋
- `tests/ai`：四種難度打完整場、不偷看、致命一擊、難度高低有差
- `tests/storage`：資料庫升級、存檔、損壞救援、舊存檔、匯入卡重播
- `tests/e2e`：在真的瀏覽器裡用電腦和手機尺寸操作，包含拖曳、斷網、單檔版
- `tests/balance`：平衡報告，不算在一般測試裡

隨機都用固定種子，同樣的程式每次結果相同。要指定已安裝的 Chromium 跑瀏覽器測試，設定環境變數 `PW_CHROMIUM`。

## 連線對打

- `tests/engine/online.test.ts`：用記憶體裡的管子打完整場，測斷線、重新整理、對不上、第三個人、壞訊息和代號衝突；聊天的送達、補送、洗版和文字整理。
- `tests/e2e/online.spec.ts`：兩個獨立的瀏覽器經由本機配對伺服器（`npx peerjs`，連接埠 9417）實際對打和聊天。
