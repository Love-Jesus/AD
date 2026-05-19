import { setGlobalOptions } from 'firebase-functions/v2';
import { initFunctionsSentry } from './monitoring/sentry';

initFunctionsSentry();

// --------------------
// Global Firebase Functions v2 Options
// --------------------
setGlobalOptions({
  region: 'us-central1',
  maxInstances: 1,
  timeoutSeconds: 300,
  memory: '256MiB',
  cpu: 0.25,
  secrets: [
    'WEB_API_KEY',
    'AUTH_DOMAIN',
    'PROJECT_ID',
    'STORAGE_BUCKET',
    'MESSAGING_SENDER_ID',
    'WEB_APP_ID',
    'GOOGLE_CLIENT_ID',      // Add these for Google OAuth
    'GOOGLE_CLIENT_SECRET',  // Add these for Google OAuth
    'API_SECRET',
    'AGENT_BASE_URL',
    'OPENAI_API_KEY',
    'PINECONE_API_KEY',
    'PINECONE_INDEX_NAME',
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'STRIPE_PUBLISHABLE_KEY',
    'STRIPE_PRICE_CORE',
    'STRIPE_PRICE_AUTONOMOUS',
    'STRIPE_PRICE_AI_RESOLUTION_METERED',
    'MICROSOFT_CLIENT_ID',
    'MICROSOFT_CLIENT_SECRET'
  ]
});

// --------------------
// Export functions from adealo-assistant.ts
// --------------------
export {
  onNewMessage,
  healthCheck,
  getRealtimeClientSecretHttp,
  getRealtimeControlAuthHttp,
  realtimeWebrtcProxyHttp,
  onWidgetSessionCreated
} from './adealo-assistant';

// --------------------
// Export widget configuration functions
// --------------------
export { getWidgetConfigHttp, widget } from './widget-config';

// --------------------
// Export widget interaction tracking function
// --------------------
export { trackWidgetInteractionHttp } from './widget-interaction';

// --------------------
// Google OAuth function
// --------------------
export { getGoogleAuthUrl, createGoogleAuthURL } from "./createGoogleAuthURL";

// --------------------
// Microsoft OAuth + Graph functions
// --------------------
export {
  getMicrosoftAuthUrl,
  createMicrosoftAuthURL,
  testMicrosoftMailbox,
  validateMicrosoftSenderAlias,
  getMicrosoftConversations,
  getMicrosoftConversationMessages,
  sendMicrosoftMailboxMessage,
  markMicrosoftMessageRead,
  deleteMicrosoftMessage
} from "./microsoftGraph";
export { updateTeamInboxConfiguration } from "./inbox-config";


// --------------------
// Slack OAuth function
// --------------------
export { getSlackAuthUrl, createSlackAuthURL } from "./createSlackAuthURL";

// --------------------
// Slack Channels function
// --------------------
export { getSlackChannels } from "./getSlackChannels";

// --------------------
// Slack Channels function
// --------------------
export { sendSlackMessage } from "./sendSlackMessage";



// --------------------
// Hubspot Auth function
// --------------------
export { getHubSpotAuthUrl, createHubSpotAuthURL } from "./createHubSpotAuthURL";


// --------------------
// Hubspot Refresh token function
// --------------------
export { refreshHubSpotToken } from "./refreshHubSpotToken";

// --------------------
// HubSpot CRM proxy functions
// --------------------
export {
  hubspotCheckConnection,
  hubspotLookupContact,
  hubspotLookupCompany,
  hubspotLookupCompanyByDomain,
  hubspotGetContactDeals,
  hubspotUpsertContact,
  hubspotCreateDeal,
  hubspotCreateTask,
  hubspotGetPipelines,
  hubspotGetContactActivities
} from "./hubspotProxy";

