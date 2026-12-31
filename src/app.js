'use strict';
const path = require('node:path');
const express = require('express');
const { openDatabase, createStore, seedDemo } = require('./db');
const { createRouter } = require('./routes');
const { errorHandler, notFound } = require('./errors');

/**
 * Build the Express app. Options let tests run against an in-memory DB:
 *   createApp({ dbPath: ':memory:', seedDemoAccount: false })
 */
function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || './data/spendwise.db';
  const db = openDatabase(dbPath);
  const store = createStore(db);
  const shouldSeed = options.seedDemoAccount !== undefined
    ? options.seedDemoAccount
    : process.env.SEED_DEMO !== '0';
  if (shouldSeed) seedDemo(store);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', createRouter(store));
  app.use('/api', notFound);
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });
  app.use(errorHandler);
  app.locals.store = store;
  app.locals.db = db;
  return app;
}

// Vercel's Express preset requires the default export to be the app/server
// itself. Serverless filesystems are read-only except /tmp, so the demo DB
// lives there (re-seeded on cold start). Local/Render/tests keep { createApp }.
if (process.env.VERCEL) {
  module.exports = createApp({ dbPath: process.env.DB_PATH || '/tmp/spendwise.db' });
  module.exports.createApp = createApp;
} else {
  module.exports = { createApp };
}
