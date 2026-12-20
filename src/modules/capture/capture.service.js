'use strict';

const CreditCardModel = require('../creditCards/models/creditCard.model');
const categories = require('../categories/categories.service');
const movements = require('../movements/movements.service');
const { parseExpense, parseAmount, findCard, findCategory } = require('./parser');
const { AppError } = require('../../utils/http');
const { normalize } = require('../../utils/text');

const formatMoney = (amount, currency) =>
    `${currency === 'USD' ? '$' : 'Q'}${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function loadContext(userId) {
    const [cards, cats, rules] = await Promise.all([
        CreditCardModel.find({ user: userId }, 'name alias'),
        categories.list(userId),
        categories.rulesFor(userId),
    ]);
    return { cards, categories: cats, rules };
}

/** Texto corto para que el Atajo lo muestre o Siri lo lea. */
function confirmationText(movement, ctx) {
    const category = ctx.categories.find((c) => c.key === movement.category);
    const card = movement.card ? ctx.cards.find((c) => c._id.equals(movement.card)) : null;
    const method = { cash: 'Efectivo', debit: 'Débito', transfer: 'Transferencia', credit_card: 'Tarjeta' }[movement.paymentMethod];
    const parts = [
        `${movement.type === 'income' ? 'Ingreso' : 'Gasto'} de ${formatMoney(movement.amount, movement.currency)}`,
        category ? category.name : null,
        card ? card.name : method,
    ].filter(Boolean);
    const text = `✅ ${parts.join(' · ')}`;
    return movement.status === 'review' ? `${text} (quedó por revisar en la app)` : text;
}

/** Solo interpreta la frase, sin guardar (para el "Entendí esto" del front). */
exports.parseText = async (userId, text) => {
    const { localDay } = require('../creditCards/cardMath');
    const ctx = await loadContext(userId);
    const parsed = parseExpense(text, ctx);
    const d = localDay(parsed.date);
    return {
        ...parsed,
        date: `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`,
        card: parsed.card ? String(parsed.card) : null,
    };
};

/** Lo dicho o escrito en el Atajo ("45 almuerzo con la gold"). */
exports.captureText = async (userId, { text, source = 'voice' }) => {
    const ctx = await loadContext(userId);
    const parsed = parseExpense(text, ctx);
    if (!parsed.amount) {
        throw new AppError(400, 'No entendí el monto. Probá así: "45 almuerzo con la gold".');
    }

    const needsReview = parsed.confidence.category === 'none' || !parsed.confidence.card;
    const movement = await movements.create(
        userId,
        {
            type: parsed.type,
            amount: parsed.amount,
            currency: parsed.currency,
            date: parsed.date,
            description: parsed.description,
            category: parsed.category,
            paymentMethod: parsed.paymentMethod,
            card: parsed.card ? String(parsed.card) : null,
        },
        { source, status: needsReview ? 'review' : 'confirmed', raw: { text } }
    );
    return { movement, message: confirmationText(movement, ctx) };
};

/**
 * Pago con Apple Pay (automatización de Wallet). Llega lo que da iOS:
 * monto como texto ("Q45.00"), comercio y nombre de la tarjeta en Wallet.
 */
exports.captureApplePay = async (userId, { amount, merchant, card: cardName, currency, source = 'apple_pay' }) => {
    const ctx = await loadContext(userId);
    const amountInfo = parseAmount(amount);
    if (!amountInfo) throw new AppError(400, `No entendí el monto "${amount}".`);

    const merchantNorm = normalize(merchant);
    const cardNorm = normalize(cardName);

    // Tarjeta: la de Wallet si coincide con una registrada (por nombre o alias).
    const cardMatch = cardNorm ? findCard(cardNorm, ctx.cards) : null;
    let paymentMethod = 'debit';
    let cardId = null;
    if (cardMatch) {
        paymentMethod = 'credit_card';
        cardId = String(cardMatch.card._id);
    } else if (/credito|credit/.test(cardNorm)) {
        paymentMethod = 'credit_card'; // tarjeta de crédito no registrada → por revisar
    }

    const category = merchantNorm ? findCategory(merchantNorm, ctx) : null;
    if (!cardMatch && category && category.rule && category.rule.paymentMethod) {
        paymentMethod = category.rule.paymentMethod;
        cardId = category.rule.card ? String(category.rule.card) : null;
    }

    const needsReview = !category || (paymentMethod === 'credit_card' && !cardId);
    const movement = await movements.create(
        userId,
        {
            type: 'expense',
            amount: amountInfo.amount,
            currency: currency === 'USD' || amountInfo.currency === 'USD' ? 'USD' : 'GTQ',
            description: merchant ? String(merchant).trim() : 'Pago con Apple Pay',
            merchant: merchant ? String(merchant).trim() : null,
            category: category ? category.key : 'otros',
            paymentMethod,
            card: cardId,
        },
        { source, status: needsReview ? 'review' : 'confirmed', raw: { amount, merchant, card: cardName } }
    );
    return { movement, message: confirmationText(movement, ctx) };
};

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * "¿Cuánto me queda?" para Siri. Igual que la app vieja: el presupuesto va aparte de los gastos.
 * Pisto para gastar = ingreso − renglones planeados − ahorro, de la quincena (o mes) actual.
 */
exports.remainingText = async (userId, now = new Date()) => {
    const BudgetModel = require('../budgets/budgets.model');
    const { sectionIndexFor } = require('../budgets/budgetSummary');
    const { localDay } = require('../creditCards/cardMath');
    const today = localDay(now);
    const budget = await BudgetModel.findOne({ user: userId, month: today.m + 1, year: today.y }).lean();
    if (!budget || !budget.sections?.length) return { message: 'No tenés presupuesto para este mes. Crealo en la app.', summary: null };

    const index = Math.min(sectionIndexFor(budget, today.d), budget.sections.length - 1);
    const section = budget.sections[index];
    const planned = section.expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    const toSpend = (Number(section.income) || 0) - planned - (Number(section.savings) || 0);
    const pending = section.expenses.filter((e) => !e.isPaid);
    const pendingTotal = pending.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    const where =
        budget.type === 'bi-weekly' && budget.sections.length >= 2
            ? `la ${index === 0 ? 'primera' : 'segunda'} quincena de ${MONTHS[budget.month - 1]}`
            : MONTHS[budget.month - 1];
    const pendingText = pending.length
        ? ` Te falta pagar ${pending.length} ${pending.length === 1 ? 'cosa' : 'cosas'}: ${formatMoney(pendingTotal, 'GTQ')}.`
        : ' Ya pagaste todo lo del presupuesto.';
    const message = `Para ${where} tenés ${formatMoney(toSpend, 'GTQ')} de pisto para gastar.${pendingText}`;
    return { message, summary: { toSpend, planned, savings: section.savings, pending: pending.length, pendingTotal, section: section.title } };
};
