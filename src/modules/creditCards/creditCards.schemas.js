'use strict';

const isoDate = {
    type: 'string',
    pattern: '^\\d{4}-\\d{2}-\\d{2}',
    errorMessage: 'La fecha debe tener el formato AAAA-MM-DD',
};
const currency = { type: 'string', enum: ['GTQ', 'USD'], errorMessage: 'La moneda debe ser GTQ o USD' };
const day = (label) => ({
    type: 'integer',
    minimum: 1,
    maximum: 31,
    errorMessage: `El día de ${label} debe estar entre 1 y 31`,
});

const cardProperties = {
    name: { type: 'string', minLength: 1, maxLength: 60, errorMessage: 'El nombre de la tarjeta es obligatorio' },
    alias: { type: ['string', 'null'], maxLength: 60, errorMessage: 'El alias no es válido' },
    network: {
        type: ['string', 'null'],
        enum: ['visa', 'mastercard', 'amex', null],
        errorMessage: 'El tipo de tarjeta debe ser Visa, Mastercard o Amex',
    },
    limitGTQ: { type: 'number', minimum: 0, errorMessage: 'El límite debe ser 0 o más' },
    installmentsLimit: {
        type: ['number', 'null'],
        minimum: 0,
        errorMessage: 'El límite de cuotas debe ser 0 o más',
    },
    exchangeRate: { type: ['number', 'null'], exclusiveMinimum: 0, errorMessage: 'El tipo de cambio debe ser mayor a 0' },
    cutoffDay: day('corte'),
    paymentDay: day('pago'),
};

exports.createCard = {
    type: 'object',
    properties: cardProperties,
    required: ['name', 'limitGTQ', 'cutoffDay', 'paymentDay'],
    errorMessage: {
        required: {
            name: 'El nombre de la tarjeta es obligatorio',
            limitGTQ: 'El límite es obligatorio',
            cutoffDay: 'El día de corte es obligatorio',
            paymentDay: 'El día de pago es obligatorio',
        },
    },
    additionalProperties: false,
};

/** Editar tarjeta: se manda solo lo que cambia. */
exports.updateCard = {
    type: 'object',
    properties: cardProperties,
    minProperties: 1,
    additionalProperties: false,
};

const transactionProperties = {
    date: isoDate,
    description: { type: 'string', minLength: 1, maxLength: 120, errorMessage: 'La descripción es obligatoria' },
    amount: { type: 'number', exclusiveMinimum: 0, errorMessage: 'El monto debe ser mayor a 0' },
    currency,
    category: { type: 'string', maxLength: 50 },
    isPaid: { type: 'boolean' },
};

exports.addTransaction = {
    type: 'object',
    properties: transactionProperties,
    required: ['description', 'amount', 'currency'],
    errorMessage: {
        required: {
            description: 'La descripción es obligatoria',
            amount: 'El monto es obligatorio',
            currency: 'La moneda es obligatoria',
        },
    },
    additionalProperties: false,
};

exports.updateTransaction = {
    type: 'object',
    properties: transactionProperties,
    minProperties: 1,
    additionalProperties: false,
};

const installmentProperties = {
    description: { type: 'string', minLength: 1, maxLength: 120, errorMessage: 'La descripción es obligatoria' },
    totalAmount: { type: 'number', exclusiveMinimum: 0, errorMessage: 'El monto total debe ser mayor a 0' },
    currency,
    totalInstallments: {
        type: 'integer',
        minimum: 1,
        maximum: 120,
        errorMessage: 'El número de cuotas debe estar entre 1 y 120',
    },
    paidInstallments: { type: 'integer', minimum: 0, errorMessage: 'Las cuotas pagadas deben ser 0 o más' },
    amountPerInstallment: { type: 'number', exclusiveMinimum: 0, errorMessage: 'El monto por cuota debe ser mayor a 0' },
    startDate: isoDate,
};

exports.addInstallment = {
    type: 'object',
    properties: installmentProperties,
    required: ['description', 'totalAmount', 'currency', 'totalInstallments'],
    errorMessage: {
        required: {
            description: 'La descripción es obligatoria',
            totalAmount: 'El monto total es obligatorio',
            currency: 'La moneda es obligatoria',
            totalInstallments: 'El número de cuotas es obligatorio',
        },
    },
    additionalProperties: false,
};

exports.updateInstallment = {
    type: 'object',
    properties: installmentProperties,
    minProperties: 1,
    additionalProperties: false,
};

exports.payAll = {
    type: 'object',
    properties: {
        total: { type: 'number', errorMessage: 'El total no es válido' },
        scope: { type: 'string', enum: ['all', 'statement'] },
    },
    required: ['total'],
    errorMessage: { required: { total: 'Falta el total a pagar' } },
    additionalProperties: false,
};
