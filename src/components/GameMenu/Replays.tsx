import { useEffect, useMemo, useState } from 'react';
import { go } from '../../app/router';
import { coreDb, getSaves, useApp } from '../../app/store';
import { GameEngine } from '../../engine/GameEngine';
import type { GameEvent } from '../../engine/EventBus';
import type { GameState } from '../../engine/GameState';
import { getTerrain } from '../../engine/rules';
import { dataHash, MODE_NAMES, type MatchRecord } from '../../storage/SaveManager';
import { Board } from '../Battlefield/Board';
import { Screen } from './Screen';

export function Replays() {
  const [list, setList] = useState<MatchRecord[] | null>(null);
  const load = (): void => { void getSaves().listReplays().then(setList); };
  useEffect(load, []);
  const result = (r: MatchRecord): string => {
    const w = r.result?.winner;
    if (w === 'draw' || w === null || w === undefined) return '平手';
    const human = r.meta.mode !== 'decktest' && r.meta.mode !== 'online' && r.meta.seats[0] === 'human';
    return human ? (w === 0 ? '勝利' : '戰敗') : `${r.meta.names[w]}獲勝`;
  };
  return (
    <Screen title="對戰紀錄">
      {list?.length === 0 && <p className="empty">打完一場之後，紀錄會出現在這裡，可以一步一步重看。</p>}
      <ul className="list">{list?.map((r) => (
        <li key={r.id}>
          <div><b>{result(r)}</b>　{r.meta.names[0]} 對 {r.meta.names[1]}<br /><span className="muted">{new Date(r.meta.startedAt).toLocaleString('zh-TW')}・{MODE_NAMES[r.meta.mode]}・{getTerrain(r.config.terrain).name}・{r.result?.turns} 回合</span></div>
          <div className="row"><button type="button" onClick={() => go('replay', r.id)}>重播</button><button type="button" className="quiet" onClick={() => { void getSaves().store.remove('replays', r.id).then(load); }}>刪除</button></div>
        </li>))}</ul>
    </Screen>
  );
}

interface Film { frames: Array<{ state: GameState; events: GameEvent[] }>; db: GameEngine['db']; record: MatchRecord; broken: boolean }
function buildFilm(record: MatchRecord): Film {
  const db = coreDb.with(record.customCards), g = new GameEngine(record.config, db);
  const frames: Film['frames'] = [];
  let broken = false;
  for (const a of record.actions) {
    const r = g.dispatch(a);
    if (!r.ok) { broken = true; break; }
    if (g.state.phase !== 'mulligan') frames.push({ state: g.state, events: r.events });
  }
  return { frames, db, record, broken };
}
export function ReplayView({ id }: { id: string }) {
  const { say, settings } = useApp();
  const [record, setRecord] = useState<MatchRecord | null>(null);
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false);
  useEffect(() => { void getSaves().listReplays().then((l) => { const r = l.find((x) => x.id === id); if (r) { setRecord(r); if (r.dataHash !== dataHash(coreDb)) say('遊戲資料更新過，這場重播可能和當時不同'); } else { say('找不到這場紀錄'); go('replays'); } }); }, [id, say]);
  const film = useMemo(() => (record ? buildFilm(record) : null), [record]);
  const last = (film?.frames.length ?? 1) - 1;
  useEffect(() => { if (!playing) return; if (at >= last) { setPlaying(false); return; } const t = setTimeout(() => setAt(at + 1), 900); return () => clearTimeout(t); }, [playing, at, last]);
  const events = useMemo(() => film?.frames.slice(0, at + 1).flatMap((f) => f.events) ?? [], [film, at]);
  const frame = film?.frames[at];
  if (!film) return <p className="loading">讀取中…</p>;
  if (!frame) return <Screen title="重播" back="replays"><p className="empty">這場紀錄在目前的遊戲版本無法重播。</p></Screen>;
  return (
    <>
      <Board state={frame.state} db={film.db} viewer={0} names={film.record.meta.names} events={events} batch={{ id: at, events: frame.events }} interactive={false} reveal confirmEnd={false}
        quiet={settings.reduceMotion} showHistory act={() => false} say={say} menu={<button type="button" className="quiet" onClick={() => go('replays')}>離開</button>} />
      <div className="film" role="group" aria-label="重播控制">
        <button type="button" disabled={at === 0} onClick={() => { setPlaying(false); setAt(at - 1); }}>上一步</button>
        <button type="button" className="primary" onClick={() => { if (at >= last) setAt(0); setPlaying(!playing); }}>{playing ? '暫停' : '播放'}</button>
        <button type="button" disabled={at >= last} onClick={() => { setPlaying(false); setAt(at + 1); }}>下一步</button>
        <input type="range" min={0} max={last} value={at} aria-label="播放位置" onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} />
        <span>{at + 1}/{last + 1}{film.broken ? '（後面的紀錄無法重現）' : ''}</span>
      </div>
    </>
  );
}
