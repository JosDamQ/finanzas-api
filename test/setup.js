'use strict';
// Variables mínimas para que la app cargue sin tocar una base real.
process.env.NODE_ENV = 'test';
process.env.URI_MONGO = 'mongodb://127.0.0.1:1/test-no-db';
process.env.SECRET_KEY = 'secreto-de-prueba';
delete process.env.FIREBASE_PROJECT_ID;
