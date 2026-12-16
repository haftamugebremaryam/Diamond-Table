const crypto = require('crypto');

const COOKIE_NAME = 'dt_admin_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

// Track failed login attempts per IP for rate-limiting
const failedLoginMap = new Map();

function getSecret() {
  return process.env.SESSION_SECRET || 'fallback-dev-secret-change-in-env';
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function signPayload(payload) {
  return crypto.createHmac('sha256', getSecret()).update(payload).digest('hex');
}

function createSessionToken() {
  const issuedAt = Date.now().toString(36);
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${issuedAt}.${nonce}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [issuedAtB36, nonce, providedSig] = parts;
  if (!issuedAtB36 || !nonce || !providedSig) return false;

  const issuedAt = parseInt(issuedAtB36, 36);
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) {
    return false;
  }

  const expectedSig = signPayload(`${issuedAtB36}.${nonce}`);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyPasswordConstantTime(inputPassword) {
  const configured = process.env.ADMIN_PASSWORD;
  if (!configured || typeof inputPassword !== 'string') return false;
  const inputHash = crypto.createHash('sha256').update(inputPassword).digest();
  const configuredHash = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(inputHash, configuredHash);
}

function checkLoginRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = failedLoginMap.get(ip);
  if (!entry) return { limited: false, ip };

  // Clean up expired window
  if (now - entry.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    failedLoginMap.delete(ip);
    return { limited: false, ip };
  }

  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    const retryAfterSeconds = Math.ceil((LOCKOUT_WINDOW_MS - (now - entry.firstAttemptAt)) / 1000);
    return { limited: true, retryAfterSeconds, ip };
  }

  return { limited: false, ip };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = failedLoginMap.get(ip);
  if (!entry || now - entry.firstAttemptAt > LOCKOUT_WINDOW_MS) {
    failedLoginMap.set(ip, { count: 1, firstAttemptAt: now });
  } else {
    entry.count += 1;
  }
}

function clearFailedLogins(ip) {
  failedLoginMap.delete(ip);
}

function isAdminAuthenticated(req) {
  const token = req.cookies?.[COOKIE_NAME];
  return verifySessionToken(token);
}

function requireAdminApi(req, res, next) {
  if (!isAdminAuthenticated(req)) {
    return res.status(401).json({ error: 'Unauthorized: admin session required' });
  }
  return next();
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

module.exports = {
  COOKIE_NAME,
  createSessionToken,
  verifyPasswordConstantTime,
  checkLoginRateLimit,
  recordFailedLogin,
  clearFailedLogins,
  isAdminAuthenticated,
  requireAdminApi,
  setSessionCookie,
  clearSessionCookie,
};
