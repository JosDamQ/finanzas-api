'use strict';

// Corre el job diario a mano (local): pnpm cron:daily
const mongoose = require('mongoose');
const mongo = require('../config/mongo');
const { runDaily } = require('../src/modules/jobs/jobs.service');

mongo
    .connect()
    .then(() => runDaily())
    .then((result) => console.log(result))
    .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
