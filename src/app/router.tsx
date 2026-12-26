import { useSyncExternalStore } from 'react';

export type Route = 'menu' | 'setup' | 'battle' | 'results' | 'decks' | 'deck-new' | 'deck-edit' | 'collection' | 'replays' | 'replay' | 'settings' | 'rules' | 'workshop' | 'online';
const ROUTES: readonly string[] = ['menu', 'setup', 'battle', 'results', 'decks', 'deck-new', 'deck-edit', 'collection', 'replays', 'replay', 'settings', 'rules', 'workshop', 'online'];

/** 用網址的 # 切換畫面：不需要伺服器設定，直接開檔案也能用 */
const parse = (): { route: Route; param: string } => {
  const [r = '', param = ''] = location.hash.replace(/^#\/?/, '').split('/');
  return { route: ROUTES.includes(r) ? (r as Route) : 'menu', param: decodeURIComponent(param) };
};
export const go = (route: Route, param = ''): void => { location.hash = `/${route}${param ? `/${encodeURIComponent(param)}` : ''}`; };
const subscribe = (fn: () => void): (() => void) => { addEventListener('hashchange', fn); return () => removeEventListener('hashchange', fn); };
export function useRoute(): { route: Route; param: string } { useSyncExternalStore(subscribe, () => location.hash); return parse(); }
