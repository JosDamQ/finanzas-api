'use strict';

// Adaptador de @simplewebauthn/server: un solo lugar para la librería
// (y fácil de simular en los tests).
const lib = require('@simplewebauthn/server');

module.exports = {
    generateRegistrationOptions: (opts) => lib.generateRegistrationOptions(opts),
    verifyRegistrationResponse: (opts) => lib.verifyRegistrationResponse(opts),
    generateAuthenticationOptions: (opts) => lib.generateAuthenticationOptions(opts),
    verifyAuthenticationResponse: (opts) => lib.verifyAuthenticationResponse(opts),
};
