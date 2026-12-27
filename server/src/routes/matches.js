import { Router } from 'express';
import { BUCKETS, computeMatchSnapshot } from '../engine/scorecard.js';
import { askTheMatch } from '../ai/ask.js';
import { moderateMessage } from '../ai/moderation.js';
import { isUniqueError } from '../db/index.js';
import { createSlidingRateLimiter } from '../middleware/rateLimit.js';

export function createMatchesRouter({ config, repo, auth, pubsub, simulator }) {
  const router = Router();
  const chatLimiter = createSlidingRateLimiter({
    max: config.chatRateLimitMax,
    windowMs: config.chatRateLimitWindowMs,
  });

  router.get('/matches', async (_req, res, next) => {
    try {
      const matches = await repo.listMatches();
      const enriched = await Promise.all(
        matches.map(async (m) => {
          const editionBalls = await repo.getEditionBalls(m.id, m.edition);
          const snapshot = computeMatchSnapshot(m, editionBalls);
          return { ...m, snapshot };
        })
      );
      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.get('/matches/:id', auth.optionalAuth, async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });
      const editionBalls = await repo.getEditionBalls(match.id, match.edition);
      const snapshot = computeMatchSnapshot(match, editionBalls);
      const summaries = await repo.getInningsSummaries(match.id, match.edition);
      const chat = await repo.getRecentChat(match.id, 50);
      const leaderboard = await repo.getLeaderboard(match.id);
      const myPredictions = req.user
        ? await repo.getUserPredictions(match.id, match.edition, req.user.id)
        : [];
      res.json({
        match,
        snapshot,
        balls: editionBalls,
        summaries,
        chat,
        leaderboard,
        myPredictions,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/matches/:id/balls', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });
      const sinceRaw = Number(req.query.since ?? 0);
      const since = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
      const balls = await repo.getBallsSince(match.id, since);
      res.json({ balls });
    } catch (err) {
      next(err);
    }
  });

  router.post('/matches/:id/predictions', auth.requireAuth, async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });

      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = String(req.body?.bucket || '').trim();

      if (![1, 2].includes(innings)) {
        return res.status(400).json({ error: 'innings must be 1 or 2.' });
      }
      if (!Number.isInteger(over) || over < 1 || over > match.totalOvers) {
        return res
          .status(400)
          .json({ error: `over must be an integer between 1 and ${match.totalOvers}.` });
      }
      if (!BUCKETS.includes(bucket)) {
        return res.status(400).json({ error: 'bucket must be one of: 0-5, 6-10, 11+.' });
      }

      // Lock if match already moved past this innings or the over has already started
      if (match.innings > innings) {
        return res.status(409).json({ error: `Innings ${innings} is already complete; locked.` });
      }
      const started = await repo.hasBallInOver(match.id, match.edition, innings, over);
      if (started) {
        return res
          .status(409)
          .json({ error: `Over ${over} (innings ${innings}) has already started; locked.` });
      }

      const prediction = await repo.createPrediction({
        matchId: match.id,
        userId: req.user.id,
        userName: req.user.name,
        edition: match.edition,
        innings,
        over,
        bucket,
      });
      res.status(201).json({ prediction });
    } catch (err) {
      if (isUniqueError(err)) {
        return res.status(409).json({ error: 'You have already predicted this over.' });
      }
      next(err);
    }
  });

  router.get('/matches/:id/leaderboard', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });
      const leaderboard = await repo.getLeaderboard(match.id);
      res.json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  router.get('/matches/:id/chat', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });
      const messages = await repo.getRecentChat(match.id, 50);
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/matches/:id/chat',
    auth.requireAuth,
    chatLimiter,
    async (req, res, next) => {
      try {
        const match = await repo.getMatch(req.params.id);
        if (!match) return res.status(404).json({ error: 'Match not found.' });
        const text = String(req.body?.text || '').trim();
        if (!text) return res.status(400).json({ error: 'Message text is required.' });
        if (text.length > 400) {
          return res.status(400).json({ error: 'Message must be 400 characters or fewer.' });
        }

        const mod = await moderateMessage(text, config);
        if (mod.blocked) {
          return res.status(422).json({
            error: `Message blocked by moderation: ${mod.reason}`,
            moderated: true,
          });
        }

        const message = await repo.createChatMessage({
          matchId: match.id,
          userId: req.user.id,
          userName: req.user.name,
          text,
        });
        pubsub.publish(match.id, message);
        res.status(201).json({ message });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/matches/:id/ask', async (req, res, next) => {
    try {
      const match = await repo.getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: 'Match not found.' });
      const question = String(req.body?.question || '').trim();
      if (!question) return res.status(400).json({ error: 'question is required.' });

      const editionBalls = await repo.getEditionBalls(match.id, match.edition);
      const result = await askTheMatch({ question, match, editionBalls, config });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Admin-only manual delivery simulator
  router.post(
    '/matches/:id/simulate',
    auth.requireAuth,
    auth.requireAdmin,
    async (req, res, next) => {
      try {
        const match = await repo.getMatch(req.params.id);
        if (!match) return res.status(404).json({ error: 'Match not found.' });

        const hasOverride =
          req.body &&
          (req.body.runs !== undefined ||
            req.body.isWicket !== undefined ||
            req.body.extraType !== undefined);
        const ball = await simulator.bowlNextBall(match.id, hasOverride ? req.body : null);
        res.status(201).json({ ball });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}