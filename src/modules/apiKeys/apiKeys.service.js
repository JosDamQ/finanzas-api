'use strict';

const crypto = require('crypto');
const ApiKeyModel = require('./apiKey.model');
const { AppError } = require('../../utils/http');

const PREFIX = 'fin_';
const MAX_KEYS = 10;
const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

exports.PREFIX = PREFIX;

exports.create = async (userId, name) => {
    if ((await ApiKeyModel.countDocuments({ user: userId })) >= MAX_KEYS) {
        throw new AppError(400, `Podés tener máximo ${MAX_KEYS} llaves. Borrá alguna que no usés.`);
    }
    const key = PREFIX + crypto.randomBytes(24).toString('base64url');
    const doc = await ApiKeyModel.create({ user: userId, name, prefix: key.slice(0, 10), hash: hashKey(key) });
    return { ...doc.toJSON(), key };
};

exports.list = (userId) => ApiKeyModel.find({ user: userId }).sort({ createdAt: -1 });

exports.remove = async (userId, id) => {
    const doc = await ApiKeyModel.findOneAndDelete({ _id: id, user: userId });
    if (!doc) throw new AppError(404, 'No se encontró la llave.');
};

/** Devuelve el id del usuario dueño de la llave, o null. */
exports.resolve = async (key) => {
    if (!key || !key.startsWith(PREFIX)) return null;
    const doc = await ApiKeyModel.findOneAndUpdate({ hash: hashKey(key) }, { lastUsedAt: new Date() });
    return doc ? doc.user.toString() : null;
};
