'use strict';
/**
 * Database layer.
 *
 * The original SpendWise plan (FR-5) used MongoDB + Mongoose. MongoDB Atlas
 * needs account credentials, so this build ships with Node's built-in SQLite
 * (node:sqlite, Node >= 22.5) — zero setup, works on any free-tier host.
 * All SQL lives in this file, so swapping in MongoDB later means rewriting
 * only these functions (see README "Switching to MongoDB").
 *
 * Money is stored as integer paise/cents (amount_cents) so totals never
 * suffer floating-point errors like 0.1 + 0.2 = 0.30000000000000004.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const DEMO_EMAIL = 'demo@spendwise.app';
const DEMO_PASSWORD = 'demo1234';

/** Demo transactions dated inside the current month so the dashboard,
 *  summary and budget bar look alive the moment you log in. */
function sampleTransactions(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const prev = new Date(y, now.getMonth() - 1, 1);
  const py = prev.getFullYear();
  const pm = String(prev.getMonth() + 1).padStart(2, '0');
  const d = (day) => `${y}-${m}-${String(Math.min(day, now.getDate())).padStart(2, '0')}`;
  return [
    { type: 'income', amount_cents: 1500000, category: 'Pocket money', note: 'Monthly money from home', date: d(1) },
    { type: 'income', amount_cents: 250000, category: 'Part-time', note: 'Weekend design help', date: d(5) },
    { type: 'expense', amount_cents: 350000, category: 'Hostel & rent', note: 'Hostel fee share', date: d(2) },
    { type: 'expense', amount_cents: 185050, category: 'Food', note: 'Mess extras + snacks', date: d(3) },
    { type: 'expense', amount_cents: 64000, category: 'Transport', note: 'Bus pass and autos', date: d(4) },
    { type: 'expense', amount_cents: 129900, category: 'Shopping', note: 'T-shirt from Flipkart', date: d(6) },
    { type: 'expense', amount_cents: 29900, category: 'Entertainment', note: 'Movie with friends', date: d(7) },
    { type: 'expense', amount_cents: 49900, category: 'Recharge & bills', note: 'Mobile recharge', date: d(8) },
    { type: 'expense', amount_cents: 45000, category: 'Education', note: 'Notes and printouts', date: d(9) },
    { type: 'expense', amount_cents: 21075, category: 'Food', note: 'Tea and banana fry', date: d(10) },
    { type: 'income', amount_cents: 1500000, category: 'Pocket money', note: 'Monthly money from home', date: `${py}-${pm}-01` },
    { type: 'expense', amount_cents: 920000, category: 'Food', note: 'Last month food total', date: `${py}-${pm}-15` },
  ];
}

