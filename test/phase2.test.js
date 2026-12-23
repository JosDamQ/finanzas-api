'use strict';

// Fase 2: movimientos, categorías, aprendizaje, captura con llave y presupuesto vs. real.
require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { summarizeBudget } = require('../src/modules/budgets/budgetSummary');

let mongod, app, mongoose;

test.before(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.URI_MONGO = mongod.getUri('finanzas-fase2');
    app = require('../config/app');
    mongoose = require('mongoose');
    await require('../config/mongo').connect();
    await mongoose.connection.syncIndexes();
});

test.after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

const gt = (iso) => new Date(`${iso}T12:00:00-06:00`);

test('resumen de presupuesto (puro): quincenas, renglones, sin presupuestar y libre', () => {
    const budget = {
        _id: 'b1',
        month: 1,
        year: 2027,
        type: 'bi-weekly',
        sections: [
            {
                title: 'Primera',
                income: 3000,
                savings: 500,
                expenses: [
                    { _id: 'l1', name: 'Comida', category: 'comida', amount: 800 },
                    { _id: 'l2', name: 'Internet', category: 'General', amount: 300, isPaid: true },
                    { _id: 'l3', name: 'Gasolina', category: 'gasolina', amount: 400 },
                ],
            },
            { title: 'Segunda', income: 3000, savings: 0, expenses: [{ _id: 'l4', name: 'Comida', category: 'comida', amount: 800 }] },
        ],
    };
    const movements = [
        { type: 'expense', amount: 45, currency: 'GTQ', category: 'comida', date: gt('2027-01-03') },
        { type: 'expense', amount: 300, currency: 'GTQ', category: 'comida', date: gt('2027-01-15') },
        { type: 'expense', amount: 500, currency: 'GTQ', category: 'gasolina', date: gt('2027-01-10') }, // se pasó
        { type: 'expense', amount: 10, currency: 'USD', category: 'ropa', date: gt('2027-01-05'), card: 'c1' },
        { type: 'expense', amount: 100, currency: 'GTQ', category: 'comida', date: gt('2027-01-20') }, // segunda quincena
        { type: 'income', amount: 3000, currency: 'GTQ', category: 'salario', date: gt('2027-01-15') },
    ];
    const s = summarizeBudget(budget, movements, { c1: 7.75 });
    const [first, second] = s.sections;

    assert.deepEqual(first.lines.map((l) => [l.name, l.spent, l.remaining]), [
        ['Comida', 345, 455],
        ['Internet', 300, 0], // marcado pagado sin movimiento → cuenta lo planeado
        ['Gasolina', 500, -100],
    ]);
    assert.deepEqual(first.unbudgetedByCategory, [{ category: 'ropa', amount: 77.5 }]);
    assert.equal(first.incomeReceived, 3000);
    // 3000 − 500 − (800 + 300 + 500) − 77.5
    assert.equal(first.freeToSpend, 822.5);
    assert.equal(second.lines[0].spent, 100);
    assert.equal(second.freeToSpend, 2200);
});

test('resumen: pagar menos de lo planeado libera la diferencia; pagar más la resta', () => {
    const budget = { _id: 'b', month: 1, year: 2027, type: 'monthly', sections: [{ title: 'Mes', income: 1000, savings: 0, expenses: [
        { _id: 'a', name: 'Internet', amount: 300, isPaid: true },
        { _id: 'b', name: 'Luz', amount: 200, isPaid: true },
    ] }] };
    const movements = [
        { type: 'expense', amount: 280, currency: 'GTQ', category: 'otros', date: gt('2027-01-05'), budgetLink: { expense: 'a' } },
        { type: 'expense', amount: 230, currency: 'GTQ', category: 'otros', date: gt('2027-01-06'), budgetLink: { expense: 'b' } },
    ];
    const s = summarizeBudget(budget, movements);
    assert.equal(s.sections[0].freeToSpend, 1000 - 280 - 230);
});

