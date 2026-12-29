'use strict';
/** JWT auth: token issued on register/login, sent as an httpOnly cookie
 *  (for the web UI) and also accepted as `Authorization: Bearer <token>`
 *  (for API clients). Logout clears the cookie. */
const jwt = require('jsonwebtoken');
const { ApiError } = require('./errors');

const COOKIE_NAME = 'spendwise_token';

function secret() {
  return process.env.JWT_SECRET || 'dev-only-secret-change-me';
}

function issueToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email },
    secret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', path: '/' });
}

function readToken(req) {
  const header = req.get('authorization') || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  const cookies = req.headers.cookie || '';
  for (const part of cookies.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === COOKIE_NAME) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** Middleware protecting transaction routes (and /auth/me). */
function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return next(new ApiError(401, 'Please log in to continue.'));
  try {
    const payload = jwt.verify(token, secret());
    req.user = { id: payload.sub, name: payload.name, email: payload.email };
    return next();
  } catch {
    return next(new ApiError(401, 'Your session has expired. Please log in again.'));
  }
}

module.exports = { issueToken, setAuthCookie, clearAuthCookie, requireAuth, COOKIE_NAME };
