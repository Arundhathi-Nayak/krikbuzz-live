import { Radio } from 'lucide-react';

function badgeInfo(ball) {
  if (ball.isWicket) return { cls: 'wicket', text: 'W' };
  if (ball.extraType === 'wide') return { cls: 'extra', text: 'Wd' };
  if (ball.extraType === 'noball') return { cls: 'extra', text: 'Nb' };
  if (ball.batRuns === 6) return { cls: 'six', text: '6' };
  if (ball.batRuns === 4) return { cls: 'four', text: '4' };
  return { cls: '', text: String(ball.batRuns) };
}

export default function BallFeed({ balls }) {
  const ordered = [...balls].reverse();

  return (
    <section className="card" aria-label="Ball by ball commentary">
      <div className="card-head">
        <h2><Radio size={17} color="#00875a" /> Ball-by-Ball</h2>
        <span style={{ fontSize: 12, color: 'var(--muted)' }} className="tabular">{balls.length} deliveries</span>
      </div>
      {ordered.length === 0 ? (
        <div className="empty">Waiting for the next delivery from the live simulator…</div>
      ) : (
        <ul className="feed-list">
          {ordered.map((b) => {
            const badge = badgeInfo(b);
            return (
              <li key={b.seq} className="feed-item">
                <div className="feed-over tabular">{b.overDisplay}</div>
                <div className={`outcome-badge ${badge.cls}`}>{badge.text}</div>
                <div>
                  <div className="feed-head">
                    {b.bowler} to {b.batsman}
                    <span className="feed-seq tabular">#{b.seq}</span>
                  </div>
                  <p className="feed-comm">
                    {b.commentary || (b.isWicket ? `WICKET! ${b.wicketType || 'Out'}.` : `${b.runs} run(s).`)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}