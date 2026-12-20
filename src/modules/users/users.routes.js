'use strict';

const express = require('express');
const UserController = require('./users.controller');
const schemas = require('./users.schemas');
const { requireAuth } = require('../../middleware/auth');
const { validateBody } = require('../../middleware/validate');

const router = express.Router();

router.post('/register', validateBody(schemas.registerUser), UserController.createUser);
router.post('/login', validateBody(schemas.loginUser), UserController.login);
router.post('/logout', UserController.logout);
router.get('/profile', requireAuth, UserController.getById);
router.put('/fcm-token', requireAuth, validateBody(schemas.saveFcmToken), UserController.saveFcmToken);

module.exports = router;
