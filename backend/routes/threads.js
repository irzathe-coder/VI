/**
 * VI Backend - Threads Routes
 * 
 * Conversation thread management endpoints.
 * 
 * @module routes/threads
 */

const express = require('express');
const { z } = require('zod');
const threadStore = require('../storage/threadStore');
const messageStore = require('../storage/messageStore');
const { ValidationError } = require('../utils/errors');
const logger = require('../utils/logger');

const router = express.Router();

/**
 * Zod schemas for validation
 */
const createThreadSchema = z.object({
    title: z.string().min(1).max(200).optional(),
    personaId: z.string().min(1).max(50).optional(),
    metadata: z.record(z.any()).optional()
});

const updateThreadSchema = z.object({
    title: z.string().min(1).max(200).optional(),
    personaId: z.string().min(1).max(50).optional(),
    metadata: z.record(z.any()).optional()
});

const listQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).optional(),
    orderBy: z.enum(['createdAt', 'updatedAt', 'title']).optional(),
    order: z.enum(['ASC', 'DESC']).optional()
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
 * @route GET /api/v1/threads
 * @description List all threads
 * @returns {Object} Thread list with pagination
 */
router.get('/', (req, res, next) => {
    try {
        const query = validate(listQuerySchema, req.query);
        const result = threadStore.listThreads(query);

        res.json(result);
    } catch (error) {
        next(error);
    }
});

/**
 * @route POST /api/v1/threads
 * @description Create a new thread
 * @returns {Object} Created thread
 */
router.post('/', (req, res, next) => {
    try {
        const data = validate(createThreadSchema, req.body);
        const thread = threadStore.createThread(data);

        res.status(201).json(thread);
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/threads/:id
 * @description Get thread by ID
 * @returns {Object} Thread data
 */
router.get('/:id', (req, res, next) => {
    try {
        const { id } = req.params;
        const thread = threadStore.getThread(id);

        res.json(thread);
    } catch (error) {
        next(error);
    }
});

/**
 * @route PATCH /api/v1/threads/:id
 * @description Update thread
 * @returns {Object} Updated thread
 */
router.patch('/:id', (req, res, next) => {
    try {
        const { id } = req.params;
        const updates = validate(updateThreadSchema, req.body);
        const thread = threadStore.updateThread(id, updates);

        res.json(thread);
    } catch (error) {
        next(error);
    }
});

/**
 * @route DELETE /api/v1/threads/:id
 * @description Delete thread
 * @returns {Object} Success status
 */
router.delete('/:id', (req, res, next) => {
    try {
        const { id } = req.params;
        threadStore.deleteThread(id);

        res.status(204).send();
    } catch (error) {
        next(error);
    }
});

/**
 * @route GET /api/v1/threads/:id/messages
 * @description Get messages for a thread
 * @returns {Object} Messages with pagination
 */
router.get('/:id/messages', (req, res, next) => {
    try {
        const { id } = req.params;
        const query = validate(listQuerySchema, req.query);

        // Verify thread exists
        threadStore.getThread(id);

        const result = messageStore.getThreadMessages(id, query);

        res.json(result);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
