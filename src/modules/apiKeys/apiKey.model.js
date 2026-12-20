'use strict';

const mongoose = require('mongoose');

// Llave personal para los Atajos de iOS. Solo se guarda el hash; la llave completa se ve una vez.
const apiKeySchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
        name: { type: String, default: 'Atajos del iPhone', trim: true },
        prefix: { type: String, required: true }, // primeros caracteres, para reconocerla
        hash: { type: String, required: true, unique: true },
        lastUsedAt: { type: Date, default: null },
        createdAt: { type: Date, default: Date.now },
    },
    {
        versionKey: false,
        toJSON: {
            transform(doc, ret) {
                delete ret.hash;
                return ret;
            },
        },
    }
);

module.exports = mongoose.model('ApiKey', apiKeySchema);
