/**
 * VI Backend - Prompt Packet Builder Module
 * 
 * Builds structured prompt packets for AI generation.
 * Compiles system, persona, mode rules, and user prompts.
 * 
 * @module services/promptPacketBuilder
 */

const { getDatabase, generateId, run, query } = require('../storage/db');
const { getRecentMessages } = require('../storage/messageStore');
const { getSystemPrompt } = require('./personaManager');
const logger = require('../utils/logger');
const { ValidationError } = require('../utils/errors');

/**
 * Maximum context messages to include
 */
const MAX_CONTEXT_MESSAGES = parseInt(process.env.MAX_CONTEXT_MESSAGES || '20', 10);

/**
 * Mode-specific rules
 */
const MODE_RULES = {
    default: '',

    code: `When generating code:
- Write clean, readable, well-documented code
- Include comments for complex logic
- Follow language best practices
- Consider error handling`,

    creative: `When generating creative content:
- Be imaginative and original
- Use vivid descriptions
- Develop engaging narratives
- Balance creativity with coherence`,

    analysis: `When analyzing:
- Be thorough and systematic
- Consider multiple perspectives
- Support conclusions with evidence
- Acknowledge limitations`,

    concise: `Response style:
- Be brief and direct
- Use bullet points where appropriate
- Avoid unnecessary elaboration
- Focus on key information`
};

/**
 * Build a prompt packet
 * @param {Object} params - Build parameters
 * @param {string} params.threadId - Thread ID
 * @param {string} params.userPrompt - User's message
 * @param {string} [params.personaId='default'] - Persona to use
 * @param {string} [params.mode='default'] - Generation mode
 * @param {Object} [params.context={}] - Additional context
 * @returns {Object} Prompt packet
 */
function buildPacket({ threadId, userPrompt, personaId = 'default', mode = 'default', context = {} }) {
    if (!userPrompt || typeof userPrompt !== 'string') {
        throw new ValidationError(
            'User prompt is required',
            [{ field: 'userPrompt', message: 'Must be a non-empty string' }]
        );
    }

    if (!threadId) {
        throw new ValidationError(
            'Thread ID is required',
            [{ field: 'threadId', message: 'Must be provided' }]
        );
    }

    // Get system prompt from persona
    const systemPrompt = getSystemPrompt(personaId, {
        date: new Date().toLocaleDateString(),
        ...context
    });

    // Get mode rules
    const modeRules = MODE_RULES[mode] || MODE_RULES.default;

    // Get conversation history (will be empty for new threads)
    let recentMessages = [];
    try {
        recentMessages = getRecentMessages(threadId, MAX_CONTEXT_MESSAGES);
    } catch (error) {
        // Thread might be new, no messages yet
        logger.debug('No recent messages found', { threadId });
    }

    // Build messages array for chat
    const messages = [];

    // Add system message
    if (systemPrompt) {
        let fullSystem = systemPrompt;
        if (modeRules) {
            fullSystem += `\n\n${modeRules}`;
        }
        messages.push({
            role: 'system',
            content: fullSystem
        });
    }

    // Add conversation history
    for (const msg of recentMessages) {
        messages.push({
            role: msg.role,
            content: msg.content
        });
    }

    // Add current user message
    messages.push({
        role: 'user',
        content: userPrompt
    });

    // Build compiled prompt for generate endpoint (flat text)
    const compiledPrompt = compileToText({
        systemPrompt,
        modeRules,
        history: recentMessages,
        userPrompt
    });

    const packet = {
        id: generateId(),
        threadId,
        systemPrompt,
        personaContext: personaId,
        modeRules,
        userPrompt,
        compiledPrompt,
        messages,
        createdAt: new Date().toISOString(),
        metadata: {
            mode,
            contextMessageCount: recentMessages.length,
            ...context
        }
    };

    logger.debug('Prompt packet built', {
        packetId: packet.id,
        threadId,
        messageCount: messages.length
    });

    return packet;
}

/**
 * Compile packet to flat text format
 * @param {Object} parts - Packet parts
 * @returns {string} Compiled text prompt
 */
function compileToText({ systemPrompt, modeRules, history, userPrompt }) {
    let compiled = '';

    if (systemPrompt) {
        compiled += `<system>\n${systemPrompt}\n</system>\n\n`;
    }

    if (modeRules) {
        compiled += `<rules>\n${modeRules}\n</rules>\n\n`;
    }

    if (history && history.length > 0) {
        compiled += '<conversation>\n';
        for (const msg of history) {
            compiled += `<${msg.role}>\n${msg.content}\n</${msg.role}>\n`;
        }
        compiled += '</conversation>\n\n';
    }

    compiled += `<user>\n${userPrompt}\n</user>`;

    return compiled;
}

/**
 * Store prompt packet in database
 * @param {Object} packet - Prompt packet
 * @param {string} [messageId] - Associated message ID
 * @returns {Object} Stored packet
 */
function storePacket(packet, messageId = null) {
    try {
        run(
            `INSERT INTO prompt_packets 
       (id, thread_id, message_id, system_prompt, persona_context, mode_rules, 
        user_prompt, compiled_prompt, created_at, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                packet.id,
                packet.threadId,
                messageId,
                packet.systemPrompt,
                packet.personaContext,
                packet.modeRules,
                packet.userPrompt,
                packet.compiledPrompt,
                packet.createdAt,
                JSON.stringify(packet.metadata)
            ]
        );

        logger.info('Prompt packet stored', { packetId: packet.id });

        return packet;
    } catch (error) {
        logger.error('Failed to store prompt packet', { error: error.message });
        // Non-fatal: don't throw, just log
        return packet;
    }
}

/**
 * Get packet by ID
 * @param {string} id - Packet ID
 * @returns {Object|null} Packet data
 */
function getPacket(id) {
    try {
        const rows = query(
            `SELECT id, thread_id as threadId, message_id as messageId,
              system_prompt as systemPrompt, persona_context as personaContext,
              mode_rules as modeRules, user_prompt as userPrompt,
              compiled_prompt as compiledPrompt, created_at as createdAt, metadata
       FROM prompt_packets WHERE id = ?`,
            [id]
        );

        if (rows.length === 0) return null;

        const row = rows[0];
        return {
            ...row,
            metadata: JSON.parse(row.metadata || '{}')
        };
    } catch (error) {
        logger.error('Failed to get prompt packet', { id, error: error.message });
        return null;
    }
}

/**
 * Get available modes
 * @returns {Array} Mode names
 */
function getModes() {
    return Object.keys(MODE_RULES);
}

module.exports = {
    buildPacket,
    storePacket,
    getPacket,
    compileToText,
    getModes,
    MODE_RULES,
    MAX_CONTEXT_MESSAGES
};
