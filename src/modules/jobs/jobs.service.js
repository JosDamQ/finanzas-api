'use strict';

const JobRunModel = require('./jobRun.model');
const BudgetModel = require('../budgets/budgets.model');
const CreditCardModel = require('../creditCards/models/creditCard.model');
const UserModel = require('../users/users.model');
const notifications = require('../notifications/notifications.service');
const { cloneSections } = require('../budgets/budgets.service');
const { localDay, getNextPaymentDate } = require('../creditCards/cardMath');

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const isoDate = ({ y, m, d }) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Recordatorios de pago: el mismo día y 3 días antes. */
async function sendPaymentReminders(now) {
    const today = isoDate(localDay(now));
    const inThreeDaysDate = new Date(now.getTime() + 3 * DAY_MS);
    const inThreeDays = isoDate(localDay(inThreeDaysDate));

    const cards = await CreditCardModel.find({}, 'user name paymentDay');
    let sent = 0;

    for (const card of cards) {
        let body = null;
        if (getNextPaymentDate(card.paymentDay, now) === today) {
            body = `Hoy vence el pago de tu tarjeta "${card.name}". ¡Evitá recargos!`;
        } else if (getNextPaymentDate(card.paymentDay, inThreeDaysDate) === inThreeDays) {
            body = `El pago de tu tarjeta "${card.name}" vence en 3 días.`;
        }
        if (!body) continue;

        sent += await notifications.sendToUser(card.user, {
            title: 'Recordatorio de pago',
            body,
            url: `/tarjetas/${card._id}`,
            tag: `pago-${card._id}`,
            type: 'payment_reminder',
        });
    }
    return sent;
}

/**
 * Día 1 del mes: crea el presupuesto del mes copiando el más reciente
 * (todo como "no pagado") y avisa para revisarlo.
 */
async function prepareMonthlyBudgets(now) {
    const { y, m } = localDay(now);
    const month = m + 1;
    const monthName = MONTHS[m];
    const users = await UserModel.find({}, '_id');
    let created = 0;

    for (const { _id: userId } of users) {
        const current = await BudgetModel.findOne({ user: userId, month, year: y });
        if (current) {
            await notifications.sendToUser(userId, {
                title: `¡Arrancó ${monthName}!`,
                body: 'Revisá tu presupuesto de este mes.',
                url: `/presupuesto/${current._id}`,
                type: 'budget_reminder',
            });
            continue;
        }

        const previous = await BudgetModel.findOne({
            user: userId,
            $or: [{ year: { $lt: y } }, { year: y, month: { $lt: month } }],
        }).sort({ year: -1, month: -1 });

        if (!previous) {
            await notifications.sendToUser(userId, {
                title: `¡Arrancó ${monthName}!`,
                body: 'Creá tu presupuesto para organizar el mes.',
                url: '/presupuesto',
                type: 'budget_reminder',
            });
            continue;
        }

        try {
            const budget = await BudgetModel.create({
                user: userId,
                month,
                year: y,
                type: previous.type,
                currency: previous.currency,
                sections: cloneSections(previous.sections),
            });
            created++;
            await notifications.sendToUser(userId, {
                title: `Tu presupuesto de ${monthName} ya está listo`,
                body: `Lo copié de ${MONTHS[previous.month - 1]}. Revisalo y ajustá lo que cambie.`,
                url: `/presupuesto/${budget._id}`,
                type: 'budget_reminder',
            });
        } catch (error) {
            if (error.code !== 11000) throw error; // si ya existía (carrera), no pasa nada
        }
    }
    return created;
}

/**
 * Job diario (Vercel Cron, 9:00 a. m. Guatemala). Corre una sola vez por día.
 */
exports.runDaily = async (now = new Date()) => {
    const today = localDay(now);
    const key = `daily:${isoDate(today)}`;

    try {
        await JobRunModel.create({ key, expiresAt: new Date(now.getTime() + 40 * DAY_MS) });
    } catch (error) {
        if (error.code === 11000) return { skipped: true, reason: 'Ya corrió hoy', key };
        throw error;
    }

    try {
        const result = {
            key,
            paymentReminders: await sendPaymentReminders(now),
            budgetsCreated: today.d === 1 ? await prepareMonthlyBudgets(now) : 0,
        };
        await JobRunModel.updateOne({ key }, { finishedAt: new Date(), result });
        return result;
    } catch (error) {
        // Si falló, se borra la marca para poder reintentar.
        await JobRunModel.deleteOne({ key });
        throw error;
    }
};
