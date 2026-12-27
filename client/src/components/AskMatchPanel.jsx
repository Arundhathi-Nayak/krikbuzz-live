import { useState } from 'react';
import { Mic, MicOff, Sparkles } from 'lucide-react';
import { apiFetch } from '../api/client.js';

const SUGGESTIONS = ['Who is the top scorer?', 'Top wicket taker?', 'What is the run rate?', 'How many extras?'];

export default function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState('');

  const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

  async function ask(qText) {
    const clean = String(qText || question).trim();
    if (!clean) return;
    setQuestion(clean);
    setLoading(true);
    setErr('');
    try {
      const data = await apiFetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: clean }),
      });
      setAnswer(data);
    } catch (error) {
      setErr(error.message);
    } finally {
      setLoading(false);
    }
  }

  function startVoice() {
    if (!SpeechRec) return;
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) ask(transcript);
    };
    rec.start();
  }

  return (
    <section className="card" aria-label="Ask the match AI">
      <div className="card-head">
        <h2><Sparkles size={17} color="#00875a" /> Ask the Match</h2>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>Grounded in DB stats</span>
      </div>
      <div className="card-body">
        <div className="chips">
          {SUGGESTIONS.map((s) => (
            <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>
          ))}
        </div>
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <label htmlFor="ask-input" className="skip-link">Ask a question about the match</label>
          <input
            id="ask-input"
            className="input"
            placeholder="Ask about scores, batters, bowlers…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          {SpeechRec && (
            <button
              type="button"
              className={`btn ${listening ? 'btn-danger' : ''}`}
              onClick={startVoice}
              aria-label="Voice input"
              title="Voice Ask the Match"
            >
              {listening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
          )}
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? '…' : 'Ask'}
          </button>
        </form>
        {err && <div className="notice error" role="alert">{err}</div>}
        {answer && (
          <div className={`answer-box ${answer.refused ? 'refused' : ''}`} aria-live="polite">
            <span className="answer-tag">
              {answer.refused ? 'Refused (out of scope)' : 'Verified match answer'}
            </span>
            <div>{answer.answer}</div>
          </div>
        )}
      </div>
    </section>
  );
}