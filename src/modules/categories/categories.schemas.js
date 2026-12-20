'use strict';

const props = {
    name: { type: 'string', minLength: 1, maxLength: 40, errorMessage: 'El nombre debe tener entre 1 y 40 caracteres' },
    icon: { type: 'string', maxLength: 8, errorMessage: 'El ícono no es válido' },
    color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$', errorMessage: 'El color debe ser como #22C55E' },
    type: { type: 'string', enum: ['expense', 'income'], errorMessage: 'El tipo debe ser gasto o ingreso' },
    keywords: { type: 'array', maxItems: 50, items: { type: 'string', maxLength: 40 }, errorMessage: 'Las palabras clave no son válidas' },
};

exports.create = {
    type: 'object',
    properties: props,
    required: ['name'],
    errorMessage: { required: { name: 'El nombre es obligatorio' } },
    additionalProperties: false,
};

exports.update = { type: 'object', properties: props, minProperties: 1, additionalProperties: false };
