'use strict';
/* SpendWise frontend: talks to the REST API in src/routes.js.
   Auth rides on the httpOnly cookie the server sets at login. */
const $ = (id) => document.getElementById(id);
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const EXPENSE_CATS = ['Food', 'Transport', 'Shopping', 'Hostel & rent', 'Education',
  'Entertainment', 'Recharge & bills', 'Health', 'Other'];
const INCOME_CATS = ['Pocket money', 'Part-time', 'Scholarship', 'Gift', 'Other'];

let mode = 'login';
let txType = 'expense';
let editingId = null;

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
$('monthInput').value = currentMonth();

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.details ? Object.values(data.details).join(' ') : '';
    throw new Error(detail || data.error || 'Something went wrong.');
  }
  return data;
}

function showApp(user) {
  $('authView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  $('userBar').classList.remove('hidden');
  $('addBtn').classList.remove('hidden');
  $('userName').textContent = user.name;
  refresh();
}
function showAuth() {
  $('authView').classList.remove('hidden');
  $('appView').classList.add('hidden');
  $('userBar').classList.add('hidden');
  $('addBtn').classList.add('hidden');
}

// ---- Auth ----
function setMode(next) {
  mode = next;
  $('tabLogin').classList.toggle('active', mode === 'login');
  $('tabRegister').classList.toggle('active', mode === 'register');
  $('nameField').classList.toggle('hidden', mode === 'login');
  $('authSubmit').textContent = mode === 'login' ? 'Log in' : 'Create account';
  $('authError').classList.add('hidden');
}
$('tabLogin').onclick = () => setMode('login');
$('tabRegister').onclick = () => setMode('register');

$('authForm').onsubmit = async (e) => {
  e.preventDefault();
  const body = { email: $('authEmail').value, password: $('authPassword').value };
  if (mode === 'register') body.name = $('authName').value;
  try {
    const { user } = await api(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(body) });
    showApp(user);
  } catch (err) {
    $('authError').textContent = err.message;
    $('authError').classList.remove('hidden');
  }
};
$('demoBtn').onclick = async () => {
  try {
    const { user } = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'demo@spendwise.app', password: 'demo1234' }),
    });
    showApp(user);
  } catch (err) {
    $('authError').textContent = err.message;
    $('authError').classList.remove('hidden');
  }
};
$('logoutBtn').onclick = async () => {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  showAuth();
};

// ---- Data ----
async function refresh() {
  const month = $('monthInput').value || currentMonth();
  const params = new URLSearchParams({ month });
  if ($('searchInput').value.trim()) params.set('search', $('searchInput').value.trim());
  if ($('typeFilter').value) params.set('type', $('typeFilter').value);
  if ($('categoryFilter').value) params.set('category', $('categoryFilter').value);
  const [{ summary }, { transactions, categories }] = await Promise.all([
    api(`/api/summary?month=${month}`),
    api(`/api/transactions?${params}`),
  ]);
  renderSummary(summary);
  renderCategories(categories);
  renderList(transactions);
}

function renderSummary(s) {
  $('statBalance').textContent = inr(s.balance);
  $('statIncome').textContent = inr(s.income);
  $('statExpense').textContent = inr(s.expense);
  const bar = $('budgetBar');
  if (s.budget) {
    const pct = Math.min(s.budget.percent_used, 100);
    bar.style.width = pct + '%';
    bar.className = 'progress-fill' + (s.budget.percent_used > 100 ? ' over'
      : s.budget.percent_used >= 80 ? ' warn' : '');
    $('budgetText').textContent =
      `${inr(s.budget.spent)} of ${inr(s.budget.amount)} used (${s.budget.percent_used}%) · ` +
      (s.budget.remaining >= 0 ? `${inr(s.budget.remaining)} left` : `${inr(-s.budget.remaining)} over budget!`);
  } else {
    bar.style.width = '0%';
    $('budgetText').textContent = 'No budget set for this month. Tap "Set budget" to add one.';
  }
  const max = Math.max(1, ...s.by_category.map((c) => c.total));
  $('categoryList').innerHTML = s.by_category.length
    ? s.by_category.map((c) => `
      <div class="cat-row">
        <span>${escapeHtml(c.category)} <span class="muted small">× ${c.n}</span></span>
        <strong>${inr(c.total)}</strong>
        <div class="cat-bar"><div style="width:${Math.round((c.total / max) * 100)}%"></div></div>
      </div>`).join('')
    : '<p class="muted small">No expenses this month yet.</p>';
}

