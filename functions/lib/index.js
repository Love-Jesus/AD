"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runConversationRules = exports.emitReminderDueEvents = exports.fanoutConversationEvent = exports.syncConversationOnSessionUpdate = exports.syncConversationOnMessageCreate = exports.syncSessionSummaryOnSessionUpdate = exports.syncSessionSummaryOnMessageCreate = exports.endChatSession = exports.reopenChatSession = exports.handleAgentAssignment = exports.assignChatSession = exports.notifyMentionsOnMessageCreate = exports.notifyAssignedAgentOnAssignedUserChange = exports.notifyAgentsOnRequest = exports.hubspotGetContactActivities = exports.hubspotGetPipelines = exports.hubspotCreateTask = exports.hubspotCreateDeal = exports.hubspotUpsertContact = exports.hubspotGetContactDeals = exports.hubspotLookupCompanyByDomain = exports.hubspotLookupCompany = exports.hubspotLookupContact = exports.hubspotCheckConnection = exports.refreshHubSpotToken = exports.createHubSpotAuthURL = exports.getHubSpotAuthUrl = exports.sendSlackMessage = exports.getSlackChannels = exports.createSlackAuthURL = exports.getSlackAuthUrl = exports.deleteMicrosoftMessage = exports.markMicrosoftMessageRead = exports.sendMicrosoftMailboxMessage = exports.getMicrosoftConversationMessages = exports.getMicrosoftConversations = exports.testMicrosoftMailbox = exports.createMicrosoftAuthURL = exports.getMicrosoftAuthUrl = exports.createGoogleAuthURL = exports.getGoogleAuthUrl = exports.trackWidgetInteractionHttp = exports.widget = exports.getWidgetConfigHttp = exports.onWidgetSessionCreated = exports.realtimeWebrtcProxyHttp = exports.getRealtimeControlAuthHttp = exports.getRealtimeClientSecretHttp = exports.healthCheck = exports.onNewMessage = void 0;
exports.setDefaultPaymentMethod = exports.removePaymentMethod = exports.addPaymentMethod = exports.getPaymentMethods = exports.updateSubscription = exports.cancelSubscription = exports.createPaymentIntent = exports.createTrialSubscription = exports.createSubscription = exports.getStripePublishableKey = exports.cleanupRetentionData = exports.exportConversation = exports.deleteUserData = exports.updatePrivacySettings = exports.onKnowledgeBaseUploadCreated = exports.runKnowledgeHealthCheck = exports.cleanupCopilotCache = exports.parseCopilotCommand = exports.generateCopilotResponse = exports.sendInstallEmail = exports.getInvitationByTokenHttp = exports.checkExpiredInvitations = exports.sendInvitationEmail = exports.helpCenterCategoryUpdateHttp = exports.helpCenterCategoryCreateHttp = exports.helpCenterArticleUpdateHttp = exports.helpCenterArticleCreateHttp = exports.helpCenterCategoryArticlesHttp = exports.helpCenterCategoriesHttp = exports.helpCenterArticleHttp = exports.helpCenterSearchHttp = exports.helpCenterTopHttp = exports.help = exports.helpCenterDomainVerify = exports.helpCenterDomainCreate = exports.mirrorTeamMemberDeleted = exports.mirrorTeamMemberUpdated = exports.mirrorTeamMemberCreated = exports.getLeadCaptureConfig = exports.submitLeadHttp = exports.validateCsrfToken = exports.csrfToken = exports.updateMetricsOnLeadChange = exports.updateMetricsOnConversationChange = exports.refreshDashboardMetrics = exports.getDashboardMetrics = exports.auditWidgetAiStateUpdate = exports.auditRuleWrite = exports.resolveIdentitySessionHttp = exports.rulesSimulate = void 0;
exports.stripeWebhookHttp = exports.createSetupIntent = exports.downloadInvoice = exports.getInvoices = void 0;
const v2_1 = require("firebase-functions/v2");
// --------------------
// Global Firebase Functions v2 Options
// --------------------
(0, v2_1.setGlobalOptions)({
    region: 'us-central1',
    maxInstances: 1,
    timeoutSeconds: 300,
    memory: '256MiB',
    cpu: 0.25,
    secrets: [
        'WEB_API_KEY',
        'AUTH_DOMAIN',
        'DATABASE_URL',
        'PROJECT_ID',
        'STORAGE_BUCKET',
        'MESSAGING_SENDER_ID',
        'WEB_APP_ID',
        'GOOGLE_CLIENT_ID', // Add these for Google OAuth
        'GOOGLE_CLIENT_SECRET', // Add these for Google OAuth
        'API_SECRET',
        'AGENT_BASE_URL',
        'OPENAI_API_KEY',
        'PINECONE_API_KEY',
        'PINECONE_INDEX_NAME',
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'STRIPE_PUBLISHABLE_KEY',
        'STRIPE_PRICE_TEAM_SUPPORT',
        'STRIPE_PRICE_ASSIST_AUTOMATE',
        'MICROSOFT_CLIENT_ID',
        'MICROSOFT_CLIENT_SECRET'
    ]
});
// --------------------
// Export functions from adealo-assistant.ts
// --------------------
var adealo_assistant_1 = require("./adealo-assistant");
Object.defineProperty(exports, "onNewMessage", { enumerable: true, get: function () { return adealo_assistant_1.onNewMessage; } });
Object.defineProperty(exports, "healthCheck", { enumerable: true, get: function () { return adealo_assistant_1.healthCheck; } });
Object.defineProperty(exports, "getRealtimeClientSecretHttp", { enumerable: true, get: function () { return adealo_assistant_1.getRealtimeClientSecretHttp; } });
Object.defineProperty(exports, "getRealtimeControlAuthHttp", { enumerable: true, get: function () { return adealo_assistant_1.getRealtimeControlAuthHttp; } });
Object.defineProperty(exports, "realtimeWebrtcProxyHttp", { enumerable: true, get: function () { return adealo_assistant_1.realtimeWebrtcProxyHttp; } });
Object.defineProperty(exports, "onWidgetSessionCreated", { enumerable: true, get: function () { return adealo_assistant_1.onWidgetSessionCreated; } });
// --------------------
// Export widget configuration functions
// --------------------
var widget_config_1 = require("./widget-config");
Object.defineProperty(exports, "getWidgetConfigHttp", { enumerable: true, get: function () { return widget_config_1.getWidgetConfigHttp; } });
Object.defineProperty(exports, "widget", { enumerable: true, get: function () { return widget_config_1.widget; } });
// --------------------
// Export widget interaction tracking function
// --------------------
var widget_interaction_1 = require("./widget-interaction");
Object.defineProperty(exports, "trackWidgetInteractionHttp", { enumerable: true, get: function () { return widget_interaction_1.trackWidgetInteractionHttp; } });
// --------------------
// Google OAuth function
// --------------------
var createGoogleAuthURL_1 = require("./createGoogleAuthURL");
Object.defineProperty(exports, "getGoogleAuthUrl", { enumerable: true, get: function () { return createGoogleAuthURL_1.getGoogleAuthUrl; } });
Object.defineProperty(exports, "createGoogleAuthURL", { enumerable: true, get: function () { return createGoogleAuthURL_1.createGoogleAuthURL; } });
// --------------------
// Microsoft OAuth + Graph functions
// --------------------
var microsoftGraph_1 = require("./microsoftGraph");
Object.defineProperty(exports, "getMicrosoftAuthUrl", { enumerable: true, get: function () { return microsoftGraph_1.getMicrosoftAuthUrl; } });
Object.defineProperty(exports, "createMicrosoftAuthURL", { enumerable: true, get: function () { return microsoftGraph_1.createMicrosoftAuthURL; } });
Object.defineProperty(exports, "testMicrosoftMailbox", { enumerable: true, get: function () { return microsoftGraph_1.testMicrosoftMailbox; } });
Object.defineProperty(exports, "getMicrosoftConversations", { enumerable: true, get: function () { return microsoftGraph_1.getMicrosoftConversations; } });
Object.defineProperty(exports, "getMicrosoftConversationMessages", { enumerable: true, get: function () { return microsoftGraph_1.getMicrosoftConversationMessages; } });
Object.defineProperty(exports, "sendMicrosoftMailboxMessage", { enumerable: true, get: function () { return microsoftGraph_1.sendMicrosoftMailboxMessage; } });
Object.defineProperty(exports, "markMicrosoftMessageRead", { enumerable: true, get: function () { return microsoftGraph_1.markMicrosoftMessageRead; } });
Object.defineProperty(exports, "deleteMicrosoftMessage", { enumerable: true, get: function () { return microsoftGraph_1.deleteMicrosoftMessage; } });
// --------------------
// Slack OAuth function
// --------------------
var createSlackAuthURL_1 = require("./createSlackAuthURL");
Object.defineProperty(exports, "getSlackAuthUrl", { enumerable: true, get: function () { return createSlackAuthURL_1.getSlackAuthUrl; } });
Object.defineProperty(exports, "createSlackAuthURL", { enumerable: true, get: function () { return createSlackAuthURL_1.createSlackAuthURL; } });
// --------------------
// Slack Channels function
// --------------------
var getSlackChannels_1 = require("./getSlackChannels");
Object.defineProperty(exports, "getSlackChannels", { enumerable: true, get: function () { return getSlackChannels_1.getSlackChannels; } });
// --------------------
// Slack Channels function
// --------------------
var sendSlackMessage_1 = require("./sendSlackMessage");
Object.defineProperty(exports, "sendSlackMessage", { enumerable: true, get: function () { return sendSlackMessage_1.sendSlackMessage; } });
// --------------------
// Hubspot Auth function
// --------------------
var createHubSpotAuthURL_1 = require("./createHubSpotAuthURL");
Object.defineProperty(exports, "getHubSpotAuthUrl", { enumerable: true, get: function () { return createHubSpotAuthURL_1.getHubSpotAuthUrl; } });
Object.defineProperty(exports, "createHubSpotAuthURL", { enumerable: true, get: function () { return createHubSpotAuthURL_1.createHubSpotAuthURL; } });
// --------------------
// Hubspot Refresh token function
// --------------------
var refreshHubSpotToken_1 = require("./refreshHubSpotToken");
Object.defineProperty(exports, "refreshHubSpotToken", { enumerable: true, get: function () { return refreshHubSpotToken_1.refreshHubSpotToken; } });
// --------------------
// HubSpot CRM proxy functions
// --------------------
var hubspotProxy_1 = require("./hubspotProxy");
Object.defineProperty(exports, "hubspotCheckConnection", { enumerable: true, get: function () { return hubspotProxy_1.hubspotCheckConnection; } });
Object.defineProperty(exports, "hubspotLookupContact", { enumerable: true, get: function () { return hubspotProxy_1.hubspotLookupContact; } });
Object.defineProperty(exports, "hubspotLookupCompany", { enumerable: true, get: function () { return hubspotProxy_1.hubspotLookupCompany; } });
Object.defineProperty(exports, "hubspotLookupCompanyByDomain", { enumerable: true, get: function () { return hubspotProxy_1.hubspotLookupCompanyByDomain; } });
Object.defineProperty(exports, "hubspotGetContactDeals", { enumerable: true, get: function () { return hubspotProxy_1.hubspotGetContactDeals; } });
Object.defineProperty(exports, "hubspotUpsertContact", { enumerable: true, get: function () { return hubspotProxy_1.hubspotUpsertContact; } });
Object.defineProperty(exports, "hubspotCreateDeal", { enumerable: true, get: function () { return hubspotProxy_1.hubspotCreateDeal; } });
Object.defineProperty(exports, "hubspotCreateTask", { enumerable: true, get: function () { return hubspotProxy_1.hubspotCreateTask; } });
Object.defineProperty(exports, "hubspotGetPipelines", { enumerable: true, get: function () { return hubspotProxy_1.hubspotGetPipelines; } });
Object.defineProperty(exports, "hubspotGetContactActivities", { enumerable: true, get: function () { return hubspotProxy_1.hubspotGetContactActivities; } });
// --------------------
// Agent notification functions
// --------------------
var agent_notification_1 = require("./agent-notification");
Object.defineProperty(exports, "notifyAgentsOnRequest", { enumerable: true, get: function () { return agent_notification_1.notifyAgentsOnRequest; } });
Object.defineProperty(exports, "notifyAssignedAgentOnAssignedUserChange", { enumerable: true, get: function () { return agent_notification_1.notifyAssignedAgentOnAssignedUserChange; } });
Object.defineProperty(exports, "notifyMentionsOnMessageCreate", { enumerable: true, get: function () { return agent_notification_1.notifyMentionsOnMessageCreate; } });
Object.defineProperty(exports, "assignChatSession", { enumerable: true, get: function () { return agent_notification_1.assignChatSession; } });
Object.defineProperty(exports, "handleAgentAssignment", { enumerable: true, get: function () { return agent_notification_1.handleAgentAssignment; } });
Object.defineProperty(exports, "reopenChatSession", { enumerable: true, get: function () { return agent_notification_1.reopenChatSession; } });
Object.defineProperty(exports, "endChatSession", { enumerable: true, get: function () { return agent_notification_1.endChatSession; } });
// --------------------
// Session summary sync
// --------------------
var session_summaries_1 = require("./session-summaries");
Object.defineProperty(exports, "syncSessionSummaryOnMessageCreate", { enumerable: true, get: function () { return session_summaries_1.syncSessionSummaryOnMessageCreate; } });
Object.defineProperty(exports, "syncSessionSummaryOnSessionUpdate", { enumerable: true, get: function () { return session_summaries_1.syncSessionSummaryOnSessionUpdate; } });
// --------------------
// Conversation aggregate + events
// --------------------
var conversation_aggregate_1 = require("./conversation-aggregate");
Object.defineProperty(exports, "syncConversationOnMessageCreate", { enumerable: true, get: function () { return conversation_aggregate_1.syncConversationOnMessageCreate; } });
Object.defineProperty(exports, "syncConversationOnSessionUpdate", { enumerable: true, get: function () { return conversation_aggregate_1.syncConversationOnSessionUpdate; } });
var conversation_events_1 = require("./conversation-events");
Object.defineProperty(exports, "fanoutConversationEvent", { enumerable: true, get: function () { return conversation_events_1.fanoutConversationEvent; } });
var conversation_reminders_1 = require("./conversation-reminders");
Object.defineProperty(exports, "emitReminderDueEvents", { enumerable: true, get: function () { return conversation_reminders_1.emitReminderDueEvents; } });
var rules_engine_1 = require("./rules-engine");
Object.defineProperty(exports, "runConversationRules", { enumerable: true, get: function () { return rules_engine_1.runConversationRules; } });
Object.defineProperty(exports, "rulesSimulate", { enumerable: true, get: function () { return rules_engine_1.rulesSimulate; } });
var identity_resolve_1 = require("./identity-resolve");
Object.defineProperty(exports, "resolveIdentitySessionHttp", { enumerable: true, get: function () { return identity_resolve_1.resolveIdentitySessionHttp; } });
var audit_triggers_1 = require("./audit-triggers");
Object.defineProperty(exports, "auditRuleWrite", { enumerable: true, get: function () { return audit_triggers_1.auditRuleWrite; } });
Object.defineProperty(exports, "auditWidgetAiStateUpdate", { enumerable: true, get: function () { return audit_triggers_1.auditWidgetAiStateUpdate; } });
var dashboard_analytics_1 = require("./dashboard-analytics");
Object.defineProperty(exports, "getDashboardMetrics", { enumerable: true, get: function () { return dashboard_analytics_1.getDashboardMetrics; } });
Object.defineProperty(exports, "refreshDashboardMetrics", { enumerable: true, get: function () { return dashboard_analytics_1.refreshDashboardMetrics; } });
Object.defineProperty(exports, "updateMetricsOnConversationChange", { enumerable: true, get: function () { return dashboard_analytics_1.updateMetricsOnConversationChange; } });
Object.defineProperty(exports, "updateMetricsOnLeadChange", { enumerable: true, get: function () { return dashboard_analytics_1.updateMetricsOnLeadChange; } });
var csrf_token_1 = require("./csrf-token");
Object.defineProperty(exports, "csrfToken", { enumerable: true, get: function () { return csrf_token_1.csrfToken; } });
Object.defineProperty(exports, "validateCsrfToken", { enumerable: true, get: function () { return csrf_token_1.validateCsrfToken; } });
var lead_capture_1 = require("./lead-capture");
Object.defineProperty(exports, "submitLeadHttp", { enumerable: true, get: function () { return lead_capture_1.submitLeadHttp; } });
Object.defineProperty(exports, "getLeadCaptureConfig", { enumerable: true, get: function () { return lead_capture_1.getLeadCaptureConfig; } });
// --------------------
// Team member auth mirror (Firestore -> RTDB)
// --------------------
var team_auth_mirror_1 = require("./team-auth-mirror");
Object.defineProperty(exports, "mirrorTeamMemberCreated", { enumerable: true, get: function () { return team_auth_mirror_1.mirrorTeamMemberCreated; } });
Object.defineProperty(exports, "mirrorTeamMemberUpdated", { enumerable: true, get: function () { return team_auth_mirror_1.mirrorTeamMemberUpdated; } });
Object.defineProperty(exports, "mirrorTeamMemberDeleted", { enumerable: true, get: function () { return team_auth_mirror_1.mirrorTeamMemberDeleted; } });
// --------------------
// Help Center
// --------------------
var help_center_1 = require("./help-center");
Object.defineProperty(exports, "helpCenterDomainCreate", { enumerable: true, get: function () { return help_center_1.helpCenterDomainCreate; } });
Object.defineProperty(exports, "helpCenterDomainVerify", { enumerable: true, get: function () { return help_center_1.helpCenterDomainVerify; } });
Object.defineProperty(exports, "help", { enumerable: true, get: function () { return help_center_1.help; } });
Object.defineProperty(exports, "helpCenterTopHttp", { enumerable: true, get: function () { return help_center_1.helpCenterTopHttp; } });
Object.defineProperty(exports, "helpCenterSearchHttp", { enumerable: true, get: function () { return help_center_1.helpCenterSearchHttp; } });
Object.defineProperty(exports, "helpCenterArticleHttp", { enumerable: true, get: function () { return help_center_1.helpCenterArticleHttp; } });
Object.defineProperty(exports, "helpCenterCategoriesHttp", { enumerable: true, get: function () { return help_center_1.helpCenterCategoriesHttp; } });
Object.defineProperty(exports, "helpCenterCategoryArticlesHttp", { enumerable: true, get: function () { return help_center_1.helpCenterCategoryArticlesHttp; } });
Object.defineProperty(exports, "helpCenterArticleCreateHttp", { enumerable: true, get: function () { return help_center_1.helpCenterArticleCreateHttp; } });
Object.defineProperty(exports, "helpCenterArticleUpdateHttp", { enumerable: true, get: function () { return help_center_1.helpCenterArticleUpdateHttp; } });
Object.defineProperty(exports, "helpCenterCategoryCreateHttp", { enumerable: true, get: function () { return help_center_1.helpCenterCategoryCreateHttp; } });
Object.defineProperty(exports, "helpCenterCategoryUpdateHttp", { enumerable: true, get: function () { return help_center_1.helpCenterCategoryUpdateHttp; } });
// --------------------
// Invitation functions
// --------------------
var invitations_1 = require("./invitations");
Object.defineProperty(exports, "sendInvitationEmail", { enumerable: true, get: function () { return invitations_1.sendInvitationEmail; } });
Object.defineProperty(exports, "checkExpiredInvitations", { enumerable: true, get: function () { return invitations_1.checkExpiredInvitations; } });
Object.defineProperty(exports, "getInvitationByTokenHttp", { enumerable: true, get: function () { return invitations_1.getInvitationByTokenHttp; } });
var install_email_1 = require("./widgets/install-email");
Object.defineProperty(exports, "sendInstallEmail", { enumerable: true, get: function () { return install_email_1.sendInstallEmail; } });
// --------------------
// Copilot AI functions
// --------------------
var copilotAssistant_1 = require("./copilotAssistant");
Object.defineProperty(exports, "generateCopilotResponse", { enumerable: true, get: function () { return copilotAssistant_1.generateCopilotResponse; } });
Object.defineProperty(exports, "parseCopilotCommand", { enumerable: true, get: function () { return copilotAssistant_1.parseCopilotCommand; } });
Object.defineProperty(exports, "cleanupCopilotCache", { enumerable: true, get: function () { return copilotAssistant_1.cleanupCopilotCache; } });
// --------------------
// Knowledge base functions
// --------------------
var knowledge_base_1 = require("./knowledge-base");
Object.defineProperty(exports, "runKnowledgeHealthCheck", { enumerable: true, get: function () { return knowledge_base_1.runKnowledgeHealthCheck; } });
var knowledge_ingest_1 = require("./knowledge-ingest");
Object.defineProperty(exports, "onKnowledgeBaseUploadCreated", { enumerable: true, get: function () { return knowledge_ingest_1.onKnowledgeBaseUploadCreated; } });
// --------------------
// Privacy + Compliance
// --------------------
var privacy_1 = require("./privacy");
Object.defineProperty(exports, "updatePrivacySettings", { enumerable: true, get: function () { return privacy_1.updatePrivacySettings; } });
Object.defineProperty(exports, "deleteUserData", { enumerable: true, get: function () { return privacy_1.deleteUserData; } });
Object.defineProperty(exports, "exportConversation", { enumerable: true, get: function () { return privacy_1.exportConversation; } });
Object.defineProperty(exports, "cleanupRetentionData", { enumerable: true, get: function () { return privacy_1.cleanupRetentionData; } });
// --------------------
// Stripe functions
// --------------------
var functions_1 = require("./services/stripe/functions");
Object.defineProperty(exports, "getStripePublishableKey", { enumerable: true, get: function () { return functions_1.getStripePublishableKey; } });
Object.defineProperty(exports, "createSubscription", { enumerable: true, get: function () { return functions_1.createSubscription; } });
Object.defineProperty(exports, "createTrialSubscription", { enumerable: true, get: function () { return functions_1.createTrialSubscription; } });
Object.defineProperty(exports, "createPaymentIntent", { enumerable: true, get: function () { return functions_1.createPaymentIntent; } });
Object.defineProperty(exports, "cancelSubscription", { enumerable: true, get: function () { return functions_1.cancelSubscription; } });
Object.defineProperty(exports, "updateSubscription", { enumerable: true, get: function () { return functions_1.updateSubscription; } });
Object.defineProperty(exports, "getPaymentMethods", { enumerable: true, get: function () { return functions_1.getPaymentMethods; } });
var additional_functions_1 = require("./services/stripe/additional-functions");
Object.defineProperty(exports, "addPaymentMethod", { enumerable: true, get: function () { return additional_functions_1.addPaymentMethod; } });
Object.defineProperty(exports, "removePaymentMethod", { enumerable: true, get: function () { return additional_functions_1.removePaymentMethod; } });
Object.defineProperty(exports, "setDefaultPaymentMethod", { enumerable: true, get: function () { return additional_functions_1.setDefaultPaymentMethod; } });
Object.defineProperty(exports, "getInvoices", { enumerable: true, get: function () { return additional_functions_1.getInvoices; } });
Object.defineProperty(exports, "downloadInvoice", { enumerable: true, get: function () { return additional_functions_1.downloadInvoice; } });
Object.defineProperty(exports, "createSetupIntent", { enumerable: true, get: function () { return additional_functions_1.createSetupIntent; } });
var webhooks_1 = require("./services/stripe/webhooks");
Object.defineProperty(exports, "stripeWebhookHttp", { enumerable: true, get: function () { return webhooks_1.stripeWebhookHttp; } });
//# sourceMappingURL=index.js.map