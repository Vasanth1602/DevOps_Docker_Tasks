'use strict';

const { Router } = require('express');
const { liveness, readiness } = require('../controllers/health.controller');

const router = Router();

// GET /health/live  — liveness probe (is the process alive?)
router.get('/live', liveness);

// GET /health/ready — readiness probe (is the app ready for traffic?)
router.get('/ready', readiness);

// GET /health — shorthand used by Docker HEALTHCHECK and simple monitors
router.get('/', liveness);

module.exports = router;
