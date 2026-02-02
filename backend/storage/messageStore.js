/**
 * VI Backend - Message Store Module
 * 
 * Data access layer for message operations.
 * Handles CRUD operations for conversation messages.
 * 
 * @module storage/messageStore
 */

const { getDatabase, generateId, query, run } = require('./db');
const { touchThread } = require('./threadStore');
const logger = require('../utils/logger');
const { DatabaseError, NotFoundError, ValidationError } = require('../utils/errors');

/**
 * Valid message roles
 */
const VALID_ROLES = ['user', 'assistant', 'system'];

/**
 * Create a new message
 * @param {Object} data - Message data
 * @param {string} data.threadId - Thread ID
 * @param {string} data.role - Message role (user/assistant/system)
 * @param {string} data.content - Message content
 * @param {number} [data.tokenCount] - Token count
 * @param {Object} [data.metadata] - Additional metadata
 * @returns {Object} Created message
 */
function createMessage({ threadId, role, content, tokenCount = 0, metadata = {} }) {
    if (!VALID_ROLES.includes(role)) {
        throw new ValidationError(
            `Invalid role: ${role}. Must be one of: ${VALID_ROLES.join(', ')}`,
            [{ field: 'role', message: 'Invalid message role' }]
        );
    }

    if (!content || typeof content !== 'string') {
        throw new ValidationError(
            'Content is required and must be a string',
            [{ field: 'content', message: 'Invalid content' }]
        );
    }

    const id = generateId();
    const now = new Date().toISOString();

    try {
        run(
            `INSERT INTO messages (id, thread_id, role, content, created_at, token_count, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [id, threadId, role, content, now, tokenCount, JSON.stringify(metadata)]
        );

        // Update thread's updatedAt
        touchThread(threadId);

        logger.info('Message created', { messageId: id, threadId, role });

        return {
            id,
            threadId,
            role,
            content,
            createdAt: now,
            tokenCount,
            metadata
        };
    } catch (error) {
        logger.error('Failed to create message', { threadId, error: error.message });
        throw new DatabaseError('Failed to create message', 'create');
    }
}

/**
 * Get message by ID
 * @param {string} id - Message ID
 * @returns {Object} Message data
 */
function getMessage(id) {
    try {
        const rows = query(
            `SELECT id, thread_id as threadId, role, content, created_at as createdAt,
              token_count as tokenCount, metadata
       FROM messages WHERE id = ?`,
            [id]
        );

        if (rows.length === 0) {
            throw new NotFoundError('Message', id);
        }

        const row = rows[0];
        return {
            ...row,
            metadata: JSON.parse(row.metadata || '{}')
        };
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        logger.error('Failed to get message', { id, error: error.message });
        throw new DatabaseError('Failed to get message', 'read');
    }
}

/**
 * Get messages for a thread
 * @param {string} threadId - Thread ID
 * @param {Object} options - Query options
 * @param {number} [options.limit=100] - Maximum messages to return
 * @param {number} [options.offset=0] - Offset for pagination
 * @param {string} [options.order='ASC'] - Sort order
 * @returns {Object} Messages list with pagination info
 */
function getThreadMessages(threadId, { limit = 100, offset = 0, order = 'ASC' } = {}) {
    const sortOrder = order.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

    try {
        const countRows = query(
            'SELECT COUNT(*) as total FROM messages WHERE thread_id = ?',
            [threadId]
        );
        const total = countRows[0]?.total || 0;

        const rows = query(
            `SELECT id, thread_id as threadId, role, content, created_at as createdAt,
              token_count as tokenCount, metadata
       FROM messages
       WHERE thread_id = ?
       ORDER BY created_at ${sortOrder}
       LIMIT ? OFFSET ?`,
            [threadId, limit, offset]
        );

        return {
            messages: rows.map(row => ({
                ...row,
                metadata: JSON.parse(row.metadata || '{}')
            })),
            pagination: {
                total,
                limit,
                offset,
                hasMore: offset + rows.length < total
            }
        };
    } catch (error) {
        logger.error('Failed to get thread messages', { threadId, error: error.message });
        throw new DatabaseError('Failed to get thread messages', 'list');
    }
}

/**
 * Get recent messages for context (for AI prompts)
 * @param {string} threadId - Thread ID
 * @param {number} maxMessages - Maximum number of recent messages
 * @returns {Array} Recent messages
 */
function getRecentMessages(threadId, maxMessages = 20) {
    try {
        const rows = query(
            `SELECT id, thread_id as threadId, role, content, created_at as createdAt,
              token_count as tokenCount, metadata
       FROM messages
       WHERE thread_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
            [threadId, maxMessages]
        );

        // Reverse to get chronological order
        return rows.reverse().map(row => ({
            ...row,
            metadata: JSON.parse(row.metadata || '{}')
        }));
    } catch (error) {
        logger.error('Failed to get recent messages', { threadId, error: error.message });
        throw new DatabaseError('Failed to get recent messages', 'list');
    }
}

/**
 * Delete message
 * @param {string} id - Message ID
 * @returns {boolean} Success status
 */
function deleteMessage(id) {
    // Get message first to get threadId
    const message = getMessage(id);

    try {
        run('DELETE FROM messages WHERE id = ?', [id]);

        // Update thread timestamp
        touchThread(message.threadId);

        logger.info('Message deleted', { messageId: id });
        return true;
    } catch (error) {
        logger.error('Failed to delete message', { id, error: error.message });
        throw new DatabaseError('Failed to delete message', 'delete');
    }
}

/**
 * Count messages in a thread
 * @param {string} threadId - Thread ID
 * @returns {number} Message count
 */
function countMessages(threadId) {
    try {
        const rows = query(
            'SELECT COUNT(*) as count FROM messages WHERE thread_id = ?',
            [threadId]
        );
        return rows[0]?.count || 0;
    } catch (error) {
        logger.error('Failed to count messages', { threadId, error: error.message });
        return 0;
    }
}

module.exports = {
    createMessage,
    getMessage,
    getThreadMessages,
    getRecentMessages,
    deleteMessage,
    countMessages,
    VALID_ROLES
};
