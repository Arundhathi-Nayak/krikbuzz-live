import { hashPassword, makeId } from '../auth/crypto.js';
import { DEMO_MATCH } from '../engine/teams.js';

const MSSQL_DDL = `
IF OBJECT_ID('dbo.users', 'U') IS NULL
CREATE TABLE dbo.users (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  email NVARCHAR(255) NOT NULL UNIQUE,
  password_hash NVARCHAR(255) NOT NULL,
  name NVARCHAR(120) NOT NULL,
  role NVARCHAR(20) NOT NULL DEFAULT 'fan',
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
IF OBJECT_ID('dbo.matches', 'U') IS NULL
CREATE TABLE dbo.matches (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  title NVARCHAR(200) NOT NULL,
  venue NVARCHAR(200) NOT NULL DEFAULT '',
  team_a NVARCHAR(120) NOT NULL,
  team_a_short NVARCHAR(10) NOT NULL,
  team_b NVARCHAR(120) NOT NULL,
  team_b_short NVARCHAR(10) NOT NULL,
  total_overs INT NOT NULL DEFAULT 5,
  status NVARCHAR(20) NOT NULL DEFAULT 'live',
  edition INT NOT NULL DEFAULT 1,
  innings INT NOT NULL DEFAULT 1,
  target INT NULL,
  last_seq INT NOT NULL DEFAULT 0,
  result_text NVARCHAR(300) NOT NULL DEFAULT '',
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
IF OBJECT_ID('dbo.balls', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.balls (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    match_id NVARCHAR(64) NOT NULL,
    seq INT NOT NULL,
    edition INT NOT NULL DEFAULT 1,
    innings INT NOT NULL,
    over_num INT NOT NULL,
    ball_in_over INT NOT NULL,
    over_display NVARCHAR(16) NOT NULL,
    batsman NVARCHAR(120) NOT NULL,
    bowler NVARCHAR(120) NOT NULL,
    bat_runs INT NOT NULL DEFAULT 0,
    extras INT NOT NULL DEFAULT 0,
    extra_type NVARCHAR(20) NOT NULL DEFAULT 'none',
    is_legal BIT NOT NULL DEFAULT 1,
    is_wicket BIT NOT NULL DEFAULT 0,
    wicket_type NVARCHAR(40) NOT NULL DEFAULT '',
    dismissed_player NVARCHAR(120) NOT NULL DEFAULT '',
    commentary NVARCHAR(500) NOT NULL DEFAULT '',
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT uq_balls_match_seq UNIQUE (match_id, seq)
  );
  CREATE INDEX idx_balls_match_edition ON dbo.balls (match_id, edition, innings, over_num);
END;
IF OBJECT_ID('dbo.predictions', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.predictions (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    match_id NVARCHAR(64) NOT NULL,
    user_id NVARCHAR(64) NOT NULL,
    user_name NVARCHAR(120) NOT NULL,
    edition INT NOT NULL DEFAULT 1,
    innings INT NOT NULL,
    over_num INT NOT NULL,
    bucket NVARCHAR(10) NOT NULL,
    actual_runs INT NULL,
    actual_bucket NVARCHAR(10) NULL,
    points INT NOT NULL DEFAULT 0,
    scored BIT NOT NULL DEFAULT 0,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT uq_pred_once UNIQUE (match_id, user_id, edition, innings, over_num)
  );
  CREATE INDEX idx_pred_lookup ON dbo.predictions (match_id, edition, innings, over_num, scored);
END;
IF OBJECT_ID('dbo.chat_messages', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.chat_messages (
    id NVARCHAR(64) NOT NULL PRIMARY KEY,
    match_id NVARCHAR(64) NOT NULL,
    user_id NVARCHAR(64) NOT NULL,
    user_name NVARCHAR(120) NOT NULL,
    text NVARCHAR(500) NOT NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX idx_chat_match_time ON dbo.chat_messages (match_id, created_at DESC);
END;
IF OBJECT_ID('dbo.innings_summaries', 'U') IS NULL
CREATE TABLE dbo.innings_summaries (
  id NVARCHAR(64) NOT NULL PRIMARY KEY,
  match_id NVARCHAR(64) NOT NULL,
  edition INT NOT NULL DEFAULT 1,
  innings INT NOT NULL,
  summary NVARCHAR(800) NOT NULL,
  highlights_json NVARCHAR(MAX) NOT NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT uq_summary_innings UNIQUE (match_id, edition, innings)
);
`;

