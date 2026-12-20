'use strict';

const mongoose = require('mongoose');
const { AppError } = require('../utils/http');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    let status = 500;
    let message = 'Ocurrió un error inesperado. Intentá de nuevo.';

    if (err instanceof AppError) {
        status = err.status;
        message = err.message;
    } else if (err instanceof mongoose.Error.CastError) {
        status = 404;
        message = 'No se encontró lo que buscabas.';
    } else if (err instanceof mongoose.Error.ValidationError) {
        status = 400;
        message = Object.values(err.errors)
            .map((e) => e.message)
            .join('. ');
    } else if (err && err.code === 11000) {
        status = 409;
        message = 'Ya existe un registro con esos datos.';
    } else if (err && err.type === 'entity.parse.failed') {
        status = 400;
        message = 'El cuerpo de la petición no es un JSON válido.';
    } else if (err && err.type === 'entity.too.large') {
        status = 413;
        message = 'La petición es demasiado grande.';
    }

    if (status >= 500) console.error(err);

    res.status(status).json({ success: false, message, data: null });
}

module.exports = { errorHandler };
