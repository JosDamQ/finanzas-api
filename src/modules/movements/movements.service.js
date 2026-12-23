'use strict';

const TransactionModel = require('../creditCards/models/transaction.model');
const CreditCardModel = require('../creditCards/models/creditCard.model');
const categories = require('../categories/categories.service');
const { notifyLimitIfNeeded } = require('../creditCards/creditCards.service');
const { AppError } = require('../../utils/http');
const { escapeRegex } = require('../../utils/text');
const { localDay, calendarDay, toGTQ, round2 } = require('../creditCards/cardMath');

const NOT_FOUND = 'No se encontró el movimiento.';
const GT_OFFSET = '-06:00';
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_EXCHANGE_RATE = 8;
const MONTHS_SHOWN = 6;

/** "2027-01-10" → fecha a mediodía en Guatemala (evita que cambie de día por zona horaria). */
const toDate = (value) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00${GT_OFFSET}`) : value);

/** Revisa y completa un movimiento antes de guardarlo. Devuelve la tarjeta (si aplica). */
async function prepare(userId, data, current = {}) {
    const merged = { ...current, ...data };

    if (data.card) merged.paymentMethod = data.paymentMethod || 'credit_card';
    if (merged.paymentMethod !== 'credit_card') merged.card = null;

    let card = null;
    if (merged.paymentMethod === 'credit_card' && merged.card) {
        card = await CreditCardModel.findOne({ _id: merged.card, user: userId });
        if (!card) throw new AppError(400, 'Esa tarjeta no existe.');
    }
    if (merged.paymentMethod === 'credit_card' && !merged.card && merged.status !== 'review') {
        throw new AppError(400, 'Elegí con qué tarjeta pagaste.');
    }

    if (data.category) await categories.assertExists(userId, data.category);
    if (!merged.description) {
        merged.description = merged.merchant || (merged.type === 'income' ? 'Ingreso' : 'Gasto');
    }
    if (data.date) merged.date = toDate(data.date);

    return { values: merged, card };
}

/**
 * Días [from, to] en Guatemala. La app vieja guardaba la fecha sin hora (medianoche UTC):
 * esos movimientos son de ese mismo día, no del anterior.
 */
function dayRange(from, to) {
    const range = {};
    if (from) range.$gte = new Date(`${from}T00:00:00${GT_OFFSET}`);
    if (to) {
        range.$lte = new Date(`${to}T23:59:59.999${GT_OFFSET}`);
        range.$ne = new Date(new Date(`${to}T00:00:00Z`).getTime() + DAY_MS);
    }
    return from ? { $or: [{ date: range }, { date: new Date(`${from}T00:00:00Z`) }] } : { date: range };
}

exports.list = async (userId, query = {}) => {
    const filter = { user: userId };
    if (query.from || query.to) filter.$and = [dayRange(query.from, query.to)];
    for (const key of ['category', 'card', 'status', 'type']) if (query[key]) filter[key] = query[key];
    if (query.paymentMethod) {
        // Los movimientos viejos no tienen forma de pago: son de tarjeta.
        filter.paymentMethod =
            query.paymentMethod === 'credit_card' ? { $in: ['credit_card', null] } : query.paymentMethod;
    }
    if (query.owed) {
        // Gastos con tarjeta sin pagar, de cualquier fecha.
        filter.type = { $ne: 'income' };
        filter.isPaid = { $ne: true };
        filter.paymentMethod = { $in: ['credit_card', null] };
        if (!filter.card) filter.card = { $ne: null };
    }
    if (query.q) {
        const re = new RegExp(escapeRegex(query.q), 'i');
        filter.$or = [{ description: re }, { merchant: re }];
    }

    const limit = Math.min(Number(query.limit) || 50, 200);
    const page = Math.max(Number(query.page) || 1, 1);
    const [items, total] = await Promise.all([
        TransactionModel.find(filter)
            .sort({ date: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        TransactionModel.countDocuments(filter),
    ]);
    return { items, total, page, pages: Math.ceil(total / limit) };
};

/** Gastos e ingresos (en quetzales) de los 6 meses que terminan en `to`. */
exports.monthly = async (userId, to) => {
    const today = localDay(new Date());
    const [y, m] = to ? to.split('-').map(Number) : [today.y, today.m + 1];
    const key = (year, month0) => new Date(Date.UTC(year, month0, 1)).toISOString().slice(0, 7);
    const months = new Map();
    for (let i = MONTHS_SHOWN - 1; i >= 0; i--) months.set(key(y, m - 1 - i), { expenses: 0, incomes: 0 });

    const [items, cards] = await Promise.all([
        // Un día de margen a cada lado; el mes exacto se decide abajo.
        TransactionModel.find(
            { user: userId, date: { $gte: new Date(Date.UTC(y, m - MONTHS_SHOWN, 0)), $lt: new Date(Date.UTC(y, m, 2)) } },
            'amount currency type card date'
        ).lean(),
        CreditCardModel.find({ user: userId }, 'exchangeRate').lean(),
    ]);
    const rates = new Map(cards.map((c) => [String(c._id), c.exchangeRate]));
    for (const t of items) {
        const day = calendarDay(t.date);
        const total = months.get(key(day.y, day.m));
        if (!total) continue;
        total[t.type === 'income' ? 'incomes' : 'expenses'] += toGTQ(t.amount, t.currency, rates.get(String(t.card)) || DEFAULT_EXCHANGE_RATE);
    }
    return [...months].map(([month, t]) => ({ month, expenses: round2(t.expenses), incomes: round2(t.incomes) }));
};

exports.getById = async (userId, id) => {
    const movement = await TransactionModel.findOne({ _id: id, user: userId });
    if (!movement) throw new AppError(404, NOT_FOUND);
    return movement;
};

exports.create = async (userId, data, extra = {}) => {
    const { values, card } = await prepare(userId, { type: 'expense', currency: 'GTQ', ...data, ...extra });
    const movement = await TransactionModel.create({ ...values, user: userId });
    if (movement.status === 'confirmed') await categories.learn(userId, movement);
    await notifyLimitIfNeeded(card, userId);
    return movement;
};

exports.update = async (userId, id, data) => {
    const movement = await exports.getById(userId, id);
    const { values, card } = await prepare(userId, data, movement.toObject());
    movement.set(values);
    await movement.save();
    if (movement.status === 'confirmed' && (data.category || data.paymentMethod || data.card)) {
        await categories.learn(userId, movement);
    }
    await notifyLimitIfNeeded(card, userId);
    return movement;
};

/** Confirmar un movimiento de la bandeja "por revisar" (con correcciones opcionales). */
exports.confirm = async (userId, id, edits = {}) => {
    const movement = await exports.getById(userId, id);
    const { values, card } = await prepare(userId, { ...edits, status: 'confirmed' }, movement.toObject());
    movement.set(values);
    await movement.save();
    await categories.learn(userId, movement);
    await notifyLimitIfNeeded(card, userId);
    return movement;
};

exports.remove = async (userId, id) => {
    const movement = await TransactionModel.findOneAndDelete({ _id: id, user: userId });
    if (!movement) throw new AppError(404, NOT_FOUND);
};

exports.reviewCount = (userId) => TransactionModel.countDocuments({ user: userId, status: 'review' });

exports.toDate = toDate;
