const router = require('express').Router();
const { requireLogin, requireAdmin } = require('../middleware/auth');
const { login } = require('../controllers/authController');
const expenses = require('../controllers/expenseController');
const reports = require('../controllers/reportController');
const ai = require('../controllers/aiController');

router.post('/login', login);
router.use(requireLogin);
router.get('/expenses', expenses.listExpenses);
router.post('/expenses', expenses.createExpense);
router.post('/expenses/:id/approve', requireAdmin, expenses.approveExpense);
router.get('/categories', reports.listCategories);
router.post('/categories', requireAdmin, reports.createCategory);
router.post('/categories/:id/budget', requireAdmin, reports.addBudget);
router.get('/report', requireAdmin, reports.categoryReport);
router.post('/ai/parse', ai.parseExpenseAI);
router.get('/ai/insights', ai.getInsightsAI);
router.post('/ai/chat', ai.chatAI);

module.exports = router;