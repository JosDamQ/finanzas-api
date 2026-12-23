'use strict';

/**
 * Cálculos de tarjetas: ciclo de corte, deuda y disponible.
 * Todo es puro (sin base de datos) para poder probarlo fácil.
 * Las fechas se interpretan en hora de Guatemala.
 */

const TIME_ZONE = 'America/Guatemala';
const DAY_MS = 24 * 60 * 60 * 1000;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** Fecha (día calendario en Guatemala) como { y, m (0-11), d }. */
function localDay(date) {
    const [y, m, d] = dateFormatter.format(new Date(date)).split('-').map(Number);
    return { y, m: m - 1, d };
}

/** Número de día absoluto, para comparar fechas sin horas. */
const dayNumber = ({ y, m, d }) => Math.round(Date.UTC(y, m, d) / DAY_MS);
const fromDayNumber = (n) => {
    const dt = new Date(n * DAY_MS);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
};
const toISODate = ({ y, m, d }) =>
    `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** El día `day` del mes, o el último día si el mes es más corto (ej. 31 en febrero → 28/29). */
function dayInMonth(y, m, day) {
    const normalizedY = y + Math.floor(m / 12);
    const normalizedM = ((m % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(normalizedY, normalizedM + 1, 0)).getUTCDate();
    return { y: normalizedY, m: normalizedM, d: Math.min(day, lastDay) };
}

/**
 * Ciclo actual de la tarjeta: desde el día después del corte anterior
 * hasta el próximo corte (inclusive).
 */
function getCurrentCycle(cutoffDay, now = new Date()) {
    const today = localDay(now);
    const thisCut = dayInMonth(today.y, today.m, cutoffDay);

    let end;
    let previousCut;
    if (dayNumber(today) <= dayNumber(thisCut)) {
        end = thisCut;
        previousCut = dayInMonth(today.y, today.m - 1, cutoffDay);
    } else {
        end = dayInMonth(today.y, today.m + 1, cutoffDay);
        previousCut = thisCut;
    }
    const start = fromDayNumber(dayNumber(previousCut) + 1);

    return { start: toISODate(start), end: toISODate(end), key: toISODate(end) };
}

/** Próxima fecha de pago (hoy o después). */
function getNextPaymentDate(paymentDay, now = new Date()) {
    const today = localDay(now);
    let payment = dayInMonth(today.y, today.m, paymentDay);
    if (dayNumber(payment) < dayNumber(today)) payment = dayInMonth(today.y, today.m + 1, paymentDay);
    return toISODate(payment);
}

/**
 * Día de una fecha que se guardó sin hora ("2026-11-01" queda como medianoche UTC):
 * ese día tal cual, no el anterior por la hora de Guatemala.
 */
function calendarDay(date) {
    const dt = new Date(date);
    if (dt.getUTCHours() === 0 && dt.getUTCMinutes() === 0 && dt.getUTCSeconds() === 0 && dt.getUTCMilliseconds() === 0) {
        return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
    }
    return localDay(dt);
}

/** Cuántos cortes ya pasaron desde `startDate` (un corte el mismo día de la compra cuenta). */
function cutoffsPassedSince(cutoffDay, startDate, now = new Date()) {
    const start = calendarDay(startDate);
    const today = localDay(now);
    const startN = dayNumber(start);
    const todayN = dayNumber(today);
    if (todayN <= startN) return 0;

    let count = 0;
    for (let i = 0; ; i++) {
        const cut = dayInMonth(start.y, start.m + i, cutoffDay);
        const cutN = dayNumber(cut);
        if (cutN >= todayN) break;
        if (cutN >= startN) count++;
    }
    return count;
}

const toGTQ = (amount, currency, exchangeRate) =>
    currency === 'USD' ? amount * (exchangeRate || 0) : amount;

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Estado de un plan de cuotas (como lo cobra el banco):
 * - La primera cuota se cobra desde la compra (ya baja el disponible).
 * - Después, cada corte cobra la siguiente: cuotas cobradas = máx(1, cortes pasados).
 * - Pendientes = cobradas − pagadas. Esas ocupan el disponible normal hasta marcarlas pagadas.
 */
function installmentStatus(installment, cutoffDay, now = new Date()) {
    const total = installment.totalInstallments || 0;
    const paid = Math.min(installment.paidInstallments || 0, total);
    const perInstallment = installment.amountPerInstallment || 0;
    const isActive = paid < total;

    const expected = Math.min(
        total,
        Math.max(1, cutoffsPassedSince(cutoffDay, installment.startDate || now, now))
    );
    const pending = isActive ? Math.max(0, expected - paid) : 0;
    const remaining = Math.max(0, (installment.totalAmount || 0) - paid * perInstallment);

    return { isActive, expected, pending, remaining, pendingAmount: pending * perInstallment };
}

/**
 * Resumen de una tarjeta.
 * @param card          { limitGTQ, installmentsLimit, exchangeRate, cutoffDay, paymentDay }
 * @param transactions  transacciones NO pagadas de la tarjeta
 * @param installments  planes de cuotas de la tarjeta
 */
function summarizeCard(card, transactions, installments, now = new Date()) {
    const rate = card.exchangeRate;
    let normalDebt = 0;
    let installmentsDebt = 0;

    for (const t of transactions) {
        if (t.isPaid) continue;
        // Un ingreso a la tarjeta (reembolso/abono) resta deuda.
        const sign = t.type === 'income' ? -1 : 1;
        normalDebt += sign * toGTQ(t.amount, t.currency, rate);
    }

    for (const i of installments) {
        const status = installmentStatus(i, card.cutoffDay, now);
        if (!status.isActive) continue;
        normalDebt += toGTQ(status.pendingAmount, i.currency, rate);
        installmentsDebt += toGTQ(status.remaining, i.currency, rate);
    }

    const limit = card.limitGTQ || 0;
    const installmentsLimit = card.installmentsLimit || limit * 2;
    const available = limit - normalDebt;
    const cycle = getCurrentCycle(card.cutoffDay, now);

    return {
        totalDebtGTQ: round2(normalDebt),
        availableGTQ: round2(available),
        availableUSD: rate ? round2(available / rate) : null,
        installmentsLimit,
        installmentsDebtGTQ: round2(installmentsDebt),
        availableInstallmentsGTQ: round2(installmentsLimit - installmentsDebt),
        usageRatio: limit > 0 ? normalDebt / limit : 0,
        currentCycle: { start: cycle.start, end: cycle.end },
        nextPaymentDate: getNextPaymentDate(card.paymentDay, now),
    };
}

/** Resumen + estado de cuenta; lo que no entra en este pago va al siguiente. */
function summarizeCardWithStatement(card, transactions, installments, now = new Date()) {
    const summary = summarizeCard(card, transactions, installments, now);
    const statement = statementSummary(card, transactions, installments, now);
    statement.nextAmountGTQ = round2(Math.max(0, summary.totalDebtGTQ - statement.amountGTQ));
    return { ...summary, statement };
}

/** Corte que le toca a un pago: el último corte antes de esa fecha de pago. */
function cutoffForPayment(cutoffDay, paymentISO) {
    const [y, m, d] = paymentISO.split('-').map(Number);
    const due = { y, m: m - 1, d };
    let cut = dayInMonth(due.y, due.m, cutoffDay);
    if (dayNumber(cut) >= dayNumber(due)) cut = dayInMonth(due.y, due.m - 1, cutoffDay);
    return cut;
}

/**
 * Lo que toca pagar en la próxima fecha de pago (como el estado de cuenta del banco):
 * gastos sin pagar hasta el corte de ese pago + cuotas que ese corte ya cobró.
 * Lo comprado después del corte va para el pago siguiente.
 * @param transactions  transacciones NO pagadas de la tarjeta (con `date`)
 */
function statementSummary(card, transactions, installments, now = new Date()) {
    const rate = card.exchangeRate;
    const dueDate = getNextPaymentDate(card.paymentDay, now);
    const cut = cutoffForPayment(card.cutoffDay, dueDate);
    const cutN = dayNumber(cut);
    const closed = cutN < dayNumber(localDay(now));

    let txAmount = 0;
    let txCount = 0;
    for (const t of transactions) {
        if (t.isPaid) continue;
        if (dayNumber(calendarDay(t.date || now)) > cutN) continue;
        const sign = t.type === 'income' ? -1 : 1;
        txAmount += sign * toGTQ(t.amount, t.currency, rate);
        txCount++;
    }

    // Cuotas: las que cobró el corte (contando el corte mismo) menos las pagadas.
    const dayAfterCut = new Date(Date.UTC(cut.y, cut.m, cut.d + 1, 12));
    let instAmount = 0;
    let instCount = 0;
    for (const i of installments) {
        const total = i.totalInstallments || 0;
        const paid = Math.min(i.paidInstallments || 0, total);
        if (paid >= total) continue;
        const billed = Math.min(total, cutoffsPassedSince(card.cutoffDay, i.startDate || now, dayAfterCut));
        const due = Math.max(0, billed - paid);
        if (!due) continue;
        instAmount += toGTQ(due * (i.amountPerInstallment || 0), i.currency, rate);
        instCount += due;
    }

    const [ny, nm, nd] = dueDate.split('-').map(Number);
    const followingDue = getNextPaymentDate(card.paymentDay, new Date(Date.UTC(ny, nm - 1, nd + 1, 12)));
    return {
        dueDate,
        cutoffDate: toISODate(cut),
        closed,
        amountGTQ: round2(Math.max(0, txAmount + instAmount)),
        transactionsGTQ: round2(txAmount),
        transactionsCount: txCount,
        installmentsGTQ: round2(instAmount),
        installmentsCount: instCount,
        nextDueDate: followingDue,
    };
}

/** Nivel de alerta según el uso del límite normal: 0, 50 o 90. */
const alertLevel = (usageRatio) => (usageRatio >= 0.9 ? 90 : usageRatio >= 0.5 ? 50 : 0);

module.exports = {
    localDay,
    calendarDay,
    getCurrentCycle,
    getNextPaymentDate,
    cutoffsPassedSince,
    installmentStatus,
    summarizeCard,
    summarizeCardWithStatement,
    statementSummary,
    alertLevel,
    toGTQ,
    round2,
};
