'use strict';

/**
 * Punto de entrada.
 * - En Vercel: se importa este archivo y se usa la app exportada como función
 *   (la conexión a Mongo se abre en el primer request, ver config/app.js).
 * - Local (`pnpm dev` / `pnpm start`): levanta el servidor. El job diario se corre a mano con `pnpm cron:daily`.
 */
const app = require('./config/app');

if (require.main === module) {
    const { env } = require('./config/env');
    const mongo = require('./config/mongo');

    mongo
        .connect()
        .then(() => {
            app.listen(env.port, () => console.log(`Servidor corriendo en http://localhost:${env.port}`));
        })
        .catch((err) => {
            console.error('No se pudo conectar a MongoDB:', err);
            process.exit(1);
        });
}

module.exports = app;
