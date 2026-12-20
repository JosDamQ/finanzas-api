'use strict';

const webpush = require('../../services/webpush');
const PushSubscriptionModel = require('./pushSubscription.model');
const { AppError } = require('../../utils/http');
const { env } = require('../../../config/env');

const isConfigured = () => Boolean(env.vapid.publicKey && env.vapid.privateKey);

let vapidReady = false;
function ensureVapid() {
    if (!isConfigured()) return false;
    if (!vapidReady) {
        webpush.setVapidDetails(env.vapid.subject, env.vapid.publicKey, env.vapid.privateKey);
        vapidReady = true;
    }
    return true;
}

exports.isConfigured = isConfigured;

exports.getPublicKey = () => {
    if (!isConfigured()) throw new AppError(503, 'Las notificaciones todavía no están configuradas en el servidor.');
    return env.vapid.publicKey;
};

exports.subscribe = async (userId, { endpoint, keys }, userAgent) =>
    PushSubscriptionModel.findOneAndUpdate(
        { endpoint },
        { user: userId, endpoint, keys, userAgent: userAgent || null },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

exports.unsubscribe = async (userId, endpoint) => {
    await PushSubscriptionModel.deleteOne({ user: userId, endpoint });
};

exports.countDevices = (userId) => PushSubscriptionModel.countDocuments({ user: userId });

/**
 * Manda una notificación a todos los dispositivos del usuario.
 * payload: { title, body, url?, tag?, type? } → lo muestra el service worker del front.
 * Nunca lanza error: devuelve cuántas se entregaron.
 */
exports.sendToUser = async (userId, payload) => {
    if (!userId || !ensureVapid()) return 0;

    const subscriptions = await PushSubscriptionModel.find({ user: userId });
    const message = JSON.stringify(payload);
    let delivered = 0;

    await Promise.all(
        subscriptions.map(async (sub) => {
            try {
                await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, message, {
                    TTL: 24 * 60 * 60,
                    urgency: 'normal',
                });
                delivered++;
                await PushSubscriptionModel.updateOne({ _id: sub._id }, { lastSuccessAt: new Date() });
            } catch (error) {
                // 404/410: el dispositivo ya no existe o quitó el permiso → se borra.
                if (error.statusCode === 404 || error.statusCode === 410) {
                    await PushSubscriptionModel.deleteOne({ _id: sub._id });
                } else {
                    console.error('Error enviando push:', error.statusCode, error.body || error.message);
                }
            }
        })
    );

    return delivered;
};
