'use strict';

const expense = {
    type: 'object',
    properties: {
        _id: { type: 'string' },
        name: { type: 'string', maxLength: 100, errorMessage: 'El nombre del gasto no es válido' },
        amount: { type: 'number', minimum: 0, errorMessage: 'El monto de cada gasto debe ser 0 o más' },
        category: { type: 'string', maxLength: 50 },
        isPaid: { type: 'boolean' },
    },
    required: ['name', 'amount'],
    errorMessage: { required: 'Cada gasto necesita nombre y monto' },
};

const section = {
    type: 'object',
    properties: {
        _id: { type: 'string' },
        title: { type: 'string', minLength: 1, maxLength: 60, errorMessage: 'Cada sección necesita un título' },
        income: { type: 'number', minimum: 0, errorMessage: 'El ingreso debe ser 0 o más' },
        expenses: { type: 'array', items: expense },
        savings: { type: 'number', minimum: 0, errorMessage: 'El ahorro debe ser 0 o más' },
    },
    required: ['title'],
    errorMessage: { required: 'Cada sección necesita un título' },
};

const month = { type: 'integer', minimum: 1, maximum: 12, errorMessage: 'El mes debe estar entre 1 y 12' };
const year = { type: 'integer', minimum: 2000, maximum: 2100, errorMessage: 'El año no es válido' };

exports.createBudget = {
    type: 'object',
    properties: {
        month,
        year,
        type: {
            type: 'string',
            enum: ['monthly', 'bi-weekly'],
            errorMessage: 'El tipo debe ser mensual o quincenal',
        },
        sections: {
            type: 'array',
            items: section,
            minItems: 1,
            errorMessage: { type: 'Las secciones no son válidas', minItems: 'Agregá al menos una sección' },
        },
        currency: { type: 'string', minLength: 3, maxLength: 3, errorMessage: 'La moneda no es válida' },
    },
    required: ['month', 'year', 'sections'],
    errorMessage: {
        required: {
            month: 'El mes es obligatorio',
            year: 'El año es obligatorio',
            sections: 'Las secciones son obligatorias',
        },
    },
    additionalProperties: false,
};

exports.copyBudget = {
    type: 'object',
    properties: {
        sourceBudgetId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', errorMessage: 'El presupuesto de origen no es válido' },
        targetMonth: month,
        targetYear: year,
    },
    required: ['sourceBudgetId', 'targetMonth', 'targetYear'],
    errorMessage: {
        required: {
            sourceBudgetId: 'Elegí el presupuesto a copiar',
            targetMonth: 'Elegí el mes destino',
            targetYear: 'Elegí el año destino',
        },
    },
    additionalProperties: false,
};

exports.listQuery = {
    type: 'object',
    properties: {
        year: { type: 'string', pattern: '^\\d{4}$', errorMessage: 'El año no es válido' },
    },
};

exports.payLine = {
    type: 'object',
    properties: {
        paymentMethod: { type: 'string', enum: ['credit_card', 'debit', 'cash', 'transfer'], errorMessage: 'La forma de pago no es válida' },
        card: { type: ['string', 'null'], pattern: '^[a-fA-F0-9]{24}$', errorMessage: 'La tarjeta no es válida' },
        amount: { type: 'number', exclusiveMinimum: 0, errorMessage: 'El monto debe ser mayor a 0' },
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', errorMessage: 'La fecha no es válida' },
    },
    additionalProperties: false,
};
