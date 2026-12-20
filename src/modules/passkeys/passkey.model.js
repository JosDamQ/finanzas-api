'use strict';

const mongoose = require('mongoose');

// Una passkey (Face ID / Touch ID) registrada por el usuario.
const passkeySchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        credentialId: { type: String, required: true, unique: true }, // base64url
        publicKey: { type: Buffer, required: true },
        counter: { type: Number, default: 0 },
        transports: { type: [String], default: [] },
        deviceType: { type: String },
        backedUp: { type: Boolean, default: false },
        name: { type: String, default: 'Mi dispositivo', trim: true },
        createdAt: { type: Date, default: Date.now },
        lastUsedAt: { type: Date, default: null },
    },
    {
        versionKey: false,
        toJSON: {
            transform(doc, ret) {
                delete ret.publicKey;
                delete ret.counter;
                return ret;
            },
        },
    }
);

module.exports = mongoose.model('Passkey', passkeySchema);
