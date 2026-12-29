'use strict';
const { createApp } = require('./src/app');

const port = Number(process.env.PORT) || 3000;
const app = createApp();

// Bind 0.0.0.0:$PORT so free-tier hosts (Render etc.) can reach the app,
// and start listening immediately — no slow work before this point.
app.listen(port, '0.0.0.0', () => {
  console.log(`SpendWise listening on http://0.0.0.0:${port}`);
});
