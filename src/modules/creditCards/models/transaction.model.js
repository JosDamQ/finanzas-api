'use strict';

const mongoose = require('mongoose');

/**
 * Movimiento (gasto o ingreso). Vive en la colección `transactions` de siempre:
 * los documentos viejos son compras con tarjeta y siguen funcionando igual
 * (sin `paymentMethod` se asume tarjeta de crédito). Todos los campos nuevos son opcionales.
 */
const PAYMENT_METHODS = ['credit_card', 'debit', 'cash', 'transfer'];
const SOURCES = ['manual', 'apple_pay', 'voice', 'shortcut', 'budget'];
const STATUSES = ['confirmed', 'review'];

const transactionSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        type: { type: String, enum: ['expense', 'income'], default: 'expense' },
        amount: { type: Number, required: true, min: 0 },
        currency: { type: String, enum: ['GTQ', 'USD'], required: true, default: 'GTQ' },
        date: { type: Date, default: Date.now },
        description: { type: String, required: true, trim: true },
        merchant: { type: String, default: null, trim: true },
        category: { type: String, default: 'otros' },

        paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'credit_card' },
        card: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'CreditCard',
            default: null,
            required() {
                return this.paymentMethod === 'credit_card' && this.status !== 'review';
            },
        },
        // Solo tarjeta: ya se pagó en el estado de cuenta.
        isPaid: { type: Boolean, default: false },

        source: { type: String, enum: SOURCES, default: 'manual' },
        status: { type: String, enum: STATUSES, default: 'confirmed' },

        // Si se registró al marcar pagado un renglón del presupuesto.
        budgetLink: {
            budget: { type: mongoose.Schema.Types.ObjectId, ref: 'Budget', default: null },
            expense: { type: mongoose.Schema.Types.ObjectId, default: null },
        },
        // Lo que llegó tal cual desde un Atajo (para revisar/depurar).
        raw: { type: mongoose.Schema.Types.Mixed, default: null },
        createdAt: { type: Date, default: Date.now },
    },
    { versionKey: false }
);

transactionSchema.index({ user: 1, date: -1 });
transactionSchema.index({ user: 1, status: 1 });
transactionSchema.index({ card: 1, isPaid: 1 });

const TransactionModel = mongoose.model('Transaction', transactionSchema);
TransactionModel.PAYMENT_METHODS = PAYMENT_METHODS;
TransactionModel.SOURCES = SOURCES;
TransactionModel.STATUSES = STATUSES;

module.exports = TransactionModel;
