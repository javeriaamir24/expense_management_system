const schema = (required, properties) =>
  ({ $jsonSchema: { bsonType: 'object', required, properties } });
const text = { bsonType: 'string', minLength: 1 };
const id = { bsonType: 'objectId' };

module.exports = {
  users: schema(['name', 'email', 'password', 'role'], {
    name: text, email: text, password: text, role: { enum: ['admin', 'employee'] }
  }),
  categories: schema(['name', 'remaining'], {
    name: text, remaining: { bsonType: 'number', minimum: 0 }
  }),
  expenses: schema(['userId', 'categoryId', 'title', 'amount', 'date', 'status'], {
    userId: id, categoryId: id, title: text,
    amount: { bsonType: 'number', minimum: 1, maximum: 1000000 },
    date: { bsonType: 'date' },
    status: { enum: ['pending', 'approved'] }
  })
};