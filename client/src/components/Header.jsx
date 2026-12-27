import { Bell, BellOff, LogOut, User } from 'lucide-react';

export default function Header({ status, online, alerts, user, onOpenAuth, onLogout }) {
  const label = !online ? 'Offline' : status === 'live' ? 'Live' : status === 'reconnecting' ? 'Reconnecting' : 'Connecting';

  return (
    <header className="topbar">
      {!online && (
        <div className="offline-bar" role="status">
          You are offline — showing the last cached scorecard.
        </div>
      )}
      <div className="topbar-inner">
        <div className="brand">
          <img src="/icon.svg" alt="" className="brand-mark" width="32" height="32" />
          <div>
            <div className="brand-title">Krikbuzz Live</div>
            <span className="brand-sub">Real-time Match Centre</span>
          </div>
        </div>
        <div className="top-actions">
          <span className="conn-pill" aria-live="polite">
            <span className={`dot ${!online ? '' : status === 'live' ? 'live' : 'reconnecting'}`} />
            {label}
          </span>
          {alerts.supported && (
            <button
              className="btn btn-dark btn-sm"
              onClick={alerts.toggle}
              title={alerts.enabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              aria-label={alerts.enabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
            >
              {alerts.enabled ? <Bell size={15} /> : <BellOff size={15} />}
            </button>
          )}
          {user ? (
            <button className="btn btn-dark btn-sm" onClick={onLogout} title="Sign out">
              <User size={14} /> {user.name.split(' ')[0]} <LogOut size={13} />
            </button>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={onOpenAuth}>
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}