import { useEffect, useRef, useState } from 'react';

export function useMatchSocket({ matchId, initialSeq, enabled = true, onEvent }) {
  const [status, setStatus] = useState('connecting');
  const lastSeqRef = useRef(initialSeq || 0);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (initialSeq > lastSeqRef.current) lastSeqRef.current = initialSeq;
  }, [initialSeq]);

  useEffect(() => {
    if (!enabled) return;

    let ws = null;
    let closed = false;
    let startTimer = null;
    let retryTimer = null;
    let attempt = 0;

    function connect() {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
        matchId
      )}&since=${lastSeqRef.current}`;

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (closed) {
          ws.close();
          return;
        }
        attempt = 0;
        setStatus('live');
      };

      ws.onmessage = (msg) => {
        try {
          const event = JSON.parse(msg.data);
          if (event.type === 'ball' && typeof event.seq === 'number') {
            if (event.seq <= lastSeqRef.current) return;
            lastSeqRef.current = event.seq;
          }
          onEventRef.current?.(event);
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (closed) return;
        setStatus('reconnecting');
        const delay = Math.min(8000, 600 * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose will handle reconnect
      };
    }

    // Prevents React 18 StrictMode dev unmount from aborting the initial WS handshake
    startTimer = setTimeout(connect, 0);

    return () => {
      closed = true;
      clearTimeout(startTimer);
      clearTimeout(retryTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [matchId, enabled]);

  return { status, lastSeqRef };
}