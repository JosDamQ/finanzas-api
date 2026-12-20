'use strict';

/** Error esperado (de negocio). El mensaje se muestra tal cual al usuario. */
class AppError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'AppError';
        this.status = status;
    }
}

/** Envuelve un handler async para que sus errores lleguen al errorHandler. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Respuesta con el formato de siempre: { success, message, data }. */
const send = (res, status, message, data = null) =>
    res.status(status).json({ success: status < 400, message, data });

module.exports = { AppError, asyncHandler, send };
