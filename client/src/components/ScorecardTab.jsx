import { ClipboardList } from 'lucide-react';

function InningsTable({ title, inn }) {
  if (!inn || inn.legalBalls + inn.extras.total === 0) return null;
  return (
    <div style={{ marginBottom: 18 }}>
      <h3 style={{ fontSize: 17, marginBottom: 6 }}>
        {title} — <span className="tabular">{inn.runs}/{inn.wickets} ({inn.overs} ov, RR {inn.runRate})</span>
      </h3>
      <table className="data-table">
        <thead>
          <tr><th>Batter</th><th className="r">R</th><th className="r">B</th><th className="r">4s</th><th className="r">6s</th><th className="r">SR</th></tr>
        </thead>
        <tbody>
          {inn.batters.map((b) => (
            <tr key={b.name}>
              <td><strong>{b.name}</strong><div style={{ fontSize: 11, color: 'var(--muted)' }}>{b.dismissal}</div></td>
              <td className="r tabular">{b.runs}</td>
              <td className="r tabular">{b.balls}</td>
              <td className="r tabular">{b.fours}</td>
              <td className="r tabular">{b.sixes}</td>
              <td className="r tabular">{b.strikeRate}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="data-table" style={{ marginTop: 10 }}>
        <thead>
          <tr><th>Bowler</th><th className="r">O</th><th className="r">R</th><th className="r">W</th><th className="r">Econ</th></tr>
        </thead>
        <tbody>
          {inn.bowlers.map((bw) => (
            <tr key={bw.name}>
              <td><strong>{bw.name}</strong></td>
              <td className="r tabular">{bw.overs}</td>
              <td className="r tabular">{bw.runs}</td>
              <td className="r tabular">{bw.wickets}</td>
              <td className="r tabular">{bw.economy}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ScorecardTab({ match, snapshot, summaries }) {
  return (
    <section className="card" aria-label="Full match scorecard">
      <div className="card-head">
        <h2><ClipboardList size={17} color="#00875a" /> Scorecard & AI Summary</h2>
      </div>
      <div className="card-body">
        {summaries.map((s) => (
          <div key={s.id || s.innings} className="summary-box">
            <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#9de2c5', fontWeight: 700 }}>
              Innings {s.innings} AI Summary
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 14 }}>{s.summary}</p>
            <ul>
              {s.highlights.map((h, i) => <li key={i}>{h}</li>)}
            </ul>
          </div>
        ))}
        <InningsTable title={`${match.teamA} (Innings 1)`} inn={snapshot.innings1} />
        <InningsTable title={`${match.teamB} (Innings 2)`} inn={snapshot.innings2} />
      </div>
    </section>
  );
}