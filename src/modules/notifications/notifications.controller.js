'use strict';

const service = require('./notifications.service');
const { asyncHandler, send, AppError } = require('../../utils/http');

exports.publicKey = asyncHandler(async (req, res) => {
    send(res, 200, 'Llave pública de notificaciones.', { publicKey: service.getPublicKey() });
});

exports.status = asyncHandler(async (req, res) => {
    send(res, 200, 'Estado de notificaciones.', {
        configured: service.isConfigured(),
        devices: await service.countDevices(req.user.id),
    });
});

exports.subscribe = asyncHandler(async (req, res) => {
    service.getPublicKey(); // falla con 503 si no está configurado
    await service.subscribe(req.user.id, req.body, req.get('user-agent'));
    send(res, 201, 'Notificaciones activadas en este dispositivo.');
});

exports.unsubscribe = asyncHandler(async (req, res) => {
    await service.unsubscribe(req.user.id, req.body.endpoint);
    send(res, 200, 'Notificaciones desactivadas en este dispositivo.');
});

exports.test = asyncHandler(async (req, res) => {
    service.getPublicKey();
    const delivered = await service.sendToUser(req.user.id, {
        title: '¡Las notificaciones funcionan! 🎉',
        body: 'Así te van a llegar los recordatorios de pago y las alertas.',
        url: '/',
        type: 'test',
    });
    if (delivered === 0) {
        throw new AppError(
            400,
            'No se pudo enviar a ningún dispositivo. Activá las notificaciones desde la app instalada en tu pantalla de inicio.'
        );
    }
    send(res, 200, `Notificación enviada a ${delivered} dispositivo${delivered === 1 ? '' : 's'}.`, { delivered });
});
