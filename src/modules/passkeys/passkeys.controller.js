'use strict';

const service = require('./passkeys.service');
const { setSessionCookie } = require('../../services/jwt');
const { asyncHandler, send } = require('../../utils/http');

exports.registrationOptions = asyncHandler(async (req, res) => {
    send(res, 200, 'Listo para registrar Face ID.', await service.registrationOptions(req.user.id));
});

exports.verifyRegistration = asyncHandler(async (req, res) => {
    send(res, 201, 'Face ID activado.', await service.verifyRegistration(req.user.id, req.body));
});

exports.loginOptions = asyncHandler(async (req, res) => {
    send(res, 200, 'Listo para entrar con Face ID.', await service.loginOptions());
});

exports.verifyLogin = asyncHandler(async (req, res) => {
    const { user, token } = await service.verifyLogin(req.body);
    setSessionCookie(res, token);
    send(res, 200, 'Sesión iniciada.', { user });
});

exports.list = asyncHandler(async (req, res) => {
    send(res, 200, 'Face ID registrados.', await service.list(req.user.id));
});

exports.rename = asyncHandler(async (req, res) => {
    send(res, 200, 'Nombre actualizado.', await service.rename(req.user.id, req.params.id, req.body.name));
});

exports.remove = asyncHandler(async (req, res) => {
    await service.remove(req.user.id, req.params.id);
    send(res, 200, 'Face ID eliminado.');
});
