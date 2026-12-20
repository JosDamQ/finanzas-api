'use strict';

/** Datos de ejemplo para la base temporal de `pnpm dev:local`. Nunca se corre contra Atlas. */
const { localDay } = require('../src/modules/creditCards/cardMath');

module.exports = async function seedDemo() {
    const users = require('../src/modules/users/users.service');
    const cards = require('../src/modules/creditCards/creditCards.service');
    const budgets = require('../src/modules/budgets/budgets.service');
    const movements = require('../src/modules/movements/movements.service');

    const { user } = await users.registerUser({
        name: 'Demo', birthdate: '2000-01-01', phone: 55550000, email: 'demo@finanzas.test', password: 'demo-1234',
    });
    const id = user._id.toString();
    const gold = await cards.createCard({ name: 'Gold BI', alias: 'gold', network: 'visa', limitGTQ: 5000, cutoffDay: 15, paymentDay: 5 }, id);
    const bam = await cards.createCard({ name: 'BAM', alias: 'bam', network: 'mastercard', limitGTQ: 5000, cutoffDay: 20, paymentDay: 10 }, id);
    await cards.createCard({ name: 'Tarjeta Cuscatlán', limitGTQ: 8000, cutoffDay: 25, paymentDay: 15 }, id);

    const t = localDay(new Date());
    const ymd = (d) => `${t.y}-${String(t.m + 1).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`;
    await cards.addInstallment(bam._id, id, { description: 'Celular', totalAmount: 4800, totalInstallments: 12, currency: 'GTQ', startDate: ymd(1) });

    await budgets.createBudget({
        month: t.m + 1, year: t.y, type: 'bi-weekly',
        sections: [
            { title: 'Primera quincena', income: 5800, savings: 600, expenses: [
                { name: 'Renta', category: 'vivienda', amount: 1200 }, { name: 'Comida', category: 'comida', amount: 800 },
                { name: 'Gasolina', category: 'gasolina', amount: 400 }, { name: 'Internet', category: 'servicios', amount: 300 },
            ] },
            { title: 'Segunda quincena', income: 5800, savings: 600, expenses: [
                { name: 'Tarjeta Gold', amount: 2100 }, { name: 'Comida', category: 'comida', amount: 800 },
                { name: 'Gasolina', category: 'gasolina', amount: 400 }, { name: 'Salidas', category: 'entretenimiento', amount: 300 },
            ] },
        ],
    }, id);

    const add = (data, extra = {}) => movements.create(id, data, { source: 'manual', status: 'confirmed', ...extra });
    await add({ amount: 85.5, merchant: 'Pollo Campero', description: 'Pollo Campero', category: 'comida', paymentMethod: 'credit_card', card: String(gold._id), date: ymd(t.d) }, { source: 'apple_pay' });
    await add({ amount: 120, description: 'Gasolina', category: 'gasolina', paymentMethod: 'cash', date: ymd(t.d) }, { source: 'voice' });
    await add({ amount: 10.99, currency: 'USD', description: 'Spotify', category: 'suscripciones', paymentMethod: 'credit_card', card: String(bam._id), date: ymd(Math.max(1, t.d - 1)) });
    await add({ amount: 620, description: 'Walmart', merchant: 'Walmart', category: 'super', paymentMethod: 'debit', date: ymd(Math.max(1, t.d - 2)) });
    await add({ amount: 180, description: 'Camisa', category: 'ropa', paymentMethod: 'cash', date: ymd(Math.max(1, t.d - 3)) });
    await add({ amount: 5800, type: 'income', description: 'Salario', category: 'salario', paymentMethod: 'transfer', date: ymd(15) });
    await add({ amount: 64, description: 'La Bodeguita', merchant: 'La Bodeguita', category: 'otros', paymentMethod: 'debit', date: ymd(t.d) }, { source: 'apple_pay', status: 'review' });
    console.log('Datos de ejemplo listos · demo@finanzas.test / demo-1234');
};
