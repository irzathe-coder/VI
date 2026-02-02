/**
 * VI Backend - Models Routes
 * 
 * AI model listing and information endpoints.
 * 
 * @module routes/models
 */

const express = require('express');
const { listModels, getStatus } = require('../services/aiInterface');
const ollamaAdapter = require('../services/ollamaAdapter');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * @route GET /api/v1/models
 * @description List all available models
 * @returns {Object} Model list
 */
router.get('/', async (req, res, next) => {
    try {
        const models = await listModels();

        res.json({
            models,
            count: models.length,
            defaultModel: ollamaAdapter.DEFAULT_CONFIG.defaultModel
        });
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/models/:name
 * @description Get specific model information
 * @param {string} name - Model name
 * @returns {Object} Model details
 */
router.get('/:name', async (req, res, next) => {
    try {
        const { name } = req.params;

        const modelInfo = await ollamaAdapter.getModelInfo(name);

        res.json(modelInfo);
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/models/status
 * @description Get AI provider status
 * @returns {Object} Provider status
 */
router.get('/provider/status', async (req, res, next) => {
    try {
        const status = await getStatus();

        res.json(status);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
