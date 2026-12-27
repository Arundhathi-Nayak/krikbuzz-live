import { EventEmitter } from 'node:events';
import Redis from 'ioredis';

export async function createPubSub(config) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  if (!config.redisUrl) {
    return {
      mode: 'memory',
      publish(matchId, payload) {
        emitter.emit(`match:${matchId}`, payload);
      },
      subscribe(matchId, handler) {
        emitter.on(`match:${matchId}`, handler);
        return () => emitter.off(`match:${matchId}`, handler);
      },
      async close() {
        emitter.removeAllListeners();
      },
    };
  }

  // G1: Multi-instance horizontal fan-out via Redis Pub/Sub
  const pub = new Redis(config.redisUrl);
  const sub = new Redis(config.redisUrl);
  const handlers = new Map();

  sub.on('message', (channel, raw) => {
    try {
      const payload = JSON.parse(raw);
      const set = handlers.get(channel);
      if (set) {
        for (const fn of set) fn(payload);
      }
    } catch {
      // ignore malformed messages
    }
  });

  return {
    mode: 'redis',
    publish(matchId, payload) {
      pub.publish(`krikbuzz:match:${matchId}`, JSON.stringify(payload)).catch(() => {});
    },
    subscribe(matchId, handler) {
      const channel = `krikbuzz:match:${matchId}`;
      if (!handlers.has(channel)) {
        handlers.set(channel, new Set());
        sub.subscribe(channel).catch(() => {});
      }
      handlers.get(channel).add(handler);
      return () => {
        const set = handlers.get(channel);
        if (!set) return;
        set.delete(handler);
        if (set.size === 0) {
          handlers.delete(channel);
          sub.unsubscribe(channel).catch(() => {});
        }
      };
    },
    async close() {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}