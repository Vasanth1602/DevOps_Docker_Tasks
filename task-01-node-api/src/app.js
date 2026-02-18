'use strict';

// app.js — Express application factory.
// WHY separate from server.js?
// app.js creates and configures the Express app (pure logic, testable).
// server.js starts the HTTP server (side effect, not testable).
// This lets you import app in tests without binding to a port.

const express = require('express');

const loggerMiddleware = require('./middlewares/logger.middleware');
const errorMiddleware = require('./middlewares/error.middleware');
const healthRoutes = require('./routes/health.route');

const app = express();

// ── Global Middlewares ────────────────────────────────────────────────────────

// Parse JSON request bodies
app.use(express.json({ limit: '1mb' }));

// Parse URL-encoded bodies (form submissions)
app.use(express.urlencoded({ extended: true }));

// Request logger — must be FIRST so every request is logged
app.use(loggerMiddleware);

// ── Routes ────────────────────────────────────────────────────────────────────

// Health check routes (no auth required — load balancers need these)
app.use('/health', healthRoutes);

// 404 handler — catches any route not matched above
app.use((req, res) => {
    res.status(404).json({
        error: {
            message: `Route ${req.method} ${req.originalUrl} not found`,
            requestId: req.requestId,
        },
    });
});

// ── Error Handler ─────────────────────────────────────────────────────────────
// MUST be last — Express identifies error middleware by its 4-argument signature
app.use(errorMiddleware);

module.exports = app;
