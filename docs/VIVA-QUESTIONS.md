# SpendWise — Viva / Interview Questions

Short, honest answers you can actually say. Learn the idea, not the exact words.

**1. What is SpendWise?**
A personal expense tracker. Users log income and expenses, see monthly
summaries and category breakdowns, and track spending against a budget.

**2. What is your tech stack?**
Node.js with Express for the backend and REST API, bcrypt for password
hashing, JWT for authentication, SQLite for the database, and plain
HTML/CSS/JavaScript for a mobile-first frontend. Deployed on Render.

**3. Why Node.js and Express?**
JavaScript on both frontend and backend, huge ecosystem, and Express is a
minimal framework that makes REST APIs and middleware simple.

**4. What is a REST API?**
An API style using HTTP methods on resources: GET to read, POST to create,
PUT to update, DELETE to remove — e.g. `POST /api/transactions`. Data is
exchanged as JSON and the server is stateless.

**5. How does registration and login work? (FR-1)**
On register we validate input, hash the password with bcrypt and store only
the hash. On login we compare the typed password against the hash. If it
matches, we issue a JWT.

**6. What is bcrypt? Why not store passwords directly?**
bcrypt is a one-way hashing algorithm designed to be slow, which makes
brute-force attacks expensive. Storing plain passwords means one database
leak exposes everyone; hashes cannot be reversed.

**7. What is a JWT?**
JSON Web Token — a signed token containing user info (id, name, email) and
an expiry. The server signs it with a secret; any tampering breaks the
signature, so the server can trust it without storing sessions.

**8. Where is the token stored?**
In an httpOnly cookie for the web UI — JavaScript cannot read it, which
protects against XSS token theft. API clients may also send it as an
`Authorization: Bearer` header.

**9. What is middleware? (FR-2)**
A function that runs before the route handler. Our `requireAuth` middleware
verifies the JWT and attaches the user to the request; without a valid
token it returns 401 and the route never runs.

**10. How do you protect one user's data from another? (FR-4)**
The user id always comes from the verified token, and every SQL query
filters by that `user_id`. Another user's transaction returns 404. We have
an automated test proving user B cannot read, edit or delete user A's data.

**11. What CRUD operations does the app support? (FR-3)**
Create, read (list with filters + single), update (partial allowed) and
delete for transactions, plus set/read for monthly budgets.

**12. Why SQLite when the plan said MongoDB? (FR-5)**
MongoDB Atlas needs account credentials and network configuration, which
makes deployment and demos fragile. Node's built-in SQLite needs zero setup.
All DB code is isolated in `src/db.js`, and the README documents the exact
Mongoose models for swapping MongoDB in — routes would not change.

**13. SQL vs NoSQL — which fits this app?**
Our data is structured and relational (users → transactions, budgets) with
aggregation queries (monthly sums, group by category), so SQL fits
naturally. MongoDB would also work with embedded/ referenced documents.

**14. Why store money as integer paise?**
Floating-point decimals are inexact (0.1 + 0.2 ≠ 0.3). Integers are exact,
so ₹1,500.50 + ₹499.50 is always exactly ₹2,000. We convert at the API edge.

**15. How is the monthly summary calculated?**
One SQL query sums amounts grouped by type for the month; another groups
expenses by category. Balance = income − expenses. Budget progress =
expenses ÷ budget × 100.

**16. How do you validate input?**
Server-side validators check email format, password length, amount > 0,
type in (income, expense) and that the date is a real calendar date.
Failures return 400 with per-field messages. We never trust the frontend.

**17. What HTTP status codes do you use?**
200 OK, 201 created, 400 validation error, 401 unauthenticated, 404 not
found (including other users' data), 409 duplicate email, 500 server error.

**18. How does error handling work?**
Routes throw an `ApiError` with a status and message; one centralized error
handler converts it to JSON. Async handlers are wrapped so rejections reach
that handler instead of crashing.

**19. How did you test the app?**
9 automated tests with Node's test runner against an in-memory database:
auth, validation, CRUD, filters, summary math, budget progress, cross-user
isolation, cookie session and logout. Plus a manual smoke test.

**20. How is it deployed?**
A `render.yaml` blueprint: Render builds with `npm install`, starts with
`npm start`, health-checks `/api/health`, and generates the JWT secret.
The server binds `0.0.0.0:$PORT` as cloud hosts require.

**21. What are the free-tier limitations?**
The service sleeps after ~15 minutes idle, and the SQLite file resets on
restart — the demo account re-seeds automatically. For production we would
use MongoDB Atlas or a persistent disk.

**22. What is dotenv / environment variables for?**
Secrets and config (JWT secret, port, DB path) live outside code in
environment variables, so the same code runs locally and in production
without hard-coded secrets.

**23. How would you scale or improve it?**
MongoDB Atlas for persistent data, recurring transactions, charts over
multiple months, export to CSV, password reset by email, and rate limiting
on auth endpoints.

**24. What did you personally learn?**
How authentication really works end to end, why data isolation must be
enforced in every query, exact money handling, and deploying a full-stack
app to the cloud. *(Say this in your own words with one real example.)*

## Quick-fire definitions

| Term | One line |
|---|---|
| API | A contract for programs to talk over HTTP/JSON |
| Middleware | Function running before route handlers |
| Hashing | One-way scramble; cannot be reversed |
| JWT | Signed token proving who you are |
| CRUD | Create, Read, Update, Delete |
| Foreign key | Column linking a row to another table |
| Stateless | Server stores no session; token carries proof |
| Aggregation | Summing/grouping rows, e.g. monthly totals |
