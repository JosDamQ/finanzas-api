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

exports.getSummary = asyncHandler(async (req, res) => {
    send(res, 200, 'Resumen del presupuesto.', await budgetService.getSummary(req.params.id, req.user.id));
});

exports.getCurrentSummary = asyncHandler(async (req, res) => {
    const summary = await budgetService.getCurrentSummary(req.user.id);
    send(res, 200, summary ? 'Resumen del mes.' : 'No hay presupuesto para este mes.', summary);
});

exports.payLine = asyncHandler(async (req, res) => {
    send(res, 200, 'Gasto marcado como pagado.', await budgetService.payLine(req.params.id, req.user.id, req.params.expenseId, req.body));
});

exports.unpayLine = asyncHandler(async (req, res) => {
    send(res, 200, 'Gasto marcado como no pagado.', await budgetService.unpayLine(req.params.id, req.user.id, req.params.expenseId));
});
