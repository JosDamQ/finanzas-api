'use strict';

const mongoose = require('mongoose');
const { env } = require('./env');

mongoose.set('strictQuery', false);

// En serverless (Vercel) cada invocación puede reutilizar el proceso:
// guardamos la promesa para no abrir una conexión nueva en cada request.
let connectionPromise = null;

exports.connect = async () => {
    if (mongoose.connection.readyState === 1) return mongoose.connection;
    if (!connectionPromise) {
        connectionPromise = mongoose
            .connect(env.uriMongo, { serverSelectionTimeoutMS: 10000 })
            .then((m) => {
                console.log('MongoDB conectado');
                return m.connection;
            })
            .catch((err) => {
                connectionPromise = null;
                throw err;
            });
    }
    return connectionPromise;
};
