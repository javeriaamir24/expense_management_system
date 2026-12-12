const { client, getDb } = require('../../backend/config/db');

async function measure(expenses, userId, label) {
  const plan = await expenses.find({ userId }).explain('executionStats');
  const s = plan.executionStats;
  console.log(label, { docsExamined: s.totalDocsExamined, returned: s.nReturned, ms: s.executionTimeMillis });
}

async function run() {
  await client.connect();
  const expenses = getDb().collection('expenses');
  const { userId } = await expenses.findOne();
  await expenses.dropIndex('userId_1_date_-1').catch(() => {});
  await measure(expenses, userId, 'BEFORE index:');
  await expenses.createIndex({ userId: 1, date: -1 });
  await measure(expenses, userId, 'AFTER index: ');
}

run().catch(console.error).finally(() => client.close());