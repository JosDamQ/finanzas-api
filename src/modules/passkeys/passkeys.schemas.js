'use strict';

const challengeId = { type: 'string', pattern: '^[a-fA-F0-9]{24}$', errorMessage: 'El reto de Face ID no es válido' };
const credentialResponse = {
    type: 'object',
    required: ['id', 'rawId', 'response', 'type'],
    errorMessage: 'La respuesta de Face ID no es válida',
};

exports.registerVerify = {
    type: 'object',
    properties: {
        challengeId,
        response: credentialResponse,
        name: { type: 'string', maxLength: 50, errorMessage: 'El nombre del dispositivo es muy largo' },
    },
    required: ['challengeId', 'response'],
    errorMessage: { required: 'Faltan datos para registrar Face ID' },
    additionalProperties: false,
};

exports.loginVerify = {
    type: 'object',
    properties: { challengeId, response: credentialResponse },
    required: ['challengeId', 'response'],
    errorMessage: { required: 'Faltan datos para entrar con Face ID' },
    additionalProperties: false,
};

exports.rename = {
    type: 'object',
    properties: {
        name: { type: 'string', minLength: 1, maxLength: 50, errorMessage: 'El nombre debe tener entre 1 y 50 caracteres' },
    },
    required: ['name'],
    additionalProperties: false,
};
