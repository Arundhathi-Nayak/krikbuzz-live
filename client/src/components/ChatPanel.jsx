import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { apiFetch } from '../api/client.js';

export default function ChatPanel({ matchId, user, messages, onNeedAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    if (!user) return onNeedAuth();
    const clean = text.trim();
    if (!clean) return;
    setSending(true);
    setErr('');
    try {
      await apiFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ text: clean }),
      });
      setText('');
    } catch (error) {
      setErr(error.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card" aria-label="Live fan chat">
      <div className="card-head">
        <h2><MessageSquare size={17} color="#00875a" /> Fan Chat</h2>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>AI moderated · 5/10s</span>
      </div>
      <div className="card-body">
        <div className="chat-list" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty">Start the banter — be the first to message!</div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`chat-msg ${user?.id === m.userId ? 'mine' : ''}`}>
                <span className="chat-author">{m.userName}</span>
                <span>{m.text}</span>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
        {err && <div className="notice error" role="alert">{err}</div>}
        <form className="chat-form" onSubmit={handleSend}>
          <label htmlFor="chat-input" className="skip-link">Chat message</label>
          <input
            id="chat-input"
            className="input"
            placeholder={user ? 'Cheer your team…' : 'Sign in to chat'}
            value={text}
            maxLength={400}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="btn btn-primary" type="submit" disabled={sending} aria-label="Send message">
            <Send size={15} />
          </button>
        </form>
      </div>
    </section>
  );
}