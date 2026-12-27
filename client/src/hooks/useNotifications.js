import { useState } from 'react';

export function useNotifications() {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(
    supported && Notification.permission === 'granted' && localStorage.getItem('kb_alerts') === '1'
  );

  async function toggle() {
    if (!supported) return;
    if (enabled) {
      localStorage.setItem('kb_alerts', '0');
      setEnabled(false);
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        localStorage.setItem('kb_alerts', '1');
        setEnabled(true);
      }
    } catch (err) {
      console.error('[notifications permission error]', err);
    }
  }

  async function notifyWicket(ball) {
    if (!supported || !enabled || Notification.permission !== 'granted') return;

    const title = 'WICKET! Krikbuzz Live';
    const options = {
      body: `${ball.overDisplay} ${ball.batsman} is ${ball.wicketType || 'out'} b ${ball.bowler}`,
      tag: `wicket-${ball.seq}`,
      vibrate: [200, 100, 200],
      data: { url: '/' },
      // Tip: add a PNG at client/public/icon-192.png and uncomment below for a custom Android badge
      // icon: '/icon-192.png',
    };

    try {
      // Required for Android Chrome and installed iPhone (iOS 16.4+) PWAs
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.showNotification) {
          await reg.showNotification(title, options);
          return;
        }
      }
      // Desktop fallback (e.g., localhost dev when Service Worker is not registered)
      const n = new Notification(title, options);
      n.onerror = (e) => console.error('[wicket notification error]', e);
    } catch (err) {
      console.error('[wicket notification failed]', err);
    }
  }

  return { supported, enabled, toggle, notifyWicket };
}