const { getDb, ObjectId } = require('../config/db');

async function listCategories(req, res) {
  res.json(await getDb().collection('categories').find().toArray());
}

async function createCategory(req, res) {
  const name = String((req.body || {}).name || '').trim();
  const remaining = Number((req.body || {}).remaining);
  if (!name) return res.status(400).json({ error: 'Enter a category name' });
  if (!Number.isFinite(remaining) || remaining < 0) {
    return res.status(400).json({ error: 'Enter an initial budget of 0 or more' });
  }

  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existing = await getDb().collection('categories').findOne({
    name: { $regex: `^${escaped}$`, $options: 'i' }
  });
  if (existing) return res.status(409).json({ error: `Category "${existing.name}" already exists` });

  const doc = { name, remaining };
  const result = await getDb().collection('categories').insertOne(doc);
  res.status(201).json({ message: `Category "${name}" created`, category: { ...doc, _id: result.insertedId } });
}

async function addBudget(req, res) {
  const extra = Number((req.body || {}).amount);
  if (!(extra > 0)) return res.status(400).json({ error: 'Enter an amount above 0' });
  await getDb().collection('categories').updateOne(
    { _id: new ObjectId(req.params.id) }, { $inc: { remaining: extra } });
  res.json({ message: 'Budget added' });
}

// Aggregation: $match, $group, $sort, $lookup
async function categoryReport(req, res) {
  const rows = await getDb().collection('expenses').aggregate([
    { $match: { status: 'approved' } },
    { $group: { _id: '$categoryId', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
    { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
    { $unwind: '$category' },
    { $project: { _id: 0, name: '$category.name', total: 1, count: 1 } }
  ]).toArray();
  res.json(rows);
}

module.exports = { listCategories, createCategory, addBudget, categoryReport };