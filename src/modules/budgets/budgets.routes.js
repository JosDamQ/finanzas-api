'use strict';

const express = require('express');
const budgetController = require('./budgets.controller');
const schemas = require('./budgets.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody, validateQuery } = require('../../middleware/validate');

const router = express.Router();

router.use(requireAuth);

router.post('/', validateBody(schemas.createBudget), budgetController.createBudget);
router.post('/copy', validateBody(schemas.copyBudget), budgetController.copyBudget);
router.get('/', validateQuery(schemas.listQuery), budgetController.getBudgets);
router.get('/current/summary', budgetController.getCurrentSummary);
router.get('/:id/summary', budgetController.getSummary);
router.post('/:id/expenses/:expenseId/pay', validateBody(schemas.payLine), budgetController.payLine);
router.post('/:id/expenses/:expenseId/unpay', budgetController.unpayLine);
router.get('/:id', budgetController.getBudgetById);
router.put('/:id', validateBody(schemas.createBudget), budgetController.updateBudget);
router.delete('/:id', budgetController.deleteBudget);

module.exports = router;
