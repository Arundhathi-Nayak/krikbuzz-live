import { Zap } from 'lucide-react';

export default function Scoreboard({ match, snapshot, isAdmin, onSimulate, simulating }) {
  if (!match || !snapshot) return null;
  const cur = snapshot.current;
  const battingName = snapshot.innings === 1 ? match.teamA : match.teamB;

  return (
    <section className="hero" aria-label="Live scoreboard">
      <div className="hero-meta">
        <span>{match.title} · {match.venue}</span>
        <span>Edition #{match.edition} · Innings {snapshot.innings}/{2}</span>
      </div>

      <div className="hero-main">
        <div>
          <div className="score-team">{battingName}</div>
          <div className="score-line" aria-live="polite">
            <h1 className="score-big num tabular">{cur.runs}/{cur.wickets}</h1>
            <span className="score-overs num tabular">({cur.overs} ov)</span>
          </div>
        </div>

        <div className="score-stats">
          <div className="stat">
            <div className="stat-label">CRR</div>
            <div className="stat-val num tabular">{cur.runRate.toFixed(2)}</div>
          </div>
          {cur.target !== null && snapshot.innings === 2 && (
            <>
              <div className="stat">
                <div className="stat-label">Target</div>
                <div className="stat-val num tabular">{cur.target}</div>
              </div>
              <div className="stat">
                <div className="stat-label">Need</div>
                <div className="stat-val num tabular">{cur.runsNeeded} ({cur.ballsRemaining}b)</div>
              </div>
              <div className="stat">
                <div className="stat-label">RRR</div>
                <div className="stat-val num tabular">{(cur.requiredRunRate ?? 0).toFixed(2)}</div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="hero-strip">
        <div className="last-balls" aria-label="Recent deliveries">
          <span style={{ fontSize: 12, color: '#9db0a8', marginRight: 4 }}>Last 6:</span>
          {cur.recentBalls.length === 0 ? (
            <span style={{ fontSize: 12, color: '#9db0a8' }}>Waiting for first ball…</span>
          ) : (
            cur.recentBalls.map((b) => (
              <span key={b.seq} className={`ball-chip tabular ${b.isWicket ? 'w' : b.isBoundary ? 'b' : ''}`}>
                {b.label}
              </span>
            ))
          )}
        </div>
        <div style={{ fontSize: 12, color: '#b5c7bf' }} className="tabular">
          Extras: {cur.extras.total} · {match.totalOvers}-over match
        </div>
      </div>

      {match.resultText && <div className="result-banner">{match.resultText} — next edition starts shortly!</div>}

      {isAdmin && (
        <div className="admin-bar" aria-label="Admin simulator controls">
          <Zap size={14} color="#10b981" />
          <strong>Admin simulate:</strong>
          {[
            { label: 'Dot', payload: { runs: 0 } },
            { label: '4', payload: { runs: 4 } },
            { label: '6', payload: { runs: 6 } },
            { label: 'Wide', payload: { runs: 0, extraType: 'wide' } },
            { label: 'Wicket', payload: { runs: 0, isWicket: true, wicketType: 'bowled' }, danger: true },
          ].map((b) => (
            <button
              key={b.label}
              className={`btn btn-sm ${b.danger ? 'btn-danger' : 'btn-dark'}`}
              disabled={simulating}
              onClick={() => onSimulate(b.payload)}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}