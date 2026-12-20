'use strict';

const express = require('express');
const controller = require('./passkeys.controller');
const schemas = require('./passkeys.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');

const router = express.Router();

// Entrar con Face ID (sin sesión)
router.post('/login/options', controller.loginOptions);
router.post('/login/verify', validateBody(schemas.loginVerify), controller.verifyLogin);

// Registrar y administrar (con sesión)
router.post('/register/options', requireAuth, controller.registrationOptions);
router.post('/register/verify', requireAuth, validateBody(schemas.registerVerify), controller.verifyRegistration);
router.get('/', requireAuth, controller.list);
router.patch('/:id', requireAuth, validateBody(schemas.rename), controller.rename);
router.delete('/:id', requireAuth, controller.remove);

module.exports = router;
