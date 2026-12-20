'use strict';

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        birthdate: { type: Date, required: true },
        phone: { type: Number, required: true },
        email: {
            type: String,
            required: true,
            trim: true,
            lowercase: true,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'El correo no es válido'],
        },
        password: { type: String, required: true },
        image: { type: String, default: null },
        fcmToken: { type: String, default: null },
        dateCreate: { type: Date, default: Date.now },
    },
    {
        versionKey: false,
        toJSON: {
            transform(doc, ret) {
                delete ret.password;
                delete ret.fcmToken;
                return ret;
            },
        },
    }
);

// Comparación sin importar mayúsculas (hay usuarios viejos guardados con mayúsculas).
userSchema.index(
    { email: 1 },
    { unique: true, collation: { locale: 'en', strength: 2 }, name: 'email_unique_ci' }
);

module.exports = mongoose.model('User', userSchema);
