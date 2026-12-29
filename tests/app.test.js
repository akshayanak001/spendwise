'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');

let server; let base;
before(async () => {
  const app = createApp({ dbPath: ':memory:' }); // demo seeded by default
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function req(path, { method = 'GET', body, token, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})), headers: res.headers };
}
async function register(email) {
  const r = await req('/api/auth/register', {
    method: 'POST', body: { name: 'Test User', email, password: 'secret1' },
  });
  assert.equal(r.status, 201);
  return r.data.token;
}
const MONTH = '2026-12';

test('health endpoint', async () => {
  const r = await req('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.status, 'ok');
});

test('demo account is seeded and can log in', async () => {
  const r = await req('/api/auth/login', {
    method: 'POST', body: { email: 'demo@spendwise.app', password: 'demo1234' },
  });
  assert.equal(r.status, 200);
  const list = await req('/api/transactions', { token: r.data.token });
  assert.ok(list.data.transactions.length >= 10);
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const s = await req(`/api/summary?month=${month}`, { token: r.data.token });
  assert.ok(s.data.summary.income > 0 && s.data.summary.expense > 0);
  assert.ok(s.data.summary.budget, 'demo budget seeded');
});

test('registration validation and duplicate email', async () => {
  const bad = await req('/api/auth/register', {
    method: 'POST', body: { name: 'A', email: 'nope', password: '123' },
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.details.email && bad.data.details.password);
  await register('dup@example.com');
  const dup = await req('/api/auth/register', {
    method: 'POST', body: { name: 'Other', email: 'dup@example.com', password: 'secret1' },
  });
  assert.equal(dup.status, 409);
});

test('wrong password, missing and bad tokens are rejected', async () => {
  const wrong = await req('/api/auth/login', {
    method: 'POST', body: { email: 'demo@spendwise.app', password: 'wrong-pass' },
  });
  assert.equal(wrong.status, 401);
  assert.equal((await req('/api/transactions')).status, 401);
  assert.equal((await req('/api/transactions', { token: 'garbage' })).status, 401);
});

test('transaction CRUD, filters and summary math', async () => {
  const token = await register('crud@example.com');
  const add = (body) => req('/api/transactions', { method: 'POST', token, body });
  const salary = await add({ type: 'income', amount: 20000, category: 'Pocket money', note: 'Home', date: `${MONTH}-01` });
  assert.equal(salary.status, 201);
  await add({ type: 'expense', amount: 1500.50, category: 'Food', note: 'Mess', date: `${MONTH}-03` });
  const bus = await add({ type: 'expense', amount: 499.50, category: 'Transport', note: 'Bus pass', date: `${MONTH}-04` });
  await add({ type: 'expense', amount: 999, category: 'Food', note: 'November food', date: '2026-11-20' });

  const list = await req(`/api/transactions?month=${MONTH}`, { token });
  assert.equal(list.data.transactions.length, 3);
  const food = await req(`/api/transactions?month=${MONTH}&category=food`, { token });
  assert.equal(food.data.transactions.length, 1);
  const search = await req('/api/transactions?search=bus', { token });
  assert.equal(search.data.transactions.length, 1);

  const s = await req(`/api/summary?month=${MONTH}`, { token });
  assert.equal(s.data.summary.income, 20000);
  assert.equal(s.data.summary.expense, 2000); // 1500.50 + 499.50, exact cents math
  assert.equal(s.data.summary.balance, 18000);
  assert.equal(s.data.summary.by_category[0].category, 'Food');
  assert.equal(s.data.summary.by_category[0].total, 1500.5);

  const id = bus.data.transaction.id;
  const upd = await req(`/api/transactions/${id}`, {
    method: 'PUT', token, body: { amount: 600 },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.transaction.amount, 600);
  assert.equal(upd.data.transaction.category, 'Transport'); // partial update keeps rest

  const del = await req(`/api/transactions/${id}`, { method: 'DELETE', token });
  assert.equal(del.status, 200);
  assert.equal((await req(`/api/transactions/${id}`, { token })).status, 404);
});

test('transaction validation', async () => {
  const token = await register('valid@example.com');
  for (const body of [
    { type: 'gift', amount: 10, date: `${MONTH}-01` },
    { type: 'expense', amount: 0, date: `${MONTH}-01` },
    { type: 'expense', amount: -5, date: `${MONTH}-01` },
    { type: 'expense', amount: 'abc', date: `${MONTH}-01` },
    { type: 'expense', amount: 10, date: '2026-02-30' },
    { type: 'expense', amount: 10, date: '01-12-2026' },
  ]) {
    const r = await req('/api/transactions', { method: 'POST', token, body });
    assert.equal(r.status, 400, JSON.stringify(body));
  }
});

test('per-user isolation: user B cannot see, edit or delete user A data', async () => {
  const a = await register('a@example.com');
  const b = await register('b@example.com');
  const created = await req('/api/transactions', {
    method: 'POST', token: a,
    body: { type: 'expense', amount: 100, category: 'Food', note: 'Secret', date: `${MONTH}-02` },
  });
  const id = created.data.transaction.id;
  assert.equal((await req(`/api/transactions/${id}`, { token: b })).status, 404);
  assert.equal((await req(`/api/transactions/${id}`, {
    method: 'PUT', token: b, body: { amount: 1 },
  })).status, 404);
  assert.equal((await req(`/api/transactions/${id}`, { method: 'DELETE', token: b })).status, 404);
  const bList = await req('/api/transactions', { token: b });
  assert.equal(bList.data.transactions.length, 0);
  const bSummary = await req(`/api/summary?month=${MONTH}`, { token: b });
  assert.equal(bSummary.data.summary.expense, 0);
});

test('budget set, progress and validation', async () => {
  const token = await register('budget@example.com');
  await req('/api/transactions', {
    method: 'POST', token,
    body: { type: 'expense', amount: 3000, category: 'Food', date: `${MONTH}-05` },
  });
  const set = await req('/api/budget', { method: 'PUT', token, body: { month: MONTH, amount: 12000 } });
  assert.equal(set.status, 200);
  const s = await req(`/api/summary?month=${MONTH}`, { token });
  assert.equal(s.data.summary.budget.amount, 12000);
  assert.equal(s.data.summary.budget.spent, 3000);
  assert.equal(s.data.summary.budget.remaining, 9000);
  assert.equal(s.data.summary.budget.percent_used, 25);
  // Updating replaces, does not duplicate.
  await req('/api/budget', { method: 'PUT', token, body: { month: MONTH, amount: 6000 } });
  const s2 = await req(`/api/summary?month=${MONTH}`, { token });
  assert.equal(s2.data.summary.budget.percent_used, 50);
  const bad = await req('/api/budget', { method: 'PUT', token, body: { month: 'Dec', amount: -1 } });
  assert.equal(bad.status, 400);
});

test('cookie session, logout, 404 JSON and homepage', async () => {
  const login = await req('/api/auth/login', {
    method: 'POST', body: { email: 'demo@spendwise.app', password: 'demo1234' },
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.ok(cookie.startsWith('spendwise_token='));
  const me = await req('/api/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'demo@spendwise.app');
  const out = await req('/api/auth/logout', { method: 'POST', cookie });
  assert.equal(out.status, 200);
  assert.equal((await req('/api/nope')).status, 404);
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /SpendWise/);
});
