'use strict';
/** Input validation. Each validator returns clean data or throws ApiError(400)
 *  with per-field details the frontend can display. */
const { ApiError } = require('./errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TYPES = ['income', 'expense'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_AMOUNT = 10000000; // ₹1 crore sanity cap

function fail(details) {
  throw new ApiError(400, 'Please fix the highlighted fields.', details);
}

function validateRegister(body = {}) {
  const details = {};
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (name.length < 2 || name.length > 80) details.name = 'Name must be 2–80 characters.';
  if (!EMAIL_RE.test(email)) details.email = 'Enter a valid email address.';
  if (password.length < 6) details.password = 'Password must be at least 6 characters.';
  if (password.length > 128) details.password = 'Password is too long.';
  if (Object.keys(details).length) fail(details);
  return { name, email, password };
}

function validateLogin(body = {}) {
  const details = {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!EMAIL_RE.test(email)) details.email = 'Enter a valid email address.';
  if (!password) details.password = 'Password is required.';
  if (Object.keys(details).length) fail(details);
  return { email, password };
}

/** Convert a rupee amount (number or string) to integer paise, or null. */
function toCents(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null;
  return Math.round(n * 100);
}

function isRealDate(s) {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validateTransaction(body = {}, { partial = false, existing = null } = {}) {
  const details = {};
  const pick = (key, fallback) =>
    body[key] !== undefined ? body[key] : (partial && existing ? existing[key] : fallback);

  const type = String(pick('type', 'expense') || 'expense');
  // On partial update the existing row stores cents; convert back for editing.
  const rawAmount = body.amount !== undefined
    ? body.amount
    : (partial && existing ? existing.amount_cents / 100 : undefined);
  const amountCents = toCents(rawAmount);
  const category = String(pick('category', 'Other') || 'Other').trim() || 'Other';
  const note = String(pick('note', '') || '').trim();
  const date = String(pick('date', '') || '').trim();

  if (!TYPES.includes(type)) details.type = `Type must be one of: ${TYPES.join(', ')}.`;
  if (amountCents === null) details.amount = 'Amount must be a number greater than 0.';
  if (category.length > 60) details.category = 'Category must be 60 characters or fewer.';
  if (note.length > 300) details.note = 'Note must be 300 characters or fewer.';
  if (!isRealDate(date)) details.date = 'Date must be a real date like 2026-12-29.';
  if (Object.keys(details).length) fail(details);

  return { type, amount_cents: amountCents, category, note, date };
}

function validateListQuery(query = {}) {
  const month = String(query.month || '');
  const category = String(query.category || '').trim().slice(0, 60);
  const type = String(query.type || '');
  const search = String(query.search || '').trim().slice(0, 100);
  if (month && !MONTH_RE.test(month)) throw new ApiError(400, 'Month must look like 2026-12.');
  if (type && !TYPES.includes(type)) throw new ApiError(400, `Type filter must be one of: ${TYPES.join(', ')}.`);
  return { month, category, type, search };
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function validateMonth(raw) {
  const month = String(raw || currentMonth());
  if (!MONTH_RE.test(month)) throw new ApiError(400, 'Month must look like 2026-12.');
  return month;
}

function validateBudget(body = {}) {
  const details = {};
  const month = String(body.month || currentMonth());
  const amountCents = toCents(body.amount);
  if (!MONTH_RE.test(month)) details.month = 'Month must look like 2026-12.';
  if (amountCents === null) details.amount = 'Budget amount must be greater than 0.';
  if (Object.keys(details).length) fail(details);
  return { month, amount_cents: amountCents };
}

module.exports = {
  validateRegister, validateLogin, validateTransaction, validateListQuery,
  validateMonth, validateBudget, currentMonth, TYPES,
};
