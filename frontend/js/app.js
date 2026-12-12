const $ = (id) => document.getElementById(id);
const user = JSON.parse(sessionStorage.getItem('user') || 'null');

let page = 1;
let statusFilter = '';
let categoriesCache = [];
const categoryMap = new Map();

const CAT_ICONS = {
  food: '☕',
  travel: '✈️',
  office: '🖥️',
  utilities: '⚡',
  training: '📚'
};

const LOCAL_KEYWORDS = {
  food: ['coffee', 'latte', 'espresso', 'lunch', 'dinner', 'breakfast', 'meal', 'snack', 'tea', 'pizza', 'food', 'cafe'],
  travel: ['flight', 'uber', 'taxi', 'cab', 'hotel', 'fuel', 'petrol', 'train', 'airport', 'travel', 'trip'],
  office: ['paper', 'printer', 'toner', 'pen', 'desk', 'chair', 'stationery', 'monitor', 'laptop', 'office'],
  utilities: ['electric', 'electricity', 'wifi', 'internet', 'water', 'bill', 'cloud', 'aws', 'phone', 'utilities'],
  training: ['course', 'workshop', 'seminar', 'book', 'certification', 'bootcamp', 'training', 'conference']
};

const formatRs = (value) => 'Rs ' + Math.round(Number(value) || 0).toLocaleString('en-US');

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function show(text, isError = false) {
  const el = $('message');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('has-msg', Boolean(text));
  el.classList.toggle('is-error', Boolean(text) && isError);
}

const run = (task) => task().catch((err) => show(err.message, true));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pulseField(node) {
  if (!node) return;
  node.classList.remove('flash-fill');
  void node.offsetWidth;
  node.classList.add('flash-fill');
}

function applyExpenseDraft(data) {
  if (!data) return;
  if (data.title) {
    $('title').value = data.title;
    pulseField($('title'));
  }
  if (data.amount) {
    $('amount').value = data.amount;
    pulseField($('amount'));
  }
  if (data.categoryId) {
    $('category').value = data.categoryId;
    pulseField($('category'));
  }
  if (data.date) {
    $('date').value = data.date;
    pulseField($('date'));
  }
  syncCategoryUi();
  updateCategorySuggestion();
}

/* ---------- Auth ---------- */
async function login() {
  const data = await api('/login', 'POST', {
    email: $('email').value,
    password: $('password').value
  });
  sessionStorage.setItem('token', data.token);
  sessionStorage.setItem('user', JSON.stringify(data.user));
  location.href = 'dashboard.html';
}

/* ---------- Dashboard Data ---------- */
async function loadCategories() {
  const categories = await api('/categories');
  categoriesCache = categories;
  categoryMap.clear();
  categories.forEach((c) => categoryMap.set(c._id, c));

  const selectedBefore = $('category').value;
  $('category').replaceChildren(...categories.map((c) => {
    const icon = CAT_ICONS[c.name.toLowerCase()] || '🫘';
    return new Option(`${icon} ${c.name} · ${formatRs(c.remaining)} left`, c._id);
  }));
  if (selectedBefore && categoryMap.has(selectedBefore)) {
    $('category').value = selectedBefore;
  } else if (categories.length) {
    $('category').value = categories[0]._id;
  }

  renderCategoryPills(categories);
  syncCategoryUi();

  const maxRemaining = Math.max(100000, ...categories.map((c) => c.remaining));
  $('budgets').replaceChildren(...categories.map((c, idx) => budgetCard(c, maxRemaining, idx)));
}

function renderCategoryPills(categories) {
  const wrap = $('categoryPills');
  if (!wrap) return;
  wrap.replaceChildren(...categories.map((c) => {
    const icon = CAT_ICONS[c.name.toLowerCase()] || '🫘';
    const btn = el('button', 'cat-pill', `${icon} ${c.name}`);
    btn.type = 'button';
    btn.dataset.id = c._id;
    btn.onclick = () => {
      $('category').value = c._id;
      pulseField($('category'));
      syncCategoryUi();
      updateCategorySuggestion();
    };
    return btn;
  }));
}

