'use strict';

// Prueba de punta a punta contra un Mongo temporal en memoria (no toca la base real).
require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;
let app;
let mongoose;

test.before(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.URI_MONGO = mongod.getUri('finanzas-test');
    app = require('../config/app');
    mongoose = require('mongoose');
    await require('../config/mongo').connect();
    await mongoose.connection.syncIndexes();
});

test.after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

const newUser = {
    name: 'Damián',
    birthdate: '2004-01-01',
    phone: 55554444,
    email: 'Damian@Correo.com',
    password: 'clave-segura',
};

test('flujo completo: cuenta, sesión por cookie, tarjetas, cuotas y presupuestos', async (t) => {
    const agent = request.agent(app); // guarda la cookie de sesión como un navegador

    await t.test('registro devuelve usuario sin contraseña y deja la cookie', async () => {
        const res = await agent.post('/api/v1/users/register').send(newUser);
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.user.email, 'damian@correo.com');
        assert.equal(res.body.data.user.password, undefined);
        const cookie = res.headers['set-cookie'].join(';');
        assert.match(cookie, /session=/);
        assert.match(cookie, /HttpOnly/);
    });

    await t.test('no deja registrar el mismo correo con otras mayúsculas', async () => {
        const res = await request(app)
            .post('/api/v1/users/register')
            .send({ ...newUser, email: 'DAMIAN@correo.com', phone: 55553333 });
        assert.equal(res.status, 409);
        assert.equal(res.body.message, 'Ya existe una cuenta con ese correo.');
    });

    await t.test('login malo muestra mensaje claro', async () => {
        const res = await request(app).post('/api/v1/users/login').send({ email: newUser.email, password: 'mala-clave' });
        assert.equal(res.status, 401);
        assert.equal(res.body.message, 'Correo o contraseña incorrectos.');
    });

    await t.test('perfil con la cookie', async () => {
        const res = await agent.get('/api/v1/users/profile');
        assert.equal(res.status, 200);
        assert.equal(res.body.data.name, 'Damián');
        assert.equal(res.body.data.password, undefined);
    });

    let cardId;
    await t.test('crear tarjeta', async () => {
        const res = await agent
            .post('/api/v1/credit-cards')
            .send({ name: 'Gold', limitGTQ: 5000, cutoffDay: 15, paymentDay: 5, installmentsLimit: null, exchangeRate: 8 });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.availableGTQ, 5000);
        assert.equal(res.body.data.installmentsLimit, 10000);
        cardId = res.body.data._id;
    });

    await t.test('editar tarjeta: subir el límite y cambiar nombre', async () => {
        const res = await agent.patch(`/api/v1/credit-cards/${cardId}`).send({ name: 'Gold BI', limitGTQ: 8000 });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.name, 'Gold BI');
        assert.equal(res.body.data.limitGTQ, 8000);
        assert.equal(res.body.data.cutoffDay, 15);
    });

    let txId;
    await t.test('agregar y editar transacción', async () => {
        let res = await agent
            .post(`/api/v1/credit-cards/${cardId}/transactions`)
            .send({ description: 'Super', amount: 500, currency: 'GTQ', date: '2026-12-10' });
        assert.equal(res.status, 201, res.body.message);
        txId = res.body.data._id;

        res = await agent.patch(`/api/v1/credit-cards/transactions/${txId}`).send({ amount: 650 });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.amount, 650);
    });

    await t.test('compra mayor al disponible se rechaza con mensaje claro', async () => {
        const res = await agent
            .post(`/api/v1/credit-cards/${cardId}/transactions`)
            .send({ description: 'Tele', amount: 99999, currency: 'GTQ' });
        assert.equal(res.status, 400);
        assert.match(res.body.message, /supera el disponible/);
    });

    let planId;
    await t.test('plan de cuotas: calcula el monto por cuota y se puede pagar y deshacer', async () => {
        let res = await agent
            .post(`/api/v1/credit-cards/${cardId}/installments`)
            .send({ description: 'Consola', totalAmount: 3000, currency: 'GTQ', totalInstallments: 10 });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.amountPerInstallment, 300);
        planId = res.body.data._id;

        res = await agent.post(`/api/v1/credit-cards/installments/${planId}/pay`);
        assert.equal(res.body.data.paidInstallments, 1);
        assert.equal(res.body.data.remainingAmount, 2700);

        res = await agent.post(`/api/v1/credit-cards/installments/${planId}/unpay`);
        assert.equal(res.body.data.paidInstallments, 0);
        assert.equal(res.body.data.payments.length, 0);
    });

    await t.test('editar plan de cuotas recalcula el monto por cuota', async () => {
        const res = await agent.patch(`/api/v1/credit-cards/installments/${planId}`).send({ totalInstallments: 12 });
        assert.equal(res.status, 200, res.body.message);
        assert.equal(res.body.data.amountPerInstallment, 250);
    });

    await t.test('pagadas no pueden ser más que el total', async () => {
        const res = await agent.patch(`/api/v1/credit-cards/installments/${planId}`).send({ paidInstallments: 20 });
        assert.equal(res.status, 400);
        assert.match(res.body.message, /no pueden ser más/);
    });

    await t.test('detalle y lista de tarjetas cuadran', async () => {
        const detail = await agent.get(`/api/v1/credit-cards/${cardId}`);
        const list = await agent.get('/api/v1/credit-cards');
        assert.equal(detail.status, 200);
        assert.equal(list.body.data.length, 1);
        assert.equal(list.body.data[0].availableGTQ, detail.body.data.card.availableGTQ);
        assert.equal(detail.body.data.transactions.length, 1);
        assert.equal(typeof detail.body.data.installments[0].pendingInstallments, "number");
    });

    await t.test('ID inválido o ajeno → 404, no 500', async () => {
        let res = await agent.get('/api/v1/credit-cards/no-es-un-id');
        assert.equal(res.status, 404);
        res = await agent.get('/api/v1/credit-cards/507f1f77bcf86cd799439011');
        assert.equal(res.status, 404);
        assert.equal(res.body.message, 'No se encontró la tarjeta.');
    });

    let budgetId;
    await t.test('presupuestos: crear, duplicado, copiar', async () => {
        const body = {
            month: 1,
            year: 2027,
            type: 'bi-weekly',
            currency: 'GTQ',
            sections: [{ title: 'Primera Quincena', income: 700, savings: 0, expenses: [{ name: 'Internet', amount: 100, isPaid: true }] }],
        };
        let res = await agent.post('/api/v1/budgets').send(body);
        assert.equal(res.status, 201, res.body.message);
        budgetId = res.body.data._id;

        res = await agent.post('/api/v1/budgets').send(body);
        assert.equal(res.status, 409);
        assert.equal(res.body.message, 'Ya tenés un presupuesto para ese mes.');

        res = await agent.post('/api/v1/budgets/copy').send({ sourceBudgetId: budgetId, targetMonth: 2, targetYear: 2027 });
        assert.equal(res.status, 201, res.body.message);
        assert.equal(res.body.data.sections[0].expenses[0].isPaid, false);

        res = await agent.put(`/api/v1/budgets/${budgetId}`).send({ ...body, month: 2 });
        assert.equal(res.status, 409, 'no se puede mover a un mes que ya existe');
    });

    await t.test('logout borra la cookie', async () => {
        await agent.post('/api/v1/users/logout');
        const res = await agent.get('/api/v1/users/profile');
        assert.equal(res.status, 401);
    });

    await t.test('la app de Flutter vieja sigue funcionando con Bearer', async () => {
        const login = await request(app).post('/api/v1/users/login').send({ email: 'damian@correo.com', password: 'clave-segura' });
        assert.equal(login.status, 200);
        const res = await request(app).get('/api/v1/budgets').set('Authorization', `Bearer ${login.body.data.token}`);
        assert.equal(res.status, 200);
        assert.equal(res.body.data.length, 2);
    });
});
