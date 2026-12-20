'use strict';

require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');

// Sin base de datos: la conexión se simula.
require('../config/mongo').connect = async () => {};
const app = require('../config/app');

test('health responde', async () => {
    const res = await request(app).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
});

test('ruta inexistente → 404 en español', async () => {
    const res = await request(app).get('/api/v1/no-existe');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { success: false, message: 'Ruta no encontrada', data: null });
});

test('sin sesión → 401', async () => {
    const res = await request(app).get('/api/v1/budgets');
    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Tenés que iniciar sesión.');
});

test('token vencido → 401 con mensaje claro', async () => {
    const token = jwt.sign({ id: 'x', exp: Math.floor(Date.now() / 1000) - 10 }, process.env.SECRET_KEY);
    const res = await request(app).get('/api/v1/budgets').set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 401);
    assert.match(res.body.message, /expiró/);
});

test('token inválido en cookie → 401', async () => {
    const res = await request(app).get('/api/v1/budgets').set('Cookie', 'session=basura');
    assert.equal(res.status, 401);
    assert.match(res.body.message, /inválida/);
});

test('login con datos incompletos → 400 en español', async () => {
    const res = await request(app).post('/api/v1/users/login').send({ email: 'no-es-correo' });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /correo válido/);
    assert.match(res.body.message, /contraseña/);
});

test('JSON mal formado → 400', async () => {
    const res = await request(app)
        .post('/api/v1/users/login')
        .set('Content-Type', 'application/json')
        .send('{"email":');
    assert.equal(res.status, 400);
    assert.match(res.body.message, /JSON/);
});

test('editar tarjeta sin datos → 400', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011' }, process.env.SECRET_KEY);
    const res = await request(app)
        .patch('/api/v1/credit-cards/507f1f77bcf86cd799439011')
        .set('Authorization', `Bearer ${token}`)
        .send({});
    assert.equal(res.status, 400);
    assert.match(res.body.message, /ningún dato/);
});

test('editar tarjeta con día inválido → 400', async () => {
    const token = jwt.sign({ id: '507f1f77bcf86cd799439011' }, process.env.SECRET_KEY);
    const res = await request(app)
        .patch('/api/v1/credit-cards/507f1f77bcf86cd799439011')
        .set('Authorization', `Bearer ${token}`)
        .send({ cutoffDay: 40 });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /corte/);
});
