'use strict';

// Structured JSON logger — production containers log to stdout.
// Log aggregators (CloudWatch, Datadog, Loki) parse JSON natively.
// WHY JSON? grep-able, parseable, filterable by severity/requestId in dashboards.

const config = require('../config');

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const currentLevel = LEVELS[config.log.level] ?? LEVELS.info;

function log(level, message, meta = {}) {
    if (LEVELS[level] > currentLevel) return;

    const entry = {
        timestamp: new Date().toISOString(),
        level,
        message,
        service: config.app.name,
        version: config.app.version,
        env: config.env,
        ...meta,
    };

    // Always write to stdout — never to files inside a container.
    // Log files inside containers are lost when the container restarts.
    const output = JSON.stringify(entry);

    if (level === 'error') {
        process.stderr.write(output + '\n');
    } else {
        process.stdout.write(output + '\n');
    }
}

const logger = {
    error: (message, meta) => log('error', message, meta),
    warn: (message, meta) => log('warn', message, meta),
    info: (message, meta) => log('info', message, meta),
    debug: (message, meta) => log('debug', message, meta),
};

module.exports = logger;
