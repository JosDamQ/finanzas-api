'use strict';

require('dotenv').config({ quiet: true });

const requiredEnvVars = ['URI_MONGO', 'SECRET_KEY'];

requiredEnvVars.forEach((varName) => {
    if (!process.env[varName]) {
        throw new Error(`Falta la variable de entorno ${varName}.`);
    }
});

const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

const appOrigins = (process.env.APP_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

const hostnameOf = (origin) => {
    try {
        return new URL(origin).hostname;
    } catch {
        return null;
    }
};

exports.env = {
    uriMongo: process.env.URI_MONGO,
    port: process.env.PORT || 3200,
    secretKey: process.env.SECRET_KEY,
    isProduction,
    isTest: process.env.NODE_ENV === 'test',
    // Orígenes del front permitidos (CORS y passkeys). Vacío = cualquiera (solo para desarrollo).
    appOrigins,
    webauthn: {
        rpName: 'Finanzas',
        // Dominio al que quedan amarradas las passkeys. Si cambia, hay que registrarlas de nuevo.
        rpID: process.env.WEBAUTHN_RP_ID || hostnameOf(appOrigins[0]) || 'localhost',
        origins: appOrigins.length ? appOrigins : ['http://localhost:5173'],
    },
    vapid: {
        publicKey: process.env.VAPID_PUBLIC_KEY,
        privateKey: process.env.VAPID_PRIVATE_KEY,
        // Apple exige un "mailto:" o una URL https válida.
        subject: process.env.VAPID_SUBJECT || appOrigins.find((o) => o.startsWith('https://')) || 'https://localhost',
    },
    cronSecret: process.env.CRON_SECRET,
};
