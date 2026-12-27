# 架構

## 分層

```
components/（React 畫面） → app/（Zustand 狀態、路由） → engine/（規則） → effects/（效果） → data/*.json
                                      ↘ storage/（IndexedDB）   ↘ ai/（電腦對手，也是呼叫 engine）
```

- **engine 和 effects 不認得 React**，在 Node 裡就能跑完整場對局，測試都是這樣跑的。
- **畫面不判斷規則**。哪些地方可以點、為什麼不能做，都問 `ActionValidator`、`CombatResolver`、`MovementResolver`。
- **國家、地形、總部、牌組限制、卡牌都是資料**，程式不寫死清單。

## 一個行動怎麼走

1. 畫面或電腦對手做出 `GameAction`（換牌、打牌、移動、攻擊、結束回合、投降）。
2. `applyAction(state, action, db)` 用 `validateAction` 檢查，不合法就回傳原因。
3. 複製一份局面，建立 `EffectEngine`，交給對應的解算器。
4. 所有改變都經過 `mutations.ts`，並在 `EventBus` 發出事件。
5. `TriggerManager` 聽事件，把符合的卡牌觸發排進佇列；`drain()` 依序執行。
6. 回傳新局面和事件清單。畫面用事件做動畫、戰報和音效。

`applyAction` 是純函式，不會改到傳入的局面。

## 主要檔案

| 檔案 | 工作 |
|---|---|
| `engine/GameEngine.ts` | 建立對局、執行行動、重播 |
| `engine/GameState.ts` | 局面的型別和複製 |
| `engine/ActionValidator.ts` | 唯一的合法性檢查，也列出所有合法行動 |
| `engine/CombatResolver.ts`、`MovementResolver.ts`、`TurnManager.ts`、`WinCondition.ts` | 戰鬥、移動、回合、勝負 |
| `engine/mutations.ts` | 傷害、回復、抽牌、部署、死亡等基本動作 |
| `engine/placement.ts` | 一條線上的位置；總部位置記在 `PlayerState.hqIndex` |
| `engine/keywords.ts` | 關鍵字登記表，每個關鍵字是一組掛點 |
| `engine/stats.ts` | 目前的攻擊、行動費、卡牌費用、減傷 |
| `effects/EffectRegistry.ts`、`effects/effects/*` | 效果動作的登記和實作 |
| `effects/Countermeasures.ts` | 反制的比對和翻開 |
| `cards/describe.ts` | 從效果資料產生卡面文字 |
| `cards/effectForm.ts` | 製卡表單的規則：每個時機能選什麼、合法的預設值、參考費用 |
| `media/types.ts`、`validate.ts` | 作品（聲音、音樂、特效、樣式、背景圖片、主題）的格式和檢查 |
| `media/cues.ts` | 引擎事件換成要播的音效和特效，純函式 |
| `media/audio.ts`、`synth.ts`、`particles.ts` | 播放聲音、合成、粒子特效 |
| `media/playlist.ts` | 播放清單的順序和隨機，純資料 |
| `app/image.ts` | 上傳的圖片縮小、壓縮、量亮度 |
| `components/Backdrop/*` | 各畫面的背景圖片；選哪張由 `app/media.ts` 的 `pictureFor` 決定 |
| `media/pack.ts` | 作品包的匯出和匯入 |
| `components/Workshop/*` | 卡牌工坊的畫面 |
| `storage/SaveManager.ts` | 對局、重播、牌組、匯入卡 |

## 連線對打

| 檔案 | 做什麼 |
|---|---|
| `net/protocol.ts` | 訊息格式和檢查、房號、局面檢查碼 |
| `net/setup.ts` | 整理雙方的牌組和自製卡，代號相同但內容不同時改掉客人的代號 |
| `net/session.ts` | 房主和客人的流程：進房、行動、同步、斷線、再打一場。不碰網路，測試用記憶體裡的管子 |
| `net/chat.ts` | 聊天文字的整理、上限、重複和洗版的處理 |
| `components/Chat/Chat.tsx` | 聊天按鈕、視窗和新訊息提示；放在 `App` 層，換畫面時不會關掉 |
| `net/peer.ts` | WebRTC 連線（PeerJS） |
| `app/onlineStore.ts` | 畫面狀態、存檔、重新連線 |

- 房主決定行動順序。客人送出行動，房主用引擎檢查後才套用並轉送；雙方各自計算，每一步比對檢查碼，對不上就重送整份紀錄。
- 同一則訊息可能送到兩次，所以行動有編號，重複的進房和行動都會忽略。
- 對方送來的東西一律當成不可信：訊息檢查形狀，牌組用 `validateDeck`，卡牌和作品用匯入時同一套檢查。
- 對方的作品放在 `libraryStore` 的 `borrowed`，不會存進自己的作品庫。
- 每個瀏覽器都有完整局面，所以暗牌只靠信任。要防作弊得有自己的伺服器，目前不做。
- 聊天（`say`、`heard`）和對局行動分開，不進 `GameEngine`，所以不影響檢查碼和重播。收到會回報；沒回報的留著，接回來時重送，收的一方用代號去掉重複。
- 1.9.0 以前的版本不認得聊天訊息，會忽略；傳的人會一直看到「傳送中」。
- 新增相依套件 `peerjs`（WebRTC 配對），測試用 `peer`（本機配對伺服器）。

## 卡牌同步

同步來的卡疊在內建卡和自製卡之間，引擎不知道卡從哪裡來。來源、檢查、效果對應和還原見 [CARD_SYNC.md](CARD_SYNC.md)。

## 設計決定

- **對局 = 設定 + 行動紀錄**。存檔和重播只存這兩樣，局面都是重播出來的。所以引擎不能用 `Math.random()` 或時間，亂數狀態放在 `GameState.rng`。
- **位置是行動的一部分**。`PLAY_CARD` 和 `MOVE` 可以帶 `at`；沒帶就放最右邊，所以 1.0.0 的紀錄照樣能重播。
- **存檔帶資料指紋**。卡牌或規則改過之後讀舊紀錄，會提醒結果可能不同。
- **存檔救援**。每一步都存，前一份留作備份；紀錄後半壞掉時，救回到最後一個能執行的行動。
- **卡面文字由效果產生**，不會出現文字和實際效果不一致。
- **用 `#` 路由**，不需要伺服器設定，GitHub Pages 和直接開檔案都能用。
- **離線**：網站版在建置時產生 `sw.js`，第一次開啟就快取全部檔案；單檔版把程式和樣式都放進一個 HTML。
- **外觀和規則分開**。卡牌的 `look` 只指到作品庫的代號，規則引擎不讀；作品被刪掉就用內建預設，對局不受影響。
- **主題只加欄位，不改舊的**。背景圖片（`screens`）是 1.9.0 加的，舊主題讀進來時由 `openTheme` 補上；音樂可以是一個代號或一張清單。舊版遊戲讀不懂新主題，但卡牌和其他作品照樣能匯入。
- **匯入的作品不能帶程式**。只收數值、固定選項、`#rrggbb` 顏色、點陣圖和聲音檔，SVG 和網址都不收。
- **沒有額外套件**：IndexedDB、路由、拖曳、音效都是自己寫的薄包裝。執行時只有 React 和 Zustand。

## 和規格不同的地方

- 規格把戰場畫面排在引擎之前。實作時先做引擎，再做畫面，這樣畫面一開始就接真的規則，不用先寫假資料。
- 規格的資料夾結構以外，多了 `components/DeckBuilder`、`components/Collection`、`docs/AI_DESIGN.md`、`TESTING.md`、`REQUIREMENTS.md`。
