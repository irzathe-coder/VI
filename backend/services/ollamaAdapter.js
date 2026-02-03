/**
 * VI Backend - Ollama Adapter Module
 * 
 * Provider adapter for Ollama local LLM API.
 * Handles model listing, generation, and streaming.
 * 
 * @module services/ollamaAdapter
 */

const axios = require('axios');
const logger = require('../utils/logger');
const { AIServiceError, TimeoutError } = require('../utils/errors');

/**
 * Default Ollama configuration
 */
const DEFAULT_CONFIG = {
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
    defaultModel: process.env.OLLAMA_DEFAULT_MODEL || 'llama3.2',
    timeout: parseInt(process.env.OLLAMA_TIMEOUT || '60000', 10),
    maxRetries: 3
};

/**
 * Ollama HTTP client
 */
let client = null;

/**
 * Initialize Ollama client
 * @param {Object} config - Client configuration
 * @returns {Object} Axios client instance
 */
function initClient(config = {}) {
    const mergedConfig = { ...DEFAULT_CONFIG, ...config };

    client = axios.create({
        baseURL: mergedConfig.baseUrl,
        timeout: mergedConfig.timeout,
        headers: {
            'Content-Type': 'application/json'
        }
    });

    logger.info('Ollama client initialized', { baseUrl: mergedConfig.baseUrl });
    return client;
}

/**
 * Get or create client
 * @returns {Object} Axios client instance
 */
function getClient() {
    if (!client) {
        return initClient();
    }
    return client;
}

/**
 * Check if Ollama service is reachable
 * @returns {Promise<boolean>} Reachability status
 */
async function isReachable() {
    try {
        const response = await getClient().get('/api/tags', { timeout: 5000 });
        return response.status === 200;
    } catch (error) {
        logger.warn('Ollama not reachable', { error: error.message });
        return false;
    }
}

/**
 * List available models
 * @returns {Promise<Array>} List of model details
 */
async function listModels() {
    try {
        const response = await getClient().get('/api/tags');

        const models = (response.data.models || []).map(model => ({
            name: model.name,
            modifiedAt: model.modified_at,
            size: model.size,
            digest: model.digest,
            details: model.details || {}
        }));

        logger.info('Models listed', { count: models.length });
        return models;
    } catch (error) {
        logger.error('Failed to list models', { error: error.message });
        throw new AIServiceError(
            `Failed to list models: ${error.message}`,
            'ollama',
            error.code === 'ECONNABORTED'
        );
    }
}

/**
 * Get model info
 * @param {string} modelName - Model name
 * @returns {Promise<Object>} Model details
 */
async function getModelInfo(modelName) {
    try {
        const response = await getClient().post('/api/show', {
            name: modelName
        });

        return {
            name: modelName,
            modelfile: response.data.modelfile,
            parameters: response.data.parameters,
            template: response.data.template,
            details: response.data.details || {}
        };
    } catch (error) {
        logger.error('Failed to get model info', { model: modelName, error: error.message });
        throw new AIServiceError(
            `Failed to get model info: ${error.message}`,
            'ollama'
        );
    }
}

/**
 * Generate completion (non-streaming)
 * @param {Object} params - Generation parameters
 * @param {string} params.model - Model name
 * @param {string} params.prompt - Full prompt text
 * @param {Object} [params.options] - Model options (temperature, etc.)
 * @param {string} [params.system] - System prompt
 * @param {number} [params.timeout] - Request timeout
 * @returns {Promise<Object>} Generation result
 */
