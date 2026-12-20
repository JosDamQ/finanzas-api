'use strict';

const mongoose = require('mongoose');

// Lo que la app aprendió: "este comercio/descripción" → categoría (y forma de pago).
const merchantRuleSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        key: { type: String, required: true }, // comercio normalizado
        category: { type: String, required: true },
        paymentMethod: { type: String, default: null },
        card: { type: mongoose.Schema.Types.ObjectId, ref: 'CreditCard', default: null },
        hits: { type: Number, default: 1 },
        updatedAt: { type: Date, default: Date.now },
    },
    { versionKey: false }
);

merchantRuleSchema.index({ user: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('MerchantRule', merchantRuleSchema);
