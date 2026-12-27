import { useEffect } from 'react';
import { useBattle, viewerOf } from '../../app/battleStore';
import { useLibrary } from '../../app/libraryStore';
import { useOnline } from '../../app/onlineStore';
import { go } from '../../app/router';
import { ChatButton } from '../Chat/Chat';
import type { GameEvent } from '../../engine/EventBus';
import { hqOwner, type PlayerId } from '../../engine/GameState';

const REASON = { hq: '總部被摧毀', concede: '投降', turnLimit: '到達回合上限' } as const;
function stats(events: GameEvent[], p: PlayerId) {
  const mine = events.filter((e) => e.player === p);
  const n = (t: GameEvent['type']): number => mine.filter((e) => e.type === t).length;
  return [
    ['部署單位', n('DEPLOY')], ['打出指令', n('ORDER')], ['翻開反制', n('COUNTER_FIRED')], ['擊毀敵軍', events.filter((e) => e.type === 'DEATH' && e.player !== p).length],
    ['對總部傷害', events.filter((e) => e.type === 'DAMAGE' && e.target !== undefined && hqOwner(e.target) === (p === 0 ? 1 : 0)).reduce((a, e) => a + (e.amount ?? 0), 0)], ['佔領前線', n('FRONT_CAPTURED')],
  ] as const;
}
export function Results() {
  const { engine, meta, state } = useBattle(), net = useOnline();
  useEffect(() => { // 再打一場時已經切去對戰畫面，這時不要拉回主選單
    if ((!state || state.phase !== 'ended') && location.hash.startsWith('#/results')) go('menu'); }, [state]);
  if (!engine || !meta || !state || state.phase !== 'ended') return null;
  const viewer = viewerOf(meta, state), single = meta.mode !== 'decktest' && meta.seats[viewer] === 'human';
  const title = state.winner === 'draw' || state.winner === null ? '平手' : single ? (state.winner === viewer ? '勝利' : '戰敗') : `${meta.names[state.winner]}獲勝`;
  const a = stats(engine.events, 0), b = stats(engine.events, 1);
  const again = (): void => { const { config } = engine; useBattle.getState().start({ ...config, seed: Math.floor(Math.random() * 1e9) }, { ...meta, startedAt: Date.now() }, { db: engine.db, items: useLibrary.getState().borrowed }); };
  const id = `replay-${meta.startedAt}`;
  return (
    <div className="results">
      <h1 className={single ? (state.winner === viewer ? 'win' : 'lose') : ''}>{title}</h1>
      {meta.mode === 'online' && net.phase === 'ended' && <p className="muted">{net.problem}</p>}
      <p>{state.endReason ? REASON[state.endReason] : ''}，共 {state.turn} 回合</p>
      <table><thead><tr><th>{meta.names[0]}</th><td /><th>{meta.names[1]}</th></tr></thead>
        <tbody>{a.map(([label, n], i) => <tr key={label}><td>{n}</td><th scope="row">{label}</th><td>{b[i]?.[1]}</td></tr>)}</tbody></table>
      <div className="row center">{meta.mode !== 'online' ? <button type="button" className="primary" onClick={again}>再打一場</button> : net.phase === 'playing' && net.peer ? <button type="button" className="primary" disabled={net.mineAgain} onClick={() => net.again()}>{net.mineAgain ? '等對方答應…' : net.peerAgain ? '對方想再打一場，答應' : '再打一場'}</button> : null}{meta.mode === 'online' && <ChatButton />}<button type="button" onClick={() => go('replay', id)}>看重播</button><button type="button" className="quiet" onClick={() => { if (meta.mode === 'online') { useBattle.getState().leave(); net.leave(); } go('menu'); }}>回主選單</button></div>
    </div>
  );
}
