'use strict';

const objectId = { type: ['string', 'null'], pattern: '^[a-fA-F0-9]{24}$', errorMessage: 'La tarjeta no es válida' };

const props = {
    type: { type: 'string', enum: ['expense', 'income'], errorMessage: 'El tipo debe ser gasto o ingreso' },
    amount: { type: 'number', exclusiveMinimum: 0, errorMessage: 'El monto debe ser mayor a 0' },
    currency: { type: 'string', enum: ['GTQ', 'USD'], errorMessage: 'La moneda debe ser GTQ o USD' },
    date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}', errorMessage: 'La fecha debe tener el formato AAAA-MM-DD' },
    description: { type: 'string', maxLength: 120, errorMessage: 'La descripción es muy larga' },
    merchant: { type: ['string', 'null'], maxLength: 120, errorMessage: 'El comercio es muy largo' },
    category: { type: 'string', minLength: 1, maxLength: 40, errorMessage: 'La categoría no es válida' },
    paymentMethod: {
        type: 'string',
        enum: ['credit_card', 'debit', 'cash', 'transfer'],
        errorMessage: 'La forma de pago debe ser tarjeta de crédito, débito, efectivo o transferencia',
    },
    card: objectId,
    isPaid: { type: 'boolean' },
};

exports.create = {
    type: 'object',
    properties: props,
    required: ['amount'],
    errorMessage: { required: { amount: 'El monto es obligatorio' } },
    additionalProperties: false,
};

exports.update = { type: 'object', properties: props, minProperties: 1, additionalProperties: false };

exports.confirm = { type: 'object', properties: props, additionalProperties: false };

exports.listQuery = {
    type: 'object',
    properties: {
        from: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', errorMessage: 'La fecha "desde" no es válida' },
        to: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', errorMessage: 'La fecha "hasta" no es válida' },
        category: { type: 'string' },
        paymentMethod: { type: 'string' },
        card: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
        status: { type: 'string', enum: ['confirmed', 'review'] },
        type: { type: 'string', enum: ['expense', 'income'] },
        owed: { type: 'string', enum: ['1'] },
        q: { type: 'string', maxLength: 60 },
        page: { type: 'string', pattern: '^\\d+$' },
        limit: { type: 'string', pattern: '^\\d+$' },
    },
};

exports.monthlyQuery = {
    type: 'object',
    properties: { to: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', errorMessage: 'El mes no es válido' } },
};
