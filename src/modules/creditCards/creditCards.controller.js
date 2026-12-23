'use strict';

const service = require('./creditCards.service');
const { asyncHandler, send } = require('../../utils/http');

const uid = (req) => req.user.id;

// Tarjetas
exports.createCard = asyncHandler(async (req, res) => {
    send(res, 201, 'Tarjeta creada.', await service.createCard(req.body, uid(req)));
});
exports.getCards = asyncHandler(async (req, res) => {
    send(res, 200, 'Tarjetas obtenidas.', await service.getCards(uid(req)));
});
exports.getCardById = asyncHandler(async (req, res) => {
    send(res, 200, 'Tarjeta obtenida.', await service.getCardById(req.params.id, uid(req)));
});
exports.updateCard = asyncHandler(async (req, res) => {
    send(res, 200, 'Tarjeta actualizada.', await service.updateCard(req.params.id, uid(req), req.body));
});
exports.deleteCard = asyncHandler(async (req, res) => {
    await service.deleteCard(req.params.id, uid(req));
    send(res, 200, 'Tarjeta eliminada.');
});

// Transacciones
exports.addTransaction = asyncHandler(async (req, res) => {
    send(res, 201, 'Transacción agregada.', await service.addTransaction(req.params.id, uid(req), req.body));
});
exports.updateTransaction = asyncHandler(async (req, res) => {
    send(
        res,
        200,
        'Transacción actualizada.',
        await service.updateTransaction(req.params.transactionId, uid(req), req.body)
    );
});
exports.payTransaction = asyncHandler(async (req, res) => {
    send(res, 200, 'Transacción marcada como pagada.', await service.payTransaction(req.params.transactionId, uid(req)));
});
exports.payAll = asyncHandler(async (req, res) => {
    send(res, 200, 'Tarjeta pagada completa.', await service.payAll(req.params.id, uid(req), req.body));
});
exports.deleteTransaction = asyncHandler(async (req, res) => {
    await service.deleteTransaction(req.params.transactionId, uid(req));
    send(res, 200, 'Transacción eliminada.');
});

// Cuotas
exports.addInstallment = asyncHandler(async (req, res) => {
    send(res, 201, 'Plan de cuotas agregado.', await service.addInstallment(req.params.id, uid(req), req.body));
});
exports.updateInstallment = asyncHandler(async (req, res) => {
    send(
        res,
        200,
        'Plan de cuotas actualizado.',
        await service.updateInstallment(req.params.installmentId, uid(req), req.body)
    );
});
exports.payInstallment = asyncHandler(async (req, res) => {
    send(res, 200, 'Pago de cuota registrado.', await service.payInstallment(req.params.installmentId, uid(req)));
});
exports.unpayInstallment = asyncHandler(async (req, res) => {
    send(res, 200, 'Se deshizo el último pago.', await service.unpayInstallment(req.params.installmentId, uid(req)));
});
exports.deleteInstallment = asyncHandler(async (req, res) => {
    await service.deleteInstallment(req.params.installmentId, uid(req));
    send(res, 200, 'Plan de cuotas eliminado.');
});
