'use strict';

const userService = require('./users.service');
const { setSessionCookie, clearSessionCookie } = require('../../services/jwt');
const { asyncHandler, send } = require('../../utils/http');

// El token también va en el cuerpo para la app de Flutter vieja (usa Bearer).
// El front web nuevo usa solo la cookie httpOnly.
exports.createUser = asyncHandler(async (req, res) => {
    const { user, token } = await userService.registerUser(req.body);
    setSessionCookie(res, token);
    send(res, 201, 'Cuenta creada.', { user, token });
});

exports.login = asyncHandler(async (req, res) => {
    const { user, token } = await userService.login(req.body);
    setSessionCookie(res, token);
    send(res, 200, 'Sesión iniciada.', { user, token });
});

exports.logout = asyncHandler(async (req, res) => {
    clearSessionCookie(res);
    send(res, 200, 'Sesión cerrada.');
});

exports.getById = asyncHandler(async (req, res) => {
    send(res, 200, 'Usuario encontrado.', await userService.getById(req.user.id));
});

exports.saveFcmToken = asyncHandler(async (req, res) => {
    await userService.saveFcmToken(req.user.id, req.body.fcmToken);
    send(res, 200, 'Token de notificaciones guardado.');
});
