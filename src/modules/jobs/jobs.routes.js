'use strict';

const crypto = require('crypto');
const express = require('express');
const jobs = require('./jobs.service');
const { env } = require('../../../config/env');
const { asyncHandler, send, AppError } = require('../../utils/http');

const router = express.Router();

// Vercel manda "Authorization: Bearer <CRON_SECRET>" en cada ejecución del cron.
function requireCronSecret(req, res, next) {
    if (!env.cronSecret) return next(new AppError(503, 'El cron no está configurado.'));
    const expected = Buffer.from(`Bearer ${env.cronSecret}`);
    const received = Buffer.from(req.get('authorization') || '');
    if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
        return next(new AppError(401, 'No autorizado.'));
    }
    next();
}

router.get(
    '/daily',
    requireCronSecret,
    asyncHandler(async (req, res) => {
        send(res, 200, 'Job diario ejecutado.', await jobs.runDaily());
    })
);

module.exports = router;
