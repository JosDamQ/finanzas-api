'use strict';

// Face ID (passkeys), Web Push y job diario, contra un Mongo temporal.
// La parte criptográfica de WebAuthn y el envío real de push se simulan.
require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const webpush = require('../src/services/webpush');
const { MongoMemoryServer } = require('mongodb-memory-server');

const vapid = webpush.generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
process.env.VAPID_SUBJECT = 'https://finanzas.test';
process.env.CRON_SECRET = 'secreto-del-cron';

let mongod, app, mongoose;
const sentPushes = [];

test.before(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.URI_MONGO = mongod.getUri('finanzas-extras');
    app = require('../config/app');
    mongoose = require('mongoose');
    await require('../config/mongo').connect();
    await mongoose.connection.syncIndexes();

    webpush.sendNotification = async (sub, message) => {
        if (sub.endpoint.includes('vencido')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
        sentPushes.push({ endpoint: sub.endpoint, payload: JSON.parse(message) });
        return { statusCode: 201 };
    };
});

test.after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});

async function loggedInAgent(email = 'yo@correo.com', phone = 55550001) {
    const agent = request.agent(app);
    const res = await agent
        .post('/api/v1/users/register')
        .send({ name: 'Yo', birthdate: '2004-01-01', phone, email, password: 'clave-segura' });
    assert.equal(res.status, 201, res.body.message);
    return { agent, user: res.body.data.user };
}

test('Face ID: registrar, entrar, listar, renombrar y borrar', async () => {
    const webauthn = require('../src/services/webauthn');
    const { agent, user } = await loggedInAgent('faceid@correo.com', 55550002);

    // 1) Opciones reales de registro
    let res = await agent.post('/api/v1/passkeys/register/options');
    assert.equal(res.status, 200, res.body.message);
    const { options, challengeId } = res.body.data;
    assert.equal(options.rp.id, 'localhost');
    assert.equal(options.authenticatorSelection.userVerification, 'required');

    // 2) Verificación (simulada)
    let seenChallenge;
    webauthn.verifyRegistrationResponse = async (opts) => {
        seenChallenge = opts.expectedChallenge;
        return {
            verified: true,
            registrationInfo: {
                credential: { id: 'cred-123', publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ['internal'] },
                credentialDeviceType: 'multiDevice',
                credentialBackedUp: true,
            },
        };
    };
    const fakeResponse = { id: 'cred-123', rawId: 'cred-123', response: {}, type: 'public-key' };
    res = await agent.post('/api/v1/passkeys/register/verify').send({ challengeId, response: fakeResponse, name: 'iPhone' });
    assert.equal(res.status, 201, res.body.message);
    assert.equal(seenChallenge, options.challenge);
    assert.equal(res.body.data.name, 'iPhone');
    assert.equal(res.body.data.publicKey, undefined);

    // 3) El reto no se puede reusar
    res = await agent.post('/api/v1/passkeys/register/verify').send({ challengeId, response: fakeResponse });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /expiró/);

    // 4) Entrar con Face ID desde otro "navegador" sin sesión
    const browser = request.agent(app);
    res = await browser.post('/api/v1/passkeys/login/options');
    assert.equal(res.status, 200);
    const login = res.body.data;
    assert.equal(login.options.userVerification, 'required');

    webauthn.verifyAuthenticationResponse = async (opts) => {
        assert.equal(opts.credential.id, 'cred-123');
        assert.deepEqual([...opts.credential.publicKey], [1, 2, 3]);
        return { verified: true, authenticationInfo: { newCounter: 7 } };
    };
    res = await browser.post('/api/v1/passkeys/login/verify').send({ challengeId: login.challengeId, response: fakeResponse });
    assert.equal(res.status, 200, res.body.message);
    assert.equal(res.body.data.user._id, user._id);
    assert.equal(res.body.data.token, undefined, 'el front web usa solo la cookie');
    res = await browser.get('/api/v1/users/profile');
    assert.equal(res.status, 200);

    // 5) Fallo de verificación → mensaje claro
    res = await browser.post('/api/v1/passkeys/login/options');
    webauthn.verifyAuthenticationResponse = async () => {
        throw new Error('firma inválida');
    };
    const bad = await request(app)
        .post('/api/v1/passkeys/login/verify')
        .send({ challengeId: res.body.data.challengeId, response: fakeResponse });
    assert.equal(bad.status, 401);
    assert.match(bad.body.message, /contraseña/);

    // 6) Listar, renombrar, borrar
    res = await agent.get('/api/v1/passkeys');
    assert.equal(res.body.data.length, 1);
    assert.ok(res.body.data[0].lastUsedAt);
    const id = res.body.data[0]._id;
    res = await agent.patch(`/api/v1/passkeys/${id}`).send({ name: 'iPhone de Damián' });
    assert.equal(res.body.data.name, 'iPhone de Damián');
    res = await agent.delete(`/api/v1/passkeys/${id}`);
    assert.equal(res.status, 200);

    // 7) Passkey borrada → no deja entrar
    res = await browser.post('/api/v1/passkeys/login/options');
    const gone = await request(app)
        .post('/api/v1/passkeys/login/verify')
        .send({ challengeId: res.body.data.challengeId, response: fakeResponse });
    assert.equal(gone.status, 401);
    assert.match(gone.body.message, /ya no está registrado/);
});

