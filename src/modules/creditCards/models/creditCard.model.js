const mongoose = require("mongoose");

const creditCardSchema = mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    name: {
        type: String,
        required: true
    },
    alias: {
        type: String
    },
    // Red de la tarjeta para dibujarla en la app. null = sin elegir (tarjetas viejas).
    network: {
        type: String,
        enum: ['visa', 'mastercard', 'amex', null],
        default: null
    },
    limitGTQ: {
        type: Number,
        required: true
    },
    installmentsLimit: {
        type: Number,
        default: 0 // Will be set in service if 0
    },
    exchangeRate: {
        type: Number,
        default: 8 // Default conversion rate, user can update it
    },
    cutoffDay: {
        type: Number, // Day of the month (1-31)
        required: true
    },
    paymentDay: {
        type: Number, // Day of the month (1-31)
        required: true
    },
    // Última alerta de límite enviada, para avisar una sola vez por ciclo.
    limitAlert: {
        cycle: { type: String, default: null },
        level: { type: Number, default: 0 }
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, {
    versionKey: false,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Virtual: Limit in USD based on current rate
creditCardSchema.virtual('limitUSD').get(function() {
    return this.exchangeRate ? this.limitGTQ / this.exchangeRate : null;
});

module.exports = mongoose.model('CreditCard', creditCardSchema);
