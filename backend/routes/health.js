/**
 * VI Backend - Health Routes
 * 
 * System health and status endpoints.
 * 
 * @module routes/health
 */

const express = require('express');
const { isConnected } = require('../storage/db');
const { getStatus } = require('../services/aiInterface');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * @route GET /api/v1/health
 * @description Get system health status
 * @returns {Object} Health status
 */
router.get('/', async (req, res, next) => {
    try {
        const startTime = Date.now();

        // Check database
        const dbConnected = isConnected();

        // Check Ollama
        const aiStatus = await getStatus();

        const responseTime = Date.now() - startTime;

        const health = {
            status: dbConnected && aiStatus.reachable ? 'healthy' : 'degraded',
            timestamp: new Date().toISOString(),
            version: process.env.npm_package_version || '0.1.0',
            uptime: process.uptime(),
            checks: {
                database: {
                    status: dbConnected ? 'connected' : 'disconnected',
                    healthy: dbConnected
                },
                ollama: {
                    status: aiStatus.reachable ? 'connected' : 'disconnected',
                    healthy: aiStatus.reachable,
                    provider: aiStatus.provider,
                    modelCount: aiStatus.modelCount,
                    defaultModel: aiStatus.defaultModel
                }
            },
            responseTimeMs: responseTime
        };

        const statusCode = health.status === 'healthy' ? 200 : 503;

        logger.debug('Health check', { status: health.status, responseTimeMs: responseTime });

        res.status(statusCode).json(health);
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/health/ready
 * @description Readiness probe for orchestrators
 * @returns {Object} Ready status
 */
router.get('/ready', async (req, res) => {
    const dbConnected = isConnected();

    if (dbConnected) {
        res.status(200).json({ ready: true });
    } else {
        res.status(503).json({ ready: false, reason: 'Database not connected' });
    }
});

/**
 * @route GET /api/v1/health/live
 * @description Liveness probe for orchestrators
 * @returns {Object} Live status
 */
router.get('/live', (req, res) => {
    res.status(200).json({ live: true, timestamp: new Date().toISOString() });
});

module.exports = router;
