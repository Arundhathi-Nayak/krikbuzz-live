import { verifyToken } from './crypto.js';

function extractBearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() || null : null;
}

export function createAuthMiddleware(config, repo) {
  async function resolveUser(req) {
    const token = extractBearer(req);
    if (!token) return null;
    const payload = verifyToken(token, config.jwtSecret);
    if (!payload?.sub) return null;
    const user = await repo.getUserById(payload.sub);
    if (!user) return null;
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }

  async function optionalAuth(req, _res, next) {
    try {
      req.user = await resolveUser(req);
      next();
    } catch (err) {
      next(err);
    }
  }

  async function requireAuth(req, res, next) {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Authentication required (Bearer token).' });
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  }

  function requireAdmin(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: admin role required.' });
    }
    next();
  }

  return { optionalAuth, requireAuth, requireAdmin };
}