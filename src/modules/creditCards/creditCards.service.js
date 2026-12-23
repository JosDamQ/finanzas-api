'use strict';

const CreditCardModel = require('./models/creditCard.model');
const TransactionModel = require('./models/transaction.model');
const InstallmentModel = require('./models/installment.model');
const notifications = require('../notifications/notifications.service');
const { AppError } = require('../../utils/http');
const { summarizeCard, summarizeCardWithStatement, statementItems, installmentDueDates, installmentStatus, alertLevel, getCurrentCycle, toGTQ, round2 } = require('./cardMath');

const DEFAULT_EXCHANGE_RATE = 8;
const CARD_NOT_FOUND = 'No se encontró la tarjeta.';
const TRANSACTION_NOT_FOUND = 'No se encontró la transacción.';
const INSTALLMENT_NOT_FOUND = 'No se encontró el plan de cuotas.';

const formatQ = (n) =>
    `Q${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function findOwnedCard(cardId, userId) {
    const card = await CreditCardModel.findOne({ _id: cardId, user: userId });
    if (!card) throw new AppError(404, CARD_NOT_FOUND);
    return card;
}

/** Deudas de la tarjeta: transacciones sin pagar y planes de cuotas. */
async function loadDebts(cardId) {
    const [transactions, installments] = await Promise.all([
        TransactionModel.find({ card: cardId, isPaid: false }),
        InstallmentModel.find({ card: cardId }),
    ]);
    return { transactions, installments };
}

function withSummary(card, transactions, installments) {
    return { ...card.toObject({ virtuals: true }), ...summarizeCardWithStatement(card, transactions, installments) };
}

function withInstallmentStatus(installment, card) {
    const status = installmentStatus(installment, card.cutoffDay);
    return {
        ...installment.toObject({ virtuals: true }),
        pendingInstallments: status.pending,
        remainingAmount: round2(status.remaining),
        dueDates: installmentDueDates(installment, card),
    };
}

/**
 * Avisa cuando el uso del límite normal cruza 50 % o 90 %.
 * Solo una vez por nivel en cada ciclo de corte.
 */
async function notifyLimitIfNeeded(card, userId) {
    if (!card) return;
    try {
        const { transactions, installments } = await loadDebts(card._id);
        const summary = summarizeCard(card, transactions, installments);
        const level = alertLevel(summary.usageRatio);
        const cycle = getCurrentCycle(card.cutoffDay).key;
        const previousLevel = card.limitAlert?.cycle === cycle ? card.limitAlert.level || 0 : 0;

        if (level === 0 || level <= previousLevel) return;

        await CreditCardModel.updateOne({ _id: card._id }, { limitAlert: { cycle, level } });

        const percent = Math.round(summary.usageRatio * 100);
        await notifications.sendToUser(userId, {
            title: level === 90 ? '¡Casi llegás al límite!' : 'Ya usaste la mitad de tu límite',
            body:
                level === 90
                    ? `Llevás ${percent}% del límite de "${card.name}". Te quedan ${formatQ(summary.availableGTQ)}.`
                    : `Llevás ${percent}% del límite de "${card.name}" en este ciclo.`,
            url: `/tarjetas/${card._id}`,
            tag: `limite-${card._id}`,
            type: level === 90 ? 'limit_warning' : 'limit_info',
        });
    } catch (error) {
        console.error('Error enviando alerta de límite:', error);
    }
}

// ---------- Tarjetas ----------

exports.createCard = async (data, userId) => {
    const card = await CreditCardModel.create({
        user: userId,
        name: data.name,
        alias: data.alias,
        network: data.network || null,
        limitGTQ: data.limitGTQ,
        installmentsLimit: data.installmentsLimit || data.limitGTQ * 2,
        cutoffDay: data.cutoffDay,
        paymentDay: data.paymentDay,
        exchangeRate: data.exchangeRate || DEFAULT_EXCHANGE_RATE,
    });
    return withSummary(card, [], []);
};

exports.getCards = async (userId) => {
    const cards = await CreditCardModel.find({ user: userId }).sort({ createdAt: 1 });
    const cardIds = cards.map((c) => c._id);

    // Dos consultas en total (antes eran dos por tarjeta).
    const [transactions, installments] = await Promise.all([
        TransactionModel.find({ card: { $in: cardIds }, isPaid: false }),
        InstallmentModel.find({ card: { $in: cardIds } }),
    ]);

    const byCard = (list, id) => list.filter((item) => item.card.equals(id));
    return cards.map((card) => withSummary(card, byCard(transactions, card._id), byCard(installments, card._id)));
};

exports.getCardById = async (id, userId) => {
    const card = await findOwnedCard(id, userId);
    const [transactions, installments] = await Promise.all([
        TransactionModel.find({ card: id }).sort({ date: -1 }),
        InstallmentModel.find({ card: id }).sort({ startDate: -1 }),
    ]);

    return {
        card: withSummary(card, transactions.filter((t) => !t.isPaid), installments),
        transactions,
        installments: installments.map((i) => withInstallmentStatus(i, card)),
    };
};

exports.updateCard = async (id, userId, data) => {
    const update = { ...data };
    if (update.exchangeRate === null) update.exchangeRate = DEFAULT_EXCHANGE_RATE;
    if (update.installmentsLimit === null) delete update.installmentsLimit;

    const card = await CreditCardModel.findOneAndUpdate({ _id: id, user: userId }, update, {
        new: true,
        runValidators: true,
    });
    if (!card) throw new AppError(404, CARD_NOT_FOUND);

    const { transactions, installments } = await loadDebts(card._id);
    return withSummary(card, transactions, installments);
};

exports.deleteCard = async (id, userId) => {
    const card = await CreditCardModel.findOneAndDelete({ _id: id, user: userId });
    if (!card) throw new AppError(404, CARD_NOT_FOUND);
    await Promise.all([TransactionModel.deleteMany({ card: id }), InstallmentModel.deleteMany({ card: id })]);
};

// ---------- Transacciones ----------

/** Lanza error si `extraGTQ` no cabe en el disponible normal de la tarjeta. */
async function assertFitsNormalLimit(card, extraGTQ, excludeTransactionId = null) {
    const { transactions, installments } = await loadDebts(card._id);
    const others = excludeTransactionId
        ? transactions.filter((t) => !t._id.equals(excludeTransactionId))
        : transactions;
    const { availableGTQ } = summarizeCard(card, others, installments);
    if (extraGTQ > availableGTQ + 0.005) {
        throw new AppError(
            400,
            `Esta compra supera el disponible de la tarjeta (${formatQ(Math.max(0, availableGTQ))}). Si el límite cambió, editá la tarjeta.`
        );
    }
}

exports.addTransaction = async (cardId, userId, data) => {
    const card = await findOwnedCard(cardId, userId);
    await assertFitsNormalLimit(card, toGTQ(data.amount, data.currency, card.exchangeRate));

    const transaction = await TransactionModel.create({ ...data, card: cardId, user: userId });
    await notifyLimitIfNeeded(card, userId);
    return transaction;
};

exports.updateTransaction = async (transactionId, userId, data) => {
    const transaction = await TransactionModel.findOne({ _id: transactionId, user: userId });
    if (!transaction) throw new AppError(404, TRANSACTION_NOT_FOUND);
    const card = await findOwnedCard(transaction.card, userId);

    const next = { ...transaction.toObject(), ...data };
    if (!next.isPaid) {
        await assertFitsNormalLimit(card, toGTQ(next.amount, next.currency, card.exchangeRate), transaction._id);
    }

    transaction.set(data);
    await transaction.save();
    await notifyLimitIfNeeded(card, userId);
    return transaction;
};

exports.payTransaction = async (transactionId, userId) => {
    const transaction = await TransactionModel.findOneAndUpdate(
        { _id: transactionId, user: userId },
        { isPaid: true },
        { new: true }
    );
    if (!transaction) throw new AppError(404, TRANSACTION_NOT_FOUND);
    return transaction;
};

exports.deleteTransaction = async (transactionId, userId) => {
    const transaction = await TransactionModel.findOneAndDelete({ _id: transactionId, user: userId });
    if (!transaction) throw new AppError(404, TRANSACTION_NOT_FOUND);
};

/**
 * Marca de una vez lo que se debe en la tarjeta:
 * - `scope: 'all'`: todos los consumos pendientes y las cuotas ya cobradas.
 * - `scope: 'statement'`: solo lo de la próxima fecha de pago.
 * Las cuotas de los próximos meses no se tocan. `total` es lo que el usuario vio al confirmar:
 * si cambió (entró otra compra), no marca nada. Eso también evita pagar doble.
 */
exports.payAll = async (cardId, userId, { total, scope = 'all' }) => {
    const card = await findOwnedCard(cardId, userId);
    const debts = await loadDebts(cardId);
    const now = new Date();
    const summary = summarizeCardWithStatement(card, debts.transactions, debts.installments, now);
    const amount = scope === 'statement' ? summary.statement.amountGTQ : summary.totalDebtGTQ;
    if (Math.abs(amount - total) > 0.005) {
        throw new AppError(409, `El total cambió: ahora es ${formatQ(amount)}. Revisalo y confirmá de nuevo.`);
    }
    if (amount <= 0) throw new AppError(400, 'No hay nada por pagar.');

    const items =
        scope === 'statement'
            ? statementItems(card, debts.transactions, debts.installments, now)
            : {
                  transactions: debts.transactions,
                  installments: debts.installments.map((plan) => ({ plan, count: installmentStatus(plan, card.cutoffDay, now).pending })),
              };
    const { transactions } = items;
    const due = items.installments
        .filter((i) => i.count > 0)
        .map(({ plan, count }) => ({ plan, paid: plan.paidInstallments || 0, pending: count }));

    await Promise.all([
        // Solo los que entraron en el total, no uno que llegue en este momento.
        TransactionModel.updateMany({ _id: { $in: transactions.map((t) => t._id) }, user: userId }, { isPaid: true }),
        ...due.map(({ plan, paid, pending }) =>
            InstallmentModel.updateOne(
                { _id: plan._id, user: userId, paidInstallments: paid },
                {
                    $set: { paidInstallments: paid + pending, lastPaymentDate: now },
                    $push: {
                        payments: {
                            $each: Array.from({ length: pending }, (_, n) => ({ number: paid + n + 1, date: now, amount: plan.amountPerInstallment })),
                        },
                    },
                }
            )
        ),
    ]);
    return { transactions: transactions.length, installments: due.reduce((a, d) => a + d.pending, 0), paidGTQ: amount };
};

// ---------- Cuotas ----------

function assertInstallmentConsistency({ totalInstallments, paidInstallments }) {
    if ((paidInstallments || 0) > totalInstallments) {
        throw new AppError(400, 'Las cuotas pagadas no pueden ser más que el total de cuotas.');
    }
}

async function assertFitsInstallmentsLimit(card, extraGTQ, excludeInstallmentId = null) {
    const { transactions, installments } = await loadDebts(card._id);
    const others = excludeInstallmentId
        ? installments.filter((i) => !i._id.equals(excludeInstallmentId))
        : installments;
    const { availableInstallmentsGTQ } = summarizeCard(card, transactions, others);
    if (extraGTQ > availableInstallmentsGTQ + 0.005) {
        throw new AppError(
            400,
            `Supera el disponible para cuotas de la tarjeta (${formatQ(Math.max(0, availableInstallmentsGTQ))}).`
        );
    }
}

exports.addInstallment = async (cardId, userId, data) => {
    const card = await findOwnedCard(cardId, userId);
    const plan = {
        ...data,
        amountPerInstallment: data.amountPerInstallment || round2(data.totalAmount / data.totalInstallments),
    };
    assertInstallmentConsistency(plan);
    await assertFitsInstallmentsLimit(card, toGTQ(plan.totalAmount, plan.currency, card.exchangeRate));

    const installment = await InstallmentModel.create({ ...plan, card: cardId, user: userId });
    await notifyLimitIfNeeded(card, userId);
    return withInstallmentStatus(installment, card);
};

exports.updateInstallment = async (installmentId, userId, data) => {
    const installment = await InstallmentModel.findOne({ _id: installmentId, user: userId });
    if (!installment) throw new AppError(404, INSTALLMENT_NOT_FOUND);
    const card = await findOwnedCard(installment.card, userId);

    const next = { ...installment.toObject(), ...data };
    // Si cambia el total o el número de cuotas y no mandan el monto por cuota, se recalcula.
    if ((data.totalAmount !== undefined || data.totalInstallments !== undefined) && data.amountPerInstallment === undefined) {
        next.amountPerInstallment = round2(next.totalAmount / next.totalInstallments);
    }
    assertInstallmentConsistency(next);

    const remaining = Math.max(0, next.totalAmount - next.paidInstallments * next.amountPerInstallment);
    await assertFitsInstallmentsLimit(card, toGTQ(remaining, next.currency, card.exchangeRate), installment._id);

    installment.set({ ...data, amountPerInstallment: next.amountPerInstallment });
    // Si bajan las cuotas pagadas, se quita el historial que sobra.
    if (installment.payments.length > installment.paidInstallments) {
        installment.payments = installment.payments.slice(0, installment.paidInstallments);
    }
    await installment.save();
    await notifyLimitIfNeeded(card, userId);
    return withInstallmentStatus(installment, card);
};

exports.payInstallment = async (installmentId, userId) => {
    const installment = await InstallmentModel.findOne({ _id: installmentId, user: userId });
    if (!installment) throw new AppError(404, INSTALLMENT_NOT_FOUND);
    if (installment.paidInstallments >= installment.totalInstallments) {
        throw new AppError(400, 'Este plan ya está pagado por completo.');
    }

    const now = new Date();
    installment.paidInstallments += 1;
    installment.lastPaymentDate = now;
    installment.payments.push({
        number: installment.paidInstallments,
        date: now,
        amount: installment.amountPerInstallment,
    });
    await installment.save();

    const card = await CreditCardModel.findById(installment.card);
    return card ? withInstallmentStatus(installment, card) : installment;
};

/** Deshace el último pago de cuota (por si se marcó por error). */
exports.unpayInstallment = async (installmentId, userId) => {
    const installment = await InstallmentModel.findOne({ _id: installmentId, user: userId });
    if (!installment) throw new AppError(404, INSTALLMENT_NOT_FOUND);
    if (installment.paidInstallments <= 0) {
        throw new AppError(400, 'Este plan no tiene cuotas pagadas.');
    }

    installment.paidInstallments -= 1;
    installment.payments = installment.payments.slice(0, installment.paidInstallments);
    const last = installment.payments[installment.payments.length - 1];
    installment.lastPaymentDate = last ? last.date : undefined;
    await installment.save();

    const card = await CreditCardModel.findById(installment.card);
    return card ? withInstallmentStatus(installment, card) : installment;
};

exports.deleteInstallment = async (installmentId, userId) => {
    const installment = await InstallmentModel.findOneAndDelete({ _id: installmentId, user: userId });
    if (!installment) throw new AppError(404, INSTALLMENT_NOT_FOUND);
};

exports.notifyLimitIfNeeded = notifyLimitIfNeeded;
