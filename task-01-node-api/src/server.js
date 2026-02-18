'use strict';

// server.js — HTTP server entry point.
// This is the file Node.js actually runs: `node src/server.js`
// It imports the app, binds it to a port, and handles graceful shutdown.
// WHY here and not in app.js? See app.js comment — separation of concerns.

// Load .env ONLY in non-production environments.
// In production, env vars are injected by the orchestrator (ECS, K8s).
// dotenv is a devDependency — it won't exist in the production image.
if (process.env.NODE_ENV !== 'production') {
    try {
        require('dotenv').config();
    } catch {
        // dotenv not installed — fine in production
    }
}

const app = require('./app');
const config = require('./config');
const logger = require('./utils/logger');

const server = app.listen(config.port, () => {
    logger.info('Server started', {
        port: config.port,
        env: config.env,
        version: config.app.version,
        pid: process.pid,
    });
});

// ── Graceful Shutdown ─────────────────────────────────────────────────────────
// WHY? When Docker/K8s stops a container, it sends SIGTERM.
// Without this handler, Node exits immediately — dropping in-flight requests.
// With this handler, we stop accepting new connections and wait for existing
// ones to finish (up to 10s), then exit cleanly.

function shutdown(signal) {
    logger.info(`${signal} received — starting graceful shutdown`);

    server.close((err) => {
        if (err) {
            logger.error('Error during server close', { error: err.message });
            process.exit(1);
        }
        logger.info('HTTP server closed — all connections drained');
        process.exit(0);
    });

    // Force exit after 10s if connections don't drain
    // WHY? Keeps-alive connections can hold the server open indefinitely.
    setTimeout(() => {
        logger.warn('Graceful shutdown timeout — forcing exit');
        process.exit(1);
    }, 10_000);
}

process.on('SIGTERM', () => shutdown('SIGTERM')); // Docker stop, K8s pod termination
process.on('SIGINT', () => shutdown('SIGINT'));  // Ctrl+C in local dev

// Catch unhandled promise rejections — log and exit.
// WHY exit? An unhandled rejection means the app is in an unknown state.
// Better to crash and let the orchestrator restart a clean instance.
process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { reason: String(reason) });
    process.exit(1);
});

process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
    process.exit(1);
});

module.exports = server; // exported for integration tests
