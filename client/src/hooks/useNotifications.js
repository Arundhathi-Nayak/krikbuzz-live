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
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      localStorage.setItem('kb_alerts', '1');
      setEnabled(true);
    }
  }

  function notifyWicket(ball) {
    if (!supported || !enabled || Notification.permission !== 'granted') return;
    try {
      new Notification('WICKET! Krikbuzz Live', {
        body: `${ball.overDisplay} ${ball.batsman} is ${ball.wicketType || 'out'} b ${ball.bowler}`,
        icon: '/icon.svg',
        tag: `wicket-${ball.seq}`,
      });
    } catch {
      // ignore on restricted environments
    }
  }

  return { supported, enabled, toggle, notifyWicket };
}