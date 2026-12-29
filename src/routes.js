'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { ApiError, asyncHandler } = require('./errors');
const {
  validateRegister, validateLogin, validateTransaction, validateListQuery,
  validateMonth, validateBudget,
} = require('./validate');
const { issueToken, setAuthCookie, clearAuthCookie, requireAuth } = require('./auth');

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

/** Add a friendly decimal `amount` next to the stored integer cents. */
function publicTx(tx) {
  return { ...tx, amount: tx.amount_cents / 100 };
}

function parseTxId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new ApiError(404, 'Transaction not found.');
  return id;
}

function createRouter(store) {
  const router = express.Router();

  // ---- Health (used by Render; must stay fast and dependency-free) ----
  router.get('/health', (req, res) => res.json({ status: 'ok', app: 'spendwise' }));

  // ---- Auth (FR-1: register/login with JWT) ----
  router.post('/auth/register', asyncHandler(async (req, res) => {
    const { name, email, password } = validateRegister(req.body);
    if (store.findUserByEmail(email)) {
      throw new ApiError(409, 'An account with this email already exists. Try logging in.');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = store.createUser(name, email, passwordHash);
    const token = issueToken(user);
    setAuthCookie(res, token);
    res.status(201).json({ user: publicUser(user), token });
  }));

  router.post('/auth/login', asyncHandler(async (req, res) => {
    const { email, password } = validateLogin(req.body);
    const user = store.findUserByEmail(email);
    // Same message either way so emails cannot be probed.
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new ApiError(401, 'Invalid email or password.');
    }
    const token = issueToken(user);
    setAuthCookie(res, token);
    res.json({ user: publicUser(user), token });
  }));

  router.post('/auth/logout', (req, res) => {
    clearAuthCookie(res);
    res.json({ message: 'Logged out.' });
  });

  router.get('/auth/me', requireAuth, (req, res) => {
    const user = store.findUserById(req.user.id);
    if (!user) throw new ApiError(401, 'Please log in to continue.');
    res.json({ user: publicUser(user) });
  });

  // ---- Transactions (FR-2 middleware + FR-3 CRUD + FR-4 isolation:
  //      every query is scoped to req.user.id, so another user's row
  //      simply looks like it does not exist -> 404) ----
  router.get('/transactions', requireAuth, (req, res) => {
    const filters = validateListQuery(req.query);
    const transactions = store.listTransactions(req.user.id, filters).map(publicTx);
    res.json({ transactions, categories: store.categories(req.user.id) });
  });

  router.post('/transactions', requireAuth, (req, res) => {
    const tx = validateTransaction(req.body);
    res.status(201).json({ transaction: publicTx(store.createTransaction(req.user.id, tx)) });
  });

  router.get('/transactions/:id', requireAuth, (req, res) => {
    const tx = store.getTransaction(req.user.id, parseTxId(req.params.id));
    if (!tx) throw new ApiError(404, 'Transaction not found.');
    res.json({ transaction: publicTx(tx) });
  });

  router.put('/transactions/:id', requireAuth, (req, res) => {
    const id = parseTxId(req.params.id);
    const existing = store.getTransaction(req.user.id, id);
    if (!existing) throw new ApiError(404, 'Transaction not found.');
    const tx = validateTransaction(req.body, { partial: true, existing });
    res.json({ transaction: publicTx(store.updateTransaction(req.user.id, id, tx)) });
  });

  router.delete('/transactions/:id', requireAuth, (req, res) => {
    const id = parseTxId(req.params.id);
    if (!store.deleteTransaction(req.user.id, id)) throw new ApiError(404, 'Transaction not found.');
    res.json({ message: 'Transaction deleted.' });
  });

  // ---- Monthly summary + category breakdown + budget progress ----
  router.get('/summary', requireAuth, (req, res) => {
    const month = validateMonth(req.query.month);
    const s = store.summary(req.user.id, month);
    res.json({
      summary: {
        ...s,
        income: s.income_cents / 100,
        expense: s.expense_cents / 100,
        balance: s.balance_cents / 100,
        by_category: s.by_category.map((c) => ({ ...c, total: c.total_cents / 100 })),
        budget: s.budget ? {
          ...s.budget,
          amount: s.budget.amount_cents / 100,
          spent: s.budget.spent_cents / 100,
          remaining: s.budget.remaining_cents / 100,
        } : null,
      },
    });
  });

  router.get('/budget', requireAuth, (req, res) => {
    const month = validateMonth(req.query.month);
    const budget = store.getBudget(req.user.id, month);
    res.json({ budget: budget ? { month, amount: budget.amount_cents / 100 } : null });
  });

  router.put('/budget', requireAuth, (req, res) => {
    const { month, amount_cents } = validateBudget(req.body);
    store.setBudget(req.user.id, month, amount_cents);
    res.json({ budget: { month, amount: amount_cents / 100 } });
  });

  return router;
}

module.exports = { createRouter };
