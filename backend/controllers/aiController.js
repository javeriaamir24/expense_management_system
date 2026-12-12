const { getDb, ObjectId } = require('../config/db');

const CATEGORY_KEYWORDS = {
  food: ['food', 'coffee', 'espresso', 'latte', 'tea', 'lunch', 'dinner', 'breakfast', 'meal', 'snack', 'pizza', 'burger', 'cafe', 'restaurant', 'catering', 'groceries', 'drink', 'bakery'],
  travel: ['travel', 'flight', 'uber', 'careem', 'taxi', 'cab', 'hotel', 'fuel', 'petrol', 'diesel', 'gas', 'train', 'bus', 'ticket', 'airport', 'trip', 'mileage', 'parking', 'toll'],
  office: ['office', 'paper', 'printer', 'toner', 'pen', 'desk', 'chair', 'stationery', 'monitor', 'keyboard', 'mouse', 'laptop', 'supplies', 'notebook', 'folder', 'hardware'],
  utilities: ['utilities', 'utility', 'electricity', 'electric', 'wifi', 'internet', 'water', 'phone', 'mobile', 'bill', 'cloud', 'aws', 'hosting', 'server', 'domain', 'software', 'subscription'],
  training: ['training', 'course', 'workshop', 'seminar', 'conference', 'book', 'certification', 'bootcamp', 'tutorial', 'udemy', 'coursera', 'coaching', 'learning', 'education']
};

function formatRs(n) {
  return 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-US');
}

