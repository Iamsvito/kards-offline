import { useEffect, useState } from 'react';
import { useBattle, viewerOf } from '../../app/battleStore';
import { useOnline } from '../../app/onlineStore';
import { go } from '../../app/router';
import { useApp } from '../../app/store';
import type { GameState, PlayerId } from '../../engine/GameState';
import { CardView } from '../Card/CardView';
import { ChatButton } from '../Chat/Chat';
import { NowPlaying } from '../GameMenu/NowPlaying';
import { Board } from './Board';
import type { CardDatabase } from '../../cards/CardDatabase';

/** 對戰畫面：把對局狀態接到戰場，處理換牌、選單和結束 */
export function Battlefield() {
  const { engine, meta, state, last, act } = useBattle();
  const { settings, say } = useApp(), net = useOnline();
  const [menu, setMenu] = useState(false);
  const ended = state?.phase === 'ended';
  useEffect(() => { if (!engine) go('menu'); }, [engine]);
  useEffect(() => { if (!ended) return; const t = setTimeout(() => go('results'), 1800); return () => clearTimeout(t); }, [ended]);
  if (!engine || !meta || !state) return null;
  const online = meta.mode === 'online';
  const bar = online && state.phase !== 'ended' && (net.phase === 'ended' ? <p className="net-bar" role="alert">{net.problem ?? '連線結束了'} <button type="button" onClick={() => { useBattle.getState().leave(); net.leave(); go('menu'); }}>回主選單</button></p> : !net.peer ? <p className="net-bar" role="status">對方斷線了，正在等他接回來…</p> : null);
  const viewer = viewerOf(meta, state), human = meta.seats[viewer] === 'human';
  if (state.phase === 'mulligan') {
    if (human && !state.players[viewer].mulliganed) return <>{bar}<Mulligan key={viewer} state={state} db={engine.db} viewer={viewer} name={meta.names[viewer]} act={(uids) => act({ type: 'MULLIGAN', player: viewer, uids })} />{online && <ChatButton corner />}</>;
    return <>{bar}<p className="loading">對手正在換牌…</p>{online && <ChatButton corner />}</>;
  }
  return (
    <>
      {bar}
      <Board state={state} db={engine.db} viewer={viewer} names={meta.names} events={engine.events} batch={last} interactive={human} reveal={meta.mode === 'decktest'}
        confirmEnd={settings.confirmEnd} quiet={settings.reduceMotion} showHistory={settings.showHistory} act={act} say={say}
        menu={<>{online && <ChatButton />}<button type="button" className="quiet" onClick={() => setMenu(true)}>選單</button></>} />
      {ended && <div className="banner" role="status">{state.winner === 'draw' ? '平手' : human ? (state.winner === viewer ? '勝利' : '戰敗') : `${meta.names[state.winner ?? 0]}獲勝`}</div>}
      {menu && (
        <div className="modal" onClick={() => setMenu(false)}>
          <div className="panel" role="dialog" aria-label="對戰選單" onClick={(e) => e.stopPropagation()}>
            <h2>暫停</h2>
            <button type="button" className="primary" onClick={() => setMenu(false)}>繼續</button>
            <button type="button" onClick={() => { useBattle.getState().leave(); if (online) net.pause(); go('menu'); }}>{online ? '先離開，等等再回來' : '存檔並離開'}</button>
            <NowPlaying slot="battle" />
            {human && <button type="button" className="danger" onClick={() => { setMenu(false); act({ type: 'CONCEDE', player: viewer }); }}>投降</button>}
          </div>
        </div>
      )}
    </>
  );
}
function Mulligan({ state, db, viewer, name, act }: { state: GameState; db: CardDatabase; viewer: PlayerId; name: string; act(uids: string[]): void }) {
  const [out, setOut] = useState<string[]>([]);
  const hand = state.players[viewer].hand;
  const lastPick = hand.find((c) => c.uid === out.at(-1));
  return (
    <div className="mulligan">
      <h1>{name}　換牌</h1>
      <p>{state.first === viewer ? '你先攻。' : '你後攻，多一張起手牌。'}點選想換掉的牌，換完就開始。</p>
      <div className="mull-cards">
        {hand.map((c) => (
          <button type="button" key={c.uid} aria-pressed={out.includes(c.uid)} className={`hand-card${out.includes(c.uid) ? ' out' : ''}`} onClick={() => setOut(out.includes(c.uid) ? out.filter((x) => x !== c.uid) : [...out, c.uid])}>
            <CardView card={db.get(c.cardId)} db={db} size="md" />
          </button>
        ))}
      </div>
      <button type="button" className="primary" onClick={() => act(out)}>{out.length ? `換掉 ${out.length} 張，開始` : '不換牌，開始'}</button>
      {lastPick && <span className="sr">{db.get(lastPick.cardId).name}會換掉</span>}
    </div>
  );
}
