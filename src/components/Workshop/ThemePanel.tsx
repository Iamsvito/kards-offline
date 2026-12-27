import { useRef, useState } from 'react';
import { readPicture } from '../../app/image';
import { useLibrary } from '../../app/libraryStore';
import { useApp } from '../../app/store';
import { DEFAULT_MUSIC } from '../../media/builtin';
import { emptyTheme, type BoardLook, type Cue, type FxSlot, type MusicSlot, type ScreenSlot, type Theme } from '../../media/types';
import { DrawPad } from './DrawPad';
import { Color, errorText } from './fields';
import { MediaPicker } from './pickers';
import { PlaylistPicker } from './PlaylistPicker';

const MUSIC: ReadonlyArray<readonly [MusicSlot, string]> = [['menu', '主選單'], ['battle', '對戰中'], ['results', '結算畫面']];
const PICTURES: ReadonlyArray<readonly [ScreenSlot, string]> = [['all', '所有畫面'], ['menu', '主選單的背景'], ['decks', '牌組和圖鑑的背景'], ['setup', '對戰準備的背景'], ['battle', '對戰時的桌面'], ['results', '結算畫面的背景']];
const SOUNDS: ReadonlyArray<readonly [Cue, string]> = [['card', '出牌'], ['move', '移動'], ['hit', '打中'], ['boom', '單位被擊毀'], ['heal', '修復'], ['counter', '反制翻開'], ['turn', '換回合'], ['win', '贏了'], ['lose', '輸了']];
const EFFECTS: ReadonlyArray<readonly [FxSlot, string]> = [['enter', '單位出場'], ['attack', '攻擊'], ['death', '單位被擊毀'], ['heal', '修復']];
const BOARD: BoardLook = { table: '#18231f', map: '#ccd6c3', line: '#93a78b', image: null };

/** 整個遊戲用哪些音樂、音效、特效、樣式和戰場底圖。改了馬上生效。 */
export function ThemePanel() {
  const { theme, setTheme } = useLibrary(), say = useApp((s) => s.say);
  const [asking, setAsking] = useState(false), [draw, setDraw] = useState(false);
  const put = (t: Theme): void => { void setTheme(t).catch((e: unknown) => say(errorText(e))); };
  // 用當下的主題來改：上傳要等一下，這段時間可能又改了別的
  const now = (): Theme => useLibrary.getState().theme;
  const slot = <K extends 'music' | 'sounds' | 'fx' | 'screens'>(k: K, id: keyof Theme[K] & string, ref: Theme[K][keyof Theme[K]] | undefined): void => { const theme = now(), m = { ...theme[k] } as Record<string, unknown>; if (ref) m[id] = ref; else delete m[id]; put({ ...theme, [k]: m }); };
  const board = theme.board ?? BOARD, setBoard = (v: Partial<BoardLook>): void => { const t = now(); put({ ...t, board: { ...(t.board ?? BOARD), ...v } }); };
  const file = useRef<HTMLInputElement>(null);
  const upload = async (f: File): Promise<void> => { try { const { src } = await readPicture(f); setDraw(false); setBoard({ image: src }); } catch (e) { say(errorText(e)); } };
  return (
    <div className="lab">
      <p className="muted">這裡決定整個遊戲的預設。單張卡有自己的聲音、特效或樣式時，會用卡牌自己的。</p>
      <section className="theme-block"><h2>背景音樂</h2><div className="picker-grid">{MUSIC.map(([id, name]) => <PlaylistPicker key={id} label={name} value={theme.music[id]} fallback={DEFAULT_MUSIC[id]} onChange={(r) => slot('music', id, r)} />)}</div><p className="muted">可以一次選很多個檔案。一首會重複播放，多首會輪流播。上傳的歌只存在這個瀏覽器，不會傳給連線的對手。</p></section>
      <section className="theme-block"><h2>背景圖片</h2><div className="picker-grid">{PICTURES.map(([id, name]) => <MediaPicker key={id} type="image" label={name} value={theme.screens[id]} fallback={id === 'all' ? '原本的樣子' : '和「所有畫面」一樣'} onChange={(r) => slot('screens', id, r)} />)}</div><p className="muted">「所有畫面」會用在沒有另外指定的地方。圖片會自動縮小，動圖只留第一格。</p></section>
      <section className="theme-block"><h2>音效</h2><div className="picker-grid">{SOUNDS.map(([id, name]) => <MediaPicker key={id} type="sound" label={name} value={theme.sounds[id]} onChange={(r) => slot('sounds', id, r)} />)}</div></section>
      <section className="theme-block"><h2>特效</h2><div className="picker-grid">{EFFECTS.map(([id, name]) => <MediaPicker key={id} type="fx" label={name} value={theme.fx[id]} onChange={(r) => slot('fx', id, r)} />)}</div></section>
      <section className="theme-block"><h2>卡面樣式</h2><MediaPicker type="style" label="沒有指定樣式的卡" value={theme.style ?? undefined} allowNone={false} onChange={(r) => put({ ...theme, style: r ?? null })} /></section>
      <section className="theme-block"><h2>戰場</h2>
        <div className="row"><Color label="地圖" value={board.map} onChange={(map) => setBoard({ map })} /><Color label="地圖上的線" value={board.line} onChange={(line) => setBoard({ line })} /><Color label="桌面" value={board.table} onChange={(table) => setBoard({ table })} />
          <button type="button" onClick={() => file.current?.click()}>上傳戰場圖片</button>
          <input ref={file} type="file" hidden accept="image/*" aria-label="選戰場圖片" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
          <button type="button" onClick={() => setDraw(!draw)}>{draw ? '收起畫板' : board.image ? '改戰場的圖' : '畫一張戰場'}</button>
          {board.image && <button type="button" className="quiet" onClick={() => { setDraw(false); setBoard({ image: null }); }}>拿掉圖片</button>}
          {theme.board && <button type="button" className="quiet" onClick={() => { put({ ...theme, board: null }); setDraw(false); }}>戰場改回原樣</button>}</div>
        {board.image && !draw && <img className="thumb wide" src={board.image} alt="目前的戰場圖片" />}
        <p className="muted">設了之後，每種地形都用這個樣子。桌面太亮時會自動壓暗，字才看得清楚。</p>
        {draw && <DrawPad label="畫戰場的底圖" width={900} height={480} initial={board.image ?? undefined} onChange={(image) => setBoard({ image: image || null })} />}
      </section>
      <button type="button" className={asking ? 'danger' : 'quiet'} onClick={() => { if (!asking) { setAsking(true); return; } setAsking(false); setDraw(false); put(emptyTheme()); }}>{asking ? '確定，全部改回預設' : '全部改回預設'}</button>
    </div>
  );
}
