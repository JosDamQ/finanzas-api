'use strict';

const mongoose = require('mongoose');

// Suscripción de Web Push de un dispositivo (la web instalada en el iPhone, la Mac, etc.).
const pushSubscriptionSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        endpoint: { type: String, required: true, unique: true },
        keys: {
            p256dh: { type: String, required: true },
            auth: { type: String, required: true },
        },
        userAgent: { type: String, default: null },
        createdAt: { type: Date, default: Date.now },
        lastSuccessAt: { type: Date, default: null },
    },
    { versionKey: false }
);

module.exports = mongoose.model('PushSubscription', pushSubscriptionSchema);
