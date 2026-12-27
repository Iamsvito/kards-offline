# 效果系統

卡牌只能用登記過的觸發和動作組合，JSON 裡不能放程式碼。每個效果長這樣：

```json
{ "trigger": "ON_TURN_END", "condition": { "type": "CONTROLS_FRONT" }, "oncePerTurn": true, "priority": 0,
  "actions": [{ "action": "DRAW", "count": 1 }] }
```

## 觸發

| 觸發 | 時機 |
|---|---|
| ON_PLAY | 指令打出 |
| ON_COUNTER | 反制翻開 |
| ON_DEPLOY、ON_ATTACK、ON_DEFEND、ON_DAMAGE、ON_MOVE、ON_DEATH | 自己部署、攻擊、被攻擊、受傷、移動、被擊毀 |
| ON_TURN_START、ON_TURN_END、ON_ORDER_PLAYED、ON_FRONTLINE_CAPTURE | 預設看自己這一方，可以用 `scope` 改成 enemy 或 any |
| ON_UNIT_DESTROYED | 預設任何一方，可以用 `scope` 限定 |
| PASSIVE | 在場時持續有效。只支援友方（全部或相鄰）攻擊加成和降低部署費用 |
| DELAYED | 過 `delay` 個自己的回合後，在回合開始發動 |

## 動作

DAMAGE、HEAL、BUFF、DEBUFF、DRAW、DISCARD、DESTROY、SUMMON、TRANSFORM、RETURN_TO_HAND、ADD_KREDIT、REDUCE_COST、COPY、RANDOM_EFFECT、SET_KEYWORD、REMOVE_KEYWORD，以及規格外加的 READY（可再行動）、SUPPRESS（壓制）、RETREAT（後撤）和 CANCEL（反制取消行動）。

- SUPPRESS：到擁有者的下個回合結束前不能移動和攻擊，照樣會反擊、守備和攔截。在擁有者自己的回合被壓制時，這回合剩下的時間也不能動。READY 會解除。
- RETREAT：從前線退回自己支援線的最右邊；支援線滿了就留在原地。不算移動，不觸發 ON_MOVE。
- DRAW 可以加 `cardType`，從牌庫上面往下找那種卡。找不到就不抽，也不算牌庫抽空。

目標種類：`chosen`（玩家選的）、`self`、`eventSource`、`eventTarget`、`adjacent`（同一條線上緊鄰自己左右的友軍，隔著總部不算）、`hq`、`all`、`random`。

## 條件

CONTROLS_FRONT、ENEMY_CONTROLS_FRONT、FEWER_UNITS（單位比對手少）、LOWER_HQ（總部防禦比對手低）、HQ_AT_MOST、FRIENDLY_UNITS_AT_LEAST、MAX_KREDIT_AT_LEAST、HAND_AT_MOST。

## 順序

1. 行動本身造成的事件，先依序排進佇列；同一事件由目前回合的一方先登記。
2. `priority` 大的先執行，相同時先排的先執行。
3. 每個動作做完，立刻處理死亡和勝負，死亡觸發排到佇列後面。
4. 單位在輪到它之前已經離場，除了 ON_DEATH 以外都不發動。

## 防止無限連鎖

連鎖深度超過 12 層，或一個行動裡超過 120 個觸發，就停止並記下 `LOOP_GUARD` 事件。數字在 `rules.json`。

## 新增動作或關鍵字

- 動作：在 `Card.ts` 的 `ACTIONS` 加名稱，在 `effects/effects/` 寫處理程式，在 `describe.ts` 加文字，再寫測試。漏掉登記，測試會失敗。
- 關鍵字：在 `KEYWORD_IDS` 加代號，在 `keywords.json` 加說明，在 `keywords.ts` 的 `MECHANICS` 加掛點。
