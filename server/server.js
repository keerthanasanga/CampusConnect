
const env = require('./config/env');
const { createApp } = require('./app');
const { startEscalationJob } = require('./jobs/escalationJob');
const { closeDb } = require('./config/db');
const { ensureDepartments, ensureBootstrapAdmin } = require('./utils/ensureDepartments');

async function startServer() {
  const { initDatabase } = require('./config/db');
  await initDatabase();
  await ensureDepartments();
  await ensureBootstrapAdmin();
  const app = createApp();

  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(`Campus Connect server running on port ${env.port} (${env.nodeEnv})`);
    startEscalationJob();
  });

  process.on('SIGINT', () => {
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start Campus Connect:', err.message);
  process.exitCode = 1;
});
