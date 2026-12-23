'use strict';

const express = require('express');
const service = require('./movements.service');
const schemas = require('./movements.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody, validateQuery } = require('../../middleware/validate');
const { asyncHandler, send } = require('../../utils/http');

const router = express.Router();
router.use(requireAuth);

router.get(
    '/',
    validateQuery(schemas.listQuery),
    asyncHandler(async (req, res) => send(res, 200, 'Movimientos.', await service.list(req.user.id, req.query)))
);
router.get(
    '/review-count',
    asyncHandler(async (req, res) => send(res, 200, 'Por revisar.', { count: await service.reviewCount(req.user.id) }))
);
// Gastos e ingresos de 6 meses, terminando en `to` (AAAA-MM; por defecto, el mes actual).
router.get(
    '/monthly',
    validateQuery(schemas.monthlyQuery),
    asyncHandler(async (req, res) => send(res, 200, 'Totales por mes.', await service.monthly(req.user.id, req.query.to)))
);
router.post(
    '/',
    validateBody(schemas.create),
    asyncHandler(async (req, res) =>
        send(res, 201, 'Movimiento registrado.', await service.create(req.user.id, req.body, { source: 'manual', status: 'confirmed' }))
    )
);
router.get('/:id', asyncHandler(async (req, res) => send(res, 200, 'Movimiento.', await service.getById(req.user.id, req.params.id))));
router.patch(
    '/:id',
    validateBody(schemas.update),
    asyncHandler(async (req, res) => send(res, 200, 'Movimiento actualizado.', await service.update(req.user.id, req.params.id, req.body)))
);
router.post(
    '/:id/confirm',
    validateBody(schemas.confirm),
    asyncHandler(async (req, res) => send(res, 200, 'Movimiento confirmado.', await service.confirm(req.user.id, req.params.id, req.body)))
);
router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
        await service.remove(req.user.id, req.params.id);
        send(res, 200, 'Movimiento eliminado.');
    })
);

module.exports = router;
