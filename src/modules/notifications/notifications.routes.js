'use strict';

const express = require('express');
const controller = require('./notifications.controller');
const schemas = require('./notifications.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');

const router = express.Router();

router.get('/public-key', controller.publicKey);
router.get('/status', requireAuth, controller.status);
router.post('/subscribe', requireAuth, validateBody(schemas.subscribe), controller.subscribe);
router.post('/unsubscribe', requireAuth, validateBody(schemas.unsubscribe), controller.unsubscribe);
router.post('/test', requireAuth, controller.test);

module.exports = router;
