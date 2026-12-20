'use strict';

require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const UserModel = require('../src/modules/users/users.model');
const LoginAttemptModel = require('../src/modules/users/loginAttempt.model');
const users = require('../src/modules/users/users.service');

// Simulación en memoria de las dos colecciones que usa el login.
function mockDb(storedUsers) {
    const attempts = new Map();
    UserModel.findOne = (query) => ({
        collation: async () => storedUsers.find((u) => u.email.toLowerCase() === query.email) || null,
    });
    LoginAttemptModel.findOne = async ({ key }) => attempts.get(key) || null;
    LoginAttemptModel.updateOne = async ({ key }, update) => {
        const current = attempts.get(key) || { count: 0 };
        attempts.set(key, { count: current.count + update.$inc.count, expiresAt: update.$set.expiresAt });
    };
    LoginAttemptModel.deleteOne = async ({ key }) => attempts.delete(key);
    return attempts;
}

const makeUser = async () =>
    new UserModel({
        name: 'Damián',
        birthdate: new Date('2004-01-01'),
        phone: 12345678,
        email: 'Damian@Correo.com', // guardado viejo con mayúsculas
        password: await bcrypt.hash('clave-segura', 10),
    });

test('login correcto (sin importar mayúsculas ni espacios) da token de 15 días y no expone la contraseña', async () => {
    mockDb([await makeUser()]);
    const { user, token } = await users.login({ email: '  damian@correo.com ', password: 'clave-segura' });

    const payload = jwt.verify(token, process.env.SECRET_KEY);
    const days = (payload.exp - payload.iat) / 86400;
    assert.equal(days, 15);

    const json = JSON.parse(JSON.stringify(user));
    assert.equal(json.password, undefined);
    assert.equal(json.name, 'Damián');
});

test('contraseña incorrecta y correo inexistente dan el mismo mensaje', async () => {
    mockDb([await makeUser()]);
    await assert.rejects(users.login({ email: 'damian@correo.com', password: 'mala' }), {
        status: 401,
        message: 'Correo o contraseña incorrectos.',
    });
    await assert.rejects(users.login({ email: 'otro@correo.com', password: 'mala' }), {
        status: 401,
        message: 'Correo o contraseña incorrectos.',
    });
});

test('5 intentos fallidos bloquean el login un rato', async () => {
    mockDb([await makeUser()]);
    for (let i = 0; i < 5; i++) {
        await assert.rejects(users.login({ email: 'damian@correo.com', password: 'mala' }), { status: 401 });
    }
    await assert.rejects(users.login({ email: 'damian@correo.com', password: 'clave-segura' }), {
        status: 429,
        message: /Demasiados intentos/,
    });
});

test('un login correcto limpia los intentos fallidos', async () => {
    const attempts = mockDb([await makeUser()]);
    await assert.rejects(users.login({ email: 'damian@correo.com', password: 'mala' }));
    assert.equal(attempts.size, 1);
    await users.login({ email: 'damian@correo.com', password: 'clave-segura' });
    assert.equal(attempts.size, 0);
});
