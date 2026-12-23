'use strict';

require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../src/modules/creditCards/cardMath');

// Mediodía en Guatemala (UTC-6) para evitar ambigüedades.
const gt = (iso) => new Date(`${iso}T12:00:00-06:00`);

test('ciclo: antes del corte termina este mes', () => {
    assert.deepEqual(m.getCurrentCycle(15, gt('2026-12-10')), { start: '2026-11-16', end: '2026-12-15', key: '2026-12-15' });
});

test('ciclo: el día del corte todavía es el ciclo actual', () => {
    assert.equal(m.getCurrentCycle(15, gt('2026-12-15')).end, '2026-12-15');
});

test('ciclo: después del corte pasa al siguiente mes (y de año)', () => {
    assert.deepEqual(m.getCurrentCycle(15, gt('2026-12-20')), { start: '2026-12-16', end: '2027-01-15', key: '2027-01-15' });
});

test('ciclo: corte 31 en febrero se mueve al último día', () => {
    assert.deepEqual(m.getCurrentCycle(31, gt('2027-02-10')), { start: '2027-02-01', end: '2027-02-28', key: '2027-02-28' });
    assert.equal(m.getCurrentCycle(30, gt('2028-02-29')).end, '2028-02-29');
});

test('ciclo: usa la hora de Guatemala, no UTC', () => {
    // 16 dic 03:00 UTC = 15 dic 21:00 en Guatemala → sigue siendo el ciclo que corta el 15
    assert.equal(m.getCurrentCycle(15, new Date('2026-12-16T03:00:00Z')).end, '2026-12-15');
});

test('próxima fecha de pago', () => {
    assert.equal(m.getNextPaymentDate(5, gt('2026-12-03')), '2026-12-05');
    assert.equal(m.getNextPaymentDate(5, gt('2026-12-05')), '2026-12-05');
    assert.equal(m.getNextPaymentDate(5, gt('2026-12-06')), '2027-01-05');
    assert.equal(m.getNextPaymentDate(31, gt('2027-02-01')), '2027-02-28');
});

test('cortes pasados desde una fecha', () => {
    assert.equal(m.cutoffsPassedSince(15, gt('2026-12-01'), gt('2026-12-10')), 0);
    assert.equal(m.cutoffsPassedSince(15, gt('2026-12-01'), gt('2026-12-15')), 0); // el corte de hoy aún no pasa
    assert.equal(m.cutoffsPassedSince(15, gt('2026-12-01'), gt('2026-12-16')), 1);
    assert.equal(m.cutoffsPassedSince(15, gt('2026-12-15'), gt('2026-12-16')), 1); // compra el día del corte
    assert.equal(m.cutoffsPassedSince(15, gt('2026-12-16'), gt('2027-03-20')), 3);
});

test('cuotas: la primera se cobra al comprar y luego una por corte', () => {
    const plan = { totalInstallments: 10, paidInstallments: 0, amountPerInstallment: 300, totalAmount: 3000, startDate: gt('2026-12-01') };

    let s = m.installmentStatus(plan, 15, gt('2026-12-10'));
    assert.equal(s.pending, 1); // la primera ya baja el disponible
    assert.equal(s.remaining, 3000);

    s = m.installmentStatus(plan, 15, gt('2026-12-20'));
    assert.equal(s.pending, 1); // el corte del 15 cobra esa misma primera cuota

    s = m.installmentStatus({ ...plan, paidInstallments: 1 }, 15, gt('2026-12-20'));
    assert.equal(s.pending, 0); // pagada

    s = m.installmentStatus(plan, 15, gt('2027-01-20'));
    assert.equal(s.pending, 2); // atrasado: no se "olvidan" cuotas sin pagar
});

test('cuotas: caso real (perfumes, corte día 6): solo se debe la del último corte', () => {
    // Compra el 1 de noviembre guardada sin hora; pagó la del corte del 6 de nov.
    const plan = { totalInstallments: 6, paidInstallments: 1, amountPerInstallment: 174.5, totalAmount: 1047, startDate: new Date('2026-11-01') };
    assert.equal(m.installmentStatus(plan, 6, gt('2026-12-20')).pending, 1);
});

