import { useEffect, useState } from 'react';
import { loadOnline, useOnline, type OnlineRecord } from '../../app/onlineStore';
import { useBattle } from '../../app/battleStore';
import { go } from '../../app/router';
import { allDecks, useApp } from '../../app/store';
import { validateDeck } from '../../deck/DeckValidator';
import { cleanRoomCode, isRoomCode } from '../../net/protocol';
import { DeckPicker } from './BattleSetup';
import { Screen } from './Screen';

export function OnlineScreen({ param }: { param: string }) {
  const { db, userDecks, settings, setSettings, say } = useApp(), net = useOnline();
  const decks = allDecks(userDecks).filter((d) => validateDeck(d, db).ok);
  const [deckId, setDeck] = useState(decks[0]?.id ?? ''), [code, setCode] = useState(cleanRoomCode(param)), [saved, setSaved] = useState<OnlineRecord | null>(null);
  useEffect(() => { let live = true; void loadOnline().then((r) => { if (live) setSaved(r); }).catch(() => undefined); return () => { live = false; }; }, []);
  const deck = decks.find((d) => d.id === deckId), busy = net.phase === 'opening' || net.phase === 'waiting' || net.phase === 'joining';
  const web = location.protocol.startsWith('http'), link = `${location.href.split('#')[0]}#/online/${net.room}`;
  const copy = (t: string, done: string): void => { const fail = (): void => say('沒辦法自動複製，請手動抄下來'); if (!navigator.clipboard) { fail(); return; } void navigator.clipboard.writeText(t).then(() => say(done), fail); };
  if (busy) return (
    <Screen title="連線對打" back="menu">
      <div className="room" role="status">
        {net.phase === 'waiting' ? <><p>把房號給朋友，他輸入後就會開始：</p><b className="room-code" aria-label={`房號 ${[...net.room].join(' ')}`}>{net.room}</b>
          <div className="row center"><button type="button" className="primary" onClick={() => copy(net.room, '房號複製好了')}>複製房號</button>{web && <button type="button" onClick={() => copy(link, '連結複製好了')}>複製邀請連結</button>}</div>
          <p className="muted">等人的時候不要關掉這個畫面。</p></> : <p>{net.phase === 'opening' ? '正在開房間…' : `正在連到房間 ${net.room}…`}</p>}
        <button type="button" className="quiet" onClick={() => net.pause()}>取消</button>
      </div>
    </Screen>
  );
  const join = (): void => { if (!isRoomCode(code)) { say('房號是 6 個英文字母和數字'); return; } if (deck) net.join(code, settings.playerName, deck); };
  return (
    <Screen title="連線對打">
      {net.problem && <p className="warn" role="alert">{net.problem}</p>}
      {saved && <div className="report"><p>有一場和「{saved.setup.names[saved.role === 'host' ? 1 : 0]}」的對戰還沒打完。</p><div className="row"><button type="button" className="primary" onClick={() => { if (net.phase === 'playing' && useBattle.getState().meta?.mode === 'online') go('battle'); else net.resume(saved); }}>回到那場</button><button type="button" className="quiet" onClick={() => { net.leave(); setSaved(null); }}>不打了</button></div></div>}
      <label className="field-row">你的名字<input maxLength={12} placeholder="玩家" value={settings.playerName} onChange={(e) => setSettings({ playerName: e.target.value })} /></label>
      <div className="two-ways">
        <section className="theme-block"><h2>開房間</h2><p className="muted">你會拿到一個房號，傳給朋友。</p><button type="button" className="primary" disabled={!deck} onClick={() => { if (deck) net.host(settings.playerName, deck); }}>開一間房</button></section>
        <section className="theme-block"><h2>加入朋友的房間</h2><form className="row" onSubmit={(e) => { e.preventDefault(); join(); }}><input className="code-input" aria-label="房號" placeholder="房號" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(cleanRoomCode(e.target.value))} /><button type="submit" className="primary" disabled={!deck}>加入</button></form></section>
      </div>
      <DeckPicker label="你的牌組" value={deckId} onChange={setDeck} decks={decks} />
      <p className="muted">兩邊都要有網路。牌組裡自己做的卡，會連圖片、聲音和特效一起傳給對方，只在這場使用。連線時兩台裝置會直接互傳資料，對方有辦法看到你的網路位址，所以請只和認識的人玩。</p>
      <details><summary>進階：用自己的配對伺服器</summary><label className="field-row">網址<input className="wide-input" placeholder="留空就用免費的 PeerJS" value={settings.netServer} onChange={(e) => setSettings({ netServer: e.target.value.trim() })} /></label></details>
    </Screen>
  );
}
