const path = require('path');
const { client } = require('./config/db');
const express = require('express');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use('/api', require('./routes/api'));

// One place for all errors, so a wrong input never crashes the server
app.use((err, req, res, next) => {
  if (err.code === 121) return res.status(400).json({ error: 'Rejected by database validator' });
  if (err.name === 'BSONError') return res.status(400).json({ error: 'Invalid ID' });
  console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
});

client.connect()
  .then(() => app.listen(process.env.PORT || 3000, () => console.log('Server started')))
  .catch((err) => console.error('Database connection failed:', err.message));