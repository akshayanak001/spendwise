'use strict';
// Vercel serverless entry: export the Express app (DB in /tmp, demo seeded).
const { createApp } = require('../src/app');
module.exports = createApp({ dbPath: process.env.DB_PATH || '/tmp/spendwise.db' });
