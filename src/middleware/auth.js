'use strict';

const jwt = require('jsonwebtoken');
const { verifyToken, COOKIE_NAME } = require('../services/jwt');
const { AppError } = require('../utils/http');
const apiKeys = require('../modules/apiKeys/apiKeys.service');

/**
 * Lee la sesión de la cookie (front web nuevo) o del header
 * Authorization: Bearer (app de Flutter vieja, durante la transición).
 */
exports.requireAuth = (req, res, next) => {
    const header = req.headers.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    const token = bearer || req.cookies?.[COOKIE_NAME];

    if (!token) return next(new AppError(401, 'Tenés que iniciar sesión.'));

    try {
        req.user = verifyToken(token);
        next();
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            return next(new AppError(401, 'Tu sesión expiró. Iniciá sesión de nuevo.'));
        }
        return next(new AppError(401, 'Sesión inválida. Iniciá sesión de nuevo.'));
    }
};

/**
 * Para los Atajos: acepta una llave personal ("Authorization: Bearer fin_…" o "X-Api-Key")
 * o, si no hay llave, la sesión normal.
 */
exports.requireAuthOrApiKey = async (req, res, next) => {
    const header = req.headers.authorization || '';
    const key = req.get('x-api-key') || (header.startsWith(`Bearer ${apiKeys.PREFIX}`) ? header.slice(7).trim() : null);
    if (!key) return exports.requireAuth(req, res, next);
    try {
        const userId = await apiKeys.resolve(key);
        if (!userId) return next(new AppError(401, 'La llave del Atajo no es válida. Generá una nueva en Ajustes.'));
        req.user = { id: userId, viaApiKey: true };
        next();
    } catch (error) {
        next(error);
    }
};