// --------------------
// Agent notification functions
// --------------------
export { notifyAgentsOnRequest, notifyAssignedAgentOnAssignedUserChange, notifyMentionsOnMessageCreate, assignChatSession, handleAgentAssignment, reopenChatSession, endChatSession } from './agent-notification';
export { onAgentStatusChange, handleFallback, onChatSessionEnd } from './queue-manager';
export {
  consumeTransitionRequests,
  recoverStaleTransitionRequests,
  reconcileLifecycleCapacity,
  autoCloseIdleAiConversations
} from './lifecycle-transitions';

// --------------------
// Session summary sync
// --------------------
export { syncSessionSummaryOnMessageCreate, syncSessionSummaryOnSessionUpdate } from './session-summaries';

// --------------------
// Conversation aggregate + events
// --------------------
export { syncConversationOnMessageCreate, syncConversationOnSessionUpdate } from './conversation-aggregate';
export { fanoutConversationEvent } from './conversation-events';
export { emitReminderDueEvents } from './conversation-reminders';
export { runConversationRules, rulesSimulate } from './rules-engine';
export { resolveIdentitySessionHttp } from './identity-resolve';
export { auditRuleWrite, auditWidgetAiStateUpdate } from './audit-triggers';
export { getDashboardMetrics, refreshDashboardMetrics, updateMetricsOnConversationChange, updateMetricsOnLeadChange } from './dashboard-analytics';
export { csrfToken, validateCsrfToken } from './csrf-token';
export { submitLeadHttp, getLeadCaptureConfig } from './lead-capture';

// --------------------
// Team member auth mirror (Firestore -> RTDB)
// --------------------
export { mirrorTeamMemberCreated, mirrorTeamMemberUpdated, mirrorTeamMemberDeleted, ensureTeamAuthMirror } from './team-auth-mirror';

// --------------------
// Help Center
// --------------------
export {
  helpCenterDomainCreate,
  helpCenterDomainVerify,
  help,
  helpCenterTopHttp,
  helpCenterSearchHttp,
  helpCenterArticleHttp,
  helpCenterCategoriesHttp,
  helpCenterCategoryArticlesHttp,
  helpCenterArticleCreateHttp,
  helpCenterArticleUpdateHttp,
  helpCenterCategoryCreateHttp,
  helpCenterCategoryUpdateHttp
} from './help-center';

// --------------------
// Invitation functions
// --------------------
export { sendInvitationEmail, checkExpiredInvitations, getInvitationByTokenHttp } from './invitations';
export { sendInstallEmail } from './widgets/install-email';
export { verifyEmailDeliverability } from './emails/deliverability';
export { resendWebhookHttp } from './emails/webhooks';
export { opsGetMinimumSnapshot, opsGetTeamDrilldown, opsSetTeamAiMode } from './ops-minimum';

// --------------------
// Copilot AI functions
// --------------------
export { generateCopilotResponse, parseCopilotCommand, cleanupCopilotCache } from './copilotAssistant';

// --------------------
// Knowledge base functions
// --------------------
export { runKnowledgeHealthCheck } from './knowledge-base';
export { onKnowledgeBaseUploadCreated, onKnowledgeBaseUploadDeleted } from './knowledge-ingest';

// --------------------
// Privacy + Compliance
// --------------------
export { updatePrivacySettings, deleteUserData, deleteOwnAccount, exportConversation, cleanupRetentionData } from './privacy';

// --------------------
// Stripe functions
// --------------------
export {
  getStripePublishableKey,
  createSubscription,
  createTrialSubscription,
  createPaymentIntent,
  cancelSubscription,
  updateSubscription,
  getPaymentMethods
} from './services/stripe/functions';
export {
  addPaymentMethod,
  removePaymentMethod,
  setDefaultPaymentMethod,
  getInvoices,
  downloadInvoice,
  createSetupIntent
} from './services/stripe/additional-functions';
export { stripeWebhookHttp, trialLifecycleEmailSweep } from './services/stripe/webhooks';
export {
  recordAiResolutionUsageFromTransitionAudit,
  processAiResolutionUsageReporting,
  sendAiUsageThresholdAlerts
} from './ai-resolution-metering';
