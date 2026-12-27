# 規則

戰鬥規則照 KARDS 的機制（2026-12-25 核對，規則版本 3）；卡牌、數值、文字、美術和少數規則是本遊戲自己的。數值在 `data/rules/`，改了以那裡為準。

- **勝負**：敵方總部防禦歸零就獲勝，雙方同時歸零是平手。第 120 個回合結束還沒分出勝負也是平手。
- **開局**：先攻 4 張、後攻 5 張，可以各換一次牌。先攻第一回合不抽牌。後攻沒有額外補給。
- **補給**：每個自己的回合開始，上限 +1（最多 12）並補滿，不能留到下回合。
- **手牌**：最多 9 張，多的直接進棄牌堆。牌庫空了還要抽，總部依序損失 1、2、3…
- **戰場**：支援線放總部和 4 個單位；前線 5 個單位，同時只能一方佔領，清空後變成無人控制。
- **部署**：進支援線，下回合才能行動。
- **位置**：一條線上的牌沒有固定格子。部署或移動時可以選要插在哪兩張牌之間（總部也算一張），其他牌和總部會讓開；沒指定就放最右邊。離場後其他牌靠攏。位置會影響守備，同時觸發的效果由左到右處理。
- **移動**：所有兵種都能從支援線進前線，付行動費。不能自己退回支援線。
- **攻擊**：付行動費。步兵和坦克在支援線只能打前線；在前線能打敵方支援線和總部。火砲和飛機能打任何位置。
- **每回合行動**：移動或攻擊選一個；坦克兩個都可以，順序不限，各付一次行動費。
- **守備**：保護左右緊鄰的單位和總部，擋步兵、坦克和戰鬥機，不擋火砲和轟炸機。守備單位自己不受其他守備保護，兩個並排時都可以直接打。
- **攔截**：一條線上有戰鬥機時，敵方轟炸機只能打那條線上的戰鬥機；總部也受保護。
- **反擊**：火砲攻擊不受反擊；轟炸機攻擊只受戰鬥機反擊；轟炸機被打時不反擊；其他情況雙方同時造成傷害。
- **反制**：留在手上，付補給啟動，只在對手的下一個回合有效。沒觸發就失效，不退費，之後可以再啟動。自己的回合裡可以收回並退費。對手看不到有沒有啟動，看到的補給也不會變少。每個行動最多翻開一張，照手牌順序。攻擊被取消時，行動和補給照樣算用掉。
- **關鍵字**：見 `data/keywords/keywords.json` 或遊戲裡的規則頁。
- **牌組**：1 張總部加 39 張卡；盟國卡最多 12 張；普通 4 張、精良 3 張、稀有 2 張、傳奇 1 張。

## 細節判定

- 煙幕只擋單位的攻擊；指令、部署效果、範圍和隨機效果都打得到。前線的單位和守備單位不能有煙幕；有煙幕的單位得到守備時，煙幕消失。
- 伏擊在敵方回合第一次被攻擊時有效，被火砲或轟炸機打到也算用掉。
- 重甲只減戰鬥傷害。減到 0 時不觸發「受到傷害時」。
- 動員在自己的回合開始時 +1/+1，受到傷害就永久失去。
- 0 攻擊的單位不能攻擊，海岸地形不會讓它變成能攻擊。
- 回到手上的單位會清掉所有傷害和增益；衍生單位直接消失。
- 行動費在行動時付；被反制打掉也不退。

## 和 KARDS 核對的來源

官方說明：[守備](https://support.kards.com/hc/en-us/articles/360026238532-Unit-ability-Guard)、[煙幕](https://support.kards.com/hc/en-us/articles/360026341232-Unit-ability-Smokescreen)、[支援線](https://support.kards.com/hc/en-us/articles/360026757171-Battlefield-elements-The-Support-Line)、[前線](https://support.kards.com/hc/en-us/articles/360026464712-Battlefield-elements-The-Frontline)、[卡牌](https://support.kards.com/hc/en-us/articles/360026768151-Cards)、[伏擊](https://support.kards.com/hc/en-us/articles/360026413871-Unit-ability-Ambush)、[狂怒](https://support.kards.com/hc/en-us/articles/360026228852-Unit-ability-Fury)、[重甲](https://support.kards.com/hc/en-us/articles/360026532571-Unit-ability-Heavy-Armor)、[閃擊](https://support.kards.com/hc/en-us/articles/360026414011-Unit-ability-Blitz)、[反制](https://support.kards.com/hc/en-us/articles/360026404872-Countermeasure)。

玩家整理（官方沒寫的部分靠這些交叉比對）：[Fandom 關鍵字](https://kards.fandom.com/wiki/Keywords)、[Fandom 卡牌](https://kards.fandom.com/wiki/Cards)、[萌娘百科](https://zh.moegirl.org.cn/en/KARDS)、[bilibili 規則書](https://www.bilibili.com/read/cv29786855/)、[Level Winner](https://www.levelwinner.com/kards-the-ww2-card-game-beginners-guide-tips-tricks-strategies/)、[wikiwiki](https://wikiwiki.jp/kards/%E5%88%9D%E5%BF%83%E8%80%85%E5%90%91%E3%81%91)、[atwiki](https://w.atwiki.jp/aniwotawiki/sp/pages/46846.html)、[Steam 指南](https://steamcommunity.com/sharedfiles/filedetails/?id=1772780705)、[Steam 討論](https://steamcommunity.com/app/544810/discussions/0/1643168996828040255/)、[namuwiki](https://en.namu.wiki/w/KARDS)。

| 規則 | 依據 |
|---|---|
| 守備不擋火砲和轟炸機、只保護左右 | 官方 |
| 不能自己退回支援線 | 官方 |
| 重甲只減戰鬥傷害、伏擊每回合一次、反制的啟動和收回 | 官方，加玩家整理 |
| 戰鬥機攔截、總部也受保護、各兵種反擊、守備和煙幕不能並存、動員 | 只有玩家整理，多個來源一致 |

## 不確定的規則

以下查不到可靠的說法，採用本遊戲自己的決定，**不能當成 KARDS 的規則**：

- 有煙幕的戰鬥機會不會攔截轟炸機（這裡不會）
- 兩邊總部同時歸零（這裡是平手；bilibili 規則書說是當前回合的玩家輸，沒有其他來源）
- 同時有好幾張反制符合條件時的順序（這裡照手牌順序，一個行動翻一張）

## 本遊戲自己的規則

- **地形**：KARDS 沒有。一般對戰、工坊和連線都用沒有效果的平原，只有自訂對戰和牌組測試可以選其他地形。
- 每個國家的第二種總部（防禦 17、多一張起手牌）。
- 「壓制」和「後撤」的判定，見 [EFFECT_SYSTEM.md](EFFECT_SYSTEM.md)。
- 關鍵字「同袍」「掘壕」「空降」的定義。
- KARDS 不能放盟國的傳奇卡；這裡可以。
- 回合上限 120。
