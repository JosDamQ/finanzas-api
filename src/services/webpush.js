'use strict';

// Adaptador de la librería web-push: un solo lugar para usarla (y fácil de simular en los tests).
const lib = require('web-push');

module.exports = {
    setVapidDetails: (subject, publicKey, privateKey) => lib.setVapidDetails(subject, publicKey, privateKey),
    sendNotification: (subscription, payload, options) => lib.sendNotification(subscription, payload, options),
    generateVAPIDKeys: () => lib.generateVAPIDKeys(),
};
