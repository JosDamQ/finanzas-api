'use strict';

const TransactionModel = require('../creditCards/models/transaction.model');
const CreditCardModel = require('../creditCards/models/creditCard.model');
const categories = require('../categories/categories.service');
const { notifyLimitIfNeeded } = require('../creditCards/creditCards.service');
const { AppError } = require('../../utils/http');
const { escapeRegex } = require('../../utils/text');

const NOT_FOUND = 'No se encontró el movimiento.';
const GT_OFFSET = '-06:00';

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

exports.list = async (userId, query = {}) => {
    const filter = { user: userId };
    if (query.from || query.to) {
        filter.date = {};
        if (query.from) filter.date.$gte = new Date(`${query.from}T00:00:00${GT_OFFSET}`);
        if (query.to) filter.date.$lte = new Date(`${query.to}T23:59:59.999${GT_OFFSET}`);
    }
    for (const key of ['category', 'card', 'status', 'type']) if (query[key]) filter[key] = query[key];
    if (query.paymentMethod) {
        // Los movimientos viejos no tienen forma de pago: son de tarjeta.
        filter.paymentMethod =
            query.paymentMethod === 'credit_card' ? { $in: ['credit_card', null] } : query.paymentMethod;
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