async function generate({ model, prompt, options = {}, system, timeout }) {
    const requestTimeout = timeout || DEFAULT_CONFIG.timeout;
    const startTime = Date.now();

    try {
        const requestBody = {
            model: model || DEFAULT_CONFIG.defaultModel,
            prompt,
            stream: false,
            options: {
                temperature: options.temperature ?? 0.7,
                top_p: options.topP ?? 0.9,
                top_k: options.topK ?? 40,
                num_predict: options.maxTokens ?? 2048,
                ...options
            }
        };

        if (system) {
            requestBody.system = system;
        }

        logger.debug('Ollama generate request', {
            model: requestBody.model,
            promptLength: prompt.length
        });

        const response = await getClient().post('/api/generate', requestBody, {
            timeout: requestTimeout
        });

        const duration = Date.now() - startTime;

        const result = {
            response: response.data.response,
            model: response.data.model,
            createdAt: response.data.created_at,
            done: response.data.done,
            context: response.data.context,
            totalDuration: response.data.total_duration,
            loadDuration: response.data.load_duration,
            promptEvalCount: response.data.prompt_eval_count,
            evalCount: response.data.eval_count,
            evalDuration: response.data.eval_duration
        };

        logger.info('Ollama generate complete', {
            model: result.model,
            responseLength: result.response?.length || 0,
            durationMs: duration,
            evalTokens: result.evalCount
        });

        return result;
    } catch (error) {
        const isTimeout = error.code === 'ECONNABORTED' || error.message.includes('timeout');

        logger.error('Ollama generate failed', {
            model,
            error: error.message,
            isTimeout
        });

        if (isTimeout) {
            throw new TimeoutError('ollama_generate', requestTimeout);
        }

        throw new AIServiceError(
            `Generation failed: ${error.message}`,
            'ollama',
            isTimeout
        );
    }
}

/**
 * Chat completion with message history
 * @param {Object} params - Chat parameters
 * @param {string} params.model - Model name
 * @param {Array} params.messages - Message history [{role, content}]
 * @param {Object} [params.options] - Model options
 * @param {number} [params.timeout] - Request timeout
 * @returns {Promise<Object>} Chat result
 */
async function chat({ model, messages, options = {}, timeout }) {
    const requestTimeout = timeout || DEFAULT_CONFIG.timeout;
    const startTime = Date.now();

    try {
        const requestBody = {
            model: model || DEFAULT_CONFIG.defaultModel,
            messages: messages.map(m => ({
                role: m.role,
                content: m.content
            })),
            stream: false,
            options: {
                temperature: options.temperature ?? 0.7,
                top_p: options.topP ?? 0.9,
                top_k: options.topK ?? 40,
                num_predict: options.maxTokens ?? 2048,
                ...options
            }
        };

        logger.debug('Ollama chat request', {
            model: requestBody.model,
            messageCount: messages.length
        });

        const response = await getClient().post('/api/chat', requestBody, {
            timeout: requestTimeout
        });

        const duration = Date.now() - startTime;

        const result = {
            message: response.data.message,
            model: response.data.model,
            createdAt: response.data.created_at,
            done: response.data.done,
            totalDuration: response.data.total_duration,
            loadDuration: response.data.load_duration,
            promptEvalCount: response.data.prompt_eval_count,
            evalCount: response.data.eval_count,
            evalDuration: response.data.eval_duration
        };

        logger.info('Ollama chat complete', {
            model: result.model,
            responseLength: result.message?.content?.length || 0,
            durationMs: duration,
            evalTokens: result.evalCount
        });

        return result;
    } catch (error) {
        const isTimeout = error.code === 'ECONNABORTED' || error.message.includes('timeout');
        const isNotFound = error.response?.status === 404;

        logger.error('Ollama chat failed', {
            model,
            messageCount: messages?.length,
            error: error.message,
            isTimeout,
            isNotFound
        });

        if (isTimeout) {
            throw new TimeoutError('ollama_chat', requestTimeout);
        }

        if (isNotFound) {
            const err = new AIServiceError(
                `Model not found: ${model || DEFAULT_CONFIG.defaultModel}`,
                'ollama',
                false
            );
            err.code = 'MODEL_NOT_FOUND';
            throw err;
        }

        throw new AIServiceError(
            `Chat failed: ${error.message}`,
            'ollama',
            isTimeout
        );
    }
}

/**
 * Stream generation (stub for future implementation)
 * @param {Object} params - Generation parameters
 * @returns {AsyncGenerator} Stream of tokens
 */
async function* streamGenerate(params) {
    // Stub: For Day-1, we'll use non-streaming
    // Full streaming implementation would use EventSource or SSE
    logger.warn('Stream generation not fully implemented, falling back to non-stream');

    const result = await generate({ ...params, stream: false });
    yield {
        token: result.response,
        done: true,
        model: result.model
    };
}

module.exports = {
    initClient,
    getClient,
    isReachable,
    listModels,
    getModelInfo,
    generate,
    chat,
    streamGenerate,
    DEFAULT_CONFIG
};
