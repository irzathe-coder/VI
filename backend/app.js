/**
 * VI Backend - Express Application
 * 
 * Main Express application setup with middleware and routes.
 * 
 * @module app
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const {
    localhostOnly,
    requestTimeout,
    validateContentType,
    validatePayloadSize,
    securityHeaders,
    rateLimit,
    requestId
} = require('./security/requestGuards');
const logger = require('./utils/logger');
const { AppError } = require('./utils/errors');

// Routes
const healthRoutes = require('./routes/health');
const modelsRoutes = require('./routes/models');
const threadsRoutes = require('./routes/threads');
const chatRoutes = require('./routes/chat');

/**
 * Create Express application
 * @returns {Object} Express app
 */
function createApp() {
    const app = express();

    // Trust proxy for correct IP detection behind reverse proxy
    app.set('trust proxy', 1);

    // Disable x-powered-by header
    app.disable('x-powered-by');

    // ============================================
    // Security Middleware
    // ============================================

    // Helmet for security headers
    app.use(helmet({
        contentSecurityPolicy: false, // Disable CSP for API
        crossOriginEmbedderPolicy: false
    }));

    // Additional security headers
    app.use(securityHeaders);

    // Request ID for tracing
    app.use(requestId);

    // Localhost-only access
    app.use(localhostOnly);

    // Rate limiting (100 requests per minute)
    app.use(rateLimit({ windowMs: 60000, maxRequests: 100 }));

    // ============================================
    // Body Parsing & Validation
    // ============================================

    // Payload size limit (1MB)
    app.use(validatePayloadSize(1 * 1024 * 1024));

    // JSON body parser
    app.use(express.json({ limit: '1mb' }));

    // URL-encoded body parser
    app.use(express.urlencoded({ extended: true, limit: '1mb' }));

    // Content-Type validation for POST/PUT/PATCH
    app.use(validateContentType);

    // ============================================
    // CORS Configuration
    // ============================================

    app.use(cors({
        origin: (origin, callback) => {
            // Allow requests with no origin (like curl)
            if (!origin) return callback(null, true);

            // Only allow localhost origins
            const allowedOrigins = [
                'http://localhost:5173',
                'http://localhost:3000',
                'http://localhost:3001',
                'http://127.0.0.1:5173',
                'http://127.0.0.1:3000',
                'tauri://localhost'
            ];

            if (allowedOrigins.includes(origin)) {
                callback(null, true);
            } else {
                logger.warn('CORS blocked origin', { origin });
                callback(new Error('Not allowed by CORS'));
            }
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID']
    }));

    // ============================================
    // Request Timeout
    // ============================================

    app.use(requestTimeout(30000)); // 30 seconds default

    // ============================================
    // Request Logging
    // ============================================

    app.use((req, res, next) => {
        const start = Date.now();

        res.on('finish', () => {
            const duration = Date.now() - start;

            // Don't log health checks at info level
            if (req.path.includes('/health')) {
                logger.debug('Request', {
                    method: req.method,
                    path: req.path,
                    status: res.statusCode,
                    durationMs: duration
                });
            } else {
                logger.info('Request', {
                    requestId: req.id,
                    method: req.method,
                    path: req.path,
                    status: res.statusCode,
                    durationMs: duration
                });
            }
        });

        next();
    });

    // ============================================
    // API Routes
    // ============================================

    const API_PREFIX = '/api/v1';

    app.use(`${API_PREFIX}/health`, healthRoutes);
    app.use(`${API_PREFIX}/models`, modelsRoutes);
    app.use(`${API_PREFIX}/threads`, threadsRoutes);
    app.use(`${API_PREFIX}/chat`, chatRoutes);

    // ============================================
    // Root endpoint
    // ============================================

    app.get('/', (req, res) => {
        res.json({
            name: 'VI Backend',
            version: process.env.npm_package_version || '0.1.0',
            documentation: `${API_PREFIX}/health`
        });
    });

    // ============================================
    // 404 Handler
    // ============================================

    app.use((req, res) => {
        res.status(404).json({
            error: {
                code: 'NOT_FOUND',
                message: `Route not found: ${req.method} ${req.path}`,
                statusCode: 404
            }
        });
    });

    // ============================================
    // Error Handler
    // ============================================

    app.use((err, req, res, next) => {
        // Handle known operational errors
        if (err.isOperational) {
            logger.warn('Operational error', {
                code: err.code,
                message: err.message,
                requestId: req.id
            });

            return res.status(err.statusCode).json(err.toJSON());
        }

        // Handle validation errors from Zod
        if (err.name === 'ZodError') {
            return res.status(400).json({
                error: {
                    code: 'VALIDATION_ERROR',
                    message: 'Validation failed',
                    details: err.errors
                }
            });
        }

        // Handle CORS errors
        if (err.message === 'Not allowed by CORS') {
            return res.status(403).json({
                error: {
                    code: 'CORS_ERROR',
                    message: 'Origin not allowed',
                    statusCode: 403
                }
            });
        }

        // Handle JSON parse errors
        if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
            return res.status(400).json({
                error: {
                    code: 'PARSE_ERROR',
                    message: 'Invalid JSON in request body',
                    statusCode: 400
                }
            });
        }

        // Handle MODEL_NOT_FOUND from adapter
        if (err.code === 'MODEL_NOT_FOUND') {
            return res.status(404).json({
                error: {
                    code: 'MODEL_NOT_FOUND',
                    message: err.message,
                    statusCode: 404
                }
            });
        }

        // Handle unknown errors
        logger.error('Unhandled error', {
            error: err.message,
            stack: err.stack,
            requestId: req.id
        });

        res.status(500).json({
            error: {
                code: 'INTERNAL_ERROR',
                message: 'An unexpected error occurred',
                statusCode: 500
            }
        });
    });

    return app;
}

module.exports = { createApp };
