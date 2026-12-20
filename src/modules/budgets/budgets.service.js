'use strict';

const BudgetModel = require('./budgets.model');
const { AppError } = require('../../utils/http');

const NOT_FOUND = 'No se encontró el presupuesto.';
const ALREADY_EXISTS = 'Ya tenés un presupuesto para ese mes.';

const rethrowDuplicate = (error) => {
    if (error && error.code === 11000) throw new AppError(409, ALREADY_EXISTS);
    throw error;
};

/** Copia las secciones de un presupuesto dejando todos los gastos como no pagados. */
const cloneSections = (sections) =>
    sections.map((section) => ({
        title: section.title,
        income: section.income,
        savings: section.savings || 0,
        expenses: section.expenses.map((exp) => ({
            name: exp.name,
            amount: exp.amount,
            category: exp.category,
            isPaid: false,
        })),
    }));
exports.cloneSections = cloneSections;

exports.createBudget = async ({ month, year, type, sections, currency }, userId) => {
    if (await BudgetModel.exists({ user: userId, month, year })) {
        throw new AppError(409, ALREADY_EXISTS);
    }
    return BudgetModel.create({ user: userId, month, year, type, sections, currency: currency || 'GTQ' }).catch(
        rethrowDuplicate
    );
};

exports.getBudgets = async (userId, { year } = {}) => {
    const query = { user: userId };
    if (year) query.year = Number(year);
    return BudgetModel.find(query).sort({ year: -1, month: -1 });
};

exports.getBudgetById = async (id, userId) => {
    const budget = await BudgetModel.findOne({ _id: id, user: userId });
    if (!budget) throw new AppError(404, NOT_FOUND);
    return budget;
};

exports.updateBudget = async (id, userId, data) => {
    const budget = await BudgetModel.findOneAndUpdate({ _id: id, user: userId }, data, {
        new: true,
        runValidators: true,
    }).catch(rethrowDuplicate);
    if (!budget) throw new AppError(404, NOT_FOUND);
    return budget;
};

exports.deleteBudget = async (id, userId) => {
    const budget = await BudgetModel.findOneAndDelete({ _id: id, user: userId });
    if (!budget) throw new AppError(404, NOT_FOUND);
};

exports.copyBudget = async ({ sourceBudgetId, targetMonth, targetYear }, userId) => {
    const source = await BudgetModel.findOne({ _id: sourceBudgetId, user: userId });
    if (!source) throw new AppError(404, 'No se encontró el presupuesto que querés copiar.');

    if (await BudgetModel.exists({ user: userId, month: targetMonth, year: targetYear })) {
        throw new AppError(409, ALREADY_EXISTS);
    }

    return BudgetModel.create({
        user: userId,
        month: targetMonth,
        year: targetYear,
        type: source.type,
        sections: cloneSections(source.sections),
        currency: source.currency,
    }).catch(rethrowDuplicate);
};
