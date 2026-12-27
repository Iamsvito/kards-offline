import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/base.css';
import './styles/card.css';
import './styles/battle.css';
import './styles/chat.css';
import './styles/workshop.css';
import './styles/screens.css';

createRoot(document.getElementById('root') as HTMLElement).render(<App />);
if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && 'serviceWorker' in navigator && location.protocol !== 'file:')
  void navigator.serviceWorker.register('./sw.js').catch(() => undefined);
