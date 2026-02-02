/**
 * VI Backend - Thread Store Module
 * 
 * Data access layer for thread operations.
 * Handles CRUD operations for conversation threads.
 * 
 * @module storage/threadStore
 */

const { getDatabase, generateId, query, run, saveDatabase } = require('./db');
const logger = require('../utils/logger');
const { DatabaseError, NotFoundError } = require('../utils/errors');

/**
 * Create a new thread
 * @param {Object} data - Thread data
 * @param {string} [data.title] - Thread title
 * @param {string} [data.personaId] - Persona ID
 * @param {Object} [data.metadata] - Additional metadata
 * @returns {Object} Created thread
 */
function createThread({ title = 'New Thread', personaId = 'default', metadata = {} } = {}) {
    const db = getDatabase();
    const id = generateId();
    const now = new Date().toISOString();

    try {
        run(
            `INSERT INTO threads (id, title, persona_id, created_at, updated_at, metadata)
       VALUES (?, ?, ?, ?, ?, ?)`,
            [id, title, personaId, now, now, JSON.stringify(metadata)]
        );

        logger.info('Thread created', { threadId: id });

        return {
            id,
            title,
            personaId,
            createdAt: now,
            updatedAt: now,
            metadata
        };
    } catch (error) {
        logger.error('Failed to create thread', { error: error.message });
        throw new DatabaseError('Failed to create thread', 'create');
    }
}

/**
 * Get thread by ID
 * @param {string} id - Thread ID
 * @returns {Object} Thread data
 */
function getThread(id) {
    try {
        const rows = query(
            `SELECT id, title, persona_id as personaId, created_at as createdAt, 
              updated_at as updatedAt, metadata
       FROM threads WHERE id = ?`,
            [id]
        );

        if (rows.length === 0) {
            throw new NotFoundError('Thread', id);
        }

        const row = rows[0];
        return {
            ...row,
            metadata: JSON.parse(row.metadata || '{}')
        };
    } catch (error) {
        if (error instanceof NotFoundError) throw error;
        logger.error('Failed to get thread', { id, error: error.message });
        throw new DatabaseError('Failed to get thread', 'read');
    }
}

/**
 * List all threads with pagination
 * @param {Object} options - List options
 * @param {number} [options.limit=50] - Maximum threads to return
 * @param {number} [options.offset=0] - Offset for pagination
 * @param {string} [options.orderBy='updatedAt'] - Sort field
 * @param {string} [options.order='DESC'] - Sort order
 * @returns {Object} Threads list with pagination info
 */
function listThreads({ limit = 50, offset = 0, orderBy = 'updatedAt', order = 'DESC' } = {}) {
    // Validate orderBy to prevent SQL injection
    const validOrderBy = ['createdAt', 'updatedAt', 'title'];
    const fieldMap = { createdAt: 'created_at', updatedAt: 'updated_at', title: 'title' };
    const sortField = validOrderBy.includes(orderBy) ? fieldMap[orderBy] : 'updated_at';
    const sortOrder = order.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    try {
        const countRows = query('SELECT COUNT(*) as total FROM threads');
        const total = countRows[0]?.total || 0;

        const rows = query(
            `SELECT id, title, persona_id as personaId, created_at as createdAt,
              updated_at as updatedAt, metadata
       FROM threads
       ORDER BY ${sortField} ${sortOrder}
       LIMIT ? OFFSET ?`,
            [limit, offset]
        );

        return {
            threads: rows.map(row => ({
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
        logger.error('Failed to list threads', { error: error.message });
        throw new DatabaseError('Failed to list threads', 'list');
    }
}

/**
 * Update thread
 * @param {string} id - Thread ID
 * @param {Object} updates - Fields to update
 * @returns {Object} Updated thread
 */
function updateThread(id, updates) {
    const now = new Date().toISOString();

    // Get existing thread first
    const existing = getThread(id);

    const allowedFields = ['title', 'personaId', 'metadata'];
    const setClause = [];
    const values = [];

    for (const [key, value] of Object.entries(updates)) {
        if (allowedFields.includes(key)) {
            const dbField = key === 'personaId' ? 'persona_id' : key;
            setClause.push(`${dbField} = ?`);
            values.push(key === 'metadata' ? JSON.stringify(value) : value);
        }
    }

    if (setClause.length === 0) {
        return existing;
    }

    setClause.push('updated_at = ?');
    values.push(now);
    values.push(id);

    try {
        run(`UPDATE threads SET ${setClause.join(', ')} WHERE id = ?`, values);
        logger.info('Thread updated', { threadId: id });

        return getThread(id);
    } catch (error) {
        logger.error('Failed to update thread', { id, error: error.message });
        throw new DatabaseError('Failed to update thread', 'update');
    }
}

/**
 * Delete thread and all associated messages
 * @param {string} id - Thread ID
 * @returns {boolean} Success status
 */
function deleteThread(id) {
    // Verify thread exists
    getThread(id);

    try {
        run('DELETE FROM threads WHERE id = ?', [id]);
        logger.info('Thread deleted', { threadId: id });
        return true;
    } catch (error) {
        logger.error('Failed to delete thread', { id, error: error.message });
        throw new DatabaseError('Failed to delete thread', 'delete');
    }
}

/**
 * Touch thread (update updatedAt timestamp)
 * @param {string} id - Thread ID
 */
function touchThread(id) {
    const now = new Date().toISOString();

    try {
        run('UPDATE threads SET updated_at = ? WHERE id = ?', [now, id]);
    } catch (error) {
        logger.warn('Failed to touch thread', { id, error: error.message });
    }
}

module.exports = {
    createThread,
    getThread,
    listThreads,
    updateThread,
    deleteThread,
    touchThread
};
