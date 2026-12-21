'use strict';

const express = require('express');
const service = require('./categories.service');
const schemas = require('./categories.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const { asyncHandler, send } = require('../../utils/http');

const router = express.Router();
router.use(requireAuth);

router.get('/', asyncHandler(async (req, res) => send(res, 200, 'Categorías.', await service.list(req.user.id))));
router.post(
    '/',
    validateBody(schemas.create),
    asyncHandler(async (req, res) => send(res, 201, 'Categoría creada.', await service.create(req.user.id, req.body)))
);
router.patch(
    '/:key',
    validateBody(schemas.update),
    asyncHandler(async (req, res) =>
        send(res, 200, 'Categoría actualizada.', await service.update(req.user.id, req.params.key, req.body))
    )
);
router.delete(
    '/:key',
    asyncHandler(async (req, res) => {
        await service.remove(req.user.id, req.params.key);
        send(res, 200, 'Categoría eliminada.');
    })
);
router.post(
    '/:key/restore',
    asyncHandler(async (req, res) =>
        send(res, 200, 'Categoría restaurada.', await service.restore(req.user.id, req.params.key))
    )
);

module.exports = router;
