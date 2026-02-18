'use strict';

const logger = require('../utils/logger');

// Centralized error handler — the LAST middleware in the chain.
// WHY centralize? Without this, every route would need its own try/catch
// and you'd have inconsistent error response shapes across the API.
// With this, any error thrown anywhere (sync or async via next(err)) lands here.

// eslint-disable-next-line no-unused-vars
function errorMiddleware(err, req, res, next) {
    // Determine status code — default to 500 if not set
    const statusCode = err.statusCode || err.status || 500;

    // Log the error with context
    // 5xx = our fault → log as error
    // 4xx = client's fault → log as warn (don't pollute error dashboards)
    const logLevel = statusCode >= 500 ? 'error' : 'warn';

    logger[logLevel]('Request error', {
        requestId: req.requestId,
        method: req.method,
        url: req.originalUrl,
        statusCode,
        message: err.message,
        // Only include stack trace in non-production (never expose internals to clients)
        ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
    });

    // Send a consistent error response shape
    // WHY consistent shape? Frontend and API consumers can rely on it.
    // Never send raw error.stack to clients — it leaks implementation details.
    res.status(statusCode).json({
        error: {
            message: statusCode >= 500 ? 'Internal Server Error' : err.message,
            requestId: req.requestId,
            ...(process.env.NODE_ENV !== 'production' && { detail: err.message }),
        },
    });
}

module.exports = errorMiddleware;