test('caso real (Visa Gold, corte día 6): disponible igual al del banco', () => {
    const card = { limitGTQ: 4800, installmentsLimit: 20000, exchangeRate: 7.8, cutoffDay: 6, paymentDay: 1 };
    const transactions = [{ amount: 1295.63, currency: 'GTQ', isPaid: false }];
    const installments = [
        { totalInstallments: 6, paidInstallments: 1, amountPerInstallment: 174.5, totalAmount: 1047, currency: 'GTQ', startDate: new Date('2026-11-01') },
        { totalInstallments: 10, paidInstallments: 0, amountPerInstallment: 139.7, totalAmount: 1397, currency: 'GTQ', startDate: new Date('2026-12-14') },
    ];
    const s = m.summarizeCard(card, transactions, installments, gt('2026-12-20'));
    assert.equal(s.availableGTQ, 3190.17);
});

test('fecha guardada sin hora no se corre al día anterior', () => {
    // 7 de dic sin hora = medianoche UTC (6 de dic en Guatemala): no debe contar el corte del 6.
    assert.equal(m.cutoffsPassedSince(6, new Date('2026-12-07'), gt('2026-12-20')), 0);
});

test('cuotas: plan completo no ocupa nada', () => {
    const s = m.installmentStatus(
        { totalInstallments: 3, paidInstallments: 3, amountPerInstallment: 100, totalAmount: 300, startDate: gt('2026-01-01') },
        15,
        gt('2026-12-10')
    );
    assert.equal(s.isActive, false);
    assert.equal(s.pending, 0);
    assert.equal(s.remaining, 0);
});

test('resumen de tarjeta con dólares y cuotas', () => {
    const card = { limitGTQ: 5000, installmentsLimit: 10000, exchangeRate: 7.8, cutoffDay: 15, paymentDay: 5 };
    const transactions = [
        { amount: 500, currency: 'GTQ', isPaid: false },
        { amount: 100, currency: 'USD', isPaid: false },
        { amount: 999, currency: 'GTQ', isPaid: true }, // pagada: no cuenta
    ];
    const installments = [
        { totalInstallments: 10, paidInstallments: 0, amountPerInstallment: 300, totalAmount: 3000, currency: 'GTQ', startDate: gt('2026-12-01') },
    ];
    const s = m.summarizeCard(card, transactions, installments, gt('2026-12-20'));
    assert.equal(s.totalDebtGTQ, 500 + 780 + 300); // la cuota que cobró el corte del 15
    assert.equal(s.availableGTQ, 5000 - 1580);
    assert.equal(s.installmentsDebtGTQ, 3000);
    assert.equal(s.availableInstallmentsGTQ, 7000);
    assert.deepEqual(s.currentCycle, { start: '2026-12-16', end: '2027-01-15' });
    assert.equal(s.nextPaymentDate, '2027-01-05');
});

test('nivel de alerta', () => {
    assert.equal(m.alertLevel(0.49), 0);
    assert.equal(m.alertLevel(0.5), 50);
    assert.equal(m.alertLevel(0.89), 50);
    assert.equal(m.alertLevel(0.9), 90);
});

test('estado de cuenta: lo comprado después del corte va para el pago siguiente', () => {
    const card = { limitGTQ: 5000, exchangeRate: 8, cutoffDay: 3, paymentDay: 26 };
    const tx = [
        { amount: 100, currency: 'GTQ', date: new Date('2027-01-02') },
        { amount: 50, currency: 'GTQ', date: new Date('2027-01-04') },
    ];
    let s = m.summarizeCardWithStatement(card, tx, [], gt('2027-01-10')).statement;
    assert.equal(s.dueDate, '2027-01-26');
    assert.equal(s.cutoffDate, '2027-01-03');
    assert.equal(s.closed, true);
    assert.equal(s.amountGTQ, 100);
    assert.equal(s.nextAmountGTQ, 50);
    assert.equal(s.nextDueDate, '2027-02-26');

    // Antes del corte: el corte todavía no cierra y lo del 2 ya va para el 26.
    s = m.summarizeCardWithStatement(card, tx.slice(0, 1), [], gt('2027-01-02')).statement;
    assert.equal(s.closed, false);
    assert.equal(s.amountGTQ, 100);

    // Pasada la fecha de pago, lo que no pagaste sigue contando para el siguiente pago.
    s = m.summarizeCardWithStatement(card, tx, [], gt('2027-01-28')).statement;
    assert.equal(s.dueDate, '2027-02-26');
    assert.equal(s.cutoffDate, '2027-02-03');
    assert.equal(s.amountGTQ, 150);
});

