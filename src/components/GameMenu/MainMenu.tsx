import { useEffect, useState } from 'react';
import { useBattle } from '../../app/battleStore';
import { go } from '../../app/router';
import { useCardDb } from '../../app/cardDbStore';
import { getSaves, useApp } from '../../app/store';
import { MODE_NAMES, type MatchRecord, type Restored } from '../../storage/SaveManager';

export function MainMenu() {
  const { persistent, say } = useApp(), update = useCardDb((s) => s.available);
  const [saved, setSaved] = useState<{ record: MatchRecord; restored: Restored } | null>(null);
  useEffect(() => { let live = true; void getSaves().loadCurrent().then((r) => { if (live) setSaved(r); }).catch(() => undefined); return () => { live = false; }; }, []);
  const resume = (): void => {
    if (!saved) return;
    if (saved.restored.dropped) say(`存檔後面有 ${saved.restored.dropped} 步讀不出來，已回到最後可用的局面`);
    else if (saved.restored.changed) say('遊戲資料更新過，這場對局可能和之前不完全相同');
    useBattle.getState().resume(saved.restored, saved.record.meta);
  };
  return (
    <div className="menu">
      <svg className="menu-map" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <g className="art-lines">{[60, 110, 165, 225, 290, 360, 440, 530].map((r, i) => <path key={r} d={`M${560 - r} ${250 + i * 6}C${560 - r} ${250 - r * 0.8} ${560 + r * 0.7} ${250 - r * 0.95} ${560 + r} ${250 + i * 10}S${560 - r * 0.8} ${250 + r * 0.9} ${560 - r} ${250 + i * 6}Z`} />)}</g>
        <path className="front-mine" d="M400 620C430 500 380 430 450 350S520 190 480 90 540 10 540-20" />
        <path className="front-foe" d="M420 620C452 505 402 432 470 354S540 192 500 92 560 10 560-20" />
        <g className="arrow-mine"><path d="M250 420C360 400 440 330 560 300" /><path d="m538 280 34 17-24 29" /></g>
        <g className="arrow-foe"><path d="M740 130C660 140 600 170 545 205" /><path d="m556 180-21 32 37 0" /></g>
      </svg>
      <div className="menu-body">
        <h1>紙上談兵<small>離線戰線</small></h1>
        <nav>
          {saved && <button type="button" className="primary" onClick={resume}>繼續上一場<small>{MODE_NAMES[saved.record.meta.mode]}，第 {saved.restored.engine.state.turn} 回合</small></button>}
          <button type="button" className={saved ? '' : 'primary'} onClick={() => go('setup', 'training')}>訓練<small>選一副牌組，和電腦打</small></button>
          <button type="button" onClick={() => go('online')}>連線對打<small>開房間，用房號找朋友一起打</small></button>
          <button type="button" onClick={() => go('setup', 'custom')}>自訂對戰<small>雙方牌組、地形、先後攻都自己定</small></button>
          <button type="button" onClick={() => go('setup', 'decktest')}>牌組測試<small>一個人操作兩邊，牌都攤開</small></button>
          <button type="button" onClick={() => go('workshop', 'cards')}>卡牌工坊<small>自己畫卡，換音樂、背景圖片和特效</small></button>
          <button type="button" onClick={() => go('decks')}>牌組</button>
          <button type="button" onClick={() => go('collection')}>卡牌圖鑑與匯入</button>
          <button type="button" onClick={() => go('replays')}>對戰紀錄</button>
          <div className="row"><button type="button" className="quiet" onClick={() => go('rules')}>規則</button><button type="button" className="quiet" onClick={() => go('settings')}>設定</button></div>
          {update !== null && <button type="button" className="quiet" onClick={() => go('settings')}>有新的卡牌資料<small>到設定的「卡牌資料庫」同步</small></button>}
        </nav>
        {!persistent && <p className="warn">這個瀏覽器視窗不能存檔，關掉後牌組和對局會消失。</p>}
      </div>
    </div>
  );
}
