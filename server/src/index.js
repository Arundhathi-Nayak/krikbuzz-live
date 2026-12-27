import http from 'node:http';
import { loadConfig } from './config.js';
import { createDatabase } from './db/index.js';
import { initSchemaAndSeed } from './db/schema.js';
import { createRepository } from './db/repository.js';
import { createPubSub } from './ws/pubsub.js';
import { createWebSocketHub } from './ws/hub.js';
import { createMatchSimulator } from './engine/simulator.js';
import { createApp } from './app.js';

async function main() {
  const config = loadConfig();
  const db = await createDatabase(config);
  await initSchemaAndSeed(db, config);
  console.log(`[db] connected (${db.dialect})`);

  const repo = createRepository(db);
  const pubsub = await createPubSub(config);
  const simulator = createMatchSimulator({ repo, pubsub, config });
  const app = createApp({ config, repo, pubsub, simulator });
  const server = http.createServer(app);
  const wsHub = createWebSocketHub({ server, repo, pubsub });

  server.listen(config.port, () => {
    console.log(
      `[krikbuzz] listening on http://localhost:${config.port} (db=${db.dialect}, pubsub=${pubsub.mode})`
    );
    simulator.start();
  });

  async function shutdown() {
    simulator.stop();
    wsHub.close();
    await pubsub.close();
    await db.close();
    server.close(() => process.exit(0));
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});