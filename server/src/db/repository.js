import { makeId } from '../auth/crypto.js';

function mapBall(row) {
  if (!row) return null;
  const batRuns = Number(row.bat_runs);
  const extras = Number(row.extras);
  return {
    type: 'ball',
    id: row.id,
    matchId: row.match_id,
    seq: Number(row.seq),
    edition: Number(row.edition),
    innings: Number(row.innings),
    over: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    overDisplay: row.over_display,
    batsman: row.batsman,
    bowler: row.bowler,
    runs: batRuns + extras,
    batRuns,
    extras,
    extraType: row.extra_type || 'none',
    isLegal: Boolean(Number(row.is_legal)),
    isWicket: Boolean(Number(row.is_wicket)),
    wicketType: row.wicket_type || '',
    dismissedPlayer: row.dismissed_player || '',
    commentary: row.commentary || '',
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function mapMatch(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    teamA: row.team_a,
    teamAShort: row.team_a_short,
    teamB: row.team_b,
    teamBShort: row.team_b_short,
    totalOvers: Number(row.total_overs),
    status: row.status,
    edition: Number(row.edition),
    innings: Number(row.innings),
    target: row.target === null || row.target === undefined ? null : Number(row.target),
    lastSeq: Number(row.last_seq),
    resultText: row.result_text || '',
  };
}

function mapPrediction(row) {
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    edition: Number(row.edition),
    innings: Number(row.innings),
    over: Number(row.over_num),
    bucket: row.bucket,
    actualRuns:
      row.actual_runs === null || row.actual_runs === undefined ? null : Number(row.actual_runs),
    actualBucket: row.actual_bucket || null,
    points: Number(row.points),
    scored: Boolean(Number(row.scored)),
  };
}

