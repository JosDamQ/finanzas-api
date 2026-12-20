'use strict';

const Ajv = require('ajv');
const ajv = new Ajv({ allErrors: true, allowUnionTypes: true, coerceTypes: false });
require('ajv-errors')(ajv);

function formatErrors(errors) {
    const messages = errors.map((e) => {
        if (e.keyword === 'errorMessage') return e.message;
        if (e.keyword === 'additionalProperties') {
            return `El campo "${e.params.additionalProperty}" no está permitido`;
        }
        if (e.keyword === 'required') return `El campo "${e.params.missingProperty}" es obligatorio`;
        if (e.keyword === 'minProperties') return 'No mandaste ningún dato para actualizar';
        const field = e.instancePath.replace(/^\//, '').replace(/\//g, '.') || 'dato';
        return `El campo "${field}" no es válido`;
    });
    return [...new Set(messages)].join('. ');
}

function validator(source) {
    return (schema) => {
        const validate = ajv.compile(schema);
        return (req, res, next) => {
            if (!validate(req[source] ?? {})) {
                return res
                    .status(400)
                    .json({ success: false, message: formatErrors(validate.errors), data: null });
            }
            next();
        };
    };
}

module.exports = {
    validateBody: validator('body'),
    validateParams: validator('params'),
    validateQuery: validator('query'),
};
