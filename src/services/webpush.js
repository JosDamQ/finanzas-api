'use strict';

const crypto = require('crypto');

// Adaptador de la librería web-push: un solo lugar para usarla (y fácil de simular en los tests).
// web-push 4 es un módulo ES: se carga con import() la primera vez que se manda algo,
// porque Vercel no permite require() de módulos ES.
let libPromise = null;
const loadLib = () => (libPromise ||= import('web-push'));

let vapid = null;

module.exports = {
    setVapidDetails: (subject, publicKey, privateKey) => {
        vapid = { subject, publicKey, privateKey };
    },
    sendNotification: async (subscription, payload, options) => {
        const lib = await loadLib();
        if (vapid) lib.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
        return lib.sendNotification(subscription, payload, options);
    },
    /** Llaves VAPID (P-256) en base64url, igual que `web-push generate-vapid-keys`. */
    generateVAPIDKeys: () => {
        const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
        const pub = publicKey.export({ format: 'jwk' });
        const priv = privateKey.export({ format: 'jwk' });
        const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
        return { publicKey: raw.toString('base64url'), privateKey: priv.d };
    },
};
