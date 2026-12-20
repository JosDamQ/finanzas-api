'use strict';

const mongoose = require('mongoose');

// Intentos fallidos de login. Mongo borra cada documento solo cuando vence (índice TTL).
const loginAttemptSchema = new mongoose.Schema(
    {
        key: { type: String, required: true, unique: true },
        count: { type: Number, default: 0 },
        expiresAt: { type: Date, required: true },
    },
    { versionKey: false }
);

loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('LoginAttempt', loginAttemptSchema);
