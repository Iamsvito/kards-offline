import { Component, useEffect, type ReactNode } from 'react';
import { Backdrop } from '../components/Backdrop/Backdrop';
import { Battlefield } from '../components/Battlefield/Battlefield';
import { Chat } from '../components/Chat/Chat';
import { Collection } from '../components/Collection/Collection';
import { DeckEditor } from '../components/DeckBuilder/DeckEditor';
import { DeckList } from '../components/DeckBuilder/DeckList';
import { NationSelect } from '../components/DeckBuilder/NationSelect';
import { BattleSetup } from '../components/GameMenu/BattleSetup';
import { MainMenu } from '../components/GameMenu/MainMenu';
import { OnlineScreen } from '../components/GameMenu/OnlineScreen';
import { Replays, ReplayView } from '../components/GameMenu/Replays';
import { Results } from '../components/GameMenu/Results';
import { RulesScreen } from '../components/GameMenu/RulesScreen';
import { SettingsScreen } from '../components/GameMenu/SettingsScreen';
import { Workshop } from '../components/Workshop/Workshop';
import { useMediaRuntime } from './media';
import { useRoute } from './router';
import { useApp } from './store';

function Current() {
  const { route, param } = useRoute();
  switch (route) {
    case 'menu': return <MainMenu />;
    case 'setup': return <BattleSetup key={param} mode={param} />;
    case 'battle': return <Battlefield />;
    case 'results': return <Results />;
    case 'decks': return <DeckList />;
    case 'deck-new': return <NationSelect />;
    case 'deck-edit': return <DeckEditor key={param} id={param} />;
    case 'collection': return <Collection />;
    case 'replays': return <Replays />;
    case 'replay': return <ReplayView key={param} id={param} />;
    case 'settings': return <SettingsScreen />;
    case 'workshop': return <Workshop param={param} />;
    case 'online': return <OnlineScreen param={param} />;
    case 'rules': return <RulesScreen />;
  }
}
class Guard extends Component<{ children: ReactNode }, { error: string | null }> {
  override state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  override render() {
    if (this.state.error === null) return this.props.children;
    return <div className="results"><h1>畫面出錯了</h1><p>對局每一步都有存檔，重新開啟後可以從主選單繼續。</p><pre>{this.state.error}</pre><button type="button" className="primary" onClick={() => { location.hash = ''; location.reload(); }}>重新開啟</button></div>;
  }
}
export function App() {
  const { ready, toast, init } = useApp();
  const { route } = useRoute();
  useEffect(() => { void init(); }, [init]);
  useMediaRuntime(route);
  return (
    <Guard>
      {ready && <Backdrop route={route} />}
      {ready ? <Current /> : <p className="loading">載入中…</p>}
      {ready && (route === 'battle' || route === 'results') && <Chat />}
      {toast && <p key={toast.id} className="toast" role="alert">{toast.text}</p>}
    </Guard>
  );
}
