import { Router } from 'express';
import { hashPassword, signToken, verifyPassword } from '../auth/crypto.js';
import { isUniqueError } from '../db/index.js';

export function createAuthRouter({ config, repo, auth }) {
  const router = Router();

  router.post('/auth/signup', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const name = String(req.body?.name || '').trim();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Valid email is required.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      if (name.length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters.' });
      }

      // Server always enforces 'fan' role on public signup
      const user = await repo.createUser({
        email,
        passwordHash: hashPassword(password),
        name: name.slice(0, 80),
        role: 'fan',
      });
      const token = signToken({ sub: user.id, role: user.role }, config.jwtSecret);
      return res.status(201).json({ token, user });
    } catch (err) {
      if (isUniqueError(err)) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      const row = await repo.getUserByEmail(email);
      if (!row || !verifyPassword(password, row.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      const user = { id: row.id, email: row.email, name: row.name, role: row.role };
      const token = signToken({ sub: user.id, role: user.role }, config.jwtSecret);
      return res.json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', auth.requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}