function syncCategoryUi() {
  const activeId = $('category') ? $('category').value : '';
  document.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === activeId);
  });

  const note = $('categoryBudgetNote');
  if (!note) return;
  const cat = categoryMap.get(activeId);
  if (!cat) {
    note.textContent = '';
    note.className = 'magic-hint';
    return;
  }

  const typedAmount = Number($('amount') ? $('amount').value : 0);
  if (typedAmount > cat.remaining) {
    note.textContent = `⚠ Exceeds ${cat.name} reserve (${formatRs(cat.remaining)} left)`;
    note.className = 'magic-hint warn';
  } else {
    note.textContent = `${cat.name} reserve: ${formatRs(cat.remaining)} available`;
    note.className = 'magic-hint';
  }
}

function budgetCard(category, maxRemaining, idx) {
  const card = el('li', 'budget-card animate-in');
  card.style.setProperty('--delay', idx);

  const top = el('div', 'budget-top');
  const icon = CAT_ICONS[category.name.toLowerCase()] || '🫘';
  const name = el('span', 'budget-name', `${icon} ${category.name}`);
  top.append(name);

  const amount = el('div', 'budget-amount', formatRs(category.remaining));

  const pct = Math.max(4, Math.min(100, Math.round((category.remaining / maxRemaining) * 100)));
  const track = el('div', 'progress-track');
  const fill = el('div', category.remaining < 20000 ? 'progress-fill low' : 'progress-fill');
  fill.style.width = `${pct}%`;
  track.append(fill);

  card.append(top, amount, track);

  if (user.role === 'admin') {
    const btn = el('button', 'btn-ghost btn-sm', '+ Add Rs 10,000');
    btn.type = 'button';
    btn.onclick = () => run(async () => {
      await api(`/categories/${category._id}/budget`, 'POST', { amount: 10000 });
      show(`Added Rs 10,000 to ${category.name} reserve`);
      await refresh();
    });
    card.append(btn);
  }
  return card;
}

async function loadExpenses() {
  const query = new URLSearchParams({ page: String(page) });
  if (statusFilter) query.set('status', statusFilter);
  const { items } = await api('/expenses?' + query.toString());

  if (!items.length) {
    const emptyRow = el('tr');
    const td = el('td', 'empty-state', 'No expenses match this view yet.');
    td.colSpan = 6;
    emptyRow.append(td);
    $('rows').replaceChildren(emptyRow);
  } else {
    $('rows').replaceChildren(...items.map((item, idx) => expenseRow(item, idx)));
  }

  $('page').textContent = `Page ${page}`;
  $('prev').disabled = page === 1;
  $('next').disabled = items.length < 10;
}

function expenseRow(item, idx) {
  const row = el('tr', 'animate-in');
  row.style.setProperty('--delay', Math.min(idx, 8));

  const cat = item.categoryId ? categoryMap.get(item.categoryId) : null;
  const catName = cat ? cat.name : 'General';

  const titleTd = el('td', '', item.title);
  const catTd = el('td');
  catTd.append(el('span', 'cat-tag', catName));

  const amountTd = el('td', '', formatRs(item.amount));
  const dateTd = el('td', '', item.date.slice(0, 10));

  const statusTd = el('td');
  const badge = el('span', `status-badge ${item.status}`, item.status);
  statusTd.append(badge);

  if (item.status === 'pending' && cat && item.amount > cat.remaining) {
    statusTd.append(el('span', 'risk-tag', 'Exceeds budget'));
  }

  const actionTd = el('td');
  if (user.role === 'admin' && item.status === 'pending') {
    const approveBtn = el('button', 'btn-approve', 'Approve');
    approveBtn.type = 'button';
    approveBtn.onclick = () => run(async () => {
      const result = await api(`/expenses/${item._id}/approve`, 'POST');
      show(result.message);
      await refresh();
    });
    actionTd.append(approveBtn);
  } else {
    actionTd.textContent = '—';
  }

  row.append(titleTd, catTd, amountTd, dateTd, statusTd, actionTd);
  return row;
}

