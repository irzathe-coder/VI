/**
 * VI Backend - Database Module
 * 
 * SQLite database initialization and migration management.
 * Uses sql.js for pure JavaScript SQLite implementation.
 * 
 * @module storage/db
 */

const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');
const { DatabaseError } = require('../utils/errors');

/**
 * Database file path
 */
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'vi.db');

/**
 * Database instance
 */
let db = null;
let SQL = null;

/**
 * Schema version for migrations
 */
const SCHEMA_VERSION = 1;

/**
 * SQL migrations array
 */
const MIGRATIONS = [
    // Version 1: Initial schema
    `
  CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'New Thread',
    persona_id TEXT NOT NULL DEFAULT 'default',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    metadata TEXT DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    token_count INTEGER DEFAULT 0,
    metadata TEXT DEFAULT '{}',
    FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS prompt_packets (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    message_id TEXT,
    system_prompt TEXT,
    persona_context TEXT,
    mode_rules TEXT,
    user_prompt TEXT,
    compiled_prompt TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    metadata TEXT DEFAULT '{}',
    FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_messages_thread_id ON messages(thread_id);
  CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
  CREATE INDEX IF NOT EXISTS idx_threads_updated_at ON threads(updated_at);
  CREATE INDEX IF NOT EXISTS idx_prompt_packets_thread_id ON prompt_packets(thread_id);
  `
];

/**
 * Save database to file
 */
function saveDatabase() {
    if (!db) return;

    try {
        const data = db.export();
        const buffer = Buffer.from(data);
        fs.writeFileSync(DB_PATH, buffer);
    } catch (error) {
        logger.error('Failed to save database', { error: error.message });
    }
}

/**
 * Initialize database connection and run migrations
 * @returns {Promise<Object>} Database instance
 */
async function initDatabase() {
    if (db) {
        return db;
    }

    // Ensure data directory exists
    const dataDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
        logger.info('Created data directory', { path: dataDir });
    }

    try {
        // Initialize SQL.js
        SQL = await initSqlJs();

        // Load existing database or create new
        if (fs.existsSync(DB_PATH)) {
            const fileBuffer = fs.readFileSync(DB_PATH);
            db = new SQL.Database(fileBuffer);
            logger.info('Loaded existing database', { path: DB_PATH });
        } else {
            db = new SQL.Database();
            logger.info('Created new database', { path: DB_PATH });
        }

        // Enable foreign keys
        db.run('PRAGMA foreign_keys = ON');

        // Run migrations
        runMigrations();

        // Save after migrations
        saveDatabase();

        // Auto-save periodically
        setInterval(saveDatabase, 30000);

        logger.info('Database initialized', { path: DB_PATH });
        return db;
    } catch (error) {
        logger.error('Database initialization failed', { error: error.message });
        throw new DatabaseError('Failed to initialize database', 'init');
    }
}

/**
 * Run pending migrations
 */
function runMigrations() {
    const currentVersion = getCurrentSchemaVersion();

    for (let i = currentVersion; i < MIGRATIONS.length; i++) {
        logger.info('Running migration', { version: i + 1 });

        const migration = MIGRATIONS[i];
        const statements = migration.split(';').filter(s => s.trim());

        try {
            for (const statement of statements) {
                if (statement.trim()) {
                    db.run(statement);
                }
            }

            db.run('INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (?, datetime("now"))', [i + 1]);
            logger.info('Migration completed', { version: i + 1 });
        } catch (error) {
            logger.error('Migration failed', { version: i + 1, error: error.message });
            throw new DatabaseError(`Migration ${i + 1} failed: ${error.message}`, 'migration');
        }
    }
}

/**
 * Get current schema version
 * @returns {number} Current version
 */
function getCurrentSchemaVersion() {
    try {
        const result = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_version'");

        if (result.length === 0) {
            return 0;
        }

        const versionResult = db.exec('SELECT MAX(version) as version FROM schema_version');
        if (versionResult.length > 0 && versionResult[0].values.length > 0) {
            return versionResult[0].values[0][0] || 0;
        }
        return 0;
    } catch {
        return 0;
    }
}

/**
 * Get database instance
 * @returns {Object} Database instance
 */
function getDatabase() {
    if (!db) {
        throw new DatabaseError('Database not initialized. Call initDatabase() first.', 'not_initialized');
    }
    return db;
}

/**
 * Check if database is connected and operational
 * @returns {boolean} Connection status
 */
function isConnected() {
    try {
        if (!db) return false;
        db.exec('SELECT 1');
        return true;
    } catch {
        return false;
    }
}

/**
 * Close database connection
 */
function closeDatabase() {
    if (db) {
        saveDatabase();
        db.close();
        db = null;
        logger.info('Database connection closed');
    }
}

/**
 * Generate UUID v4
 * @returns {string} UUID
 */
function generateId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

/**
 * Execute a prepared statement and return results
 * @param {string} sql - SQL query
 * @param {Array} params - Query parameters
 * @returns {Array} Results
 */
function query(sql, params = []) {
    const stmt = db.prepare(sql);
    stmt.bind(params);

    const results = [];
    while (stmt.step()) {
        results.push(stmt.getAsObject());
    }
    stmt.free();

    return results;
}

/**
 * Execute a statement
 * @param {string} sql - SQL query
 * @param {Array} params - Query parameters
 */
function run(sql, params = []) {
    db.run(sql, params);
    saveDatabase();
}

module.exports = {
    initDatabase,
    getDatabase,
    isConnected,
    closeDatabase,
    generateId,
    query,
    run,
    saveDatabase,
    DB_PATH,
    SCHEMA_VERSION
};
