'use strict';

const express = require('express');
const controller = require('./creditCards.controller');
const schemas = require('./creditCards.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');

const router = express.Router();

router.use(requireAuth);

// Tarjetas
router.post('/', validateBody(schemas.createCard), controller.createCard);
router.get('/', controller.getCards);
router.get('/:id', controller.getCardById);
// PATCH y PUT hacen lo mismo: actualización parcial (PUT se deja por compatibilidad).
router.patch('/:id', validateBody(schemas.updateCard), controller.updateCard);
router.put('/:id', validateBody(schemas.updateCard), controller.updateCard);
router.delete('/:id', controller.deleteCard);
router.post('/:id/pay-all', validateBody(schemas.payAll), controller.payAll);

// Transacciones
router.post('/:id/transactions', validateBody(schemas.addTransaction), controller.addTransaction);
router.patch('/transactions/:transactionId', validateBody(schemas.updateTransaction), controller.updateTransaction);
router.post('/transactions/:transactionId/pay', controller.payTransaction);
router.delete('/transactions/:transactionId', controller.deleteTransaction);

// Cuotas
router.post('/:id/installments', validateBody(schemas.addInstallment), controller.addInstallment);
router.patch('/installments/:installmentId', validateBody(schemas.updateInstallment), controller.updateInstallment);
router.post('/installments/:installmentId/pay', controller.payInstallment);
router.post('/installments/:installmentId/unpay', controller.unpayInstallment);
router.delete('/installments/:installmentId', controller.deleteInstallment);

module.exports = router;
