
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool } = pg;

function toPgParams(text) {
  let i = 0;
  return text.replace(/\?/g, () => `$${++i}`);
}

function toMssqlParams(text) {
  let i = 0;
  return text.replace(/\?/g, () => `@__krikbuzz_param_${++i}`);
}

export async function createDatabase(config) {

  // 1. Microsoft SQL Server - Local Windows Authentication
  if (config.dbClient === 'mssql') {

    // Load the Windows-specific driver only when SQL Server is selected.
    const sqlModule = await import('mssql/msnodesqlv8.js');
    const sql = sqlModule.default;

    let pool;

    try {
      pool = await new sql.ConnectionPool({
        connectionString:
          'Driver={ODBC Driver 18 for SQL Server};' +
          'Server=LAPTOP-FGBEUV9R\\SQLEXPRESS;' +
          `Database=${config.mssql.database};` +
          'Trusted_Connection=Yes;' +
          'TrustServerCertificate=Yes;',

        connectionTimeout: 30000,
        requestTimeout: 30000,

        pool: {
          max: 15,
          min: 1,
          idleTimeoutMillis: 30000,
        },
      }).connect();

      console.log(
        '[success] Connected to SQL Server using Windows Authentication'
      );

    } catch (error) {
      console.error('[fatal] SQL Server connection failed:');
      console.dir(error, { depth: null });
      throw error;
    }

    async function execute(text, params = []) {
      const req = pool.request();

      params.forEach((value, idx) => {
        req.input(
          `__krikbuzz_param_${idx + 1}`,
          value === undefined ? null : value
        );
      });

      const query = toMssqlParams(text);

      try {
        return await req.query(query);
      } catch (error) {
        console.error('[SQL QUERY ERROR]', {
          query,
          paramsCount: params.length,
          message: error.message,
        });

        throw error;
      }
    }

    return {
      dialect: 'mssql',

      async query(text, params = []) {
        const res = await execute(text, params);
        return res.recordset || [];
      },

      async get(text, params = []) {
        const res = await execute(text, params);
        return res.recordset?.[0] || null;
      },

      async run(text, params = []) {
        const res = await execute(text, params);
        return { changes: res.rowsAffected?.[0] ?? 0 };
      },

      async exec(text) {
        const batches = text
          .split(/^\s*GO\s*$/gim)
          .map(b => b.trim())
          .filter(Boolean);

        for (const batch of batches) {
          await pool.request().batch(batch);
        }
      },

      async close() {
        await pool.close();
      },
    };
  }

  // 2. PostgreSQL - Render
  if (config.dbClient === 'postgres') {

    const databaseUrl = config.databaseUrl;

    if (!databaseUrl) {
      throw new Error('DATABASE_URL is not configured');
    }

    const isLocal =
      databaseUrl.includes('localhost') ||
      databaseUrl.includes('127.0.0.1') ||
      databaseUrl.includes('@postgres:');

    const pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 15,
    });

    try {
      await pool.query('SELECT 1');
      console.log('[success] Connected to PostgreSQL');
    } catch (error) {
      console.error('[fatal] PostgreSQL connection failed:', error);
      await pool.end();
      throw error;
    }

    return {
      dialect: 'postgres',

      async query(text, params = []) {
        const res = await pool.query(toPgParams(text), params);
        return res.rows;
      },

      async get(text, params = []) {
        const res = await pool.query(toPgParams(text), params);
        return res.rows[0] || null;
      },

      async run(text, params = []) {
        const res = await pool.query(toPgParams(text), params);
        return { changes: res.rowCount ?? 0 };
      },

      async exec(text) {
        await pool.query(text);
      },

      async close() {
        await pool.end();
      },
    };
  }

  // 3. SQLite
  const dbPath = config.sqlitePath;

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new DatabaseSync(dbPath);

  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');

  return {
    dialect: 'sqlite',

    async query(text, params = []) {
      return sqlite.prepare(text).all(...params);
    },

    async get(text, params = []) {
      return sqlite.prepare(text).get(...params) || null;
    },

    async run(text, params = []) {
      const info = sqlite.prepare(text).run(...params);
      return { changes: Number(info.changes ?? 0) };
    },

    async exec(text) {
      sqlite.exec(text);
    },

    async close() {
      sqlite.close();
    },
  };
}

export function isUniqueError(err) {
  const code = err?.code || err?.number;
  const msg = String(err?.message || '');

  return (
    code === 2627 ||
    code === 2601 ||
    code === '23505' ||
    code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    code === 'SQLITE_CONSTRAINT' ||
    /unique|duplicate key/i.test(msg)
  );
}
