import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { apiFetch } from '../api/client.js';

const BUCKETS = [
  { value: '0-5', label: '0–5 runs', sub: 'Tight over' },
  { value: '6-10', label: '6–10 runs', sub: 'Steady over' },
  { value: '11+', label: '11+ runs', sub: 'Big over' },
];

export default function PredictionsPanel({ matchId, nextOver, user, myPredictions, leaderboard, onPredicted, onNeedAuth }) {
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState(null);

  const existing = nextOver
    ? myPredictions.find((p) => p.innings === nextOver.innings && p.over === nextOver.over)
    : null;

  async function submitBucket(bucket) {
    if (!user) return onNeedAuth();
    if (!nextOver) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const d = await apiFetch(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        body: JSON.stringify({ innings: nextOver.innings, over: nextOver.over, bucket }),
      });
      onPredicted(d.prediction);
      setMsg({ type: 'ok', text: `Locked in ${bucket} for Innings ${nextOver.innings}, Over ${nextOver.over}!` });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-label="Over predictions and leaderboard">
      <div className="card-head">
        <h2><Trophy size={17} color="#c46a00" /> Predict the Over</h2>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>10 exact · 3 adjacent</span>
      </div>
      <div className="card-body">
        {nextOver ? (
          <>
            <p style={{ margin: '0 0 6px', fontSize: 13 }}>
              Predict runs in <strong>Innings {nextOver.innings}, Over {nextOver.over}</strong>
              {existing ? ` (picked ${existing.bucket})` : ' before the first ball is bowled:'}
            </p>
            <div className="bucket-grid">
              {BUCKETS.map((b) => (
                <button
                  key={b.value}
                  className={`bucket-btn ${existing?.bucket === b.value ? 'selected' : ''}`}
                  disabled={submitting || Boolean(existing)}
                  onClick={() => submitBucket(b.value)}
                >
                  {b.label}
                  <span className="bucket-sub">{b.sub}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="empty">All overs predicted for this edition. Next match resets soon!</div>
        )}

        {msg && <div className={`notice ${msg.type}`} role="status">{msg.text}</div>}

        <h3 style={{ fontSize: 15, margin: '14px 0 6px' }}>Live Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p style={{ fontSize: 12, color: 'var(--muted)', margin: 0 }}>No scores yet — predict an over to climb the board.</p>
        ) : (
          <table className="leader-table">
            <thead>
              <tr><th>#</th><th>Fan</th><th style={{ textAlign: 'right' }}>Exact</th><th style={{ textAlign: 'right' }}>Pts</th></tr>
            </thead>
            <tbody>
              {leaderboard.slice(0, 8).map((r) => (
                <tr key={r.userId}>
                  <td className="tabular">{r.rank}</td>
                  <td>{r.name}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{r.exactHits}</td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 700 }}>{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}