async function loadReport() {
  if (user.role !== 'admin') return;
  const rows = await api('/report');
  $('report').hidden = false;
  const maxTotal = Math.max(1, ...rows.map((r) => r.total));

  $('totals').replaceChildren(...rows.map((r) => {
    const li = el('li', 'report-item');
    const head = el('div', 'report-head');
    const left = el('strong', '', `${CAT_ICONS[r.name.toLowerCase()] || '☕'} ${r.name}`);
    const right = el('span', 'report-meta', `${formatRs(r.total)} · ${r.count} expenses`);
    head.append(left, right);

    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${Math.max(4, Math.round((r.total / maxTotal) * 100))}%`;
    track.append(fill);

    li.append(head, track);
    return li;
  }));
}

async function loadAiInsights() {
  const data = await api('/ai/insights');

  $('kpiRemaining').textContent = formatRs(data.totalRemaining);
  $('kpiCatCount').textContent = `Across ${categoriesCache.length || 5} categories`;
  $('kpiApproved').textContent = formatRs(data.approvedTotal);
  $('kpiApprovedCount').textContent = `${data.approvedCount} approved items`;
  $('kpiPending').textContent = formatRs(data.pendingTotal);
  $('kpiPendingCount').textContent = `${data.pendingCount} awaiting approval`;
  $('kpiHealth').textContent = `${data.healthScore}/100`;
  $('kpiHealthLabel').textContent = data.roastLabel;

  $('aiSummary').textContent = data.summary;
  $('aiScoreBadge').textContent = `Health: ${data.healthScore}/100`;

  $('aiInsightsGrid').replaceChildren(...data.insights.map((ins) => {
    const card = el('article', ins.type === 'warning' ? 'insight-card is-warning' : 'insight-card');
    card.append(
      el('div', 'insight-title', ins.title),
      el('div', 'insight-metric', ins.metric),
      el('p', 'insight-detail', ins.detail)
    );
    return card;
  }));

  renderPromptPills(data.suggestedPrompts || []);
}

function renderPromptPills(prompts) {
  const wrap = $('aiPromptPills');
  if (!wrap) return;
  wrap.replaceChildren(...prompts.map((prompt) => {
    const btn = el('button', 'prompt-pill', prompt);
    btn.type = 'button';
    btn.onclick = () => sendChatMessage(prompt);
    return btn;
  }));
}

/* ---------- AI Smart Parse & Title Auto-Suggest ---------- */
async function parseSmartExpense() {
  const text = $('aiParseInput').value.trim();
  if (!text) return;
  $('aiParseStatus').textContent = 'Brewing expense fields with AI…';
  const parsed = await api('/ai/parse', 'POST', { text });
  applyExpenseDraft(parsed);
  $('aiParseStatus').textContent = `✦ ${parsed.reason} (${parsed.confidence}% confidence)`;
}

function updateCategorySuggestion() {
  const hintWrap = $('aiCategoryHint');
  if (!hintWrap || !categoriesCache.length) return;
  const text = $('title').value.toLowerCase();
  if (text.trim().length < 3) {
    hintWrap.hidden = true;
    return;
  }

  let matched = null;
  for (const cat of categoriesCache) {
    const key = cat.name.toLowerCase();
    const kws = LOCAL_KEYWORDS[key] || [key];
    if (text.includes(key) || kws.some((kw) => text.includes(kw))) {
      matched = cat;
      break;
    }
  }

  if (!matched || $('category').value === matched._id) {
    hintWrap.hidden = true;
    return;
  }

  const pill = el('button', 'ai-suggest-pill', `✦ AI suggests "${matched.name}" · Apply`);
  pill.type = 'button';
  pill.onclick = () => {
    $('category').value = matched._id;
    pulseField($('category'));
    syncCategoryUi();
    hintWrap.hidden = true;
  };
  hintWrap.replaceChildren(pill);
  hintWrap.hidden = false;
}

/* ---------- Barista AI Chat ---------- */
function toggleDrawer(open) {
  const drawer = $('aiDrawer');
  if (!drawer) return;
  drawer.hidden = open !== undefined ? !open : !drawer.hidden;
  if (!drawer.hidden) $('aiChatInput').focus();
}

function appendChatBubble(role, text, highlights = [], action = null) {
  const box = $('aiMessages');
  const bubble = el('div', `chat-bubble ${role}`);
  const p = el('div', '', text);
  bubble.append(p);

  if (highlights.length) {
    const chips = el('div', 'chat-highlights');
    highlights.forEach((h) => chips.append(el('span', 'chat-chip', h)));
    bubble.append(chips);
  }

  if (action && action.type === 'prefill_expense') {
    const applyBtn = el('button', 'btn-accent btn-sm', 'Load into Expense Form');
    applyBtn.type = 'button';
    applyBtn.style.marginTop = '0.55rem';
    applyBtn.onclick = () => {
      applyExpenseDraft(action.data);
      $('expenseForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
      show('AI draft loaded into the expense form');
    };
    bubble.append(applyBtn);
  }

  box.append(bubble);
  box.scrollTop = box.scrollHeight;
}

async function sendChatMessage(overrideText) {
  const input = $('aiChatInput');
  const text = (overrideText !== undefined ? overrideText : input.value).trim();
  if (!text) return;
  if (overrideText === undefined) input.value = '';

  appendChatBubble('user', text);
  try {
    const res = await api('/ai/chat', 'POST', { message: text });
    appendChatBubble('bot', res.reply, res.highlights || [], res.action || null);
  } catch (err) {
    appendChatBubble('bot', `Oops: ${err.message}`);
  }
}

/* ---------- Expense Creation & Refresh ---------- */
async function addExpense() {
  const categoryId = $('category').value;
  if (!categoryId) {
    show('Please select an expense category first', true);
    return;
  }
  await api('/expenses', 'POST', {
    title: $('title').value,
    amount: $('amount').value,
    categoryId,
    date: $('date').value
  });
  show('Expense added successfully');
  $('expenseForm').reset();
  if (categoriesCache.length) $('category').value = categoryId;
  $('date').value = todayIso();
  $('aiCategoryHint').hidden = true;
  syncCategoryUi();
  await refresh();
}

async function createCategory() {
  const name = $('newCatName').value.trim();
  const remaining = $('newCatBudget').value;
  const result = await api('/categories', 'POST', { name, remaining });
  show(result.message);
  $('newCategoryForm').reset();
  $('newCategoryForm').hidden = true;
  await refresh();
  if (result.category && result.category._id) {
    $('category').value = result.category._id;
    syncCategoryUi();
  }
}

const refresh = async () => {
  await loadCategories();
  await Promise.all([loadExpenses(), loadReport(), loadAiInsights()]);
};

/* ---------- Boot ---------- */
if ($('loginForm')) {
  $('loginForm').onsubmit = (e) => {
    e.preventDefault();
    run(login);
  };

  document.querySelectorAll('.demo-chip').forEach((chip) => {
    chip.onclick = () => {
      $('email').value = chip.dataset.email;
      $('password').value = chip.dataset.pass;
      pulseField($('email'));
      pulseField($('password'));
      show(`Loaded ${chip.textContent.replace('Fill ', '')} credentials`);
    };
  });

  if ($('togglePassword')) {
    $('togglePassword').onclick = () => {
      const pw = $('password');
      const showing = pw.type === 'text';
      pw.type = showing ? 'password' : 'text';
      $('togglePassword').textContent = showing ? 'Show' : 'Hide';
    };
  }
} else if (!user) {
  location.href = 'index.html';
} else {
  $('welcome').textContent = `Welcome, ${user.name}`;
  if ($('roleBadge')) $('roleBadge').textContent = user.role;
  if ($('date')) $('date').value = todayIso();

  $('expenseForm').onsubmit = (e) => {
    e.preventDefault();
    run(addExpense);
  };

  $('title').oninput = updateCategorySuggestion;
  $('amount').oninput = syncCategoryUi;
  $('category').onchange = () => {
    syncCategoryUi();
    updateCategorySuggestion();
  };

  if (user.role === 'admin' && $('toggleNewCategoryBtn')) {
    $('toggleNewCategoryBtn').hidden = false;
    $('toggleNewCategoryBtn').onclick = () => {
      $('newCategoryForm').hidden = !$('newCategoryForm').hidden;
      if (!$('newCategoryForm').hidden) $('newCatName').focus();
    };
    $('newCategoryForm').onsubmit = (e) => {
      e.preventDefault();
      run(createCategory);
    };
  }

  $('aiParseBtn').onclick = () => run(parseSmartExpense);
  $('aiParseInput').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      run(parseSmartExpense);
    }
  };

  $('refreshAiBtn').onclick = () => run(loadAiInsights);
  $('openAiBtn').onclick = () => toggleDrawer(true);
  $('aiFab').onclick = () => toggleDrawer();
  $('closeAiBtn').onclick = () => toggleDrawer(false);

  $('aiChatForm').onsubmit = (e) => {
    e.preventDefault();
    sendChatMessage();
  };

  document.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.pill-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      statusFilter = btn.dataset.status || '';
      page = 1;
      run(loadExpenses);
    };
  });

  $('logout').onclick = () => {
    sessionStorage.clear();
    location.href = 'index.html';
  };
  $('prev').onclick = () => {
    page--;
    run(loadExpenses);
  };
  $('next').onclick = () => {
    page++;
    run(loadExpenses);
  };

  run(refresh);
}
