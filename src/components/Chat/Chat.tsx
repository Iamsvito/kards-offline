import { useEffect, useRef, useState } from 'react';
import { useBattle } from '../../app/battleStore';
import { useOnline } from '../../app/onlineStore';
import { CHAT_MAX, type ChatLine } from '../../net/chat';

const clock = (at: number): string => new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });

/** 打開聊天室的按鈕，有新訊息時顯示數字。corner 是沒有控制列的畫面，固定在右上角 */
export function ChatButton({ corner = false }: { corner?: boolean }) {
  const { unread, chatOpen, openChat } = useOnline();
  return <button type="button" className={`quiet chat-button${corner ? ' corner' : ''}`} aria-expanded={chatOpen} aria-label={unread ? `聊天，${unread} 則新訊息` : '聊天'} onClick={() => openChat(!chatOpen)}>聊天{unread > 0 && <b className="badge">{unread > 99 ? '99+' : unread}</b>}</button>;
}
/** 聊天視窗。放在各畫面外層，換牌、對戰、結算之間切換時不會關掉，打到一半的字也還在 */
export function Chat() {
  const meta = useBattle((x) => x.meta), { chat, chatOpen, muted, phase, openChat } = useOnline();
  if (meta?.mode !== 'online' || (phase !== 'playing' && phase !== 'ended')) return null;
  const foe = meta.names[meta.seats[0] === 'remote' ? 0 : 1];
  if (chatOpen) return <ChatPanel foe={foe} />;
  const last = chat.at(-1);
  return last && !last.mine && !muted ? <Peek key={last.id} foe={foe} line={last} open={() => openChat(true)} /> : null;
}
/** 視窗關著時，新訊息在角落出現幾秒 */
function Peek({ foe, line, open }: { foe: string; line: ChatLine; open(): void }) {
  const [show, setShow] = useState(() => useOnline.getState().unread > 0);
  useEffect(() => { const t = setTimeout(() => setShow(false), 5000); return () => clearTimeout(t); }, []);
  return show ? <button type="button" className="chat-peek" onClick={open}><b>{foe}</b>{line.text}</button> : null;
}
function ChatPanel({ foe }: { foe: string }) {
  const { chat, muted, peer, phase, sendChat, openChat, mute } = useOnline();
  const [text, setText] = useState(''), list = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const lines = muted ? chat.filter((l) => l.mine) : chat, over = phase === 'ended';
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [lines.length]);
  return (
    <section className="chat" role="dialog" aria-label="聊天室" onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) openChat(false); }}>
      <header><h2>{foe}</h2><button type="button" className="quiet" aria-pressed={muted} onClick={() => mute(!muted)}>{muted ? '恢復顯示' : '不看對方訊息'}</button><button type="button" className="quiet" onClick={() => openChat(false)}>關閉</button></header>
      <div className="chat-lines" ref={list} role="log" aria-label="聊天內容" tabIndex={0}>
        {lines.length === 0 && <p className="muted">{muted ? '對方的訊息不會顯示。' : '還沒有訊息。'}</p>}
        {lines.map((l) => <p key={`${l.mine}${l.id}`} className={l.mine ? 'mine' : 'foe'}><span>{l.text}</span><small>{clock(l.at)}{l.mine && !l.got && (over ? '・沒有送到' : peer ? '・傳送中' : '・等對方接回來')}</small></p>)}
      </div>
      {over ? <p className="muted">對方離開了，不能再傳訊息。</p> : (
        <form onSubmit={(e) => { e.preventDefault(); if (sendChat(text)) setText(''); }}>
          <input ref={input} aria-label="訊息" placeholder="輸入訊息" maxLength={CHAT_MAX} autoComplete="off" enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="primary" disabled={!text.trim()}>傳送</button>
        </form>
      )}
    </section>
  );
}
