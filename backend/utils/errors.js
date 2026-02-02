/**
 * VI Backend - Error Classes Module
 * 
 * Custom error classes for structured error handling.
 * All errors include status codes and serialization support.
 * 
 * @module utils/errors
 */

/**
 * Base application error class
 */
class AppError extends Error {
    /**
     * @param {string} message - Error message
     * @param {number} statusCode - HTTP status code
     * @param {string} code - Machine-readable error code
     */
    constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
        super(message);
        this.name = this.constructor.name;
        this.statusCode = statusCode;
        this.code = code;
        this.isOperational = true;
        Error.captureStackTrace(this, this.constructor);
    }

    /**
     * Serialize error for API response
     * @returns {Object} Serialized error
     */
    toJSON() {
        return {
            error: {
                code: this.code,
                message: this.message,
                statusCode: this.statusCode
            }
        };
    }
}

/**
 * Validation error - 400
 */
class ValidationError extends AppError {
    /**
     * @param {string} message - Error message
     * @param {Array} details - Validation error details
     */
    constructor(message, details = []) {
        super(message, 400, 'VALIDATION_ERROR');
        this.details = details;
    }

    toJSON() {
        return {
            error: {
                code: this.code,
                message: this.message,
                statusCode: this.statusCode,
                details: this.details
            }
        };
    }
}

/**
 * Not found error - 404
 */
class NotFoundError extends AppError {
    /**
     * @param {string} resource - Resource type that was not found
     * @param {string} id - Resource identifier
     */
    constructor(resource, id) {
        super(`${resource} not found: ${id}`, 404, 'NOT_FOUND');
        this.resource = resource;
        this.resourceId = id;
    }
}

/**
 * AI Service error - 502/503
 */
class AIServiceError extends AppError {
    /**
     * @param {string} message - Error message
     * @param {string} provider - AI provider name
     * @param {boolean} isTimeout - Whether error was due to timeout
     */
    constructor(message, provider = 'ollama', isTimeout = false) {
        super(message, isTimeout ? 504 : 502, 'AI_SERVICE_ERROR');
        this.provider = provider;
        this.isTimeout = isTimeout;
    }
}

/**
 * Database error - 500
 */
class DatabaseError extends AppError {
    /**
     * @param {string} message - Error message
     * @param {string} operation - Database operation that failed
     */
    constructor(message, operation) {
        super(message, 500, 'DATABASE_ERROR');
        this.operation = operation;
    }
}

/**
 * Rate limit error - 429
 */
class RateLimitError extends AppError {
    /**
     * @param {number} retryAfter - Seconds until retry is allowed
     */
    constructor(retryAfter = 60) {
        super('Rate limit exceeded', 429, 'RATE_LIMIT_EXCEEDED');
        this.retryAfter = retryAfter;
    }
}

/**
 * Security error - 403
 */
class SecurityError extends AppError {
    /**
     * @param {string} message - Error message
     * @param {string} reason - Security violation reason
     */
    constructor(message, reason) {
        super(message, 403, 'SECURITY_ERROR');
        this.reason = reason;
    }
}

/**
 * Timeout error - 504
 */
class TimeoutError extends AppError {
    /**
     * @param {string} operation - Operation that timed out
     * @param {number} timeoutMs - Timeout value in milliseconds
     */
    constructor(operation, timeoutMs) {
        super(`Operation timed out: ${operation}`, 504, 'TIMEOUT');
        this.operation = operation;
        this.timeoutMs = timeoutMs;
    }
}

module.exports = {
    AppError,
    ValidationError,
    NotFoundError,
    AIServiceError,
    DatabaseError,
    RateLimitError,
    SecurityError,
    TimeoutError
};
