import { allKeywords } from '../../engine/keywords';
import { RULES, TERRAINS } from '../../engine/rules';
import { Screen } from './Screen';

export function RulesScreen() {
  return (
    <Screen title="規則">
      <article className="prose">
        <p>把敵方總部的防禦打到 0 就獲勝。總部一般有 {RULES.hqDefense} 點防禦。</p>
        <h2>回合和補給</h2>
        <p>回合開始時，補給上限 +1（最多 {RULES.kreditMax}）、補給補滿、抽 1 張牌。部署、移動、攻擊、打指令、啟動反制都要付補給，沒用完的不會留到下回合。先攻起手 {RULES.firstHand} 張，第一回合不抽牌；後攻起手 {RULES.secondHand} 張。</p>
        <p>手牌最多 {RULES.handMax} 張。牌庫空了還要抽牌時，總部依序損失 1、2、3 點，越來越多。</p>
        <h2>戰場</h2>
        <p>雙方各有一條支援線，放總部和最多 {RULES.supportUnitSlots} 個單位。中間的前線最多 {RULES.frontSlots} 個單位，同一時間只能由一方佔領；要先清掉前線的敵軍，才能推進上去。推進之後，單位不能自己退回支援線。</p>
        <h2>單位</h2>
        <p>每個單位每回合可以移動或攻擊，選一個；只有坦克兩個都可以，各付一次行動費。剛部署的單位，下個回合才能行動。</p>
        <ul>
          <li><b>步兵</b>　在支援線只能打前線的敵人；到了前線，才能打敵方支援線和總部。</li>
          <li><b>坦克</b>　攻擊範圍和步兵一樣，但同一回合可以移動又攻擊。</li>
          <li><b>火砲</b>　能打任何位置，不理會守備，攻擊時不受反擊。</li>
          <li><b>戰鬥機</b>　能打任何位置，會被守備擋住。它在的那條線會攔截轟炸機：敵方轟炸機要先打它，才能打同一條線的其他單位和總部。</li>
          <li><b>轟炸機</b>　能打任何位置，不理會守備，但會被戰鬥機攔截。攻擊時只有戰鬥機能反擊它；被打時不會反擊。</li>
        </ul>
        <h2>守備</h2>
        <p>守備單位保護左右緊鄰的單位和總部，讓步兵、坦克和戰鬥機不能攻擊它們。隔一個就保護不到。守備單位自己不受其他守備保護，所以兩個守備並排時，兩個都可以直接打。</p>
        <h2>指令和反制</h2>
        <p>指令打出後馬上生效。反制留在手上，付補給啟動，只在對手的下個回合有效：對手做了符合條件的行動，它就會自動翻開，每個行動最多翻開一張。沒觸發就會失效，補給不退，下個回合可以再啟動。自己的回合結束前可以收回，補給會退還。對手看不到你有沒有啟動。</p>
        <h2>關鍵字</h2>
        <dl>{allKeywords().map((k) => <div key={k.id}><dt>{k.name}</dt><dd>{k.text}</dd></div>)}</dl>
        <h2>地形</h2>
        <p>一般對戰都在平原，沒有地形效果。其他地形是這款遊戲自己加的，可以在自訂對戰裡選。</p>
        <dl>{TERRAINS.map((t) => <div key={t.id}><dt>{t.name}</dt><dd>{t.text}</dd></div>)}</dl>
        <h2>牌組</h2>
        <p>一副 {RULES.deckSize} 張：1 張總部加 {RULES.deckSize - 1} 張卡。一個主要國家，可以再選一個同陣營的盟國，盟國卡最多 {RULES.allyMax} 張。同名卡：普通 {RULES.copyLimit.common} 張、精良 {RULES.copyLimit.uncommon} 張、稀有 {RULES.copyLimit.rare} 張、傳奇 {RULES.copyLimit.legendary} 張。</p>
      </article>
    </Screen>
  );
}
