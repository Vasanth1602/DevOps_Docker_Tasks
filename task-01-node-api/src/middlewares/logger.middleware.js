'use strict';

const logger = require('../utils/logger');

// Request logger middleware — logs every incoming HTTP request.
// In production, this gives you an audit trail in CloudWatch/Datadog.
// You can filter by requestId to trace a single request across all log lines.

function loggerMiddleware(req, res, next) {
    const start = Date.now();

    // Generate a unique request ID for tracing this request through logs.
    // In production, this would come from the ALB/API Gateway X-Request-Id header.
    const requestId = req.headers['x-request-id'] || generateId();
    req.requestId = requestId;

    // Attach requestId to all subsequent log calls for this request
    res.setHeader('X-Request-Id', requestId);

    // Log when response finishes (not when request arrives)
    // WHY? We want to log the status code and duration, which we only know after.
    res.on('finish', () => {
        const duration = Date.now() - start;
        const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

        logger[level]('HTTP request', {
            requestId,
            method: req.method,
            url: req.originalUrl,
            statusCode: res.statusCode,
            durationMs: duration,
            userAgent: req.headers['user-agent'],
            ip: req.ip || req.connection.remoteAddress,
        });
    });

    next();
}

function generateId() {
    return Math.random().toString(36).substring(2, 11);
}

module.exports = loggerMiddleware;
