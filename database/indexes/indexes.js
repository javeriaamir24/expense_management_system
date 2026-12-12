async function createIndexes(db) {
  await db.collection('expenses').createIndex({ date: -1 });             // single
  await db.collection('expenses').createIndex({ userId: 1, date: -1 });  // compound
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
}

module.exports = { createIndexes };