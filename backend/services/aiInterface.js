/**
 * VI Backend - AI Interface Module
 * 
 * High-level AI interface that abstracts provider details.
 * Supports multiple providers with consistent API.
 * 
 * @module services/aiInterface
 */

const ollamaAdapter = require('./ollamaAdapter');
const logger = require('../utils/logger');
const { AIServiceError, ValidationError } = require('../utils/errors');

/**
 * Supported AI providers
 */
const PROVIDERS = {
    OLLAMA: 'ollama'
};

/**
 * Current active provider
 */
let activeProvider = PROVIDERS.OLLAMA;

/**
 * Get the adapter for current provider
 * @returns {Object} Provider adapter
 */
function getAdapter() {
    switch (activeProvider) {
        case PROVIDERS.OLLAMA:
            return ollamaAdapter;
        default:
            throw new AIServiceError(`Unknown provider: ${activeProvider}`, 'unknown');
    }
}

/**
 * Set active AI provider
 * @param {string} provider - Provider name
 */
function setProvider(provider) {
    if (!Object.values(PROVIDERS).includes(provider)) {
        throw new ValidationError(
            `Invalid provider: ${provider}`,
            [{ field: 'provider', message: `Must be one of: ${Object.values(PROVIDERS).join(', ')}` }]
        );
    }

    activeProvider = provider;
    logger.info('AI provider set', { provider });
}

/**
 * Get current provider name
 * @returns {string} Current provider
 */
function getProvider() {
    return activeProvider;
}

/**
 * Check AI service status
 * @returns {Promise<Object>} Service status
 */
async function getStatus() {
    const adapter = getAdapter();

    const reachable = await adapter.isReachable();
    let models = [];

    if (reachable) {
        try {
            models = await adapter.listModels();
        } catch (error) {
            logger.warn('Failed to list models for status', { error: error.message });
        }
    }

    return {
        provider: activeProvider,
        reachable,
        modelCount: models.length,
        defaultModel: adapter.DEFAULT_CONFIG?.defaultModel || null
    };
}

/**
 * List available models
 * @returns {Promise<Array>} Model list
 */
async function listModels() {
    const adapter = getAdapter();
    return adapter.listModels();
}

/**
 * Generate completion
 * @param {Object} params - Generation parameters
 * @param {string} params.prompt - User prompt
 * @param {string} [params.model] - Model to use
 * @param {string} [params.systemPrompt] - System prompt
 * @param {Object} [params.options] - Generation options
 * @returns {Promise<Object>} Generation result
 */
async function generateCompletion({ prompt, model, systemPrompt, options = {} }) {
    if (!prompt || typeof prompt !== 'string') {
        throw new ValidationError(
            'Prompt is required',
            [{ field: 'prompt', message: 'Must be a non-empty string' }]
        );
    }

    const adapter = getAdapter();

    const result = await adapter.generate({
        model,
        prompt,
        system: systemPrompt,
        options,
        timeout: options.timeout
    });

    return {
        content: result.response,
        model: result.model,
        provider: activeProvider,
        usage: {
            promptTokens: result.promptEvalCount || 0,
            completionTokens: result.evalCount || 0,
            totalDuration: result.totalDuration
        },
        finishReason: result.done ? 'complete' : 'incomplete'
    };
}

/**
 * Chat completion with message history
 * @param {Object} params - Chat parameters
 * @param {Array} params.messages - Message history
 * @param {string} [params.model] - Model to use
 * @param {Object} [params.options] - Generation options
 * @returns {Promise<Object>} Chat result
 */
async function chatCompletion({ messages, model, options = {} }) {
    if (!Array.isArray(messages) || messages.length === 0) {
        throw new ValidationError(
            'Messages array is required',
            [{ field: 'messages', message: 'Must be a non-empty array' }]
        );
    }

    const adapter = getAdapter();

    const result = await adapter.chat({
        model,
        messages,
        options,
        timeout: options.timeout
    });

    return {
        message: result.message,
        model: result.model,
        provider: activeProvider,
        usage: {
            promptTokens: result.promptEvalCount || 0,
            completionTokens: result.evalCount || 0,
            totalDuration: result.totalDuration
        },
        finishReason: result.done ? 'complete' : 'incomplete'
    };
}

/**
 * Initialize AI interface
 * @param {Object} config - Configuration options
 */
function initialize(config = {}) {
    if (config.provider) {
        setProvider(config.provider);
    }

    const adapter = getAdapter();

    if (adapter.initClient) {
        adapter.initClient(config);
    }

    logger.info('AI interface initialized', { provider: activeProvider });
}

module.exports = {
    initialize,
    getStatus,
    listModels,
    generateCompletion,
    chatCompletion,
    setProvider,
    getProvider,
    PROVIDERS
};