test('notificaciones: suscribir, probar y limpiar dispositivos vencidos', async () => {
    const { agent } = await loggedInAgent('push@correo.com', 55550003);

    let res = await request(app).get('/api/v1/notifications/public-key');
    assert.equal(res.body.data.publicKey, vapid.publicKey);

    res = await agent.post('/api/v1/notifications/test');
    assert.equal(res.status, 400);
    assert.match(res.body.message, /pantalla de inicio/);

    const sub = (endpoint) => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } });
    await agent.post('/api/v1/notifications/subscribe').send(sub('https://web.push.apple.com/iphone'));
    await agent.post('/api/v1/notifications/subscribe').send(sub('https://web.push.apple.com/vencido'));
    res = await agent.get('/api/v1/notifications/status');
    assert.deepEqual(res.body.data, { configured: true, devices: 2 });

    res = await agent.post('/api/v1/notifications/test');
    assert.equal(res.status, 200, res.body.message);
    assert.equal(res.body.data.delivered, 1);
    assert.equal(sentPushes.at(-1).payload.type, 'test');

    res = await agent.get('/api/v1/notifications/status');
    assert.equal(res.body.data.devices, 1, 'el dispositivo vencido (410) se borra');

    res = await agent.post('/api/v1/notifications/subscribe').send({ endpoint: 'http://inseguro', keys: {} });
    assert.equal(res.status, 400);
});

test('alerta de límite: llega una sola vez por nivel en el ciclo', async () => {
    const { agent } = await loggedInAgent('alertas@correo.com', 55550004);
    await agent.post('/api/v1/notifications/subscribe').send({ endpoint: 'https://push/alertas', keys: { p256dh: 'p', auth: 'a' } });
    const card = (await agent.post('/api/v1/credit-cards').send({ name: 'Gold', limitGTQ: 1000, cutoffDay: 15, paymentDay: 5 })).body.data;

    const alertsSent = () => sentPushes.filter((p) => p.endpoint === 'https://push/alertas').map((p) => p.payload.type);
    const buy = (amount) =>
        agent.post(`/api/v1/credit-cards/${card._id}/transactions`).send({ description: 'Compra', amount, currency: 'GTQ' });

    await buy(400);
    assert.deepEqual(alertsSent(), []);
    await buy(150); // 55 %
    assert.deepEqual(alertsSent(), ['limit_info']);
    await buy(50); // 60 %: no repite
    assert.deepEqual(alertsSent(), ['limit_info']);
    await buy(320); // 92 %
    assert.deepEqual(alertsSent(), ['limit_info', 'limit_warning']);
    await buy(10);
    assert.deepEqual(alertsSent(), ['limit_info', 'limit_warning']);
});

test('cron diario: protegido, crea el presupuesto del mes y no corre dos veces', async () => {
    const jobs = require('../src/modules/jobs/jobs.service');
    const { agent, user } = await loggedInAgent('cron@correo.com', 55550005);
    await agent.post('/api/v1/notifications/subscribe').send({ endpoint: 'https://push/cron', keys: { p256dh: 'p', auth: 'a' } });

    let res = await request(app).get('/api/v1/cron/daily');
    assert.equal(res.status, 401);
    res = await request(app).get('/api/v1/cron/daily').set('Authorization', 'Bearer otro');
    assert.equal(res.status, 401);

    // Presupuesto de diciembre y tarjeta que vence el 4
    await agent.post('/api/v1/budgets').send({
        month: 12,
        year: 2026,
        type: 'bi-weekly',
        sections: [{ title: 'Primera Quincena', income: 700, expenses: [{ name: 'Internet', amount: 100, isPaid: true }] }],
    });
    const visa = (await agent.post('/api/v1/credit-cards').send({ name: 'Visa', limitGTQ: 1000, cutoffDay: 20, paymentDay: 4 })).body.data;
    // Sin deuda de ese corte no avisa; con una compra antes del corte (20 dic) sí, con el monto.
    await agent.post('/api/v1/credit-cards').send({ name: 'Vacía', limitGTQ: 1000, cutoffDay: 20, paymentDay: 4 });
    await agent.post(`/api/v1/credit-cards/${visa._id}/transactions`).send({ description: 'Súper', amount: 250, currency: 'GTQ', date: '2026-12-10' });
    await agent.post(`/api/v1/credit-cards/${visa._id}/transactions`).send({ description: 'Después del corte', amount: 80, currency: 'GTQ', date: '2026-12-22' });

    // 1 de enero, 9:00 a. m. en Guatemala
    const firstOfJanuary = new Date('2027-01-01T09:00:00-06:00');
    const result = await jobs.runDaily(firstOfJanuary);
    assert.equal(result.budgetsCreated >= 1, true);
    assert.equal(result.paymentReminders, 1, 'solo la Visa (la vacía no debe nada)');

    res = await agent.get('/api/v1/budgets?year=2027');
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].month, 1);
    assert.equal(res.body.data[0].sections[0].expenses[0].isPaid, false);

    const cronPushes = sentPushes.filter((p) => p.endpoint === 'https://push/cron').map((p) => p.payload);
    assert.ok(cronPushes.some((p) => p.title === 'Tu presupuesto de enero ya está listo'));
    assert.ok(cronPushes.some((p) => p.body === 'El pago de tu tarjeta "Visa" vence en 3 días: Q250.00.'));
    assert.ok(!cronPushes.some((p) => p.body.includes('Vacía')));

    const again = await jobs.runDaily(firstOfJanuary);
    assert.equal(again.skipped, true);

    // Día del pago
    const paymentDay = await jobs.runDaily(new Date('2027-01-04T09:00:00-06:00'));
    assert.equal(paymentDay.budgetsCreated, 0);
    const last = sentPushes.filter((p) => p.endpoint === 'https://push/cron').at(-1).payload;
    assert.match(last.body, /Hoy vence el pago de tu tarjeta "Visa": Q250\.00/);

    // Por el endpoint con el secreto correcto
    res = await request(app).get('/api/v1/cron/daily').set('Authorization', 'Bearer secreto-del-cron');
    assert.equal(res.status, 200, res.body.message);
    assert.ok(user._id);
});
