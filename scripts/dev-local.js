'use strict';

/**
 * Back local con una base TEMPORAL en memoria (no toca Atlas) y datos de ejemplo,
 * para probar el front sin riesgo:  pnpm dev:local
 * Usuario de prueba: demo@finanzas.test / demo-1234 (solo existe en esta base temporal).
 */
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
    const mongod = await MongoMemoryServer.create();
    process.env.URI_MONGO = mongod.getUri('finanzas-local');
    process.env.SECRET_KEY = process.env.SECRET_KEY || 'clave-local-solo-para-desarrollo';
    process.env.APP_ORIGIN = process.env.APP_ORIGIN || 'http://localhost:5173';
    delete process.env.VERCEL;

    const app = require('../config/app');
    await require('../config/mongo').connect();
    await require('mongoose').connection.syncIndexes();
    await require('./seed-demo')();

    const port = process.env.PORT || 3200;
    app.listen(port, () => console.log(`Back local en http://localhost:${port} (base temporal en memoria)`));
    const stop = async () => { await mongod.stop(); process.exit(0); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
})();
