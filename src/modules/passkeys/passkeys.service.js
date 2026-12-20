'use strict';

const PasskeyModel = require('./passkey.model');
const ChallengeModel = require('./challenge.model');
const UserModel = require('../users/users.model');
const webauthn = require('../../services/webauthn');
const { generateToken } = require('../../services/jwt');
const { AppError } = require('../../utils/http');
const { env } = require('../../../config/env');

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const FAILED = 'No se pudo verificar Face ID. Intentá de nuevo o entrá con tu contraseña.';

async function saveChallenge(challenge, type, userId = null) {
    const doc = await ChallengeModel.create({
        challenge,
        type,
        user: userId,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
    });
    return doc._id.toString();
}

/** Toma el reto y lo borra (solo sirve una vez). */
async function consumeChallenge(challengeId, type, userId = null) {
    const query = { _id: challengeId, type, expiresAt: { $gt: new Date() } };
    if (userId) query.user = userId;
    const doc = await ChallengeModel.findOneAndDelete(query);
    if (!doc) throw new AppError(400, 'El intento de Face ID expiró. Intentá de nuevo.');
    return doc.challenge;
}

const common = () => ({ expectedOrigin: env.webauthn.origins, expectedRPID: env.webauthn.rpID });

// ---------- Registrar una passkey (con sesión iniciada) ----------

exports.registrationOptions = async (userId) => {
    const user = await UserModel.findById(userId);
    if (!user) throw new AppError(404, 'No se encontró el usuario.');
    const existing = await PasskeyModel.find({ user: userId });

    const options = await webauthn.generateRegistrationOptions({
        rpName: env.webauthn.rpName,
        rpID: env.webauthn.rpID,
        userName: user.email,
        userDisplayName: user.name,
        userID: new TextEncoder().encode(user._id.toString()),
        attestationType: 'none',
        excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });

    const challengeId = await saveChallenge(options.challenge, 'registration', userId);
    return { options, challengeId };
};

exports.verifyRegistration = async (userId, { challengeId, response, name }) => {
    const expectedChallenge = await consumeChallenge(challengeId, 'registration', userId);

    let verification;
    try {
        verification = await webauthn.verifyRegistrationResponse({
            response,
            expectedChallenge,
            ...common(),
            requireUserVerification: true,
        });
    } catch (error) {
        console.error('Registro de passkey falló:', error.message);
        throw new AppError(400, FAILED);
    }
    if (!verification.verified) throw new AppError(400, FAILED);

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    if (await PasskeyModel.exists({ credentialId: credential.id })) {
        throw new AppError(409, 'Este dispositivo ya tiene Face ID registrado.');
    }

    return PasskeyModel.create({
        user: userId,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports || [],
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        name: name || 'Mi dispositivo',
    });
};

// ---------- Entrar con passkey (sin sesión) ----------

exports.loginOptions = async () => {
    // Sin allowCredentials: el iPhone ofrece las passkeys guardadas para este sitio.
    const options = await webauthn.generateAuthenticationOptions({
        rpID: env.webauthn.rpID,
        userVerification: 'required',
    });
    const challengeId = await saveChallenge(options.challenge, 'authentication');
    return { options, challengeId };
};

exports.verifyLogin = async ({ challengeId, response }) => {
    const expectedChallenge = await consumeChallenge(challengeId, 'authentication');

    const passkey = await PasskeyModel.findOne({ credentialId: response.id });
    if (!passkey) {
        throw new AppError(401, 'Este Face ID ya no está registrado. Entrá con tu contraseña y activalo de nuevo.');
    }

    let verification;
    try {
        verification = await webauthn.verifyAuthenticationResponse({
            response,
            expectedChallenge,
            ...common(),
            credential: {
                id: passkey.credentialId,
                publicKey: new Uint8Array(passkey.publicKey),
                counter: passkey.counter,
                transports: passkey.transports,
            },
            requireUserVerification: true,
        });
    } catch (error) {
        console.error('Login con passkey falló:', error.message);
        throw new AppError(401, FAILED);
    }
    if (!verification.verified) throw new AppError(401, FAILED);

    passkey.counter = verification.authenticationInfo.newCounter;
    passkey.lastUsedAt = new Date();
    await passkey.save();

    const user = await UserModel.findById(passkey.user);
    if (!user) throw new AppError(401, FAILED);
    return { user, token: generateToken(user) };
};

// ---------- Administrar ----------

exports.list = (userId) => PasskeyModel.find({ user: userId }).sort({ createdAt: -1 });

exports.rename = async (userId, id, name) => {
    const passkey = await PasskeyModel.findOneAndUpdate({ _id: id, user: userId }, { name }, { new: true });
    if (!passkey) throw new AppError(404, 'No se encontró ese Face ID.');
    return passkey;
};

exports.remove = async (userId, id) => {
    const passkey = await PasskeyModel.findOneAndDelete({ _id: id, user: userId });
    if (!passkey) throw new AppError(404, 'No se encontró ese Face ID.');
};
