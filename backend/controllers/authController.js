const jwt = require('jsonwebtoken');
const { getDb, bcrypt } = require('../config/db');

async function login(req, res) {
  const { email, password } = req.body || {};
  const user = await getDb().collection('users').findOne({ email: String(email) });
  const valid = user && await bcrypt.compare(String(password), user.password);
  if (!valid) return res.status(401).json({ error: 'Wrong email or password' });

  const payload = { id: user._id.toString(), role: user.role, name: user.name };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '3h' });
  res.json({ token, user: payload });
}

module.exports = { login };