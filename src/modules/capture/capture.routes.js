'use strict';

const express = require('express');
const service = require('./capture.service');
const { requireAuthOrApiKey } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const { asyncHandler, send } = require('../../utils/http');

const router = express.Router();
router.use(requireAuthOrApiKey);

const textSchema = {
    type: 'object',
    properties: {
        text: { type: 'string', minLength: 1, maxLength: 200, errorMessage: 'Decí o escribí el gasto, ej. "45 almuerzo con la gold"' },
        source: { type: 'string', enum: ['voice', 'shortcut', 'manual'] },
    },
    required: ['text'],
    errorMessage: { required: { text: 'Decí o escribí el gasto, ej. "45 almuerzo con la gold"' } },
};

const applePaySchema = {
    type: 'object',
    properties: {
        amount: { type: ['string', 'number'], errorMessage: 'Falta el monto' },
        merchant: { type: ['string', 'null'], maxLength: 120 },
        card: { type: ['string', 'null'], maxLength: 120 },
        currency: { type: ['string', 'null'] },
        source: { type: 'string', enum: ['apple_pay', 'shortcut'] },
    },
    required: ['amount'],
    errorMessage: { required: { amount: 'Falta el monto' } },
};

// Respuesta: { movement, message } — `message` es el texto para mostrar en el Atajo.
router.post(
    '/text',
    validateBody(textSchema),
    asyncHandler(async (req, res) => {
        const result = await service.captureText(req.user.id, req.body);
        send(res, 201, result.message, result);
    })
);

// Solo interpreta (no guarda): lo usa la pantalla "Agregar" para mostrar lo que entendió.
router.post(
    '/parse',
    validateBody(textSchema),
    asyncHandler(async (req, res) => send(res, 200, 'Esto entendí.', await service.parseText(req.user.id, req.body.text)))
);

router.post(
    '/apple-pay',
    validateBody(applePaySchema),
    asyncHandler(async (req, res) => {
        const result = await service.captureApplePay(req.user.id, req.body);
        send(res, 201, result.message, result);
    })
);

// "¿Cuánto me queda?" (Siri lee `message`).
router.get(
    '/remaining',
    asyncHandler(async (req, res) => {
        const result = await service.remainingText(req.user.id);
        send(res, 200, result.message, result);
    })
);

// Siri: "cuánto me queda en la gold" / "cuotas de la gold" (texto opcional).
const cardSchema = {
    type: 'object',
    properties: { text: { type: 'string', maxLength: 200 } },
    additionalProperties: false,
};
router.post(
    '/card',
    validateBody(cardSchema),
    asyncHandler(async (req, res) => {
        const result = await service.cardText(req.user.id, req.body.text || '');
        send(res, 200, result.message, result);
    })
);

module.exports = router;
