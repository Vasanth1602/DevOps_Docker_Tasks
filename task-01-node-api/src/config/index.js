'use strict';

// Central config — all env vars are read HERE and nowhere else.
// WHY? If a var is missing, the app crashes at startup (fail-fast),
// not 3 hours later when a specific code path is hit in production.

const config = {
    env: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT, 10) || 3000,

    app: {
        name: process.env.APP_NAME || 'node-api',
        version: process.env.npm_package_version || '1.0.0',
    },

    log: {
        // 'info' in production, 'debug' in development
        level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    },
};

// Validate required env vars at startup
// Add any truly required vars here (e.g., DB_URL, JWT_SECRET)
const REQUIRED_VARS = [];

const missing = REQUIRED_VARS.filter((key) => !process.env[key]);
if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

module.exports = config;