function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      category TEXT NOT NULL DEFAULT 'Other',
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date);
    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      UNIQUE (user_id, month)
    );
  `);
  return db;
}

function createStore(db) {
  const stmts = {
    insertUser: db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?'),
    insertTx: db.prepare(`INSERT INTO transactions
      (user_id, type, amount_cents, category, note, date) VALUES (?, ?, ?, ?, ?, ?)`),
    txById: db.prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?'),
    updateTx: db.prepare(`UPDATE transactions SET type = ?, amount_cents = ?,
      category = ?, note = ?, date = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?`),
    deleteTx: db.prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?'),
    upsertBudget: db.prepare(`INSERT INTO budgets (user_id, month, amount_cents)
      VALUES (?, ?, ?) ON CONFLICT(user_id, month)
      DO UPDATE SET amount_cents = excluded.amount_cents`),
    budgetByMonth: db.prepare('SELECT * FROM budgets WHERE user_id = ? AND month = ?'),
  };

  return {
    createUser(name, email, passwordHash) {
      const info = stmts.insertUser.run(name, email, passwordHash);
      return stmts.userById.get(Number(info.lastInsertRowid));
    },
    findUserByEmail(email) { return stmts.userByEmail.get(email) || null; },
    findUserById(id) { return stmts.userById.get(id) || null; },

    createTransaction(userId, tx) {
      const info = stmts.insertTx.run(userId, tx.type, tx.amount_cents, tx.category, tx.note, tx.date);
      return stmts.txById.get(Number(info.lastInsertRowid), userId);
    },
    getTransaction(userId, txId) { return stmts.txById.get(txId, userId) || null; },
    listTransactions(userId, { month = '', category = '', type = '', search = '' } = {}) {
      const clauses = ['user_id = ?'];
      const params = [userId];
      if (month) { clauses.push("substr(date, 1, 7) = ?"); params.push(month); }
      if (category) { clauses.push('category = ? COLLATE NOCASE'); params.push(category); }
      if (type) { clauses.push('type = ?'); params.push(type); }
      if (search) {
        clauses.push('(note LIKE ? OR category LIKE ?)');
        params.push(`%${search}%`, `%${search}%`);
      }
      return db.prepare(
        `SELECT * FROM transactions WHERE ${clauses.join(' AND ')}
         ORDER BY date DESC, id DESC`
      ).all(...params);
    },
    updateTransaction(userId, txId, tx) {
      const info = stmts.updateTx.run(tx.type, tx.amount_cents, tx.category,
        tx.note, tx.date, txId, userId);
      if (info.changes === 0) return null;
      return stmts.txById.get(txId, userId);
    },
    deleteTransaction(userId, txId) {
      return stmts.deleteTx.run(txId, userId).changes > 0;
    },

    /** Monthly totals + expense breakdown by category + budget progress. */
    summary(userId, month) {
      const totals = db.prepare(`
        SELECT type, COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS n
        FROM transactions WHERE user_id = ? AND substr(date, 1, 7) = ?
        GROUP BY type`).all(userId, month);
      const out = { month, income_cents: 0, expense_cents: 0, balance_cents: 0, count: 0 };
      for (const row of totals) {
        out[`${row.type}_cents`] = row.total;
        out.count += row.n;
      }
      out.balance_cents = out.income_cents - out.expense_cents;
      out.by_category = db.prepare(`
        SELECT category, SUM(amount_cents) AS total_cents, COUNT(*) AS n
        FROM transactions
        WHERE user_id = ? AND substr(date, 1, 7) = ? AND type = 'expense'
        GROUP BY category COLLATE NOCASE ORDER BY total_cents DESC`
      ).all(userId, month);
      const budget = stmts.budgetByMonth.get(userId, month);
      out.budget = budget ? {
        month,
        amount_cents: budget.amount_cents,
        spent_cents: out.expense_cents,
        remaining_cents: budget.amount_cents - out.expense_cents,
        percent_used: Math.round((out.expense_cents / budget.amount_cents) * 1000) / 10,
      } : null;
      return out;
    },
    setBudget(userId, month, amountCents) {
      stmts.upsertBudget.run(userId, month, amountCents);
      return stmts.budgetByMonth.get(userId, month);
    },
    getBudget(userId, month) { return stmts.budgetByMonth.get(userId, month) || null; },
    categories(userId) {
      return db.prepare(
        'SELECT DISTINCT category FROM transactions WHERE user_id = ? ORDER BY category COLLATE NOCASE'
      ).all(userId).map((r) => r.category);
    },
  };
}

/** Create the demo account with sample transactions + a budget if missing. */
function seedDemo(store) {
  if (store.findUserByEmail(DEMO_EMAIL)) return false;
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const user = store.createUser('Demo Student', DEMO_EMAIL, hash);
  for (const tx of sampleTransactions()) store.createTransaction(user.id, tx);
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  store.setBudget(user.id, month, 1200000); // ₹12,000 monthly budget
  return true;
}

module.exports = { openDatabase, createStore, seedDemo, DEMO_EMAIL, DEMO_PASSWORD };
