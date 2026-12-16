import { once } from 'node:events';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectDatabase, disconnectDatabase, isDatabaseReady } from './db.js';
import { createMonitorWorker } from './workers/monitor-worker.js';

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (config) {
  await startServer(config);
}

async function startServer({ port, mongodbUri, allowedMonitorUrls, allowedOrigins, monitorConcurrency, monitorPollMs }) {
  try {
    await connectDatabase(mongodbUri);
  } catch (error) {
    console.error(`MongoDB connection failed (${error.name}). Check MONGODB_URI and MongoDB availability.`);
    await disconnectDatabase();
    process.exitCode = 1;
    return;
  }

  const worker = createMonitorWorker({
    allowedMonitorUrls, concurrency: monitorConcurrency, pollMs: monitorPollMs,
  });
  const httpServer = createApp({ isDatabaseReady, allowedMonitorUrls, allowedOrigins, port, checkNow: worker.checkNow })
    .listen(port, '127.0.0.1');
  try {
    await once(httpServer, 'listening');
  } catch (error) {
    await worker.stop();
    console.error(`HTTP startup failed (${error.code ?? error.name}). Check PORT.`);
    await disconnectDatabase();
    process.exitCode = 1;
    return;
  }

  console.log(`PulseOps API is listening at http://127.0.0.1:${port}`);
  worker.start();

  async function shutdown() {
    try {
      const httpClosed = new Promise((resolve, reject) => {
        httpServer.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
      const outcomes = await Promise.allSettled([httpClosed, worker.stop()]);
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') throw outcome.reason;
      }
    } finally {
      await disconnectDatabase();
    }
  }

  function handleShutdown() {
    process.off('SIGINT', handleShutdown);
    process.off('SIGTERM', handleShutdown);
    shutdown().catch((error) => {
      console.error(`Shutdown failed (${error.name}).`);
      process.exitCode = 1;
    });
  }

  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}
