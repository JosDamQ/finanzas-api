'use strict';

const BudgetModel = require('./budgets.model');
const { AppError } = require('../../utils/http');
const { summarizeBudget, sectionIndexFor } = require('./budgetSummary');
const { localDay } = require('../creditCards/cardMath');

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

// ---------- Presupuesto vs. real ----------

const GT = '-06:00';
const monthRange = (year, month) => {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const mm = String(month).padStart(2, '0');
    return {
        from: new Date(`${year}-${mm}-01T00:00:00${GT}`),
        to: new Date(`${year}-${mm}-${String(lastDay).padStart(2, '0')}T23:59:59.999${GT}`),
    };
};

exports.getSummary = async (id, userId) => {
    // Se cargan aquí para evitar dependencias circulares entre módulos.
    const TransactionModel = require('../creditCards/models/transaction.model');
    const CreditCardModel = require('../creditCards/models/creditCard.model');

    const budget = await exports.getBudgetById(id, userId);
    const { from, to } = monthRange(budget.year, budget.month);
    const [movements, cards] = await Promise.all([
        TransactionModel.find({ user: userId, date: { $gte: from, $lte: to } }),
        CreditCardModel.find({ user: userId }, 'exchangeRate'),
    ]);
    const rates = Object.fromEntries(cards.map((c) => [String(c._id), c.exchangeRate]));
    return summarizeBudget(budget, movements, rates);
};

/** Resumen del mes actual y la sección (quincena) en la que estamos. */
exports.getCurrentSummary = async (userId, now = new Date()) => {
    const today = localDay(now);
    const budget = await BudgetModel.findOne({ user: userId, month: today.m + 1, year: today.y });
    if (!budget) return null;
    const summary = await exports.getSummary(budget._id, userId);
    const sectionIndex = Math.min(sectionIndexFor(budget, today.d), summary.sections.length - 1);
    return { ...summary, currentSection: sectionIndex };
};

function findLine(budget, expenseId) {
    for (const section of budget.sections) {
        const line = section.expenses.id(expenseId);
        if (line) return line;
    }
    throw new AppError(404, 'No se encontró ese gasto en el presupuesto.');
}

/**
 * Marcar pagado un renglón del presupuesto y registrar el movimiento
 * (así no se registra dos veces). Si el renglón es Q0 solo se marca.
 */
exports.payLine = async (id, userId, expenseId, data = {}) => {
    const movements = require('../movements/movements.service');
    const budget = await exports.getBudgetById(id, userId);
    const line = findLine(budget, expenseId);
    if (line.isPaid) throw new AppError(400, 'Ese gasto ya está marcado como pagado.');

    const amount = data.amount || line.amount;
    let movement = null;
    if (amount > 0) {
        const mm = String(budget.month).padStart(2, '0');
        movement = await movements.create(
            userId,
            {
                amount,
                currency: budget.currency === 'USD' ? 'USD' : 'GTQ',
                description: line.name,
                category: line.category && !['General', 'general'].includes(line.category) ? line.category : 'otros',
                paymentMethod: data.paymentMethod || 'debit',
                card: data.card || null,
                date: data.date || (localDay(new Date()).m + 1 === budget.month ? undefined : `${budget.year}-${mm}-01`),
            },
            { source: 'budget', status: 'confirmed', budgetLink: { budget: budget._id, expense: line._id } }
        );
    }

    line.isPaid = true;
    await budget.save();
    return { budget, movement };
};

/** Desmarcar: vuelve a "no pagado" y borra el movimiento que se creó al pagarlo. */
exports.unpayLine = async (id, userId, expenseId) => {
    const TransactionModel = require('../creditCards/models/transaction.model');
    const budget = await exports.getBudgetById(id, userId);
    const line = findLine(budget, expenseId);
    line.isPaid = false;
    await budget.save();
    await TransactionModel.deleteMany({ user: userId, source: 'budget', 'budgetLink.expense': line._id });
    return { budget };
};
