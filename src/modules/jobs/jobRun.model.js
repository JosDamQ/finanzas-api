'use strict';

const mongoose = require('mongoose');

// Marca de que un job ya corrió (ej. "daily:2027-01-01"), para no mandar
// recordatorios dos veces si Vercel invoca el cron más de una vez.
const jobRunSchema = new mongoose.Schema(
    {
        key: { type: String, required: true, unique: true },
        startedAt: { type: Date, default: Date.now },
        finishedAt: { type: Date, default: null },
        result: { type: mongoose.Schema.Types.Mixed, default: null },
        expiresAt: { type: Date, required: true },
    },
    { versionKey: false }
);

jobRunSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('JobRun', jobRunSchema);
