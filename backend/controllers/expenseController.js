const { client, getDb, ObjectId } = require('../config/db');
const fail = (status, message) => Object.assign(new Error(message), { status });

// Pagination + projection; employees only see their own expenses
async function listExpenses(req, res) {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const filter = req.user.role === 'admin' ? {} : { userId: new ObjectId(req.user.id) };
  if (req.query.status) filter.status = String(req.query.status);
  const items = await getDb().collection('expenses')
    .find(filter, { projection: { title: 1, amount: 1, date: 1, status: 1, categoryId: 1 } })
    .sort({ date: -1 }).skip((page - 1) * 10).limit(10).toArray();
  res.json({ items, page });
}

async function createExpense(req, res) {
  const { title, amount, categoryId, date } = req.body || {};
  const when = new Date(date);
  if (!Number.isFinite(Number(amount)) || isNaN(when)) throw fail(400, 'Enter a valid amount and date');
  // A negative amount is left for the $jsonSchema validator to reject
  await getDb().collection('expenses').insertOne({
    userId: new ObjectId(req.user.id), categoryId: new ObjectId(categoryId),
    title: String(title || ''), amount: Number(amount), date: when, status: 'pending'
  });
  res.status(201).json({ message: 'Expense added' });
}

// Step 1: mark approved. Step 2: deduct budget.
async function approveSteps(id, session) {
  const db = getDb();
  const expense = await db.collection('expenses').findOneAndUpdate(
    { _id: id, status: 'pending' }, { $set: { status: 'approved' } }, { session });
  if (!expense) throw fail(409, 'Already approved by someone else');

  // Concurrency: deduct only if enough money is still there
  const result = await db.collection('categories').updateOne(
    { _id: expense.categoryId, remaining: { $gte: expense.amount } },
    { $inc: { remaining: -expense.amount } }, { session });
  if (!result.matchedCount) throw fail(409, 'Not enough budget. Approval rolled back');
}

// Transaction: both steps succeed, or neither does
async function approveExpense(req, res) {
  const id = new ObjectId(req.params.id);
  await client.withSession((session) =>
    session.withTransaction(() => approveSteps(id, session)));
  res.json({ message: 'Expense approved' });
}

module.exports = { listExpenses, createExpense, approveExpense };