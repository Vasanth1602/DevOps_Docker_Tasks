'use strict';

const config = require('../config');

// Health controller — handles the logic for health check responses.
// WHY separate controller from route?
// Routes define URL patterns. Controllers define business logic.
// This separation makes unit testing trivial — just call the function, no HTTP needed.

// Liveness probe: "Is the process alive?"
// Used by Docker HEALTHCHECK, K8s livenessProbe, ECS health check.
// Should be FAST and SIMPLE — just confirm the process is running.
// Do NOT check DB here — if DB is down, you don't want K8s to restart all pods.
function liveness(req, res) {
    res.status(200).json({
        status: 'ok',
        timestamp: new Date().toISOString(),
    });
}

// Readiness probe: "Is the app ready to serve traffic?"
// Used by K8s readinessProbe / ALB target group health checks.
// HERE you check dependencies (DB, cache, external APIs).
// If not ready, return 503 — orchestrator stops sending traffic to this instance.
async function readiness(req, res, next) {
    try {
        const checks = {
            // Add real checks here, e.g.:
            // database: await checkDatabase(),
            // cache: await checkRedis(),
        };

        res.status(200).json({
            status: 'ready',
            timestamp: new Date().toISOString(),
            uptime: Math.floor(process.uptime()),
            environment: config.env,
            version: config.app.version,
            checks,
        });
    } catch (err) {
        // Return 503 — tells load balancer to stop routing here
        res.status(503).json({
            status: 'not_ready',
            timestamp: new Date().toISOString(),
            error: err.message,
        });
    }
}

module.exports = { liveness, readiness };
