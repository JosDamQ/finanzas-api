'use strict';

require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseExpense, parseAmount } = require('../src/modules/capture/parser');
const categories = require('../src/modules/categories/categories.defaults');

const cards = [
    { _id: 'c-gold', name: 'Gold BI', alias: 'gold' },
    { _id: 'c-visa', name: 'Visa Industrial', alias: null },
];
const now = new Date('2027-01-10T12:00:00-06:00');
const ctx = { cards, categories, rules: [], now };
const p = (text, extra = {}) => parseExpense(text, { ...ctx, ...extra });

test('montos de Apple Pay y dictado', () => {
    assert.deepEqual(parseAmount('Q45.00'), { amount: 45, currency: 'GTQ' });
    assert.deepEqual(parseAmount('Q 1,234.50'), { amount: 1234.5, currency: 'GTQ' });
    assert.deepEqual(parseAmount('$12.99'), { amount: 12.99, currency: 'USD' });
    assert.deepEqual(parseAmount('GTQ 300'), { amount: 300, currency: 'GTQ' });
    assert.deepEqual(parseAmount('45,50'), { amount: 45.5, currency: null });
    assert.deepEqual(parseAmount('1,200'), { amount: 1200, currency: null });
    assert.deepEqual(parseAmount('3 mil'), { amount: 3000, currency: null });
    assert.deepEqual(parseAmount('20 dólares'), { amount: 20, currency: 'USD' });
    assert.deepEqual(parseAmount(75), { amount: 75, currency: null });
    assert.equal(parseAmount('nada'), null);
    assert.equal(parseAmount('0'), null);
});

test('"45 almuerzo gold"', () => {
    const r = p('45 almuerzo gold');
    assert.equal(r.amount, 45);
    assert.equal(r.currency, 'GTQ');
    assert.equal(r.category, 'comida');
    assert.equal(r.paymentMethod, 'credit_card');
    assert.equal(r.card, 'c-gold');
    assert.equal(r.description, 'Almuerzo');
});

test('"gasté 120 de gasolina en efectivo"', () => {
    const r = p('gasté 120 de gasolina en efectivo');
    assert.equal(r.amount, 120);
    assert.equal(r.category, 'gasolina');
    assert.equal(r.paymentMethod, 'cash');
    assert.equal(r.card, null);
    assert.equal(r.description, 'Gasolina');
});

test('"20 dólares spotify"', () => {
    const r = p('20 dólares spotify');
    assert.equal(r.amount, 20);
    assert.equal(r.currency, 'USD');
    assert.equal(r.category, 'suscripciones');
    assert.equal(r.description, 'Spotify');
});

test('"Pagué Q350 de luz con débito"', () => {
    const r = p('Pagué Q350 de luz con débito');
    assert.equal(r.amount, 350);
    assert.equal(r.category, 'servicios');
    assert.equal(r.paymentMethod, 'debit');
    assert.equal(r.description, 'Luz');
});

test('"1,250.75 súper en Walmart con la visa industrial"', () => {
    const r = p('1,250.75 súper en Walmart con la visa industrial');
    assert.equal(r.amount, 1250.75);
    assert.equal(r.category, 'super');
    assert.equal(r.card, 'c-visa');
    assert.equal(r.description, 'Súper en Walmart');
});

test('"ayer 60 uber" usa la fecha de ayer', () => {
    const r = p('ayer 60 uber');
    assert.equal(r.category, 'transporte');
    assert.equal(r.date.toISOString().slice(0, 10), '2027-01-09');
    assert.equal(r.description, 'Uber');
});

test('"me pagaron 4500 de salario" es ingreso', () => {
    const r = p('me pagaron 4500 de salario');
    assert.equal(r.type, 'income');
    assert.equal(r.amount, 4500);
    assert.equal(r.category, 'salario');
    assert.equal(r.description, 'Salario');
});

test('"vendí unos tenis en 300" es ingreso extra', () => {
    const r = p('vendí unos tenis en 300');
    assert.equal(r.type, 'income');
    assert.equal(r.category, 'ingreso_extra');
});

test('"80 pollo campero" gana la frase más larga', () => {
    const r = p('80 pollo campero');
    assert.equal(r.category, 'comida');
    assert.equal(r.description, 'Pollo campero');
});

test('sin categoría reconocida → otros y se marca', () => {
    const r = p('35 cosas varias');
    assert.equal(r.category, 'otros');
    assert.equal(r.confidence.category, 'none');
    assert.equal(r.description, 'Cosas varias');
});

test('sin monto → amount null', () => {
    const r = p('almuerzo con amigos');
    assert.equal(r.amount, null);
    assert.equal(r.confidence.amount, false);
});

test('"con tarjeta" con varias tarjetas no adivina cuál', () => {
    const r = p('200 cena con tarjeta');
    assert.equal(r.paymentMethod, 'credit_card');
    assert.equal(r.card, null);
    assert.equal(r.confidence.card, false);
});

test('"con tarjeta" con una sola tarjeta la usa', () => {
    const r = p('200 cena con tarjeta', { cards: [cards[0]] });
    assert.equal(r.card, 'c-gold');
});

test('lo aprendido gana a las palabras clave y trae la forma de pago', () => {
    const rules = [{ key: 'la bodeguita', category: 'super', paymentMethod: 'credit_card', card: 'c-visa' }];
    const r = p('150 la bodeguita', { rules });
    assert.equal(r.category, 'super');
    assert.equal(r.confidence.category, 'rule');
    assert.equal(r.paymentMethod, 'credit_card');
    assert.equal(r.card, 'c-visa');
});

test('sin forma de pago → efectivo por defecto (marcado como supuesto)', () => {
    const r = p('25 café');
    assert.equal(r.paymentMethod, 'cash');
    assert.equal(r.confidence.paymentMethod, 'default');
    assert.equal(r.category, 'comida');
});

test('"3 mil de renta por transferencia"', () => {
    const r = p('3 mil de renta por transferencia');
    assert.equal(r.amount, 3000);
    assert.equal(r.category, 'vivienda');
    assert.equal(r.paymentMethod, 'transfer');
    assert.equal(r.description, 'Renta');
});
