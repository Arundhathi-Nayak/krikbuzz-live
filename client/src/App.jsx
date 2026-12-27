import { useCallback, useEffect, useState } from 'react';
import { apiFetch, loadOfflineSnapshot, saveOfflineSnapshot } from './api/client.js';
import { useAuth } from './hooks/useAuth.js';
import { useMatchSocket } from './hooks/useMatchSocket.js';
import { useNotifications } from './hooks/useNotifications.js';
import Header from './components/Header.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import AskMatchPanel from './components/AskMatchPanel.jsx';
import ScorecardTab from './components/ScorecardTab.jsx';
import AuthModal from './components/AuthModal.jsx';

const MATCH_ID = 'demo';

export default function App() {
  const { user, login, signup, logout } = useAuth();
  const alerts = useNotifications();
  const [match, setMatch] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [balls, setBalls] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [initialSeq, setInitialSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('live');
  const [showAuth, setShowAuth] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    apiFetch(`/api/matches/${MATCH_ID}`)
      .then((d) => {
        setMatch(d.match);
        setSnapshot(d.snapshot);
        setBalls(d.balls || []);
        setSummaries(d.summaries || []);
        setChat(d.chat || []);
        setLeaderboard(d.leaderboard || []);
        setMyPredictions(d.myPredictions || []);
        setInitialSeq(d.match.lastSeq || 0);
        saveOfflineSnapshot(d);
      })
      .catch((err) => {
        const cached = loadOfflineSnapshot();
        if (cached) {
          setMatch(cached.match);
          setSnapshot(cached.snapshot);
          setBalls(cached.balls || []);
          setSummaries(cached.summaries || []);
          setLeaderboard(cached.leaderboard || []);
        } else {
          setError(err.message);
        }
      })
      .finally(() => setLoading(false));
  }, [user?.id]);

  const handleEvent = useCallback((event) => {
    if (event.type === 'match_reset') {
      setBalls([]);
      setSummaries([]);
      setMatch((m) => (m ? { ...m, edition: event.edition, innings: 1, target: null, resultText: '' } : m));
      return;
    }
    if (event.type === 'ball') {
      setBalls((prev) => (prev.some((b) => b.seq === event.seq) ? prev : [...prev, event]));
      if (event.snapshot) {
        setSnapshot(event.snapshot);
        setMatch((m) => {
          const updated = m
            ? {
                ...m,
                edition: event.edition,
                innings: event.snapshot.innings,
                target: event.snapshot.current.target,
                lastSeq: event.seq,
                resultText: event.resultText || '',
              }
            : m;
          if (updated) saveOfflineSnapshot({ match: updated, snapshot: event.snapshot, balls: [], summaries: [] });
          return updated;
        });
      }
      if (event.isWicket) alerts.notifyWicket(event);
      return;
    }
    if (event.type === 'commentary') {
      setBalls((prev) => prev.map((b) => (b.seq === event.seq ? { ...b, commentary: event.commentary } : b)));
      return;
    }
    if (event.type === 'chat') {
      setChat((prev) => (prev.some((c) => c.id === event.id) ? prev : [...prev.slice(-99), event]));
      return;
    }
    if (event.type === 'leaderboard') {
      setLeaderboard(event.leaderboard || []);
      return;
    }
    if (event.type === 'innings_summary') {
      setSummaries((prev) => (prev.some((s) => s.innings === event.innings && s.edition === event.edition) ? prev : [...prev, event]));
    }
  }, [alerts]);

  const { status } = useMatchSocket({ matchId: MATCH_ID, enabled: Boolean(match), initialSeq, onEvent: handleEvent });

  async function handleSimulate(payload) {
    setSimulating(true);
    try {
      await apiFetch(`/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    } finally {
      setSimulating(false);
    }
  }

  return (
    <>
      <a className="skip-link" href="#main">Skip to match centre</a>
      <Header
        status={status}
        online={online}
        alerts={alerts}
        user={user}
        onOpenAuth={() => setShowAuth(true)}
        onLogout={logout}
      />
      <main id="main" className="container">
        {loading && <div className="empty">Loading Krikbuzz Live…</div>}
        {error && !match && <div className="notice error" role="alert">Could not load match: {error}</div>}
        {match && snapshot && (
          <>
            <Scoreboard
              match={match}
              snapshot={snapshot}
              isAdmin={user?.role === 'admin'}
              onSimulate={handleSimulate}
              simulating={simulating}
            />

            <div className="tabs mobile-only" role="tablist" aria-label="Match sections">
              {[
                ['live', 'Live'],
                ['predict', 'Predict'],
                ['chat', 'Chat'],
                ['ask', 'Ask AI'],
                ['scorecard', 'Scorecard'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  className={`tab-btn ${tab === id ? 'active' : ''}`}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="layout">
              <div className="side-stack">
                <div className={tab === 'live' ? '' : 'desktop-only'}><BallFeed balls={balls} /></div>
                <div className={tab === 'scorecard' ? '' : 'desktop-only'}>
                  <ScorecardTab match={match} snapshot={snapshot} summaries={summaries} />
                </div>
              </div>
              <div className="side-stack">
                <div className={tab === 'predict' ? '' : 'desktop-only'}>
                  <PredictionsPanel
                    matchId={MATCH_ID}
                    nextOver={snapshot.nextPredictableOver}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredicted={(p) => setMyPredictions((prev) => [p, ...prev])}
                    onNeedAuth={() => setShowAuth(true)}
                  />
                </div>
                <div className={tab === 'chat' ? '' : 'desktop-only'}>
                  <ChatPanel matchId={MATCH_ID} user={user} messages={chat} onNeedAuth={() => setShowAuth(true)} />
                </div>
                <div className={tab === 'ask' ? '' : 'desktop-only'}>
                  <AskMatchPanel matchId={MATCH_ID} />
                </div>
              </div>
            </div>
          </>
        )}
      </main>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onLogin={login} onSignup={signup} />}
    </>
  );
}