function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseNaturalExpense(rawText, categories) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  const lower = text.toLowerCase();

  // Extract date
  const now = new Date();
  let parsedDate = new Date(now);
  let dateMatched = '';
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const candidate = new Date(isoMatch[1]);
    if (!isNaN(candidate)) {
      parsedDate = candidate;
      dateMatched = isoMatch[0];
    }
  } else if (/\byesterday\b/i.test(lower)) {
    parsedDate.setDate(parsedDate.getDate() - 1);
    dateMatched = 'yesterday';
  } else if (/\btoday\b/i.test(lower)) {
    dateMatched = 'today';
  } else {
    const daysAgoMatch = lower.match(/\b(\d+)\s+days?\s+ago\b/);
    if (daysAgoMatch) {
      parsedDate.setDate(parsedDate.getDate() - Number(daysAgoMatch[1]));
      dateMatched = daysAgoMatch[0];
    }
  }

  // Extract amount (supports "rs 2,500", "2.5k", "1500")
  let amount = null;
  let amountMatched = '';
  const kMatch = text.match(/(?:rs\.?|pkr|\$)?\s*(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    amount = Math.round(Number(kMatch[1]) * 1000);
    amountMatched = kMatch[0];
  } else {
    const withoutDates = isoMatch ? text.replace(isoMatch[0], ' ') : text;
    const numMatch = withoutDates.match(/(?:rs\.?|pkr|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/i);
    if (numMatch) {
      amount = Math.round(Number(numMatch[1].replace(/,/g, '')));
      amountMatched = numMatch[0];
    }
  }

  // Match best category from live DB categories
  let matchedCat = categories[0] || null;
  let bestScore = 0;
  let matchedReason = 'Default category';

  for (const cat of categories) {
    const catKey = cat.name.toLowerCase();
    let score = 0;
    let trigger = '';
    if (lower.includes(catKey)) {
      score += 5;
      trigger = cat.name;
    }
    const keywords = CATEGORY_KEYWORDS[catKey] || [catKey];
    for (const kw of keywords) {
      if (new RegExp(`\\b${kw}\\b`, 'i').test(lower)) {
        score += 3;
        if (!trigger) trigger = kw;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      matchedCat = cat;
      matchedReason = trigger ? `Matched "${trigger}" → ${cat.name}` : cat.name;
    }
  }

  // Clean title
  let title = text;
  if (amountMatched) title = title.replace(amountMatched, ' ');
  if (dateMatched) title = title.replace(new RegExp(dateMatched.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  title = title
    .replace(/\b(add\s+expense|log|spent|paid|for|on|at|rs\.?|pkr)\b/gi, ' ')
    .replace(/[:\-–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) {
    title = matchedCat ? `${matchedCat.name} Expense` : 'Coffee Expense';
  } else {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }

  const confidence = Math.min(98, 55 + (amount ? 20 : 0) + (bestScore > 0 ? 20 : 5));

  return {
    title,
    amount: amount && amount > 0 ? amount : '',
    categoryId: matchedCat ? matchedCat._id.toString() : '',
    categoryName: matchedCat ? matchedCat.name : '',
    date: toIsoDate(parsedDate),
    confidence,
    reason: `${matchedReason}${amount ? ` · ${formatRs(amount)}` : ''}`
  };
}

async function gatherContext(user) {
  const db = getDb();
  const scopeMatch = user.role === 'admin' ? {} : { userId: new ObjectId(user.id) };

  const [categories, categoryStats, overallStats, recentExpenses] = await Promise.all([
    db.collection('categories').find().toArray(),
    db.collection('expenses').aggregate([
      { $match: scopeMatch },
      {
        $group: {
          _id: { categoryId: '$categoryId', status: '$status' },
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]).toArray(),
    db.collection('expenses').aggregate([
      { $match: scopeMatch },
      {
        $group: {
          _id: '$status',
          total: { $sum: '$amount' },
          count: { $sum: 1 },
          avg: { $avg: '$amount' },
          max: { $max: '$amount' }
        }
      }
    ]).toArray(),
    db.collection('expenses')
      .find(scopeMatch, { projection: { title: 1, amount: 1, date: 1, status: 1, categoryId: 1 } })
      .sort({ date: -1 })
      .limit(5)
      .toArray()
  ]);

  const catMap = new Map();
  for (const c of categories) {
    catMap.set(c._id.toString(), {
      _id: c._id.toString(),
      name: c.name,
      remaining: c.remaining,
      approvedTotal: 0,
      approvedCount: 0,
      pendingTotal: 0,
      pendingCount: 0
    });
  }

  for (const row of categoryStats) {
    const entry = catMap.get(row._id.categoryId.toString());
    if (!entry) continue;
    if (row._id.status === 'approved') {
      entry.approvedTotal = row.total;
      entry.approvedCount = row.count;
    } else {
      entry.pendingTotal = row.total;
      entry.pendingCount = row.count;
    }
  }

  const enrichedCategories = Array.from(catMap.values());
  const approvedOverall = overallStats.find((s) => s._id === 'approved') || { total: 0, count: 0, avg: 0, max: 0 };
  const pendingOverall = overallStats.find((s) => s._id === 'pending') || { total: 0, count: 0, avg: 0, max: 0 };
  const totalRemaining = enrichedCategories.reduce((sum, c) => sum + c.remaining, 0);

  return {
    categories,
    enrichedCategories,
    approvedOverall,
    pendingOverall,
    totalRemaining,
    recentExpenses
  };
}

function buildInsightsPayload(ctx, user) {
  const { enrichedCategories, approvedOverall, pendingOverall, totalRemaining } = ctx;
  const sortedByRemaining = [...enrichedCategories].sort((a, b) => a.remaining - b.remaining);
  const lowestCat = sortedByRemaining[0];
  const topSpendCat = [...enrichedCategories].sort((a, b) => b.approvedTotal - a.approvedTotal)[0];
  const crunchCats = enrichedCategories.filter((c) => c.pendingTotal > c.remaining);

  // Health score: starts at 92, adjusts for low budgets or pending crunch
  let healthScore = 92;
  if (crunchCats.length > 0) healthScore -= crunchCats.length * 14;
  if (lowestCat && lowestCat.remaining < 15000) healthScore -= 10;
  if (pendingOverall.count > approvedOverall.count && pendingOverall.count > 5) healthScore -= 6;
  healthScore = Math.max(25, Math.min(99, healthScore));

  let roastLabel = 'Golden Crema · Optimal';
  if (healthScore < 60) roastLabel = 'Dark Roast · Attention Needed';
  else if (healthScore < 80) roastLabel = 'Medium Roast · Balanced';

  const insights = [];

  if (crunchCats.length > 0) {
    const first = crunchCats[0];
    insights.push({
      type: 'warning',
      title: 'Pending Budget Crunch Detected',
      metric: `${first.name}: ${formatRs(first.pendingTotal)} pending`,
      detail: `Pending requests in ${first.name} exceed remaining budget (${formatRs(first.remaining)}). Top up budget before bulk approving.`
    });
  } else if (lowestCat) {
    insights.push({
      type: lowestCat.remaining < 20000 ? 'warning' : 'highlight',
      title: 'Lowest Category Reserve',
      metric: `${lowestCat.name}: ${formatRs(lowestCat.remaining)}`,
      detail: `${lowestCat.name} currently holds the tightest remaining reserve across ${enrichedCategories.length} active categories.`
    });
  }

  if (topSpendCat && topSpendCat.approvedTotal > 0) {
    const share = approvedOverall.total > 0
      ? Math.round((topSpendCat.approvedTotal / approvedOverall.total) * 100)
      : 0;
    insights.push({
      type: 'highlight',
      title: user.role === 'admin' ? 'Top Organizational Spend' : 'Your Top Spending Category',
      metric: `${topSpendCat.name} · ${share}% share`,
      detail: `${formatRs(topSpendCat.approvedTotal)} approved across ${topSpendCat.approvedCount} expenses (avg ${formatRs(approvedOverall.avg)}).`
    });
  }

  insights.push({
    type: 'tip',
    title: 'Pending Queue Forecast',
    metric: `${pendingOverall.count} pending (${formatRs(pendingOverall.total)})`,
    detail: totalRemaining >= pendingOverall.total
      ? `Total reserves (${formatRs(totalRemaining)}) comfortably cover all ${pendingOverall.count} pending items.`
      : `Pending total exceeds combined category reserves by ${formatRs(pendingOverall.total - totalRemaining)}.`
  });

  const summary = user.role === 'admin'
    ? `Monitoring ${formatRs(totalRemaining)} across ${enrichedCategories.length} budgets with ${pendingOverall.count} pending approvals.`
    : `You have ${approvedOverall.count} approved and ${pendingOverall.count} pending expenses totaling ${formatRs(approvedOverall.total + pendingOverall.total)}.`;

  const suggestedPrompts = [
    'Give me a budget health summary',
    'Which category is spending the most?',
    'Are there any budget crunch risks?',
    'Add expense: Team coffee 1800 today'
  ];

  return {
    healthScore,
    roastLabel,
    summary,
    totalRemaining,
    approvedTotal: approvedOverall.total,
    approvedCount: approvedOverall.count,
    pendingTotal: pendingOverall.total,
    pendingCount: pendingOverall.count,
    insights,
    suggestedPrompts
  };
}

async function parseExpenseAI(req, res) {
  const { text } = req.body || {};
  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: 'Enter a short description to parse with AI' });
  }
  const categories = await getDb().collection('categories').find().toArray();
  const parsed = parseNaturalExpense(text, categories);
  res.json(parsed);
}

async function getInsightsAI(req, res) {
  const ctx = await gatherContext(req.user);
  res.json(buildInsightsPayload(ctx, req.user));
}

async function chatAI(req, res) {
  const message = String((req.body || {}).message || '').trim();
  if (!message) return res.status(400).json({ error: 'Please type a question for Barista AI' });

  const lower = message.toLowerCase();
  const ctx = await gatherContext(req.user);
  const insightsData = buildInsightsPayload(ctx, req.user);
  const { enrichedCategories, approvedOverall, pendingOverall, totalRemaining, recentExpenses } = ctx;

  // Check if user wants to draft/add an expense via chat
  if (/^(add|log|create|record)\b/i.test(lower) || (/\b(spent|paid|bought)\b/i.test(lower) && /\d+/.test(lower))) {
    const parsed = parseNaturalExpense(message, ctx.categories);
    return res.json({
      reply: `I drafted an expense entry for you: "${parsed.title}" (${parsed.amount ? formatRs(parsed.amount) : 'no amount detected'}) under ${parsed.categoryName} for ${parsed.date}. Click below to load it into the form!`,
      highlights: [parsed.reason, `Confidence: ${parsed.confidence}%`],
      action: { type: 'prefill_expense', data: parsed },
      suggestedPrompts: insightsData.suggestedPrompts
    });
  }

  // Specific category inquiry
  const mentionedCat = enrichedCategories.find((c) => lower.includes(c.name.toLowerCase()));
  if (mentionedCat) {
    const canCover = mentionedCat.remaining >= mentionedCat.pendingTotal;
    return res.json({
      reply: `${mentionedCat.name} currently has ${formatRs(mentionedCat.remaining)} remaining in its budget. So far, ${formatRs(mentionedCat.approvedTotal)} is approved (${mentionedCat.approvedCount} items) and ${formatRs(mentionedCat.pendingTotal)} is pending (${mentionedCat.pendingCount} items). ${canCover ? 'Remaining funds can cover all pending requests.' : 'Warning: pending requests exceed the remaining budget!'}`,
      highlights: [
        `Remaining: ${formatRs(mentionedCat.remaining)}`,
        `Approved: ${formatRs(mentionedCat.approvedTotal)}`,
        `Pending: ${formatRs(mentionedCat.pendingTotal)}`
      ],
      suggestedPrompts: insightsData.suggestedPrompts
    });
  }

  // Risk / crunch / pending inquiry
  if (/\b(risk|risks|crunch|pending|approve|approval|approvals|enough|exceed|alert|alerts)\b/i.test(lower)) {
    const crunchCats = enrichedCategories.filter((c) => c.pendingTotal > c.remaining);
    if (crunchCats.length > 0) {
      const names = crunchCats.map((c) => `${c.name} (needs ${formatRs(c.pendingTotal - c.remaining)} more)`).join(', ');
      return res.json({
        reply: `Heads up! ${crunchCats.length} category reserve(s) cannot cover all pending expenses: ${names}. Overall pending queue has ${pendingOverall.count} items totaling ${formatRs(pendingOverall.total)}.`,
        highlights: crunchCats.map((c) => `${c.name}: ${formatRs(c.remaining)} left vs ${formatRs(c.pendingTotal)} pending`),
        suggestedPrompts: insightsData.suggestedPrompts
      });
    }
    return res.json({
      reply: `All budgets look safe for pending approvals! There are ${pendingOverall.count} pending expenses totaling ${formatRs(pendingOverall.total)}, well within the ${formatRs(totalRemaining)} total remaining budget.`,
      highlights: [`Pending: ${pendingOverall.count} items`, `Total Reserves: ${formatRs(totalRemaining)}`],
      suggestedPrompts: insightsData.suggestedPrompts
    });
  }

  // Top spending / report inquiry
  if (/\b(top|most|spend|spending|spent|report|highest|category|categories|average|avg)\b/i.test(lower)) {
    const ranked = [...enrichedCategories].sort((a, b) => b.approvedTotal - a.approvedTotal);
    const top = ranked[0];
    const breakdown = ranked.slice(0, 3).map((c) => `${c.name}: ${formatRs(c.approvedTotal)}`);
    return res.json({
      reply: top
        ? `${top.name} leads approved spending at ${formatRs(top.approvedTotal)} across ${top.approvedCount} expenses. Total approved spend is ${formatRs(approvedOverall.total)} with an average ticket of ${formatRs(approvedOverall.avg)}.`
        : 'No approved spending data is available yet.',
      highlights: breakdown,
      suggestedPrompts: insightsData.suggestedPrompts
    });
  }

  // Recent expenses
  if (/\b(recent|latest|last)\b/i.test(lower)) {
    const list = recentExpenses.map((e) => `${e.title} (${formatRs(e.amount)}, ${e.status})`);
    return res.json({
      reply: list.length
        ? `Here are the ${list.length} most recent expenses in your view:`
        : 'No expenses found yet.',
      highlights: list,
      suggestedPrompts: insightsData.suggestedPrompts
    });
  }

  // Default: Budget health & executive summary
  return res.json({
    reply: `Budget Health Score is ${insightsData.healthScore}/100 (${insightsData.roastLabel}). ${insightsData.summary} Total approved spend stands at ${formatRs(approvedOverall.total)}, with ${formatRs(totalRemaining)} remaining across ${enrichedCategories.length} categories.`,
    highlights: insightsData.insights.map((i) => `${i.title}: ${i.metric}`),
    suggestedPrompts: insightsData.suggestedPrompts
  });
}

module.exports = { parseExpenseAI, getInsightsAI, chatAI };
