/**
 * VI Backend - Chat Routes
 * 
 * Chat generation and conversation endpoints.
 * 
 * @module routes/chat
 */

const express = require('express');
const { z } = require('zod');
const { chatCompletion, generateCompletion } = require('../services/aiInterface');
const { buildPacket, storePacket, getModes } = require('../services/promptPacketBuilder');
const { getPersona, listPersonas } = require('../services/personaManager');
const threadStore = require('../storage/threadStore');
const messageStore = require('../storage/messageStore');
const { ValidationError } = require('../utils/errors');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Zod schemas for validation
 */
const generateSchema = z.object({
    threadId: z.string().uuid().optional(),
    message: z.string().min(1).max(100000),
    personaId: z.string().min(1).max(50).optional(),
    mode: z.string().min(1).max(20).optional(),
    model: z.string().min(1).max(100).optional(),
    options: z.object({
        temperature: z.number().min(0).max(2).optional(),
        topP: z.number().min(0).max(1).optional(),
        topK: z.number().int().min(1).optional(),
        maxTokens: z.number().int().min(1).max(32768).optional()
    }).optional(),
    createThread: z.boolean().optional()
});

/**
 * Validate request body with Zod
 * @param {Object} schema - Zod schema
 * @param {Object} data - Data to validate
 * @returns {Object} Validated data
 */
function validate(schema, data) {
    const result = schema.safeParse(data);

    if (!result.success) {
        const details = result.error.errors.map(err => ({
            field: err.path.join('.'),
            message: err.message
        }));
        throw new ValidationError('Validation failed', details);
    }

    return result.data;
}

/**
 * @route POST /api/v1/chat/generate
 * @description Generate AI response
 * @returns {Object} Generation result
 */
router.post('/generate', async (req, res, next) => {
    const startTime = Date.now();

    try {
        const data = validate(generateSchema, req.body);

        let threadId = data.threadId;

        // Create thread if needed
        if (!threadId || data.createThread) {
            const thread = threadStore.createThread({
                personaId: data.personaId || 'default',
                title: data.message.substring(0, 50) + (data.message.length > 50 ? '...' : '')
            });
            threadId = thread.id;
        } else {
            // Verify thread exists
            threadStore.getThread(threadId);
        }

        // Store user message
        const userMessage = messageStore.createMessage({
            threadId,
            role: 'user',
            content: data.message
        });

        // Build prompt packet
        const packet = buildPacket({
            threadId,
            userPrompt: data.message,
            personaId: data.personaId,
            mode: data.mode
        });

        // Generate response via chat API
        const result = await chatCompletion({
            messages: packet.messages,
            model: data.model,
            options: data.options || {}
        });

        // Store assistant message
        const assistantMessage = messageStore.createMessage({
            threadId,
            role: 'assistant',
            content: result.message.content,
            tokenCount: result.usage?.completionTokens || 0,
            metadata: {
                model: result.model,
                provider: result.provider
            }
        });

        // Store prompt packet
        storePacket(packet, userMessage.id);

        const duration = Date.now() - startTime;

        logger.info('Chat generation complete', {
            threadId,
            model: result.model,
            durationMs: duration
        });

        res.json({
            threadId,
            message: {
                id: assistantMessage.id,
                role: 'assistant',
                content: result.message.content,
                createdAt: assistantMessage.createdAt
            },
            model: result.model,
            provider: result.provider,
            usage: result.usage,
            packetId: packet.id,
            durationMs: duration
        });
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/chat/personas
 * @description List available personas
 * @returns {Object} Persona list
 */
router.get('/personas', (req, res, next) => {
    try {
        const personas = listPersonas();

        res.json({
            personas,
            count: personas.length
        });
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/chat/personas/:id
 * @description Get persona details
 * @returns {Object} Persona data
 */
router.get('/personas/:id', (req, res, next) => {
    try {
        const { id } = req.params;
        const persona = getPersona(id);

        res.json(persona);
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/chat/modes
 * @description List available generation modes
 * @returns {Object} Mode list
 */
router.get('/modes', (req, res) => {
    const modes = getModes();

    res.json({
        modes,
        count: modes.length
    });
});

module.exports = router;
