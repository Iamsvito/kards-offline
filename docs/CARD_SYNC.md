# 卡牌資料庫同步

## 來源和授權

目前的來源是這個儲存庫的 `catalog/` 資料夾，放的是自己做的卡，用法見 [catalog/README.md](../catalog/README.md)。

**沒有接 KARDS Decker，也沒有 `KardsDeckerProvider`。** 2026-12-27 查證：

- 1939 Games 的 [KARDS Community License](https://support.kards.com/hc/en-us/articles/360027838532-KARDS-Community-License) 第 3 條禁止把他們的內容用在遊戲和 App 裡。
- [KARDS Decker API 文件](https://docs.1939.kardsdecker.com/catalogs) 沒有寫授權或轉載條款。
- [KARDS Terms of Use](https://www.kards.com/terms-of-use) 的內文沒有讀到（抓到的頁面只有標題）。

拿到 1939 Games 的書面授權後才能加。做法是新增一個實作 `CardDataProvider` 的檔案，在 `cli.ts` 的 `makeProvider` 登記，再改 `data/sync/source.json`；引擎和介面都不用動。

## 流程

```
catalog/*.json 或網址 → CardDataProvider → CardSyncService（讀完、換格式、檢查、比對）
  → data/cards/{cards,metadata,sync-history}.json → 網站的 card-db/ → 遊戲（IndexedDB）
```

| 檔案 | 工作 |
|---|---|
| `src/cards/providers/CardDataProvider.ts` | 來源介面 |
| `tools/upload-cards.ps1` | 在 Windows 上選檔送上 GitHub |
| `providers/FolderProvider.ts`、`JsonCatalogProvider.ts` | 讀資料夾；讀網址（分頁、補抓完整資料） |
| `providers/http.ts` | 逾時、重試（429、5xx、斷線）、請求間隔 |
| `sync/CardSyncService.ts` | 同步，不寫檔 |
| `sync/cardDb.ts`、`diff.ts` | 格式檢查、升級、指紋；差異報告 |
| `sync/gameCards.ts` | 判斷每張卡能不能用，換成引擎的卡 |
| `sync/files.ts`、`cli.ts` | 儲存庫裡的檔案、指令 |
| `storage/CardDbStorage.ts`、`app/cardDbStore.ts` | 瀏覽器裡的版本、立即同步 |

## 上傳工具

`tools/上傳卡牌到GitHub.bat` 會先檢查檔案、列出要蓋掉或取代的舊檔、確認後一次提交到 `catalog/`，再等檢查結果。登入用 GitHub 官方的 `gh`，憑證由它保管，工具不會讀取或儲存。

## 只用一場的卡

對戰設定畫面可以從電腦上傳卡牌，組成「上傳的卡」這副牌。這些卡不寫進圖鑑或資料庫，只跟著那場對局的存檔和重播走，所以中途關掉也接得回來。按「再打一場」會沿用。

## 規則


- 任何一張卡不合法、代號重複、張數和來源說的不同，整批都不收，原本的資料不動。
- 一次移除超過 5 張而且超過一半，視為來源有問題，要手動允許。
- 檔案先寫成暫存檔、重新檢查，再換上去。瀏覽器裡，新版和「現在用哪一版」在同一個交易寫入。
- 遊戲下載後再比對一次指紋。指紋只能發現檔案不完整，不能防有心人竄改。
- 開遊戲時最多一天檢查一次，只讀版本資訊；要更新由玩家按「立即同步」。

## 效果

收到資料不等於做好效果。每張同步來的卡有一個狀態：

| 狀態 | 意思 | 遊戲裡 |
|---|---|---|
| `DATA_IMPORTED` | 基本資料不合用，例如沒有這個國家 | 不會出現 |
| `EFFECT_UNMAPPED` | 效果沒做，或來源改了說明 | 看得到，不能放進牌組 |
| `EFFECT_IMPLEMENTED` | 效果能執行 | 可以用 |
| `EFFECT_TESTED`、`VERIFIED` | 有測試；人工確認過。只能由人在對應檔裡標 | 可以用 |

用工坊做的卡自帶效果，不用另外對應。只有文字說明的卡，在 `data/effects/mappings.json` 寫對應，同步只讀不改這個檔：

```json
"mappings": { "卡牌代號": { "forDescription": "來源的說明原文", "status": "EFFECT_IMPLEMENTED",
  "effects": [{ "trigger": "ON_DEPLOY", "actions": [{ "action": "DRAW", "count": 1 }] }], "art": "assets/cards/檔名.png" } }
```

`forDescription` 和來源現在的說明不同時，對應會停用但不會刪掉，確認後改成新的說明就恢復。遊戲裡的代號是來源代號加 `s_`。

## 自動執行

`.github/workflows/card-database-sync.yml`：每天台北時間 03:17、`catalog/` 有變動時、或手動執行。有變動才測試、提交、發佈。

- 不需要任何密鑰，用 GitHub 自己給的權杖。
- 公開儲存庫 60 天沒有動靜，GitHub 會停掉排程，到 Actions 頁按一下就能重新啟用。

## 還原

- 遊戲裡：設定 → 卡牌資料庫 → 還原上一版，只影響這台裝置，留最近 10 版。
- 儲存庫：`node scripts/sync-cards.mjs --rollback [版本]` 再提交。下次同步會照來源再更新，所以 `catalog/` 也要一起改回來。

## 格式版本

資料庫格式目前是 2：`items` 放卡牌用到的音效、特效和樣式，格式和作品包一樣，由 `sync/media.ts` 挑選和檢查，合計上限 10 MB。版本 1 會自動升級。遊戲裡這些作品放在 `libraryStore` 的 `shared`，不會混進自己的作品庫。

改格式時把 `DB_SCHEMA` 加 1，並在 `cardDb.ts` 的 `STEPS` 加上升級步驟。瀏覽器的 IndexedDB 升到版本 4，多了 `carddb` 資料表，原本的資料不動。
