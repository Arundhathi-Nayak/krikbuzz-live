
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

export function loadConfig(overrides = {}) {
  const databaseUrl = overrides.databaseUrl ?? process.env.DATABASE_URL ?? '';
  const mssqlServer = overrides.mssqlServer ?? process.env.MSSQL_SERVER ?? '';
  const explicitClient = (overrides.dbClient ?? process.env.DB_CLIENT ?? '').toLowerCase();

  let dbClient = explicitClient;

  if (!dbClient) {
    if (databaseUrl) dbClient = 'postgres';
    else if (mssqlServer) dbClient = 'mssql';
    else dbClient = 'sqlite';
  }

  return {
    port: Number(overrides.port ?? process.env.PORT ?? 4000),
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development',

    jwtSecret:
      overrides.jwtSecret ??
      process.env.JWT_SECRET ??
      'krikbuzz-dev-secret-change-in-production',

    corsOrigin: overrides.corsOrigin ?? process.env.CORS_ORIGIN ?? '*',

    dbClient,
    databaseUrl,

    sqlitePath:
      overrides.sqlitePath ??
      process.env.SQLITE_PATH ??
      path.join(rootDir, 'data', 'krikbuzz.sqlite'),

    // SQL Server Express - Windows Authentication
    mssql: {
      server: mssqlServer || 'localhost',

      instanceName:
        overrides.mssqlInstance ??
        process.env.MSSQL_INSTANCE ??
        'SQLEXPRESS',

      database:
        overrides.mssqlDatabase ??
        process.env.MSSQL_DATABASE ??
        'TriageDb',

      trustedConnection: true,

      encrypt: false,

      trustServerCertificate: true,
    },

    redisUrl: overrides.redisUrl ?? process.env.REDIS_URL ?? '',

    simulatorEnabled:
      overrides.simulatorEnabled ??
      (process.env.SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',

    simulatorIntervalMs: Number(
      overrides.simulatorIntervalMs ??
      process.env.SIMULATOR_INTERVAL_MS ??
      2500
    ),

    matchOvers: Number(overrides.matchOvers ?? process.env.MATCH_OVERS ?? 5),

    adminEmail: overrides.adminEmail ?? process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',

    adminPassword: overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? 'Admin@123',

    adminName: overrides.adminName ?? process.env.ADMIN_NAME ?? 'Match Admin',

    geminiApiKey: overrides.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '',

    geminiModel: overrides.geminiModel ?? process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',

    groqApiKey: overrides.groqApiKey ?? process.env.GROQ_API_KEY ?? '',

    groqModel: overrides.groqModel ?? process.env.GROQ_MODEL ?? 'llama-3.1-8b-instant',

    openrouterApiKey: overrides.openrouterApiKey ?? process.env.OPENROUTER_API_KEY ?? '',

    openrouterModel:
      overrides.openrouterModel ??
      process.env.OPENROUTER_MODEL ??
      'meta-llama/llama-3.1-8b-instruct:free',

    llmTimeoutMs: Number(overrides.llmTimeoutMs ?? process.env.LLM_TIMEOUT_MS ?? 4000),

    clientDistDir: path.join(rootDir, 'client', 'dist'),

    chatRateLimitMax: Number(process.env.CHAT_RATE_LIMIT_MAX ?? 5),

    chatRateLimitWindowMs: Number(process.env.CHAT_RATE_LIMIT_WINDOW_MS ?? 10000),

    instanceId:
      process.env.RENDER_INSTANCE_ID ??
      process.env.INSTANCE_ID ??
      `node-${process.pid}`,
  };
}
