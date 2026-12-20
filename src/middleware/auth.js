'use strict';

const jwt = require('jsonwebtoken');
const { verifyToken, COOKIE_NAME } = require('../services/jwt');
const { AppError } = require('../utils/http');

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
