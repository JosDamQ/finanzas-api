'use strict';

const budgetService = require('./budgets.service');
const { asyncHandler, send } = require('../../utils/http');

exports.createBudget = asyncHandler(async (req, res) => {
    send(res, 201, 'Presupuesto creado.', await budgetService.createBudget(req.body, req.user.id));
});

exports.getBudgets = asyncHandler(async (req, res) => {
    send(res, 200, 'Presupuestos obtenidos.', await budgetService.getBudgets(req.user.id, req.query));
});

exports.getBudgetById = asyncHandler(async (req, res) => {
    send(res, 200, 'Presupuesto obtenido.', await budgetService.getBudgetById(req.params.id, req.user.id));
});

exports.updateBudget = asyncHandler(async (req, res) => {
    send(res, 200, 'Presupuesto guardado.', await budgetService.updateBudget(req.params.id, req.user.id, req.body));
});

exports.deleteBudget = asyncHandler(async (req, res) => {
    await budgetService.deleteBudget(req.params.id, req.user.id);
    send(res, 200, 'Presupuesto eliminado.');
});

exports.copyBudget = asyncHandler(async (req, res) => {
    send(res, 201, 'Presupuesto copiado.', await budgetService.copyBudget(req.body, req.user.id));
});
