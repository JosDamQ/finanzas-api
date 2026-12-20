'use strict';

const email = {
    type: 'string',
    minLength: 3,
    maxLength: 254,
    pattern: '^\\s*[^\\s@]+@[^\\s@]+\\.[^\\s@]+\\s*$',
    errorMessage: 'Ingresá un correo válido',
};

exports.registerUser = {
    type: 'object',
    properties: {
        name: {
            type: 'string',
            minLength: 2,
            maxLength: 50,
            errorMessage: 'El nombre debe tener entre 2 y 50 caracteres',
        },
        birthdate: {
            type: 'string',
            pattern: '^\\d{4}-\\d{2}-\\d{2}',
            errorMessage: 'La fecha de nacimiento debe tener el formato AAAA-MM-DD',
        },
        phone: {
            type: ['number', 'string'],
            pattern: '^[0-9]{8}$',
            minimum: 10000000,
            maximum: 99999999,
            errorMessage: 'El teléfono debe tener 8 dígitos',
        },
        email,
        password: {
            type: 'string',
            minLength: 8,
            maxLength: 72,
            errorMessage: 'La contraseña debe tener al menos 8 caracteres',
        },
    },
    required: ['name', 'birthdate', 'phone', 'email', 'password'],
    errorMessage: {
        required: {
            name: 'El nombre es obligatorio',
            birthdate: 'La fecha de nacimiento es obligatoria',
            phone: 'El teléfono es obligatorio',
            email: 'El correo es obligatorio',
            password: 'La contraseña es obligatoria',
        },
    },
    additionalProperties: false,
};

exports.loginUser = {
    type: 'object',
    properties: {
        email,
        password: { type: 'string', minLength: 1, errorMessage: 'Ingresá tu contraseña' },
    },
    required: ['email', 'password'],
    errorMessage: {
        required: {
            email: 'Ingresá tu correo',
            password: 'Ingresá tu contraseña',
        },
    },
    additionalProperties: false,
};

exports.saveFcmToken = {
    type: 'object',
    properties: { fcmToken: { type: 'string', minLength: 1 } },
    required: ['fcmToken'],
    errorMessage: { required: { fcmToken: 'Falta el token de notificaciones' } },
    additionalProperties: false,
};
