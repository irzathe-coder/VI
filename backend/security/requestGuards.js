/**
 * VI Backend - Request Guards Module
 * 
 * Security middleware for request validation and protection.
 * Enforces localhost-only access, size limits, and timeouts.
 * 
 * @module security/requestGuards
 */

const { SecurityError, TimeoutError, ValidationError } = require('../utils/errors');
const logger = require('../utils/logger');

/**
 * List of allowed origins for localhost access
 */
const ALLOWED_HOSTS = ['localhost', '127.0.0.1', '::1', '::ffff:127.0.0.1'];

/**
 * Maximum payload size in bytes (1MB)
 */
const MAX_PAYLOAD_SIZE = 1 * 1024 * 1024;

/**
 * Default request timeout in milliseconds (30 seconds)
 */
const DEFAULT_TIMEOUT_MS = 30000;

/**
 * Middleware to enforce localhost-only access
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @param {Function} next - Next middleware
 */
function localhostOnly(req, res, next) {
    const clientIp = req.ip || req.connection.remoteAddress || '';
    const normalizedIp = clientIp.replace('::ffff:', '');

    const isLocalhost = ALLOWED_HOSTS.some(host =>
        clientIp.includes(host) || normalizedIp === host
    );

    if (!isLocalhost) {
        logger.warn('Blocked non-localhost request', {
            ip: clientIp,
            path: req.path
        });
        return next(new SecurityError(
            'Access denied: localhost only',
            'NON_LOCALHOST_ACCESS'
        ));
    }

    next();
}

/**
 * Middleware to enforce request timeout
 * @param {number} timeoutMs - Timeout in milliseconds
 * @returns {Function} Express middleware
 */
function requestTimeout(timeoutMs = DEFAULT_TIMEOUT_MS) {
    return (req, res, next) => {
        req.setTimeout(timeoutMs, () => {
            logger.warn('Request timeout', {
                path: req.path,
                method: req.method,
                timeoutMs
            });

            if (!res.headersSent) {
                const error = new TimeoutError('request', timeoutMs);
                res.status(error.statusCode).json(error.toJSON());
            }
        });

        // Store timeout value for downstream use
        req.timeoutMs = timeoutMs;
        next();
    };
}

/**
 * Middleware to validate content type
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @param {Function} next - Next middleware
 */
function validateContentType(req, res, next) {
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
        const contentType = req.get('Content-Type') || '';

        if (!contentType.includes('application/json')) {
            return next(new ValidationError(
                'Content-Type must be application/json',
                [{ field: 'Content-Type', message: 'Invalid content type' }]
            ));
        }
    }
    next();
}

/**
 * Middleware to validate payload size
 * @param {number} maxSize - Maximum size in bytes
 * @returns {Function} Express middleware
 */
function validatePayloadSize(maxSize = MAX_PAYLOAD_SIZE) {
    return (req, res, next) => {
        const contentLength = parseInt(req.get('Content-Length') || '0', 10);

        if (contentLength > maxSize) {
            logger.warn('Payload too large', {
                size: contentLength,
                maxSize,
                path: req.path
            });

            return next(new ValidationError(
                `Payload too large. Maximum size: ${maxSize} bytes`,
                [{ field: 'body', message: 'Exceeds size limit' }]
            ));
        }
        next();
    };
}

/**
 * Middleware to add security headers
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @param {Function} next - Next middleware
 */
function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.removeHeader('X-Powered-By');
    next();
}

/**
 * Rate limiting state (in-memory for simplicity)
 */
const rateLimitState = new Map();

/**
 * Simple rate limiter middleware
 * @param {Object} options - Rate limit options
 * @param {number} options.windowMs - Time window in milliseconds
 * @param {number} options.maxRequests - Maximum requests per window
 * @returns {Function} Express middleware
 */
function rateLimit({ windowMs = 60000, maxRequests = 100 } = {}) {
    return (req, res, next) => {
        const key = req.ip || 'unknown';
        const now = Date.now();

        let entry = rateLimitState.get(key);

        if (!entry || now - entry.windowStart > windowMs) {
            entry = { windowStart: now, count: 0 };
        }

        entry.count++;
        rateLimitState.set(key, entry);

        // Cleanup old entries periodically
        if (rateLimitState.size > 1000) {
            for (const [k, v] of rateLimitState.entries()) {
                if (now - v.windowStart > windowMs) {
                    rateLimitState.delete(k);
                }
            }
        }

        if (entry.count > maxRequests) {
            res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
            return res.status(429).json({
                error: {
                    code: 'RATE_LIMIT_EXCEEDED',
                    message: 'Too many requests',
                    retryAfter: Math.ceil(windowMs / 1000)
                }
            });
        }

        next();
    };
}

/**
 * Request ID middleware for tracing
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 * @param {Function} next - Next middleware
 */
function requestId(req, res, next) {
    req.id = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    res.setHeader('X-Request-ID', req.id);
    next();
}

module.exports = {
    localhostOnly,
    requestTimeout,
    validateContentType,
    validatePayloadSize,
    securityHeaders,
    rateLimit,
    requestId,
    ALLOWED_HOSTS,
    MAX_PAYLOAD_SIZE,
    DEFAULT_TIMEOUT_MS
};
