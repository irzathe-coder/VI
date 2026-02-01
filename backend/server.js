/**
 * VI Backend - Main Server
 * 
 * Express server for VI local-first AI desktop application.
 * Runs as a sidecar process alongside Tauri.
 * 
 * @module server
 */

const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
    console.log(`VI Backend running on http://localhost:${PORT}`);
});

module.exports = app;