export function createRepository(db) {
  const isMssql = db.dialect === 'mssql';
  const boolVal = (v) => (isMssql ? (v ? 1 : 0) : v ? 1 : 0);

  return {
    // Users
    async getUserByEmail(email) {
      return db.get('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    },
    async getUserById(id) {
      return db.get('SELECT id, email, name, role, created_at FROM users WHERE id = ?', [id]);
    },
    async createUser({ email, passwordHash, name, role = 'fan' }) {
      const id = makeId('usr');
      const lower = email.toLowerCase();
      if (isMssql) {
        await db.run(
          'INSERT INTO users (id, email, password_hash, name, role) VALUES (?, ?, ?, ?, ?)',
          [id, lower, passwordHash, name, role]
        );
      } else {
        await db.run(
          'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [id, lower, passwordHash, name, role, new Date().toISOString()]
        );
      }
      return { id, email: lower, name, role };
    },

    // Matches
    async listMatches() {
      const rows = await db.query('SELECT * FROM matches ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, id ASC', ['demo']);
      return rows.map(mapMatch);
    },
    async getMatch(id) {
      return mapMatch(await db.get('SELECT * FROM matches WHERE id = ?', [id]));
    },
    async updateMatchState(id, { edition, innings, target, lastSeq, status, resultText }) {
      if (isMssql) {
        await db.run(
          `UPDATE matches
           SET edition = ?, innings = ?, target = ?, last_seq = ?, status = ?, result_text = ?, updated_at = SYSUTCDATETIME()
           WHERE id = ?`,
          [edition, innings, target ?? null, lastSeq, status, resultText || '', id]
        );
      } else {
        await db.run(
          `UPDATE matches
           SET edition = ?, innings = ?, target = ?, last_seq = ?, status = ?, result_text = ?, updated_at = ?
           WHERE id = ?`,
          [edition, innings, target ?? null, lastSeq, status, resultText || '', new Date().toISOString(), id]
        );
      }
    },

    // Balls
    async insertBall(ball) {
      const id = makeId('bal');
      if (isMssql) {
        await db.run(
          `INSERT INTO balls
           (id, match_id, seq, edition, innings, over_num, ball_in_over, over_display, batsman, bowler,
            bat_runs, extras, extra_type, is_legal, is_wicket, wicket_type, dismissed_player, commentary)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            ball.matchId,
            ball.seq,
            ball.edition,
            ball.innings,
            ball.over,
            ball.ballInOver,
            ball.overDisplay,
            ball.batsman,
            ball.bowler,
            ball.batRuns,
            ball.extras,
            ball.extraType,
            boolVal(ball.isLegal),
            boolVal(ball.isWicket),
            ball.wicketType || '',
            ball.dismissedPlayer || '',
            ball.commentary || '',
          ]
        );
      } else {
        await db.run(
          `INSERT INTO balls
           (id, match_id, seq, edition, innings, over_num, ball_in_over, over_display, batsman, bowler,
            bat_runs, extras, extra_type, is_legal, is_wicket, wicket_type, dismissed_player, commentary, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            ball.matchId,
            ball.seq,
            ball.edition,
            ball.innings,
            ball.over,
            ball.ballInOver,
            ball.overDisplay,
            ball.batsman,
            ball.bowler,
            ball.batRuns,
            ball.extras,
            ball.extraType,
            boolVal(ball.isLegal),
            boolVal(ball.isWicket),
            ball.wicketType || '',
            ball.dismissedPlayer || '',
            ball.commentary || '',
            ball.createdAt || new Date().toISOString(),
          ]
        );
      }
      return { ...ball, id, type: 'ball' };
    },
    async updateBallCommentary(matchId, seq, commentary) {
      await db.run('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?', [
        commentary.slice(0, 500),
        matchId,
        seq,
      ]);
    },
    async getBallsSince(matchId, sinceSeq = 0) {
      const rows = await db.query(
        'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC',
        [matchId, sinceSeq]
      );
      return rows.map(mapBall);
    },
    async getEditionBalls(matchId, edition) {
      const rows = await db.query(
        'SELECT * FROM balls WHERE match_id = ? AND edition = ? ORDER BY seq ASC',
        [matchId, edition]
      );
      return rows.map(mapBall);
    },
    async hasBallInOver(matchId, edition, innings, overNum) {
      const row = await db.get(
        'SELECT seq FROM balls WHERE match_id = ? AND edition = ? AND innings = ? AND over_num = ?',
        [matchId, edition, innings, overNum]
      );
      return Boolean(row);
    },

    // Predictions
    async createPrediction({ matchId, userId, userName, edition, innings, over, bucket }) {
      const id = makeId('prd');
      if (isMssql) {
        await db.run(
          `INSERT INTO predictions (id, match_id, user_id, user_name, edition, innings, over_num, bucket)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, matchId, userId, userName, edition, innings, over, bucket]
        );
      } else {
        await db.run(
          `INSERT INTO predictions (id, match_id, user_id, user_name, edition, innings, over_num, bucket, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, matchId, userId, userName, edition, innings, over, bucket, new Date().toISOString()]
        );
      }
      return { id, matchId, userId, userName, edition, innings, over, bucket, points: 0, scored: false };
    },
    async getUnscoredPredictionsForOver(matchId, edition, innings, overNum) {
      const rows = await db.query(
        `SELECT * FROM predictions
         WHERE match_id = ? AND edition = ? AND innings = ? AND over_num = ? AND scored = 0`,
        [matchId, edition, innings, overNum]
      );
      return rows.map(mapPrediction);
    },
    async markPredictionScored(id, { actualRuns, actualBucket, points }) {
      await db.run(
        `UPDATE predictions SET actual_runs = ?, actual_bucket = ?, points = ?, scored = 1 WHERE id = ?`,
        [actualRuns, actualBucket, points, id]
      );
    },
    async getUserPredictions(matchId, edition, userId) {
      const rows = await db.query(
        `SELECT * FROM predictions
         WHERE match_id = ? AND edition = ? AND user_id = ?
         ORDER BY innings DESC, over_num DESC`,
        [matchId, edition, userId]
      );
      return rows.map(mapPrediction);
    },
    async getLeaderboard(matchId) {
      const rows = await db.query(
        `SELECT
           user_id AS userId,
           MAX(user_name) AS name,
           SUM(points) AS points,
           COUNT(*) AS predictions,
           SUM(CASE WHEN points = 10 THEN 1 ELSE 0 END) AS exactHits
         FROM predictions
         WHERE match_id = ?
         GROUP BY user_id
         ORDER BY SUM(points) DESC, MAX(user_name) ASC`,
        [matchId]
      );
      return rows.map((r, idx) => ({
        rank: idx + 1,
        userId: r.userId ?? r.userid,
        name: r.name,
        points: Number(r.points ?? 0),
        predictions: Number(r.predictions ?? 0),
        exactHits: Number(r.exactHits ?? r.exacthits ?? 0),
      }));
    },

    // Chat
    async createChatMessage({ matchId, userId, userName, text }) {
      const id = makeId('msg');
      const createdAt = new Date().toISOString();
      if (isMssql) {
        await db.run(
          'INSERT INTO chat_messages (id, match_id, user_id, user_name, text) VALUES (?, ?, ?, ?, ?)',
          [id, matchId, userId, userName, text]
        );
      } else {
        await db.run(
          'INSERT INTO chat_messages (id, match_id, user_id, user_name, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [id, matchId, userId, userName, text, createdAt]
        );
      }
      return { type: 'chat', id, matchId, userId, userName, text, createdAt };
    },
    async getRecentChat(matchId, limit = 50) {
      const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
      const sql = isMssql
        ? `SELECT TOP (${safeLimit}) * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC`
        : `SELECT * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ${safeLimit}`;
      const rows = await db.query(sql, [matchId]);
      return rows.reverse().map((r) => ({
        type: 'chat',
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        text: r.text,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      }));
    },

    // G2 Innings Summaries
    async saveInningsSummary({ matchId, edition, innings, summary, highlights }) {
      const existing = await db.get(
        'SELECT id FROM innings_summaries WHERE match_id = ? AND edition = ? AND innings = ?',
        [matchId, edition, innings]
      );
      if (existing) return null;
      const id = makeId('sum');
      const highlightsJson = JSON.stringify(highlights);
      if (isMssql) {
        await db.run(
          `INSERT INTO innings_summaries (id, match_id, edition, innings, summary, highlights_json)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [id, matchId, edition, innings, summary, highlightsJson]
        );
      } else {
        await db.run(
          `INSERT INTO innings_summaries (id, match_id, edition, innings, summary, highlights_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, matchId, edition, innings, summary, highlightsJson, new Date().toISOString()]
        );
      }
      return { type: 'innings_summary', id, matchId, edition, innings, summary, highlights };
    },
    async getInningsSummaries(matchId, edition) {
      const rows = await db.query(
        'SELECT * FROM innings_summaries WHERE match_id = ? AND edition = ? ORDER BY innings ASC',
        [matchId, edition]
      );
      return rows.map((r) => ({
        type: 'innings_summary',
        id: r.id,
        matchId: r.match_id,
        edition: Number(r.edition),
        innings: Number(r.innings),
        summary: r.summary,
        highlights: JSON.parse(r.highlights_json || '[]'),
      }));
    },
  };
}