test('flujo Fase 2 completo', async (t) => {
    const agent = request.agent(app);
    await agent.post('/api/v1/users/register').send({ name: 'Yo', birthdate: '2004-01-01', phone: 55557777, email: 'fase2@correo.com', password: 'clave-segura' });
    const card = (await agent.post('/api/v1/credit-cards').send({ name: 'Gold BI', alias: 'gold', limitGTQ: 5000, cutoffDay: 15, paymentDay: 5 })).body.data;

    await t.test('tipo de tarjeta: Visa/Mastercard/Amex o sin elegir', async () => {
        assert.equal(card.network, null, 'sin tipo queda null');
        let res = await agent.patch(`/api/v1/credit-cards/${card._id}`).send({ network: 'visa' });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.network, 'visa');
        res = await agent.patch(`/api/v1/credit-cards/${card._id}`).send({ network: 'diners' });
        assert.equal(res.status, 400);
        res = await agent.post('/api/v1/credit-cards').send({ name: 'Amex', network: 'amex', limitGTQ: 1000, cutoffDay: 1, paymentDay: 20 });
        assert.equal(res.body.data.network, 'amex');
        await agent.delete(`/api/v1/credit-cards/${res.body.data._id}`);
    });

    await t.test('categorías: base + propias', async () => {
        let res = await agent.get('/api/v1/categories');
        assert.ok(res.body.data.find((c) => c.key === 'comida' && c.isDefault));
        res = await agent.post('/api/v1/categories').send({ name: 'Fútbol', icon: '⚽', keywords: ['cancha', 'fut'] });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.key, 'futbol');
        res = await agent.post('/api/v1/categories').send({ name: 'futbol' });
        assert.equal(res.status, 409);
        res = await agent.delete('/api/v1/categories/otros');
        assert.equal(res.status, 400);
    });

    await t.test('categorías: editar, eliminar y restaurar (también las base)', async () => {
        const agent = request.agent(app);
        await agent.post('/api/v1/users/register').send({ name: 'Cat', birthdate: '2004-01-01', phone: 55551313, email: 'cat@correo.com', password: 'clave-segura' });
        const find = async (key) => (await agent.get('/api/v1/categories')).body.data.find((c) => c.key === key);
        const parse = async (text) => (await agent.post('/api/v1/capture/parse').send({ text })).body.data;

        // Editar una base conserva lo demás (color, palabras clave)
        let res = await agent.patch('/api/v1/categories/comida').send({ name: 'Restaurantes', icon: '🍽️' });
        assert.equal(res.status, 200, res.body.message);
        let cat = await find('comida');
        assert.deepEqual([cat.name, cat.icon, cat.color, cat.isDefault, cat.hidden], ['Restaurantes', '🍽️', '#F97316', true, false]);
        assert.equal((await parse('45 almuerzo')).category, 'comida');

        // "Comida" quedó libre: una nueva no pisa la renombrada
        res = await agent.post('/api/v1/categories').send({ name: 'Comida' });
        assert.equal(res.body.data.key, 'comida_2');
        res = await agent.patch('/api/v1/categories/super').send({ name: 'restaurantes' });
        assert.equal(res.status, 409);

        // Eliminar una base: el movimiento viejo no cambia, se puede editar y ya no se adivina (ni por lo aprendido)
        const mov = (await agent.post('/api/v1/movements').send({ amount: 90, description: 'Veterinario', category: 'mascotas', paymentMethod: 'cash' })).body.data;
        assert.equal((await parse('90 veterinario')).category, 'mascotas');
        res = await agent.delete('/api/v1/categories/mascotas');
        assert.equal(res.status, 200, res.body.message);
        assert.equal((await find('mascotas')).hidden, true);
        assert.equal((await parse('90 veterinario')).category, 'otros');
        res = await agent.patch(`/api/v1/movements/${mov._id}`).send({ amount: 95, category: 'mascotas' });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.category, 'mascotas');

        // Restaurar
        res = await agent.post('/api/v1/categories/mascotas/restore');
        assert.equal(res.status, 200, res.body.message);
        assert.equal((await find('mascotas')).hidden, false);
        assert.equal((await parse('90 veterinario')).category, 'mascotas');

        // Propia: se reconoce por su nombre; sin uso se borra, con uso se guarda y revive al crearla de nuevo
        await agent.post('/api/v1/categories').send({ name: 'Fútbol', icon: '⚽' });
        assert.equal((await parse('50 futbol')).category, 'futbol');
        await agent.delete('/api/v1/categories/futbol');
        assert.equal(await find('futbol'), undefined);
        await agent.post('/api/v1/categories').send({ name: 'Fútbol', icon: '⚽' });
        await agent.post('/api/v1/movements').send({ amount: 50, description: 'Cancha', category: 'futbol', paymentMethod: 'cash' });
        await agent.delete('/api/v1/categories/futbol');
        assert.equal((await find('futbol')).hidden, true);
        res = await agent.post('/api/v1/categories').send({ name: 'Futbol', icon: '🥅' });
        assert.deepEqual([res.body.data.key, res.body.data.icon, res.body.data.hidden], ['futbol', '🥅', false]);

        // Sin "Ingreso extra", un ingreso sin categoría cae en Otros
        await agent.delete('/api/v1/categories/ingreso_extra');
        const income = await parse('me pagaron 500');
        assert.deepEqual([income.type, income.category], ['income', 'otros']);

        assert.equal((await agent.delete('/api/v1/categories/no_existe')).status, 404);
    });

    let cashId;
    await t.test('movimientos: efectivo, tarjeta, validaciones', async () => {
        let res = await agent.post('/api/v1/movements').send({ amount: 45, description: 'Almuerzo', category: 'comida', paymentMethod: 'cash', date: '2027-01-03' });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.card, null);
        assert.equal(res.body.data.source, 'manual');
        cashId = res.body.data._id;

        res = await agent.post('/api/v1/movements').send({ amount: 300, description: 'Super', category: 'super', paymentMethod: 'credit_card' });
        assert.equal(res.status, 400);
        assert.match(res.body.message, /tarjeta/);

        res = await agent.post('/api/v1/movements').send({ amount: 300, merchant: 'Walmart', category: 'super', card: card._id, date: '2027-01-04' });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.paymentMethod, 'credit_card');
        assert.equal(res.body.data.description, 'Walmart');

        res = await agent.post('/api/v1/movements').send({ amount: 10, category: 'no-existe' });
        assert.equal(res.status, 400);

        // El gasto con tarjeta afecta el disponible; el de efectivo no.
        res = await agent.get(`/api/v1/credit-cards/${card._id}`);
        assert.equal(res.body.data.card.availableGTQ, 4700);
    });

    await t.test('filtros y búsqueda', async () => {
        let res = await agent.get('/api/v1/movements?paymentMethod=cash');
        assert.equal(res.body.data.total, 1);
        res = await agent.get('/api/v1/movements?q=walm');
        assert.equal(res.body.data.items[0].merchant, 'Walmart');
        res = await agent.get('/api/v1/movements?from=2027-01-04&to=2027-01-04');
        assert.equal(res.body.data.total, 1);
    });

    let key;
    await t.test('llave personal para Atajos', async () => {
        const res = await agent.post('/api/v1/api-keys').send({ name: 'iPhone' });
        assert.equal(res.status, 201);
        key = res.body.data.key;
        assert.match(key, /^fin_/);
        assert.equal(res.body.data.hash, undefined);
        const list = await agent.get('/api/v1/api-keys');
        assert.equal(list.body.data[0].key, undefined, 'la llave completa no se vuelve a mostrar');

        const bad = await request(app).post('/api/v1/capture/text').set('Authorization', 'Bearer fin_falsa').send({ text: '45 almuerzo' });
        assert.equal(bad.status, 401);
        assert.match(bad.body.message, /llave/);
    });

    await t.test('captura por voz con la llave', async () => {
        let res = await request(app).post('/api/v1/capture/text').set('Authorization', `Bearer ${key}`).send({ text: '45 almuerzo con la gold' });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.movement.source, 'voice');
        assert.equal(res.body.data.movement.status, 'confirmed');
        assert.equal(res.body.data.movement.card, card._id);
        assert.equal(res.body.message, '✅ Gasto de Q45.00 · Comida · Gold BI');

        res = await request(app).post('/api/v1/capture/text').set('X-Api-Key', key).send({ text: '35 cosas varias' });
        assert.equal(res.body.data.movement.status, 'review');
        assert.match(res.body.message, /por revisar/);

        res = await request(app).post('/api/v1/capture/text').set('X-Api-Key', key).send({ text: 'almuerzo' });
        assert.equal(res.status, 400);
        assert.match(res.body.message, /monto/);
    });

    await t.test('interpretar sin guardar', async () => {
        const before = (await agent.get('/api/v1/movements')).body.data.total;
        const res = await agent.post('/api/v1/capture/parse').send({ text: 'ayer 45 almuerzo con la gold' });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.amount, 45);
        assert.equal(res.body.data.category, 'comida');
        assert.equal(res.body.data.card, card._id);
        assert.match(res.body.data.date, /^\d{4}-\d{2}-\d{2}$/);
        assert.equal((await agent.get('/api/v1/movements')).body.data.total, before);
    });

    await t.test('Apple Pay: tarjeta por alias y comercio conocido', async () => {
        let res = await request(app)
            .post('/api/v1/capture/apple-pay')
            .set('X-Api-Key', key)
            .send({ amount: 'Q 85.50', merchant: 'POLLO CAMPERO MIRAFLORES', card: 'Gold' });
        assert.equal(res.status, 201, res.body.message);
        const m = res.body.data.movement;
        assert.equal(m.amount, 85.5);
        assert.equal(m.category, 'comida');
        assert.equal(m.card, card._id);
        assert.equal(m.source, 'apple_pay');
        assert.equal(m.status, 'confirmed');

        // Comercio desconocido + tarjeta de débito no registrada → por revisar
        res = await request(app)
            .post('/api/v1/capture/apple-pay')
            .set('X-Api-Key', key)
            .send({ amount: '120.00', merchant: 'La Bodeguita', card: 'Débito BI' });
        assert.equal(res.body.data.movement.status, 'review');
        assert.equal(res.body.data.movement.paymentMethod, 'debit');
    });

    await t.test('bandeja: confirmar con corrección enseña a la app', async () => {
        let res = await agent.get('/api/v1/movements/review-count');
        assert.equal(res.body.data.count, 2);

        res = await agent.get('/api/v1/movements?status=review');
        const bodeguita = res.body.data.items.find((m) => m.merchant === 'La Bodeguita');
        res = await agent.post(`/api/v1/movements/${bodeguita._id}/confirm`).send({ category: 'super', card: card._id });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.status, 'confirmed');

        // La próxima vez ya sabe: súper y con la Gold
        res = await request(app)
            .post('/api/v1/capture/apple-pay')
            .set('X-Api-Key', key)
            .send({ amount: '60', merchant: 'La Bodeguita', card: 'Débito BI' });
        const next = res.body.data.movement;
        assert.equal(next.category, 'super');
        assert.equal(next.paymentMethod, 'credit_card');
        assert.equal(next.card, card._id);
        assert.equal(next.status, 'confirmed');

        res = await agent.get('/api/v1/movements/review-count');
        assert.equal(res.body.data.count, 1);
    });

    await t.test('editar y borrar movimiento', async () => {
        let res = await agent.patch(`/api/v1/movements/${cashId}`).send({ amount: 50, category: 'futbol' });
        assert.equal(res.body.data.amount, 50);
        assert.equal(res.body.data.category, 'futbol');
        res = await agent.delete('/api/v1/categories/futbol');
        assert.equal(res.status, 200);
        res = await agent.get(`/api/v1/movements/${cashId}`);
        assert.equal(res.body.data.category, 'futbol', 'al eliminar la categoría, sus movimientos no cambian');
        res = await agent.delete(`/api/v1/movements/${cashId}`);
        assert.equal(res.status, 200);
    });

    await t.test('presupuesto vs. real, pagar renglón y "¿cuánto me queda?"', async () => {
        const { localDay } = require('../src/modules/creditCards/cardMath');
        const today = localDay(new Date());
        // Usuario aparte para que no se mezclen los gastos de las pruebas anteriores.
        const agent = request.agent(app);
        await agent.post('/api/v1/users/register').send({ name: 'Otro', birthdate: '2004-01-01', phone: 55558888, email: 'budget@correo.com', password: 'clave-segura' });
        const key = (await agent.post('/api/v1/api-keys').send({})).body.data.key;
        const res0 = await agent.post('/api/v1/budgets').send({
            month: today.m + 1,
            year: today.y,
            type: 'monthly',
            sections: [{ title: 'Mes', income: 5000, savings: 1000, expenses: [{ name: 'Comida', category: 'comida', amount: 1000 }, { name: 'Internet', amount: 300 }] }],
        });
        assert.equal(res0.status, 201, res0.body.message);
        const budget = res0.body.data;
        const internet = budget.sections[0].expenses[1];

        await agent.post('/api/v1/movements').send({ amount: 120, category: 'comida', paymentMethod: 'cash' });
        await agent.post('/api/v1/movements').send({ amount: 80, category: 'ropa', paymentMethod: 'cash' });

        let res = await agent.post(`/api/v1/budgets/${budget._id}/expenses/${internet._id}/pay`).send({ paymentMethod: 'transfer' });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.movement.source, 'budget');
        res = await agent.post(`/api/v1/budgets/${budget._id}/expenses/${internet._id}/pay`);
        assert.equal(res.status, 400, 'no se paga dos veces');

        res = await agent.get(`/api/v1/budgets/${budget._id}/summary`);
        assert.equal(res.status, 200, res.body.message);
        const section = res.body.data.sections[0];
        assert.equal(section.lines[0].spent, 120);
        assert.equal(section.lines[1].spent, 300);
        assert.equal(section.lines[1].movements, 1);
        assert.deepEqual(section.unbudgetedByCategory, [{ category: 'ropa', amount: 80 }]);
        assert.equal(section.freeToSpend, 5000 - 1000 - 1000 - 300 - 80);

        res = await request(app).get('/api/v1/capture/remaining').set('X-Api-Key', key);
        assert.match(res.body.message, /tenés Q2,700\.00 de pisto para gastar\. Te falta pagar 1 cosa: Q1,000\.00\./, 'como la app vieja: no cuenta los gastos sueltos');

        res = await agent.post(`/api/v1/budgets/${budget._id}/expenses/${internet._id}/unpay`);
        assert.equal(res.status, 200);
        res = await agent.get(`/api/v1/budgets/${budget._id}/summary`);
        assert.equal(res.body.data.sections[0].lines[1].spent, 0, 'se borró el movimiento del pago');
    });

    await t.test('historial: totales por mes, por pagar y fechas guardadas sin hora', async () => {
        const Transaction = require('../src/modules/creditCards/models/transaction.model');
        const agent = request.agent(app);
        await agent.post('/api/v1/users/register').send({ name: 'Mes', birthdate: '2004-01-01', phone: 55551414, email: 'mes@correo.com', password: 'clave-segura' });
        const card = (await agent.post('/api/v1/credit-cards').send({ name: 'Visa', limitGTQ: 5000, cutoffDay: 15, paymentDay: 5, exchangeRate: 7.5 })).body.data;
        const add = async (body) => (await agent.post('/api/v1/movements').send({ category: 'otros', ...body })).body.data;
        const cash = await add({ amount: 100, description: 'Efectivo', paymentMethod: 'cash', date: '2026-11-30' });
        const usd = await add({ amount: 10, currency: 'USD', description: 'Dólares', card: card._id, date: '2026-12-31' });
        await add({ amount: 900, type: 'income', description: 'Salario', paymentMethod: 'debit', date: '2026-12-15' });
        await add({ amount: 77, description: 'Muy viejo', paymentMethod: 'cash', date: '2026-06-30' });
        // Como las guardaba la app vieja: medianoche UTC y sin forma de pago
        const old = await Transaction.collection.insertOne({ user: new (require('mongoose').Types.ObjectId)(card.user), card: new (require('mongoose').Types.ObjectId)(card._id), description: 'Vieja', amount: 50, currency: 'GTQ', type: 'expense', isPaid: false, date: new Date('2026-12-01T00:00:00Z') });

        let res = await agent.get('/api/v1/movements/monthly?to=2026-12');
        assert.equal(res.status, 200, res.body.message);
        assert.deepEqual(res.body.data.map((x) => x.month), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
        assert.deepEqual(res.body.data.slice(4), [
            { month: '2026-11', expenses: 100, incomes: 0 },
            { month: '2026-12', expenses: 125, incomes: 900 },
        ]);
        assert.equal(res.body.data[0].expenses, 0);
        assert.equal((await agent.get('/api/v1/movements/monthly?to=2026-13')).status, 400);

        // La lista por mes cuadra con los totales
        const names = async (qs) => (await agent.get(`/api/v1/movements?${qs}`)).body.data.items.map((x) => x.description).sort();
        assert.deepEqual(await names('from=2026-11-01&to=2026-11-30'), ['Efectivo']);
        assert.deepEqual(await names('from=2026-12-01&to=2026-12-31'), ['Dólares', 'Salario', 'Vieja']);
        assert.deepEqual(await names('from=2026-12-01&to=2026-12-31&q=vie'), ['Vieja']);

        // Por pagar: solo tarjeta sin pagar, de cualquier mes
        assert.deepEqual(await names('owed=1'), ['Dólares', 'Vieja']);
        await agent.post(`/api/v1/credit-cards/transactions/${old.insertedId}/pay`);
        assert.deepEqual(await names('owed=1'), ['Dólares']);
        assert.ok(cash._id && usd._id);
    });

    await t.test('pagar la tarjeta completa', async () => {
        const agent = request.agent(app);
        await agent.post('/api/v1/users/register').send({ name: 'Todo', birthdate: '2004-01-01', phone: 55551515, email: 'todo@correo.com', password: 'clave-segura' });
        const mk = async (name) => (await agent.post('/api/v1/credit-cards').send({ name, limitGTQ: 5000, cutoffDay: 6, paymentDay: 1, exchangeRate: 8 })).body.data._id;
        const [visa, other] = [await mk('Visa'), await mk('Otra')];
        const buy = (c, amount, extra = {}) => agent.post('/api/v1/movements').send({ amount, description: `Compra ${amount}`, category: 'otros', card: c, ...extra });
        await buy(visa, 300);
        await buy(visa, 10, { currency: 'USD' });
        await buy(visa, 50, { type: 'income' }); // reembolso
        await buy(other, 70);
        await agent.post(`/api/v1/credit-cards/${visa}/installments`).send({ description: 'Tele', totalAmount: 1200, currency: 'GTQ', totalInstallments: 12 });
        const get = async (c) => (await agent.get(`/api/v1/credit-cards/${c}`)).body.data;

        assert.equal((await get(visa)).card.totalDebtGTQ, 430); // 300 + 80 − 50 + cuota 100
        let res = await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 400 });
        assert.equal(res.status, 409);
        assert.equal((await get(visa)).card.totalDebtGTQ, 430, 'si el total no coincide no marca nada');
        assert.equal((await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({})).status, 400);

        res = await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 430 });
        assert.equal(res.status, 200, res.body.message);
        assert.deepEqual(res.body.data, { transactions: 3, installments: 1, paidGTQ: 430 });
        const after = await get(visa);
        assert.equal(after.card.totalDebtGTQ, 0);
        assert.equal(after.card.availableGTQ, 5000);
        assert.ok(after.transactions.every((x) => x.isPaid));
        assert.equal(after.installments[0].paidInstallments, 1);
        assert.deepEqual(after.installments[0].payments.map((x) => [x.number, x.amount]), [[1, 100]]);
        assert.equal(after.installments[0].remainingAmount, 1100, 'las cuotas futuras siguen');

        // Repetir no paga doble, y las demás tarjetas y usuarios no se tocan
        assert.equal((await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 430 })).status, 409);
        assert.equal((await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 0 })).status, 400);
        assert.equal((await get(other)).card.totalDebtGTQ, 70);
        assert.equal((await agent.post(`/api/v1/credit-cards/${card._id}/pay-all`).send({ total: 1 })).status, 404);
    });

    await t.test('pagar solo lo de la próxima fecha, y eliminar una cuota', async () => {
        const { getNextPaymentDate, localDay } = require('../src/modules/creditCards/cardMath');
        const agent = request.agent(app);
        await agent.post('/api/v1/users/register').send({ name: 'Fecha', birthdate: '2004-01-01', phone: 55551616, email: 'fecha@correo.com', password: 'clave-segura' });
        // Corte ayer y pago más adelante, para que el corte siempre esté cerrado sin importar el día en que corra el test
        const DAY = 86400000;
        const iso = (ms) => { const d = localDay(new Date(ms)); return `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`; };
        const now = Date.now();
        const cutoffDay = localDay(new Date(now - DAY)).d;
        const paymentDay = localDay(new Date(now + 5 * DAY)).d;
        const visa = (await agent.post('/api/v1/credit-cards').send({ name: 'Visa', limitGTQ: 5000, cutoffDay, paymentDay })).body.data._id;
        const get = async () => (await agent.get(`/api/v1/credit-cards/${visa}`)).body.data;
        await agent.post('/api/v1/movements').send({ amount: 300, description: 'Antes', category: 'otros', card: visa, date: iso(now - 3 * DAY) });
        await agent.post('/api/v1/movements').send({ amount: 80, description: 'Después', category: 'otros', card: visa, date: iso(now) });
        const plan = (await agent.post(`/api/v1/credit-cards/${visa}/installments`).send({ description: 'Vieja', totalAmount: 600, currency: 'GTQ', totalInstallments: 6, startDate: iso(now - 3 * DAY) })).body.data;
        const nueva = (await agent.post(`/api/v1/credit-cards/${visa}/installments`).send({ description: 'Nueva', totalAmount: 500, currency: 'GTQ', totalInstallments: 10, startDate: iso(now) })).body.data;
        assert.equal(plan.dueDates.length, 6);
        assert.equal(plan.dueDates[0], getNextPaymentDate(paymentDay));

        const before = (await get()).card;
        assert.deepEqual([before.statement.amountGTQ, before.totalDebtGTQ], [400, 530]);
        assert.equal((await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 530, scope: 'statement' })).status, 409);
        let res = await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 400, scope: 'statement' });
        assert.equal(res.status, 200, res.body.message);
        assert.deepEqual(res.body.data, { transactions: 1, installments: 1, paidGTQ: 400 });
        const after = await get();
        assert.deepEqual([after.card.statement.amountGTQ, after.card.totalDebtGTQ], [0, 130], 'lo de después del corte sigue pendiente');
        assert.deepEqual(after.transactions.filter((x) => !x.isPaid).map((x) => x.description), ['Después']);
        assert.equal((await agent.post(`/api/v1/credit-cards/${visa}/pay-all`).send({ total: 0, scope: 'statement' })).status, 400);

        res = await agent.delete(`/api/v1/credit-cards/installments/${nueva._id}`);
        assert.equal(res.status, 200);
        assert.equal((await get()).card.totalDebtGTQ, 80);
    });

    await t.test('la ruta vieja de transacciones de tarjeta sigue funcionando', async () => {
        const res = await agent.post(`/api/v1/credit-cards/${card._id}/transactions`).send({ description: 'Tele', amount: 100, currency: 'GTQ' });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.paymentMethod, 'credit_card');
        const list = await agent.get(`/api/v1/movements?card=${card._id}`);
        assert.ok(list.body.data.items.some((m) => m.description === 'Tele'));
    });
    await t.test('Siri: disponible y cuotas de una tarjeta por nombre', async () => {
        const agent = request.agent(app);
        await agent.post('/api/v1/users/register').send({ name: 'Siri', birthdate: '2004-01-01', phone: 55551212, email: 'siri@correo.com', password: 'clave-segura' });
        const key = (await agent.post('/api/v1/api-keys').send({})).body.data.key;
        const gold = (await agent.post('/api/v1/credit-cards').send({ name: 'Visa BI Gold', alias: 'gold', limitGTQ: 4800, cutoffDay: 6, paymentDay: 1 })).body.data;
        await agent.post('/api/v1/credit-cards').send({ name: 'Cashback Gas', limitGTQ: 3000, cutoffDay: 10, paymentDay: 2 });
        await agent.post(`/api/v1/credit-cards/${gold._id}/installments`).send({ description: 'licuadora', totalAmount: 1000, currency: 'GTQ', totalInstallments: 10 });

        const ask = (text) => request(app).post('/api/v1/capture/card').set('X-Api-Key', key).send(text === undefined ? {} : { text });

        let res = await ask('cuánto me queda en la gold');
        assert.equal(res.status, 200, res.body.message);
        assert.match(res.body.message, /^Tu Visa BI Gold tiene Q4,700\.00 disponibles de Q4,800\.00/);
        assert.match(res.body.message, /te toca pagar Q[\d,.]+\.|no te toca pagar nada\./);
        assert.ok(res.body.data.card.statement.dueDate);

        res = await ask('cuotas de la gold');
        assert.match(res.body.message, /^En cuotas de tu Visa BI Gold debés Q1,000\.00: licuadora, faltan Q1,000\.00 \(0 de 10\)\. Te toca pagar Q100\.00/);

        res = await ask('cuánto me queda en la cashback');
        assert.match(res.body.message, /^Tu Cashback Gas tiene Q3,000\.00/);

        res = await ask();
        assert.match(res.body.message, /^Disponible de tus tarjetas\. Visa BI Gold: Q4,700\.00\. Cashback Gas: Q3,000\.00\./);

        res = await ask('cuánto me queda en la azul');
        assert.match(res.body.message, /^No reconocí la tarjeta\. Tenés: Visa BI Gold, Cashback Gas\./);
    });
});
