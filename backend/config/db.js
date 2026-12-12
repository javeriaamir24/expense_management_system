const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');

const client = new MongoClient(process.env.MONGO_URI);
const getDb = () => client.db(process.env.DB_NAME);

module.exports = { client, getDb, ObjectId, bcrypt };