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

test('cuotas: la del ciclo actual queda pendiente hasta pagarla', () => {
    const plan = { totalInstallments: 10, paidInstallments: 0, amountPerInstallment: 300, totalAmount: 3000, startDate: gt('2026-12-01') };

    let s = m.installmentStatus(plan, 15, gt('2026-12-10'));
    assert.equal(s.pending, 1);
    assert.equal(s.remaining, 3000);

    s = m.installmentStatus({ ...plan, paidInstallments: 1 }, 15, gt('2026-12-12'));
    assert.equal(s.pending, 0); // ya pagó la de este ciclo

    s = m.installmentStatus({ ...plan, paidInstallments: 1 }, 15, gt('2026-12-20'));
    assert.equal(s.pending, 1); // nuevo ciclo, nueva cuota

    s = m.installmentStatus(plan, 15, gt('2027-01-20'));
    assert.equal(s.pending, 3); // atrasado: no se "olvidan" cuotas sin pagar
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
    const s = m.summarizeCard(card, transactions, installments, gt('2026-12-10'));
    assert.equal(s.totalDebtGTQ, 500 + 780 + 300);
    assert.equal(s.availableGTQ, 5000 - 1580);
    assert.equal(s.installmentsDebtGTQ, 3000);
    assert.equal(s.availableInstallmentsGTQ, 7000);
    assert.deepEqual(s.currentCycle, { start: '2026-11-16', end: '2026-12-15' });
    assert.equal(s.nextPaymentDate, '2027-01-05');
});

test('nivel de alerta', () => {
    assert.equal(m.alertLevel(0.49), 0);
    assert.equal(m.alertLevel(0.5), 50);
    assert.equal(m.alertLevel(0.89), 50);
    assert.equal(m.alertLevel(0.9), 90);
});
