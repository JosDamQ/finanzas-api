'use strict';

const bcrypt = require('bcrypt');
const UserModel = require('./users.model');
const LoginAttemptModel = require('./loginAttempt.model');
const { generateToken } = require('../../services/jwt');
const { AppError } = require('../../utils/http');

const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const INVALID_CREDENTIALS = 'Correo o contraseña incorrectos.';

// Si el correo no existe igual comparamos contra un hash real, así la respuesta tarda
// lo mismo y no se puede adivinar qué correos están registrados.
let dummyHash = null;
const getDummyHash = async () => (dummyHash ??= await bcrypt.hash('usuario-inexistente', 10));

const normalizeEmail = (email) => String(email).trim().toLowerCase();
exports.normalizeEmail = normalizeEmail;

const findByEmail = (email) => UserModel.findOne({ email: normalizeEmail(email) }).collation(CASE_INSENSITIVE);

async function assertNotLocked(key) {
    const attempt = await LoginAttemptModel.findOne({ key });
    if (attempt && attempt.count >= MAX_ATTEMPTS && attempt.expiresAt > new Date()) {
        const minutes = Math.max(1, Math.ceil((attempt.expiresAt - Date.now()) / 60000));
        throw new AppError(
            429,
            `Demasiados intentos fallidos. Esperá ${minutes} minuto${minutes === 1 ? '' : 's'} e intentá de nuevo.`
        );
    }
}

async function registerFailure(key) {
    const expiresAt = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
    await LoginAttemptModel.updateOne(
        { key },
        { $inc: { count: 1 }, $set: { expiresAt } },
        { upsert: true }
    );
}

exports.registerUser = async ({ name, birthdate, phone, email, password }) => {
    const normalizedEmail = normalizeEmail(email);
    const phoneNumber = Number(phone);

    if (await findByEmail(normalizedEmail)) {
        throw new AppError(409, 'Ya existe una cuenta con ese correo.');
    }
    if (await UserModel.findOne({ phone: phoneNumber })) {
        throw new AppError(409, 'Ya existe una cuenta con ese teléfono.');
    }

    const user = await UserModel.create({
        name,
        birthdate,
        phone: phoneNumber,
        email: normalizedEmail,
        password: await bcrypt.hash(password, 10),
    });

    return { user, token: generateToken(user) };
};

exports.login = async ({ email, password }) => {
    const key = `login:${normalizeEmail(email)}`;
    await assertNotLocked(key);

    const user = await findByEmail(email);
    const isMatch = await bcrypt.compare(password, user ? user.password : await getDummyHash());

    if (!user || !isMatch) {
        await registerFailure(key);
        throw new AppError(401, INVALID_CREDENTIALS);
    }

    await LoginAttemptModel.deleteOne({ key });
    return { user, token: generateToken(user) };
};

exports.getById = async (id) => {
    const user = await UserModel.findById(id);
    if (!user) throw new AppError(404, 'No se encontró el usuario.');
    return user;
};

exports.saveFcmToken = async (id, fcmToken) => {
    const user = await UserModel.findByIdAndUpdate(id, { fcmToken }, { new: true });
    if (!user) throw new AppError(404, 'No se encontró el usuario.');
    return user;
};
