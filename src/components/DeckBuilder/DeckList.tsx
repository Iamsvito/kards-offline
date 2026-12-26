import { useState } from 'react';
import { go } from '../../app/router';
import { allDecks, isPreset, useApp } from '../../app/store';
import { duplicateDeck, exportDeck, importDeck } from '../../deck/DeckBuilder';
import { DECK_CARDS, validateDeck, type Deck } from '../../deck/DeckValidator';
import { nations } from '../../nations/NationRegistry';
import { nationStyle } from '../Card/CardView';
import { Screen } from '../GameMenu/Screen';

export function DeckList() {
  const { db, userDecks, saveDeck, deleteDeck, say } = useApp();
  const [code, setCode] = useState<string | null>(null), [asking, setAsking] = useState('');
  const copy = async (d: Deck): Promise<void> => { const c = exportDeck(d); try { await navigator.clipboard.writeText(c); say('牌組代碼已經複製'); } catch { setCode(c); say('不能自動複製，請從輸入框手動複製'); } };
  const edit = (d: Deck): void => { if (!isPreset(d.id)) { go('deck-edit', d.id); return; } const c = duplicateDeck(d); void saveDeck(c).then(() => go('deck-edit', c.id)); };
  const load = (): void => { const d = importDeck(code ?? ''); if (!d) { say('看不懂這串代碼，要以 PG1. 開頭'); return; } void saveDeck(d); setCode(null); say(`已匯入「${d.name}」`); };
  return (
    <Screen title="牌組" actions={<><button type="button" onClick={() => setCode(code === null ? '' : null)}>輸入代碼</button><button type="button" className="primary" onClick={() => go('deck-new')}>新牌組</button></>}>
      {code !== null && <div className="code"><textarea aria-label="牌組代碼" rows={3} placeholder="貼上 PG1. 開頭的代碼" value={code} onChange={(e) => setCode(e.target.value)} /><button type="button" className="primary" onClick={load}>匯入</button></div>}
      <ul className="list">{allDecks(userDecks).map((d) => {
        const r = validateDeck(d, db);
        return (
          <li key={d.id} className="nation-edge" style={nationStyle(d.main)}>
            <div><b>{d.name}</b>{isPreset(d.id) && <span className="tag">現成</span>}<br /><span className="muted">{nations.get(d.main).name}{d.ally ? `＋${nations.get(d.ally).name}` : ''}・{r.total}/{DECK_CARDS} 張{r.ok ? (d.description ? `・${d.description}` : '') : `・${r.errors[0]}`}</span></div>
            <div className="row">
              <button type="button" onClick={() => edit(d)}>{isPreset(d.id) ? '複製來改' : '編輯'}</button>
              <button type="button" className="quiet" onClick={() => void copy(d)}>複製代碼</button>
              {!isPreset(d.id) && <button type="button" className="quiet" onClick={() => void saveDeck(duplicateDeck(d))}>再做一副</button>}
              {!isPreset(d.id) && <button type="button" className={asking === d.id ? 'danger' : 'quiet'} onClick={() => { if (asking === d.id) void deleteDeck(d.id); else setAsking(d.id); }}>{asking === d.id ? '確定刪除' : '刪除'}</button>}
            </div>
          </li>);
      })}</ul>
    </Screen>
  );
}