test('estado de cuenta: corte 6 y pago 1 del mes siguiente, con cuotas', () => {
    const card = { limitGTQ: 4800, exchangeRate: 7.8, cutoffDay: 6, paymentDay: 1 };
    const tx = [{ amount: 1295.63, currency: 'GTQ', date: new Date('2026-12-10') }];
    const installments = [
        { totalInstallments: 6, paidInstallments: 1, amountPerInstallment: 174.5, totalAmount: 1047, currency: 'GTQ', startDate: new Date('2026-11-01') },
        { totalInstallments: 10, paidInstallments: 0, amountPerInstallment: 139.7, totalAmount: 1397, currency: 'GTQ', startDate: new Date('2026-12-14') },
    ];
    const s = m.summarizeCardWithStatement(card, tx, installments, gt('2026-12-20')).statement;
    assert.equal(s.dueDate, '2027-01-01');
    assert.equal(s.cutoffDate, '2026-12-06');
    assert.equal(s.amountGTQ, 174.5); // solo la cuota de perfumes que cobró el corte del 6
    assert.equal(s.nextAmountGTQ, 1435.33); // medicina + licuadora: para el pago del 1 de febrero
    assert.equal(s.nextDueDate, '2027-02-01');
});

test('fecha de pago de cada cuota', () => {
    const plan = (startDate, totalInstallments) => ({ startDate: new Date(startDate), totalInstallments });
    // Corte 6, pago 1 del mes siguiente (cruza de año)
    assert.deepEqual(m.installmentDueDates(plan('2026-11-01', 3), { cutoffDay: 6, paymentDay: 1 }), ['2026-12-01', '2027-01-01', '2027-02-01']);
    // Comprada después del corte: la primera cae un mes después
    assert.deepEqual(m.installmentDueDates(plan('2026-11-07', 2), { cutoffDay: 6, paymentDay: 1 }), ['2027-01-01', '2027-02-01']);
    // Corte 3, pago 26 del mismo mes
    assert.deepEqual(m.installmentDueDates(plan('2027-01-02', 2), { cutoffDay: 3, paymentDay: 26 }), ['2027-01-26', '2027-02-26']);
});

test('estado de cuenta: con el corte abierto nunca pasa del total de la tarjeta', () => {
    const card = { limitGTQ: 5000, exchangeRate: 8, cutoffDay: 3, paymentDay: 26 };
    const plans = [{ totalInstallments: 6, paidInstallments: 1, amountPerInstallment: 100, totalAmount: 600, currency: 'GTQ', startDate: new Date('2026-12-01') }];
    // Ya pasó el pago del 26 dic y el corte del 3 ene no ha cerrado: la cuota 2 todavía no se cobra
    let s = m.summarizeCardWithStatement(card, [], plans, gt('2026-12-28'));
    assert.deepEqual([s.totalDebtGTQ, s.statement.amountGTQ, s.statement.closed], [0, 0, false]);
    s = m.summarizeCardWithStatement(card, [], plans, gt('2027-01-04'));
    assert.deepEqual([s.totalDebtGTQ, s.statement.amountGTQ, s.statement.closed], [100, 100, true]);
});

test('corregir la fecha de compra de una cuota la mueve de pago sin cambiar el total (licuadora)', () => {
    const card = { limitGTQ: 4800, exchangeRate: 8, cutoffDay: 6, paymentDay: 1 };
    const plan = (day) => ({ totalInstallments: 10, paidInstallments: 0, amountPerInstallment: 139.7, totalAmount: 1397, currency: 'GTQ', startDate: new Date(day) });
    const at = (day) => {
        const s = m.summarizeCardWithStatement(card, [], [plan(day)], gt('2026-12-22'));
        return [m.installmentDueDates(plan(day), card)[0], s.statement.amountGTQ, s.statement.nextAmountGTQ, s.totalDebtGTQ];
    };
    assert.deepEqual(at('2026-12-14'), ['2027-02-01', 0, 139.7, 139.7]);
    assert.deepEqual(at('2026-12-06'), ['2027-01-01', 139.7, 0, 139.7]);
});
