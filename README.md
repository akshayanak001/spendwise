# SpendWise — Personal Expense Tracker

SpendWise helps you track where your money goes: log income and expenses,
see a monthly summary with a category breakdown, and watch your spending
against a monthly budget. Built as a Naan Mudhalvan scheme team project and
reworked into a complete, deployable web app.

**Live demo:** _paste your Render URL here after deploying_
**Demo login:** `demo@spendwise.app` / `demo1234` (seeded with sample transactions)

## Features

- **Accounts** — register/login with bcrypt-hashed passwords and JWT sessions
  (httpOnly cookie for the web UI, `Authorization: Bearer` for API clients)
- **Transactions** — full CRUD for income and expenses: amount, category,
  note and date; search plus filter by month, category and type
- **Monthly summary** — income, expenses and balance for any month, with an
  expense breakdown by category (bars included)
- **Budget** — set a monthly budget and see spent / remaining / % used with a
  progress bar that warns at 80% and turns red over budget
- **Per-user isolation** — every query is scoped to the logged-in user;
  another user's transaction looks like it does not exist (404)
- **Exact money math** — amounts are stored as integer paise, so totals are
  never wrong by a floating-point hair
- **Mobile-first UI** — dark, thumb-friendly interface served by Express,
  with a one-tap demo login

## Tech stack

| Layer | Technology |
|---|---|
| Runtime | Node.js ≥ 22.5 |
| Backend | Express 4 (REST API) |
| Auth | bcryptjs (password hashing) + jsonwebtoken (JWT) |
| Database | SQLite via built-in `node:sqlite` (zero setup) |
| Frontend | HTML/CSS/vanilla JS served by Express |
| Tests | `node:test` (9 tests) |
| Hosting | Render free tier (`render.yaml` blueprint) |

> The original plan used MongoDB + Mongoose (FR-5). Atlas needs account
> credentials, so this build ships SQLite with all DB code isolated in
> `src/db.js`. See [Switching to MongoDB](#switching-to-mongodb).

## Run locally

```bash
git clone https://github.com/akshayanak001/spendwise.git
cd spendwise
npm install
npm start          # http://localhost:3000
```

Open http://localhost:3000 and tap **Try the demo account**, or register
your own. Run the tests with `npm test`.

Optional environment variables (see `.env.example`): `PORT`, `JWT_SECRET`,
`JWT_EXPIRES_IN`, `DB_PATH`, `SEED_DEMO`.

## Deploy on Render (free)

1. Push this repo to GitHub.
2. Render Dashboard → **New → Blueprint** → select the `spendwise` repo.
3. **Apply** — `render.yaml` creates the web service (Singapore, free plan,
   `/api/health` health check, auto-generated `JWT_SECRET`).
4. Open the URL Render gives you and paste it into "Live demo" above.

Free-tier notes: the service sleeps after ~15 minutes idle (first load can
take up to a minute) and the SQLite file resets on restart — the demo
account and sample data are re-seeded automatically.

## API reference

All `/api/transactions`, `/api/summary` and `/api/budget` routes require auth
(cookie or Bearer token).

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | `{name, email, password}` → user + token |
| POST | `/api/auth/login` | `{email, password}` → user + token |
| POST | `/api/auth/logout` | Clear session cookie |
| GET | `/api/auth/me` | Current user |
| GET | `/api/transactions?month=2026-12&category=Food&type=expense&search=bus` | List + filter |
| POST | `/api/transactions` | `{type, amount, category, note, date}` |
| GET | `/api/transactions/:id` | One transaction (own only) |
| PUT | `/api/transactions/:id` | Update (partial allowed) |
| DELETE | `/api/transactions/:id` | Delete |
| GET | `/api/summary?month=2026-12` | Income/expense/balance, category breakdown, budget progress |
| GET | `/api/budget?month=2026-12` | Budget for a month |
| PUT | `/api/budget` | `{month, amount}` set/replace budget |

## Project structure

```
server.js            entry point (binds 0.0.0.0:$PORT)
src/app.js           Express app factory (tests use in-memory DB)
src/routes.js        REST routes: auth, transactions, summary, budget
src/auth.js          JWT issue/verify + requireAuth middleware
src/db.js            SQLite schema, store, demo seed (all SQL lives here)
src/validate.js      input validation with per-field errors
src/errors.js        ApiError + centralized error handler
public/              mobile-first frontend (index.html, styles.css, app.js)
tests/app.test.js    9 automated tests
docs/                PROJECT-EXPLAINED.md, VIVA-QUESTIONS.md
```

## Switching to MongoDB

1. Create a free MongoDB Atlas cluster and copy its connection string.
2. `npm install mongoose` and add `MONGODB_URI` to your environment.
3. Rewrite the functions in `src/db.js` with Mongoose models:
   `User { name, email (unique), passwordHash }`,
   `Transaction { userId (ref User), type, amountCents, category, note, date }`,
   `Budget { userId, month, amountCents }` with a unique `{userId, month}` index.
   Summary becomes an aggregation pipeline (`$match` + `$group`).
4. Nothing else changes — routes only call the store functions.

## Resume bullet points

- Built **SpendWise**, a full-stack personal expense tracker (Node.js,
  Express, SQLite) with JWT authentication, bcrypt password hashing and
  per-user data isolation, deployed live on Render.
- Designed a REST API for transaction CRUD with search/filtering, monthly
  income/expense/balance summaries, category-wise spending breakdowns and
  budget tracking with progress indicators.
- Ensured exact financial calculations by storing money as integer paise,
  with server-side validation and centralized error handling.
- Wrote 9 automated tests (auth, CRUD, cross-user isolation, summary math,
  budgets) and a mobile-first responsive UI with a seeded demo account.

## Docs for the team

- [docs/PROJECT-EXPLAINED.md](docs/PROJECT-EXPLAINED.md) — the whole project
  in plain English, mapped to the functional requirements.
- [docs/VIVA-QUESTIONS.md](docs/VIVA-QUESTIONS.md) — likely viva/interview
  questions with short answers.
