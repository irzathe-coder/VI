/**
 * VI Backend - Logger Module
 * 
 * Structured logging with Winston for production-grade logging.
 * Supports multiple transports and log levels.
 * 
 * @module utils/logger
 */

const winston = require('winston');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'data', 'logs');

/**
 * Custom format for console output
 */
const consoleFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.colorize(),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `[${timestamp}] ${level}: ${message}${metaStr}`;
    })
);

/**
 * Custom format for file output (JSON)
 */
const fileFormat = winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
);

/**
 * Create logger instance
 */
const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    defaultMeta: { service: 'vi-backend' },
    transports: [
        new winston.transports.Console({
            format: consoleFormat
        })
    ]
});

// Add file transports in production
if (process.env.NODE_ENV === 'production') {
    const fs = require('fs');
    if (!fs.existsSync(LOG_DIR)) {
        fs.mkdirSync(LOG_DIR, { recursive: true });
    }

    logger.add(new winston.transports.File({
        filename: path.join(LOG_DIR, 'error.log'),
        level: 'error',
        format: fileFormat,
        maxsize: 5242880, // 5MB
        maxFiles: 5
    }));

    logger.add(new winston.transports.File({
        filename: path.join(LOG_DIR, 'combined.log'),
        format: fileFormat,
        maxsize: 5242880,
        maxFiles: 5
    }));
}

/**
 * Sanitize sensitive data from log output
 * @param {string} message - Message to sanitize
 * @param {number} maxLength - Maximum length before truncation
 * @returns {string} Sanitized message
 */
function sanitize(message, maxLength = 100) {
    if (typeof message !== 'string') {
        message = JSON.stringify(message);
    }
    if (message.length > maxLength) {
        return message.substring(0, maxLength) + '...[truncated]';
    }
    return message;
}

/**
 * Log with request context
 * @param {string} level - Log level
 * @param {string} message - Log message
 * @param {Object} context - Additional context
 */
function logWithContext(level, message, context = {}) {
    const sanitizedContext = { ...context };

    // Sanitize potentially sensitive fields
    if (sanitizedContext.prompt) {
        sanitizedContext.prompt = sanitize(sanitizedContext.prompt, 50);
    }
    if (sanitizedContext.response) {
        sanitizedContext.response = sanitize(sanitizedContext.response, 50);
    }
    if (sanitizedContext.messages) {
        sanitizedContext.messageCount = sanitizedContext.messages.length;
        delete sanitizedContext.messages;
    }

    logger.log(level, message, sanitizedContext);
}

module.exports = {
    logger,
    info: (msg, ctx) => logWithContext('info', msg, ctx),
    warn: (msg, ctx) => logWithContext('warn', msg, ctx),
    error: (msg, ctx) => logWithContext('error', msg, ctx),
    debug: (msg, ctx) => logWithContext('debug', msg, ctx),
    sanitize
};
