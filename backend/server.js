/**
 * VI Backend - Server Entry Point
 * 
 * Application entry point that initializes all services and starts the server.
 * Binds to localhost only for security.
 * 
 * @module server
 */

require('dotenv').config();

const { createApp } = require('./app');
const { initDatabase, closeDatabase } = require('./storage/db');
const { initialize: initAI } = require('./services/aiInterface');
const logger = require('./utils/logger');

/**
 * Server configuration
 */
const PORT = parseInt(process.env.PORT || '3001', 10);
const HOST = process.env.HOST || '127.0.0.1'; // Localhost only

/**
 * Graceful shutdown handler
 * @param {Object} server - HTTP server instance
 */
function setupGracefulShutdown(server) {
    const shutdown = async (signal) => {
        logger.info(`${signal} received, starting graceful shutdown`);

        // Stop accepting new connections
        server.close(() => {
            logger.info('HTTP server closed');
        });

        // Close database
        closeDatabase();

        // Give ongoing requests time to complete
        setTimeout(() => {
            logger.info('Shutdown complete');
            process.exit(0);
        }, 1000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    process.on('uncaughtException', (error) => {
        logger.error('Uncaught exception', { error: error.message, stack: error.stack });
        shutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
        logger.error('Unhandled rejection', { reason: String(reason) });
    });
}

/**
 * Initialize services
 */
async function initializeServices() {
    logger.info('Initializing services...');

    // Initialize database
    initDatabase();
    logger.info('Database initialized');

    // Initialize AI interface
    initAI({
        provider: process.env.AI_PROVIDER || 'ollama'
    });
    logger.info('AI interface initialized');
}

/**
 * Start the server
 */
async function startServer() {
    try {
        // Initialize all services
        await initializeServices();

        // Create Express app
        const app = createApp();

        // Start HTTP server
        const server = app.listen(PORT, HOST, () => {
            logger.info('Server started', {
                host: HOST,
                port: PORT,
                env: process.env.NODE_ENV || 'development',
                pid: process.pid
            });

            console.log(`
╔══════════════════════════════════════════════════╗
║                                                  ║
║   VI Backend Server                              ║
║                                                  ║
║   Running on: http://${HOST}:${PORT}              ║
║   Health:     http://${HOST}:${PORT}/api/v1/health ║
║                                                  ║
║   Press Ctrl+C to stop                           ║
║                                                  ║
╚══════════════════════════════════════════════════╝
      `);
        });

        // Setup graceful shutdown
        setupGracefulShutdown(server);

        return server;
    } catch (error) {
        logger.error('Failed to start server', { error: error.message });
        process.exit(1);
    }
}

// Start server if this is the main module
if (require.main === module) {
    startServer();
}

module.exports = { startServer };