const PORTABLE_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  venue TEXT NOT NULL DEFAULT '',
  team_a TEXT NOT NULL,
  team_a_short TEXT NOT NULL,
  team_b TEXT NOT NULL,
  team_b_short TEXT NOT NULL,
  total_overs INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'live',
  edition INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL DEFAULT 1,
  target INTEGER,
  last_seq INTEGER NOT NULL DEFAULT 0,
  result_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS balls (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  edition INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL,
  over_num INTEGER NOT NULL,
  ball_in_over INTEGER NOT NULL,
  over_display TEXT NOT NULL,
  batsman TEXT NOT NULL,
  bowler TEXT NOT NULL,
  bat_runs INTEGER NOT NULL DEFAULT 0,
  extras INTEGER NOT NULL DEFAULT 0,
  extra_type TEXT NOT NULL DEFAULT 'none',
  is_legal INTEGER NOT NULL DEFAULT 1,
  is_wicket INTEGER NOT NULL DEFAULT 0,
  wicket_type TEXT NOT NULL DEFAULT '',
  dismissed_player TEXT NOT NULL DEFAULT '',
  commentary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(match_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_balls_match_edition ON balls (match_id, edition, innings, over_num);
CREATE TABLE IF NOT EXISTS predictions (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  edition INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL,
  over_num INTEGER NOT NULL,
  bucket TEXT NOT NULL,
  actual_runs INTEGER,
  actual_bucket TEXT,
  points INTEGER NOT NULL DEFAULT 0,
  scored INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(match_id, user_id, edition, innings, over_num)
);
CREATE INDEX IF NOT EXISTS idx_pred_lookup ON predictions (match_id, edition, innings, over_num, scored);
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_match_time ON chat_messages (match_id, created_at DESC);
CREATE TABLE IF NOT EXISTS innings_summaries (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL,
  edition INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL,
  summary TEXT NOT NULL,
  highlights_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(match_id, edition, innings)
);
`;

export async function initSchemaAndSeed(db, config) {
  await db.exec(db.dialect === 'mssql' ? MSSQL_DDL : PORTABLE_DDL);
  const now = new Date().toISOString();

  // Seed admin account (idempotent)
  const existingAdmin = await db.get('SELECT id FROM users WHERE email = ?', [
    config.adminEmail.toLowerCase(),
  ]);
  if (!existingAdmin) {
    await db.run(
      db.dialect === 'mssql'
        ? 'INSERT INTO users (id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)'
        : 'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      db.dialect === 'mssql'
        ? [
            makeId('usr'),
            config.adminEmail.toLowerCase(),
            hashPassword(config.adminPassword),
            config.adminName,
            'admin',
          ]
        : [
            makeId('usr'),
            config.adminEmail.toLowerCase(),
            hashPassword(config.adminPassword),
            config.adminName,
            'admin',
            now,
          ]
    );
  }

  // Seed always-live demo match (id = 'demo')
  const demo = await db.get('SELECT id FROM matches WHERE id = ?', [DEMO_MATCH.id]);
  if (!demo) {
    await db.run(
      db.dialect === 'mssql'
        ? `INSERT INTO matches
           (id, title, venue, team_a, team_a_short, team_b, team_b_short, total_overs, status, edition, innings, target, last_seq, result_text)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live', 1, 1, NULL, 0, '')`
        : `INSERT INTO matches
           (id, title, venue, team_a, team_a_short, team_b, team_b_short, total_overs, status, edition, innings, target, last_seq, result_text, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'live', 1, 1, NULL, 0, '', ?, ?)`,
      db.dialect === 'mssql'
        ? [
            DEMO_MATCH.id,
            DEMO_MATCH.title,
            DEMO_MATCH.venue,
            DEMO_MATCH.teamA,
            DEMO_MATCH.teamAShort,
            DEMO_MATCH.teamB,
            DEMO_MATCH.teamBShort,
            config.matchOvers,
          ]
        : [
            DEMO_MATCH.id,
            DEMO_MATCH.title,
            DEMO_MATCH.venue,
            DEMO_MATCH.teamA,
            DEMO_MATCH.teamAShort,
            DEMO_MATCH.teamB,
            DEMO_MATCH.teamBShort,
            config.matchOvers,
            now,
            now,
          ]
    );
  }
}