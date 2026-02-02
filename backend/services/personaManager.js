/**
 * VI Backend - Persona Manager Module
 * 
 * Manages AI personas for conversation context.
 * Loads personas from JSON files and provides injection API.
 * 
 * @module services/personaManager
 */

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const { NotFoundError, ValidationError } = require('../utils/errors');

/**
 * Personas directory path
 */
const PERSONAS_DIR = process.env.PERSONAS_DIR || path.join(__dirname, '..', 'personas');

/**
 * Default persona definition
 */
const DEFAULT_PERSONA = {
    id: 'default',
    name: 'VI Assistant',
    description: 'A helpful, knowledgeable AI assistant.',
    systemPrompt: `You are VI, a helpful and knowledgeable AI assistant. You provide clear, accurate, and thoughtful responses.

Guidelines:
- Be helpful, harmless, and honest
- Provide clear and concise answers
- Acknowledge uncertainty when appropriate
- Format responses for readability
- Use markdown formatting when helpful`,
    traits: ['helpful', 'knowledgeable', 'clear'],
    temperature: 0.7,
    version: '1.0.0'
};

/**
 * Cached personas
 */
const personaCache = new Map();

/**
 * Ensure personas directory exists with default persona
 */
function ensurePersonasDir() {
    if (!fs.existsSync(PERSONAS_DIR)) {
        fs.mkdirSync(PERSONAS_DIR, { recursive: true });
        logger.info('Created personas directory', { path: PERSONAS_DIR });
    }

    const defaultPath = path.join(PERSONAS_DIR, 'default.json');
    if (!fs.existsSync(defaultPath)) {
        fs.writeFileSync(defaultPath, JSON.stringify(DEFAULT_PERSONA, null, 2));
        logger.info('Created default persona', { path: defaultPath });
    }
}

/**
 * Load persona from file
 * @param {string} personaId - Persona identifier
 * @returns {Object} Persona definition
 */
function loadPersona(personaId) {
    // Check cache first
    if (personaCache.has(personaId)) {
        return personaCache.get(personaId);
    }

    ensurePersonasDir();

    const personaPath = path.join(PERSONAS_DIR, `${personaId}.json`);

    if (!fs.existsSync(personaPath)) {
        // Return default if requested persona doesn't exist
        if (personaId !== 'default') {
            logger.warn('Persona not found, using default', { personaId });
            return loadPersona('default');
        }

        // Create and return default
        personaCache.set('default', DEFAULT_PERSONA);
        return DEFAULT_PERSONA;
    }

    try {
        const content = fs.readFileSync(personaPath, 'utf-8');
        const persona = JSON.parse(content);

        // Validate required fields
        if (!persona.id || !persona.systemPrompt) {
            throw new ValidationError(
                'Invalid persona: missing required fields',
                [{ field: 'persona', message: 'id and systemPrompt are required' }]
            );
        }

        personaCache.set(personaId, persona);
        logger.info('Persona loaded', { personaId });

        return persona;
    } catch (error) {
        if (error instanceof ValidationError) throw error;

        logger.error('Failed to load persona', { personaId, error: error.message });
        throw new NotFoundError('Persona', personaId);
    }
}

/**
 * Get persona by ID
 * @param {string} personaId - Persona identifier
 * @returns {Object} Persona definition
 */
function getPersona(personaId = 'default') {
    return loadPersona(personaId);
}

/**
 * List all available personas
 * @returns {Array} List of persona summaries
 */
function listPersonas() {
    ensurePersonasDir();

    const personas = [];

    try {
        const files = fs.readdirSync(PERSONAS_DIR);

        for (const file of files) {
            if (!file.endsWith('.json')) continue;

            const personaId = file.replace('.json', '');

            try {
                const persona = loadPersona(personaId);
                personas.push({
                    id: persona.id,
                    name: persona.name,
                    description: persona.description,
                    traits: persona.traits || []
                });
            } catch (error) {
                logger.warn('Failed to load persona for listing', { file, error: error.message });
            }
        }
    } catch (error) {
        logger.error('Failed to list personas', { error: error.message });
    }

    return personas;
}

/**
 * Save persona to file
 * @param {Object} persona - Persona definition
 * @returns {Object} Saved persona
 */
function savePersona(persona) {
    if (!persona.id || !persona.systemPrompt) {
        throw new ValidationError(
            'Invalid persona: missing required fields',
            [
                !persona.id && { field: 'id', message: 'Required' },
                !persona.systemPrompt && { field: 'systemPrompt', message: 'Required' }
            ].filter(Boolean)
        );
    }

    ensurePersonasDir();

    const personaPath = path.join(PERSONAS_DIR, `${persona.id}.json`);

    const fullPersona = {
        id: persona.id,
        name: persona.name || persona.id,
        description: persona.description || '',
        systemPrompt: persona.systemPrompt,
        traits: persona.traits || [],
        temperature: persona.temperature ?? 0.7,
        version: persona.version || '1.0.0',
        updatedAt: new Date().toISOString()
    };

    fs.writeFileSync(personaPath, JSON.stringify(fullPersona, null, 2));

    // Update cache
    personaCache.set(persona.id, fullPersona);

    logger.info('Persona saved', { personaId: persona.id });

    return fullPersona;
}

/**
 * Delete persona
 * @param {string} personaId - Persona identifier
 * @returns {boolean} Success status
 */
function deletePersona(personaId) {
    if (personaId === 'default') {
        throw new ValidationError(
            'Cannot delete default persona',
            [{ field: 'personaId', message: 'Default persona is protected' }]
        );
    }

    const personaPath = path.join(PERSONAS_DIR, `${personaId}.json`);

    if (!fs.existsSync(personaPath)) {
        throw new NotFoundError('Persona', personaId);
    }

    fs.unlinkSync(personaPath);
    personaCache.delete(personaId);

    logger.info('Persona deleted', { personaId });

    return true;
}

/**
 * Clear persona cache
 */
function clearCache() {
    personaCache.clear();
    logger.info('Persona cache cleared');
}

/**
 * Get persona system prompt with any injections
 * @param {string} personaId - Persona identifier
 * @param {Object} context - Injection context
 * @returns {string} Compiled system prompt
 */
function getSystemPrompt(personaId, context = {}) {
    const persona = getPersona(personaId);
    let prompt = persona.systemPrompt;

    // Apply context injections
    if (context.date) {
        prompt += `\n\nCurrent date: ${context.date}`;
    }

    if (context.userName) {
        prompt += `\n\nUser's name: ${context.userName}`;
    }

    if (context.additionalContext) {
        prompt += `\n\n${context.additionalContext}`;
    }

    return prompt;
}

module.exports = {
    getPersona,
    listPersonas,
    savePersona,
    deletePersona,
    clearCache,
    getSystemPrompt,
    loadPersona,
    PERSONAS_DIR,
    DEFAULT_PERSONA
};
