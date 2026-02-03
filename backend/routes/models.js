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
/**
 * Context size heuristics based on model family
 */
const CONTEXT_SIZE_MAP = {
    phi3: 128000,
    llama3: 8192,
    llama2: 4096,
    qwen2: 32768,
    mistral: 32768,
    deepseek: 32768,
    default: 4096
};

/**
 * Check if model supports thinking (reasoning models)
 */
function supportsThinking(name, family) {
    const thinkingModels = ['deepseek-r1', 'o1', 'qwq'];
    return thinkingModels.some(m => name.toLowerCase().includes(m));
}

/**
 * Get context size for model
 */
function getContextSize(details) {
    for (const [family, size] of Object.entries(CONTEXT_SIZE_MAP)) {
        if (details?.family?.toLowerCase().includes(family)) {
            return size;
        }
    }
    return CONTEXT_SIZE_MAP.default;
}

router.get('/', async (req, res, next) => {
    try {
        const rawModels = await listModels();

        // Enrich models with additional metadata
        const models = rawModels.map(model => ({
            id: model.name,
            name: model.name,
            provider: 'ollama',
            modifiedAt: model.modifiedAt,
            size: model.size,
            digest: model.digest,
            contextSize: getContextSize(model.details),
            supportsThinking: supportsThinking(model.name, model.details?.family),
            details: model.details
        }));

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
