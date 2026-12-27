import { useApp } from '../../app/store';
import type { Settings } from '../../storage/settings';
import { Slider } from '../Workshop/fields';
import { CardDatabasePanel } from './CardDatabasePanel';
import { NowPlaying } from './NowPlaying';
import { Choice, Screen } from './Screen';

const TOGGLES: Array<{ key: 'sound' | 'music' | 'confirmEnd' | 'reduceMotion' | 'showHistory'; name: string; text: string }> = [
  { key: 'sound', name: '音效', text: '攻擊、出牌和回合開始的聲音。' },
  { key: 'music', name: '背景音樂', text: '曲子和背景圖片可以在卡牌工坊的「套用到遊戲」換掉。' },
  { key: 'confirmEnd', name: '結束回合前提醒', text: '還有能做的行動時，要按兩次才會結束回合。' },
  { key: 'reduceMotion', name: '減少動畫', text: '不顯示攻擊線、粒子特效和畫面震動。' },
  { key: 'showHistory', name: '顯示戰報', text: '寬螢幕時，在戰場右邊顯示戰報和卡牌說明。' },
];
export function SettingsScreen() {
  const { settings, setSettings } = useApp();
  return (
    <Screen title="設定">
      {TOGGLES.map((t) => <label key={t.key} className="toggle"><input type="checkbox" checked={settings[t.key]} onChange={(e) => setSettings({ [t.key]: e.target.checked })} /><span><b>{t.name}</b><small>{t.text}</small></span></label>)}
      <NowPlaying slot="menu" />
      {([['musicVolume', '音樂音量'], ['soundVolume', '音效音量']] as const).map(([k, name]) => <Slider key={k} label={name} value={settings[k]} min={0} max={100} step={5} onChange={(v) => setSettings({ [k]: v })} />)}
      <Choice<Settings['aiSpeed']> label="電腦出手速度" value={settings.aiSpeed} onChange={(aiSpeed) => setSettings({ aiSpeed })} options={[{ id: 'slow', name: '慢' }, { id: 'normal', name: '普通' }, { id: 'fast', name: '快' }]} />
      <CardDatabasePanel />
    </Screen>
  );
}
