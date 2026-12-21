'use strict';

const mongoose = require('mongoose');

// Categorías propias del usuario (las base están en categories.defaults.js).
// Un documento con la `key` de una base guarda los cambios del usuario sobre ella.
const categorySchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        key: { type: String, required: true },
        name: { type: String, required: true, trim: true },
        icon: { type: String, default: '🏷️' },
        color: { type: String, default: '#6B7280' },
        type: { type: String, enum: ['expense', 'income'], default: 'expense' },
        keywords: { type: [String], default: [] },
        // Eliminada: ya no se ofrece, pero los movimientos viejos conservan su nombre e ícono.
        hidden: { type: Boolean, default: false },
        createdAt: { type: Date, default: Date.now },
    },
    { versionKey: false }
);

categorySchema.index({ user: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('Category', categorySchema);
