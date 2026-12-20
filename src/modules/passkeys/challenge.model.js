'use strict';

const mongoose = require('mongoose');

// Reto de WebAuthn pendiente. Dura 5 minutos y se usa una sola vez.
// Se guarda en Mongo porque en serverless la memoria no se comparte entre requests.
const challengeSchema = new mongoose.Schema(
    {
        challenge: { type: String, required: true },
        type: { type: String, enum: ['registration', 'authentication'], required: true },
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        expiresAt: { type: Date, required: true },
    },
    { versionKey: false }
);

challengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('WebauthnChallenge', challengeSchema);
