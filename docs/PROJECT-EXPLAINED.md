# SpendWise — Project Explained (plain English)

Read this before your viva or any interview. It explains what we built, why,
and how the pieces talk to each other — in simple words.

## What is SpendWise?

A personal expense tracker web app. A user creates an account, logs their
income (pocket money, part-time work) and expenses (food, transport,
shopping), and the app shows:

- this month's **income, expenses and balance**,
- **where the money went** — expenses grouped by category,
- **budget progress** — how much of the monthly budget is used.

Each user sees only their own data. That privacy rule is the heart of the
project.

## Architecture

```
Phone / laptop browser
        │  HTML/CSS/JS pages + fetch() API calls (JSON)
        ▼
Express server (Node.js)          server.js → src/app.js → src/routes.js
        │  requireAuth middleware checks the JWT on protected routes
        ▼
Store layer (all SQL)             src/db.js
        ▼
SQLite database file              users, transactions, budgets tables
```

One server does everything: it serves the web pages from `public/` and the
REST API under `/api/`. There is no separate frontend build step.

## Key ideas, simply

**Password hashing (bcrypt).** We never store the real password. bcrypt turns
it into a one-way hash; at login we hash what you typed and compare hashes.
Even if the database leaks, passwords stay secret.

**JWT (JSON Web Token).** After login the server gives you a signed token —
like a stamped entry pass. The browser sends it back on every request
(automatically, via an httpOnly cookie; API clients can send
`Authorization: Bearer <token>`). The server verifies the signature instead
of looking up a session, so auth is *stateless*.

**Middleware (FR-2).** `requireAuth` in `src/auth.js` sits in front of all
transaction/summary/budget routes. No valid token → `401` before the route
code even runs.

**Per-user isolation (FR-4).** Every SQL query includes `WHERE user_id = ?`
with the id taken from the token — never from the request body. So user B
asking for user A's transaction gets `404 Not found`, exactly as if it did
not exist. This is tested automatically.

**Money as integer paise.** ₹1,500.50 is stored as `150050`. Computers are
bad at decimal fractions (0.1 + 0.2 ≠ 0.3 exactly), so integers keep every
total exact. The API converts back to rupees for display.

**Validation + one error handler.** `src/validate.js` checks every input
(amount > 0, real calendar date, type is income/expense, …) and returns
per-field messages. `src/errors.js` turns any thrown `ApiError` into a clean
JSON response, so routes stay short.

**SQLite instead of MongoDB (FR-5).** The plan said MongoDB/Mongoose, but
Atlas needs account credentials and network setup. Node's built-in SQLite
needs zero setup and deploys anywhere. All database code is isolated in
`src/db.js`, and the README shows the exact Mongoose models to swap in — the
rest of the app would not change. This is a deliberate, defensible choice,
not a shortcut we hide.

## Data-flow journeys

**Register:** form → `POST /api/auth/register` → validate → check email not
taken (409 if it is) → bcrypt-hash password → insert user → issue JWT →
set cookie → dashboard opens.

**Add an expense:** tap **+** → fill amount/category/note/date →
`POST /api/transactions` with cookie → `requireAuth` verifies JWT →
validate (amount → paise) → insert row with your `user_id` → list and
summary refresh.

**Monthly summary:** `GET /api/summary?month=2026-12` → SQL sums income and
expenses for that month, groups expenses by category, loads the month's
budget and computes spent/remaining/percent → frontend draws cards, category
bars and the budget progress bar.

## Functional requirements → code

| Requirement | Where it lives |
|---|---|
| FR-1 Register/login with JWT | `src/routes.js` `/auth/*`, `src/auth.js` |
| FR-2 JWT middleware protecting APIs | `requireAuth` in `src/auth.js`, applied in `src/routes.js` |
| FR-3 Transaction CRUD | `src/routes.js` `/transactions`, store in `src/db.js` |
| FR-4 Per-user data isolation | `user_id` in every query in `src/db.js`; isolation test |
| FR-5 Database integration | `src/db.js` (SQLite; MongoDB swap documented in README) |
| Monthly summary + budget (extra) | `summary()` in `src/db.js`, `/api/summary`, `/api/budget` |

## Database tables

- **users** — id, name, email (unique), password_hash, created_at
- **transactions** — id, user_id (foreign key), type (income/expense),
  amount_cents, category, note, date
- **budgets** — id, user_id, month (`2026-12`), amount_cents,
  unique per (user, month)

## One-paragraph summary (for your report)

SpendWise is a full-stack personal expense tracker built with Node.js and
Express. Users register and log in securely using bcrypt password hashing
and JWT-based authentication, with middleware protecting all financial APIs.
Each user manages income and expense transactions through a REST API, with
strict per-user data isolation enforced in every database query. The app
provides monthly summaries, category-wise spending analysis and budget
tracking, stores money as integer paise for exact calculations, and is
covered by automated tests and deployed on Render with a mobile-first UI.
