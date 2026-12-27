# 卡牌格式

檔案是 `{ "schemaVersion": 1, "cards": [...] }`。型別在 `src/cards/Card.ts`，檢查在 `src/cards/CardValidator.ts`，多出不認得的欄位會被擋下。

| 欄位 | 說明 |
|---|---|
| `id` | 小寫英文、數字、底線，不能重複 |
| `name`、`nation`、`set` | 名稱、國家代號、系列代號。系列的顯示名稱在 `data/rules/sets.json`，沒登記就顯示代號 |
| `type` | infantry、tank、artillery、fighter、bomber、order、countermeasure |
| `cost`、`rarity` | 部署費用；common、uncommon、rare、legendary |
| `opCost`、`attack`、`defense`、`keywords` | 只有單位有。關鍵字寫 `{ "armor": 2, "guard": 1 }` |
| `target` | 打出時要選的目標，例如 `{ "side": "enemy", "filter": { "types": ["tank"] } }` |
| `effects` | 效果清單，見 [EFFECT_SYSTEM.md](EFFECT_SYSTEM.md) |
| `counter` | 只有反制有：`on` 是 ATTACK、ORDER、DEPLOY、MOVE，可以加 `sourceTypes`、`againstHq` |
| `status` | 實作狀態，見下 |
| `token` | 衍生單位，不能放進牌組 |
| `flavor`、`art`、`pendingText` | 故事、圖片、看不懂的效果原文 |

## 外觀：`look`

`{ "style": "b_crayon", "sounds": { "enter": "u_…", "attack": "…", "death": "none" }, "fx": { … } }`。值是作品代號：`b_` 開頭是內建，`u_` 開頭是使用者做的，`none` 是刻意不要。沒寫就用遊戲設定的預設。

## 作品包

`{ "format": "paper-generals-pack", "version": 1, "schemaVersion": 1, "cards": [...], "items": [...] }`。`items` 是作品庫的內容，聲音檔用 base64。逐件檢查，壞的那件不收，其他照收。格式見 `src/media/types.ts`。

同步資料庫（`data/cards/cards.json`）用另一種格式，見 [CARD_SYNC.md](CARD_SYNC.md)。

## 實作狀態

- `DATA_READY`：只有資料，效果沒做完。不能放進牌組。
- `EFFECT_IMPLEMENTED`：效果能執行，沒有專屬測試。匯入的卡最高到這裡。
- `TESTED`：自動測試真的在引擎裡打出過，並確認效果有發動。內建 263 張都是這個狀態。
- `VERIFIED`：人工確認過。目前沒有卡標這個。

## 內建卡的檔案

基本系列（`set` 是 `core`）在 `data/cards/<國家>.json`，增援系列（`reinforce`）在 `data/cards/<國家>-2.json`。內建系列的代號列在 `Card.ts` 的 `BUILTIN_SETS`，匯入和同步的卡不能用。增援系列的剪影參數在 `data/art/silhouettes.json`，畫法在 `src/components/Card/silhouettes.tsx`；沒有登記的卡用兵種的共用剪影。

## 匯入

圖鑑頁可以匯入兩種檔案：

- **JSON**：上面的格式。卡牌不能蓋掉內建卡。
- **CSV**：和《紙上談兵》卡牌工坊的範本相同。看不懂的關鍵字和效果不會猜，原文留在 `pendingText`，那張卡標成 `DATA_READY`。

## 歷史介紹

內建卡的介紹放在 `data/history/cards.json`（代號對文字），載入時填進 `flavor`。自製和匯入的卡直接寫 `flavor`。