function renderCategories(categories) {
  const filter = $('categoryFilter');
  const selected = filter.value;
  filter.innerHTML = '<option value="">All categories</option>' +
    categories.map((c) => `<option>${escapeHtml(c)}</option>`).join('');
  filter.value = selected;
  const all = [...new Set([...EXPENSE_CATS, ...INCOME_CATS, ...categories])];
  $('categoryOptions').innerHTML = all.map((c) => `<option value="${escapeHtml(c)}">`).join('');
}

function renderList(transactions) {
  $('emptyState').classList.toggle('hidden', transactions.length > 0);
  $('txList').innerHTML = transactions.map((tx) => `
    <button class="tx" type="button" data-id="${tx.id}">
      <span>
        <span class="note">${escapeHtml(tx.note || tx.category)}</span><br>
        <span class="meta">${escapeHtml(tx.category)} · ${tx.date}</span>
      </span>
      <span class="amount ${tx.type}">${tx.type === 'income' ? '+' : '−'}${inr(tx.amount)}</span>
    </button>`).join('');
  for (const el of document.querySelectorAll('.tx')) {
    el.onclick = () => openTxDialog(transactions.find((t) => t.id === Number(el.dataset.id)));
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ---- Filters / month ----
for (const id of ['searchInput', 'typeFilter', 'categoryFilter', 'monthInput']) {
  $(id).addEventListener('input', () => refresh().catch(() => {}));
  $(id).addEventListener('change', () => refresh().catch(() => {}));
}
function shiftMonth(delta) {
  const [y, m] = ($('monthInput').value || currentMonth()).split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  $('monthInput').value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  refresh().catch(() => {});
}
$('prevMonth').onclick = () => shiftMonth(-1);
$('nextMonth').onclick = () => shiftMonth(1);

// ---- Transaction dialog ----
function setTxType(type) {
  txType = type;
  $('typeExpense').classList.toggle('active', type === 'expense');
  $('typeIncome').classList.toggle('active', type === 'income');
}
$('typeExpense').onclick = () => setTxType('expense');
$('typeIncome').onclick = () => setTxType('income');

function openTxDialog(tx = null) {
  editingId = tx ? tx.id : null;
  $('txDialogTitle').textContent = tx ? 'Edit transaction' : 'Add transaction';
  setTxType(tx ? tx.type : 'expense');
  $('txAmount').value = tx ? tx.amount : '';
  $('txCategory').value = tx ? tx.category : '';
  $('txNote').value = tx ? tx.note : '';
  $('txDate').value = tx ? tx.date : new Date().toISOString().slice(0, 10);
  $('txDelete').classList.toggle('hidden', !tx);
  $('txError').classList.add('hidden');
  $('txDialog').showModal();
}
$('addBtn').onclick = () => openTxDialog();
$('txCancel').onclick = () => $('txDialog').close();

$('txForm').onsubmit = async (e) => {
  e.preventDefault();
  const body = {
    type: txType,
    amount: $('txAmount').value,
    category: $('txCategory').value || 'Other',
    note: $('txNote').value,
    date: $('txDate').value,
  };
  try {
    if (editingId) {
      await api(`/api/transactions/${editingId}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      await api('/api/transactions', { method: 'POST', body: JSON.stringify(body) });
    }
    $('txDialog').close();
    refresh();
  } catch (err) {
    $('txError').textContent = err.message;
    $('txError').classList.remove('hidden');
  }
};
$('txDelete').onclick = async () => {
  if (!editingId || !confirm('Delete this transaction?')) return;
  await api(`/api/transactions/${editingId}`, { method: 'DELETE' });
  $('txDialog').close();
  refresh();
};

// ---- Budget dialog ----
$('editBudgetBtn').onclick = () => {
  $('budgetMonthLabel').textContent = $('monthInput').value || currentMonth();
  $('budgetError').classList.add('hidden');
  $('budgetDialog').showModal();
};
$('budgetCancel').onclick = () => $('budgetDialog').close();
$('budgetForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/budget', {
      method: 'PUT',
      body: JSON.stringify({ month: $('monthInput').value || currentMonth(), amount: $('budgetAmount').value }),
    });
    $('budgetDialog').close();
    refresh();
  } catch (err) {
    $('budgetError').textContent = err.message;
    $('budgetError').classList.remove('hidden');
  }
};

// ---- Boot: restore session if the cookie is still valid ----
api('/api/auth/me').then(({ user }) => showApp(user)).catch(showAuth);
