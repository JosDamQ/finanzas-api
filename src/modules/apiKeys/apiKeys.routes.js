'use strict';

const express = require('express');
const service = require('./apiKeys.service');
const { requireAuth } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');
const { asyncHandler, send } = require('../../utils/http');

const router = express.Router();
router.use(requireAuth);

const createSchema = {
    type: 'object',
    properties: { name: { type: 'string', minLength: 1, maxLength: 40, errorMessage: 'El nombre debe tener entre 1 y 40 caracteres' } },
    additionalProperties: false,
};

router.get('/', asyncHandler(async (req, res) => send(res, 200, 'Llaves.', await service.list(req.user.id))));
router.post(
    '/',
    validateBody(createSchema),
    asyncHandler(async (req, res) =>
        send(res, 201, 'Llave creada. Copiala ahora: no se vuelve a mostrar.', await service.create(req.user.id, req.body.name))
    )
);
router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
        await service.remove(req.user.id, req.params.id);
        send(res, 200, 'Llave eliminada. Los Atajos que la usaban dejan de funcionar.');
    })
);

module.exports = router;
