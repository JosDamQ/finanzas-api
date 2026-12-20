'use strict';

exports.subscribe = {
    type: 'object',
    properties: {
        endpoint: { type: 'string', pattern: '^https://', maxLength: 2048, errorMessage: 'La suscripción no es válida' },
        expirationTime: { type: ['number', 'null'] },
        keys: {
            type: 'object',
            properties: {
                p256dh: { type: 'string', minLength: 1 },
                auth: { type: 'string', minLength: 1 },
            },
            required: ['p256dh', 'auth'],
            errorMessage: 'La suscripción no es válida',
        },
    },
    required: ['endpoint', 'keys'],
    errorMessage: { required: 'La suscripción no es válida' },
    additionalProperties: false,
};

exports.unsubscribe = {
    type: 'object',
    properties: { endpoint: { type: 'string', minLength: 1 } },
    required: ['endpoint'],
    errorMessage: { required: 'Falta el dispositivo a desactivar' },
    additionalProperties: false,
};
