'use strict';

const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const { env } = require('./env');
const mongo = require('./mongo');
const { asyncHandler, send, AppError } = require('../src/utils/http');
const { errorHandler } = require('../src/middleware/errorHandler');

const userRoutes = require('../src/modules/users/users.routes');
const budgetRoutes = require('../src/modules/budgets/budgets.routes');
const creditCardRoutes = require('../src/modules/creditCards/creditCards.routes');
const passkeyRoutes = require('../src/modules/passkeys/passkeys.routes');
const notificationRoutes = require('../src/modules/notifications/notifications.routes');
const jobRoutes = require('../src/modules/jobs/jobs.routes');
const movementRoutes = require('../src/modules/movements/movements.routes');
const categoryRoutes = require('../src/modules/categories/categories.routes');
const apiKeyRoutes = require('../src/modules/apiKeys/apiKeys.routes');
const captureRoutes = require('../src/modules/capture/capture.routes');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet());
app.use(
    cors({
        origin: env.appOrigins.length ? env.appOrigins : true,
        credentials: true,
    })
);
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
if (!env.isTest) app.use(morgan(env.isProduction ? 'tiny' : 'dev'));

app.get('/api/v1/health', (req, res) => send(res, 200, 'API funcionando', { ok: true }));

// Asegura la conexión a Mongo antes de cualquier ruta que la use.
app.use(
    '/api/v1',
    asyncHandler(async (req, res, next) => {
        await mongo.connect();
        next();
    })
);

app.use('/api/v1/users', userRoutes);
app.use('/api/v1/budgets', budgetRoutes);
app.use('/api/v1/credit-cards', creditCardRoutes);
app.use('/api/v1/passkeys', passkeyRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/cron', jobRoutes);
app.use('/api/v1/movements', movementRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/api-keys', apiKeyRoutes);
app.use('/api/v1/capture', captureRoutes);

app.use((req, res, next) => next(new AppError(404, 'Ruta no encontrada')));
app.use(errorHandler);

module.exports = app;
