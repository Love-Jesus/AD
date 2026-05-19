"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.configManager = exports.ConfigManager = void 0;
/**
 * Config Manager for Widget Configuration
 *
 * This service manages the widget configurations in Firebase Firestore.
 */
const admin = __importStar(require("firebase-admin"));
const cacheManager_1 = require("./cacheManager");
const logger_1 = require("../../utils/logger");
// Create a logger for this module
const logger = (0, logger_1.createLogger)('ConfigManager');
/**
 * Config Manager for Widget Configuration
 *
 * This class manages the widget configurations in Firebase Firestore.
 * It provides methods to get, create, update, and delete configurations.
 */
class ConfigManager {
    constructor() {
        this.db = admin.firestore();
        logger.info('Config Manager initialized');
    }
    /**
     * Get a widget configuration from Firestore
     * @param widgetId The widget ID
     * @returns The widget configuration or null if not found
     */
    async getConfig(widgetId) {
        try {
            // Check if the configuration is in the cache
            const cachedConfig = cacheManager_1.cacheManager.get(widgetId);
            if (cachedConfig) {
                return cachedConfig;
            }
            // Get the configuration from Firestore
            const configRef = this.db.collection('widgets').doc(widgetId);
            const configDoc = await configRef.get();
            if (configDoc.exists) {
                const data = configDoc.data();
                if (data) {
                    logger.debug(`Config found for widgetId: ${widgetId}`);
                    // Convert Firestore timestamps to Date objects
                    const config = this.convertTimestamps(data);
                    // Cache the configuration
                    cacheManager_1.cacheManager.set(widgetId, config);
                    return config;
                }
            }
            logger.debug(`Config not found for widgetId: ${widgetId}`);
            return null;
        }
        catch (error) {
            logger.error(`Error getting config for widgetId: ${widgetId}`, error);
            throw error;
        }
    }
    /**
     * Create a new widget configuration in Firestore
     * @param teamId The team ID
     * @param config The widget configuration
     * @returns The widget ID
     */
    async createConfig(teamId, config) {
        try {
            // Create a new document reference with auto-generated ID
            const widgetRef = this.db.collection('widgets').doc();
            const widgetId = widgetRef.id;
            // Create the base configuration
            const baseConfig = {
                widgetId,
                teamId,
                name: config.base?.name || 'Default Widget',
                status: config.base?.status || 'active',
                createdAt: new Date(),
                updatedAt: new Date()
            };
            // Create the design configuration
            const designConfig = {
                colors: {
                    primary: (isValidHexColor(config.design?.colors?.primary ?? '') ? config.design?.colors?.primary : '#6e8efb'),
                    secondary: (isValidHexColor(config.design?.colors?.secondary ?? '') ? config.design?.colors?.secondary : '#4a6cf7'),
                    text: (isValidHexColor(config.design?.colors?.text ?? '') ? config.design?.colors?.text : '#333333'),
                    background: (isValidHexColor(config.design?.colors?.background ?? '') ? config.design?.colors?.background : '#ffffff')
                },
                position: config.design?.position || 'bottom-right',
                theme: config.design?.theme || 'light',
                borderRadius: isValidPixelValue(config.design?.borderRadius) ? config.design?.borderRadius : 16,
                fontFamily: isValidFontFamily(config.design?.fontFamily ?? '') ? config.design?.fontFamily : undefined,
                shadow: isValidCssShadow(config.design?.shadow) ? config.design?.shadow : undefined
            };
            // Create the features configuration
            const featuresConfig = {
                chat: {
                    enabled: config.features?.chat?.enabled ?? true,
                    greeting: config.features?.chat?.greeting || 'Hi there! 👋',
                    teamName: config.features?.chat?.teamName || 'Our Team',
                    agentName: config.features?.chat?.agentName || 'Support',
                    agentAvatar: config.features?.chat?.agentAvatar || 'https://randomuser.me/api/portraits/women/82.jpg', // Default to Junior's avatar
                    initialAgentName: config.features?.chat?.initialAgentName || 'Junior', // Default initial agent name
                    initialAgentQuestion: config.features?.chat?.initialAgentQuestion || 'how can I help you?', // Default initial agent question
                    initialButtons: config.features?.chat?.initialButtons || [
                        { text: 'Start chatting', action: 'start_chatting' },
                        { text: 'Schedule a demo', action: 'schedule_demo' }
                    ],
                },
                bookDemo: {
                    enabled: config.features?.bookDemo?.enabled ?? true,
                    calendlyUrl: config.features?.bookDemo?.calendlyUrl || 'https://calendly.com/your-company/30min',
                    title: config.features?.bookDemo?.title || 'Book a Demo',
                    description: config.features?.bookDemo?.description || 'Schedule a time with our team to see our product in action.'
                },
                callMe: {
                    enabled: config.features?.callMe?.enabled ?? true,
                    mode: config.features?.callMe?.mode || 'single',
                    responseType: config.features?.callMe?.responseType || 'asap',
                    responseTime: config.features?.callMe?.responseTime || 5,
                    qualificationEnabled: config.features?.callMe?.qualificationEnabled ?? true,
                    qualificationOptions: config.features?.callMe?.qualificationOptions || [
                        {
                            id: 'sales',
                            label: 'Sales Inquiry',
                            description: 'I want to learn more about your product',
                            icon: '💼'
                        },
                        {
                            id: 'support',
                            label: 'Technical Support',
                            description: 'I need help with a technical issue',
                            icon: '🔧'
                        },
                        {
                            id: 'billing',
                            label: 'Billing Question',
                            description: 'I have a question about my bill',
                            icon: '💰'
                        }
                    ],
                    team: {
                        members: config.features?.callMe?.team?.members || [
                            {
                                id: 'junior',
                                name: 'Junior',
                                role: 'Sales Representative',
                                avatar: 'https://randomuser.me/api/portraits/women/82.jpg'
                            },
                            {
                                id: 'lisa',
                                name: 'Lisa',
                                role: 'Customer Support',
                                avatar: 'https://randomuser.me/api/portraits/men/33.jpg'
                            },
                            {
                                id: 'andreas',
                                name: 'Andreas',
                                role: 'Technical Support',
                                avatar: 'https://randomuser.me/api/portraits/women/76.jpg'
                            }
                        ],
                        displayMode: config.features?.callMe?.team?.displayMode || 'grid'
                    },
                    messages: {
                        title: config.features?.callMe?.messages?.title || 'Request a Call',
                        description: config.features?.callMe?.messages?.description || 'Enter your phone number and we\'ll call you shortly.',
                        asapMessage: config.features?.callMe?.messages?.asapMessage || 'We\'ll call you as soon as possible.',
                        fixedTimeMessage: config.features?.callMe?.messages?.fixedTimeMessage || 'We\'ll call you within {time} minutes.',
                        qualificationPrompt: config.features?.callMe?.messages?.qualificationPrompt || 'How can we help you?'
                    }
                }
            };
            // Create the content configuration
            const contentConfig = {
                greeting: config.content?.greeting || 'Hello!',
                tagline: config.content?.tagline || 'How can we help?',
                labels: {
                    chat: config.content?.labels?.chat || 'Chat with us',
                    bookDemo: config.content?.labels?.bookDemo || 'Book a demo',
                    callMe: config.content?.labels?.callMe || 'Request a call'
                }
            };
            // Create the stats configuration
            const statsConfig = {
                views: 0,
                interactions: 0,
                leads: 0,
                lastUpdated: new Date()
            };
            // Create the chat configuration
            const chatConfig = {
                offlineMessage: config.chatConfig?.offlineMessage || "We're currently offline. Leave a message and we'll get back to you soon.",
                inputPlaceholder: config.chatConfig?.inputPlaceholder || "Type your message...",
                aiWelcomeMessage: config.chatConfig?.aiWelcomeMessage || "Hello! I'm an AI assistant. I can help answer your questions or connect you with our team.",
                aiModel: config.chatConfig?.aiModel || 'claude',
                teamName: config.chatConfig?.teamName || "Support Team",
                responseTime: config.chatConfig?.responseTime || "Usually responds in a few minutes",
                showAgentNames: config.chatConfig?.showAgentNames ?? true,
                showAgentAvatars: config.chatConfig?.showAgentAvatars ?? true,
                requiredVisitorFields: config.chatConfig?.requiredVisitorFields || ["email", "name"],
                fileAttachmentsEnabled: config.chatConfig?.fileAttachmentsEnabled ?? true,
                maxFileSize: config.chatConfig?.maxFileSize || 5,
                allowedFileTypes: config.chatConfig?.allowedFileTypes || ["image/*", "application/pdf", ".doc", ".docx", ".xls", ".xlsx"],
                handoff: {
                    buttonDelay: config.chatConfig?.handoff?.buttonDelay ?? 2,
                    promptMessage: config.chatConfig?.handoff?.promptMessage || "Still need help? I can connect you with a human.",
                    queueMessage: config.chatConfig?.handoff?.queueMessage ||
                        "Our team is helping other customers right now. Estimated wait: ~5 minutes. I can keep helping while we connect you. Want faster help? Leave your email + question and we'll follow up.",
                    ratingTriggerEnabled: config.chatConfig?.handoff?.ratingTriggerEnabled ?? true,
                    ratingThreshold: config.chatConfig?.handoff?.ratingThreshold ?? 3,
                    capture: {
                        enabled: config.chatConfig?.handoff?.capture?.enabled ?? true,
                        fields: {
                            name: config.chatConfig?.handoff?.capture?.fields?.name ?? false,
                            email: config.chatConfig?.handoff?.capture?.fields?.email ?? true,
                            phone: config.chatConfig?.handoff?.capture?.fields?.phone ?? false,
                            reason: config.chatConfig?.handoff?.capture?.fields?.reason ?? true,
                            description: config.chatConfig?.handoff?.capture?.fields?.description ?? true
                        },
                        emailRequired: config.chatConfig?.handoff?.capture?.emailRequired ?? true,
                        phoneRequired: config.chatConfig?.handoff?.capture?.phoneRequired ?? false,
                        reasonRequired: config.chatConfig?.handoff?.capture?.reasonRequired ?? true,
                        reasonOptions: config.chatConfig?.handoff?.capture?.reasonOptions || ["Sales", "Support", "Billing", "Other"],
                        privacyNote: config.chatConfig?.handoff?.capture?.privacyNote || "We'll use this to follow up about your request."
                    }
                }
            };
            // Define team members for the top-level config
            const teamMembersConfig = config.teamMembers || [
                { id: 'junior', name: 'Junior', role: 'Sales Representative', avatar: 'https://randomuser.me/api/portraits/women/82.jpg' },
                { id: 'lisa', name: 'Lisa', role: 'Customer Support', avatar: 'https://randomuser.me/api/portraits/men/33.jpg' },
                { id: 'andreas', name: 'Andreas', role: 'Technical Support', avatar: 'https://randomuser.me/api/portraits/women/76.jpg' }
            ];
            const routingConfig = config.routing || {
                firstResponder: "human",
                aiState: "off",
                agentId: null,
                talkToHumanEnabled: false,
                handoffPolicy: {
                    onRequest: false,
                    onLowConfidence: true,
                    onNoAnswer: true,
                    onSensitiveTopic: false
                },
                availability: {
                    timezone: "UTC",
                    schedule: [{ days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" }],
                    awayBehavior: "showContactForm"
                },
                offlineBehavior: {
                    mode: "contactForm",
                    contactFormFields: ["name", "email", "message"],
                    autoReplyMessage: "We'll get back to you shortly."
                },
                endUserDisclosure: {
                    showAIBadge: true,
                    aiIntroMessage: "You're chatting with an AI assistant.",
                    expectationsText: "Ask about pricing, support, or setup."
                },
                rollout: {
                    testModeAudience: { type: "teammates" },
                    liveAudience: { type: "all" },
                    allowedDomains: []
                },
                lastAIPreviewAt: null
            };
            // Create the complete configuration
            const completeConfig = {
                base: baseConfig,
                design: designConfig,
                features: featuresConfig,
                content: contentConfig,
                stats: statsConfig,
                chatConfig: chatConfig,
                routing: routingConfig,
                type: "MultiWidget",
                teamMembers: teamMembersConfig // Add teamMembers at the top level
            };
            // Save the configuration to Firestore
            await widgetRef.set(completeConfig);
            // Cache the configuration
            cacheManager_1.cacheManager.set(widgetId, completeConfig);
            logger.info(`Config created for widgetId: ${widgetId}`);
            return widgetId;
        }
        catch (error) {
            logger.error(`Error creating config for teamId: ${teamId}`, error);
            throw error;
        }
    }
    /**
     * Update a widget configuration in Firestore
     * @param widgetId The widget ID
     * @param config The widget configuration
     */
    async updateConfig(widgetId, config) {
        try {
            // Get the existing configuration
            const existingConfig = await this.getConfig(widgetId);
            if (!existingConfig) {
                logger.error(`Config not found for widgetId: ${widgetId}`);
                throw new Error(`Config not found for widgetId: ${widgetId}`);
            }
            // Ensure type is set to MultiWidget
            if (!config.type) {
                config.type = "MultiWidget";
            }
            // Validate and update design configuration
            const validatedDesignConfig = {};
            if (config.design) {
                if (config.design.colors) {
                    validatedDesignConfig.colors = {
                        primary: (isValidHexColor(config.design.colors.primary ?? '') ? config.design.colors.primary : existingConfig.design.colors.primary),
                        secondary: (isValidHexColor(config.design.colors.secondary ?? '') ? config.design.colors.secondary : existingConfig.design.colors.secondary),
                        text: (isValidHexColor(config.design.colors.text ?? '') ? config.design.colors.text : existingConfig.design.colors.text),
                        background: (isValidHexColor(config.design.colors.background ?? '') ? config.design.colors.background : existingConfig.design.colors.background)
                    };
                }
                if (config.design.position) {
                    validatedDesignConfig.position = config.design.position;
                }
                if (config.design.theme) {
                    validatedDesignConfig.theme = config.design.theme;
                }
                if (config.design.borderRadius !== undefined) {
                    validatedDesignConfig.borderRadius = isValidPixelValue(config.design.borderRadius) ? config.design.borderRadius : existingConfig.design.borderRadius;
                }
                if (config.design.fontFamily !== undefined) {
                    validatedDesignConfig.fontFamily = isValidFontFamily(config.design.fontFamily ?? '') ? config.design.fontFamily : existingConfig.design.fontFamily;
                }
                if (config.design.shadow !== undefined) {
                    validatedDesignConfig.shadow = isValidCssShadow(config.design.shadow) ? config.design.shadow : existingConfig.design.shadow;
                }
            }
            // Update the configuration
            const updatedConfig = {
                ...existingConfig,
                ...config, // Merge other top-level properties
                base: {
                    ...existingConfig.base,
                    ...config.base,
                    updatedAt: new Date()
                },
                design: {
                    ...existingConfig.design,
                    ...validatedDesignConfig
                },
                chatConfig: {
                    ...existingConfig.chatConfig,
                    ...config.chatConfig
                },
                teamMembers: config.teamMembers || existingConfig.teamMembers // Ensure teamMembers is updated at top level
            };
            // Save the updated configuration to Firestore
            const configRef = this.db.collection('widgets').doc(widgetId);
            await configRef.update(updatedConfig);
            // Update the cache
            cacheManager_1.cacheManager.set(widgetId, updatedConfig);
            logger.info(`Config updated for widgetId: ${widgetId}`);
        }
        catch (error) {
            logger.error(`Error updating config for widgetId: ${widgetId}`, error);
            throw error;
        }
    }
    /**
     * Delete a widget configuration from Firestore
     * @param widgetId The widget ID
     */
    async deleteConfig(widgetId) {
        try {
            // Delete the configuration from Firestore by setting it to an empty object
            // This is a workaround since the delete() method may not be available in some Firebase versions
            await this.db.collection('widgets').doc(widgetId).set({});
            // Clear the cache
            cacheManager_1.cacheManager.clear(widgetId);
            logger.info(`Config deleted for widgetId: ${widgetId}`);
        }
        catch (error) {
            logger.error(`Error deleting config for widgetId: ${widgetId}`, error);
            throw error;
        }
    }
    /**
     * Convert Firestore timestamps to Date objects
     * @param config The widget configuration
     * @returns The widget configuration with Date objects
     */
    convertTimestamps(config) {
        // Convert base timestamps
        if (config.base.createdAt && typeof config.base.createdAt !== 'string') {
            // @ts-expect-error: TypeScript may show an error for toDate, but it exists at runtime
            config.base.createdAt = config.base.createdAt.toDate();
        }
        if (config.base.updatedAt && typeof config.base.updatedAt !== 'string') {
            // @ts-expect-error: TypeScript may show an error for toDate, but it exists at runtime
            config.base.updatedAt = config.base.updatedAt.toDate();
        }
        // Convert stats timestamp
        if (config.stats?.lastUpdated && typeof config.stats.lastUpdated !== 'string') {
            // @ts-expect-error: TypeScript may show an error for toDate, but it exists at runtime
            config.stats.lastUpdated = config.stats.lastUpdated.toDate();
        }
        return config;
    }
}
exports.ConfigManager = ConfigManager;
/**
 * Validates if a string is a valid hex color (e.g., #RRGGBB or #RGB).
 * @param color The color string to validate.
 * @returns True if valid, false otherwise.
 */
function isValidHexColor(color) {
    if (!color || typeof color !== 'string')
        return false;
    // Allow hex colors (#RGB, #RRGGBB) and standard CSS color names (basic check)
    return /^#([A-Fa-f0-9]{3}){1,2}$/.test(color) ||
        /^(red|blue|green|black|white|gray|grey|purple|yellow|orange|brown|cyan|magenta|lime|navy|olive|teal|aqua|fuchsia|silver|maroon|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|gainsboro|ghostwhite|gold|goldenrod|greenyellow|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|limegreen|linen|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|oldlace|olivedrab|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|thistle|tomato|turquoise|violet|wheat|whitesmoke|yellowgreen)$/i.test(color);
}
/**
 * Validates if a string is a safe font family.
 * Allows common font names, generic families, and Google Fonts URLs.
 * @param font The font string to validate.
 * @returns True if valid, false otherwise.
 */
function isValidFontFamily(font) {
    if (!font || typeof font !== 'string')
        return false;
    // Allow alphanumeric, spaces, commas, hyphens, quotes, and common generic families
    // Also allow Google Fonts URLs (basic check for 'fonts.googleapis.com')
    return /^[a-zA-Z0-9\s,'"-]+$/.test(font) || font.includes('fonts.googleapis.com');
}
/**
 * Validates if a value represents a safe CSS shadow.
 * Allows 'none', 'sm', 'md', 'lg', 'xl', or an object with numeric x, y, blur, spread and valid color.
 * @param shadow The shadow value to validate.
 * @returns True if valid, false otherwise.
 */
function isValidCssShadow(shadow) {
    if (typeof shadow === 'string') {
        return ['none', 'sm', 'md', 'lg', 'xl'].includes(shadow);
    }
    if (typeof shadow === 'object' && shadow !== null) {
        return typeof shadow.x === 'number' &&
            typeof shadow.y === 'number' &&
            typeof shadow.blur === 'number' &&
            typeof shadow.spread === 'number' &&
            isValidHexColor(shadow.color);
    }
    return false;
}
/**
 * Validates if a value is a safe pixel value (number or string ending in 'px').
 * @param value The value to validate.
 * @returns True if valid, false otherwise.
 */
function isValidPixelValue(value) {
    if (typeof value === 'number' && value >= 0)
        return true;
    if (typeof value === 'string' && /^\d+px$/.test(value))
        return true;
    return false;
}
// Export a singleton instance
exports.configManager = new ConfigManager();
//# sourceMappingURL=configManager.js.map