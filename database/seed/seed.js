// WARNING: deletes and recreates the collections
const { client, getDb, ObjectId, bcrypt } = require('../../backend/config/db');
const validators = require('../schema/validators');
const { createIndexes } = require('../indexes/indexes');

async function makeUsers() {
  const password = await bcrypt.hash('pass123', 10);
  const user = (name, email, role) => ({ _id: new ObjectId(), name, email, password, role });
  const staff = Array.from({ length: 20 }, (_, i) =>
    user(`Employee ${i + 1}`, `emp${i + 1}@test.com`, 'employee'));
  return [user('Admin', 'admin@test.com', 'admin'), ...staff];
}

function makeExpenses(users, categories) {
  return Array.from({ length: 12000 }, (_, i) => ({
    userId: users[1 + (i % 20)]._id,
    categoryId: categories[i % categories.length]._id,
    title: `Expense ${i + 1}`,
    amount: 100 + Math.floor(Math.random() * 5000),
    date: new Date(Date.now() - i * 3600000),
    status: i % 4 === 0 ? 'pending' : 'approved'
  }));
}

async function seed() {
  await client.connect();
  const db = getDb();
  for (const [name, validator] of Object.entries(validators)) {
    await db.collection(name).drop().catch(() => {});
    await db.createCollection(name, { validator });
  }
  const users = await makeUsers();
  const categories = ['Food', 'Travel', 'Office', 'Utilities', 'Training']
    .map((name) => ({ _id: new ObjectId(), name, remaining: 100000 }));
  await db.collection('users').insertMany(users);
  await db.collection('categories').insertMany(categories);
  await db.collection('expenses').insertMany(makeExpenses(users, categories));
  await createIndexes(db);
  console.log('Seeded 12,000 expenses');
}

seed().catch(console.error).finally(() => client.close());