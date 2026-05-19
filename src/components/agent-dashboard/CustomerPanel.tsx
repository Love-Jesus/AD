import { useState, useEffect, useRef } from 'react';
import { User, Database, Tags, NotepadText, ChevronDown, ChevronUp, ArrowUp, Loader2 } from 'lucide-react';
import { AgentSession } from '@/services/agentHandover';
import { NotesSection } from './NotesSection';
import { TagsManager } from './TagsManager';
import { ProfileSection } from './ProfileSection';
import { AssignmentDropdown } from './AssignmentDropdown';
import { CrmTab } from './crm/CrmTab';

import { HubSpotRole, getUserHubSpotRole } from '@/services/crm/hubspotUtils';
import { getCurrentUserId } from '@/services/permissions';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { copilotService, buildCopilotContext, CopilotSource } from '@/services/copilotService';
import { normalizeConversationStatus, normalizeOwnerType } from '@/lib/conversationLifecycle';
import { launchFlags } from '@/config/launch-flags';
import './CustomerPanel.css';

interface CustomerPanelProps {
  session: AgentSession | null;
  onAssignmentSuccess?: (agentId: string, agentName: string) => void;
  aiEnabled?: boolean;
  slaPolicy?: {
    enabled?: boolean;
    defaultTargetSeconds?: number;
    warningThresholdSeconds?: number;
  } | null;
}

type CopilotMessage = {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: number;
  sources?: CopilotSource[];
  kbStatus?: string;
};

export const CustomerPanel: React.FC<CustomerPanelProps> = ({
  session,
  onAssignmentSuccess,
  aiEnabled = true,
  slaPolicy = null
}) => {
  const [userRole, setUserRole] = useState<HubSpotRole>(HubSpotRole.NO_ACCESS);
  const [isLoading, setIsLoading] = useState(true);
  const [isProfileCollapsed, setIsProfileCollapsed] = useState(false);
  const [isCrmCollapsed, setIsCrmCollapsed] = useState(true);
  const [isTagsCollapsed, setIsTagsCollapsed] = useState(true);
  const [isNotesCollapsed, setIsNotesCollapsed] = useState(true);
  const [isDebugCollapsed, setIsDebugCollapsed] = useState(true);
  const [isHubSpotConnected, setIsHubSpotConnected] = useState<boolean | null>(null);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotMessages, setCopilotMessages] = useState<CopilotMessage[]>([
    {
      id: 'bot-welcome',
      type: 'assistant',
      content: "Hi! I'm your AI copiloter—type a question and I'll explain the conversation for you.",
      timestamp: Date.now()
    }
  ]);

  const canonicalStatus = session ? normalizeConversationStatus(session.status) : 'open';
  const canonicalOwnerType = session
    ? normalizeOwnerType({
        ownerType: session.ownerType,
        ownerId: session.ownerId,
        agentId: session.agentId,
        assignedUserId: session.assignedUserId,
        status: session.status,
        allowAIAtCreation: session.allowAIAtCreation,
        modeAtCreation: session.modeAtCreation
      })
    : 'queue';
  const showAiAssignmentAlert =
    !!session &&
    session.assignedByAI === true &&
    session.assignmentPending === true &&
    canonicalStatus === 'waiting_on_team' &&
    canonicalOwnerType === 'agent';
  const assignmentDisplayName =
    canonicalOwnerType === 'ai'
      ? (session?.agentName || (session as { aiOwnerName?: string } | null)?.aiOwnerName || 'AI Agent')
      : session?.agentName;
  const assignmentDisplayId =
    canonicalOwnerType === 'ai'
      ? (session?.ownerId || session?.agentId || (session as { aiOwnerId?: string } | null)?.aiOwnerId)
      : session?.agentId;
  const [copilotLoading, setCopilotLoading] = useState(false);
  const copilotContainerRef = useRef<HTMLDivElement | null>(null);
  const copilotInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const loadUserRole = async () => {
      setIsLoading(true);
      if (!launchFlags.integrations) {
        setUserRole(HubSpotRole.NO_ACCESS);
        setIsLoading(false);
        return;
      }
      try {
        const userId = getCurrentUserId();
        if (userId) {
          const role = await getUserHubSpotRole(userId);
          setUserRole(role);
        }
      } catch (error) {
        console.error('Failed to load user role:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadUserRole();
  }, []);

  // Check HubSpot connection status for the team
  useEffect(() => {
    const checkHubSpotConnection = async () => {
      if (!launchFlags.integrations || !session?.teamId) {
        setIsHubSpotConnected(false);
        return;
      }

      try {
        const teamDoc = await getDoc(doc(db, 'teams', session.teamId));
        if (teamDoc.exists()) {
          const teamData = teamDoc.data();
          // Check for HubSpot connection id or connected flag
          setIsHubSpotConnected(!!(teamData?.hubspot_connection_id || teamData?.hubspot_connected));
        } else {
          setIsHubSpotConnected(false);
        }
      } catch (error) {
        console.error('Failed to check HubSpot connection:', error);
        setIsHubSpotConnected(false);
      }
    };

    checkHubSpotConnection();
  }, [session?.teamId]);

  useEffect(() => {
    copilotContainerRef.current?.scrollTo({
      top: copilotContainerRef.current.scrollHeight,
      behavior: 'smooth'
    });
  }, [copilotMessages]);

  useEffect(() => {
    if (!aiEnabled && isCopilotOpen) {
      setIsCopilotOpen(false);
    }
  }, [aiEnabled, isCopilotOpen]);

  useEffect(() => {
    setIsCopilotOpen(false);
  }, [session?.id]);

  // Graceful handling when no session is provided
  if (!session) {
    return (
      <div
        className="border-l h-full flex items-center justify-center text-muted-foreground"
        style={{ width: '100%' }}
        role="alert"
        aria-label="No session selected"
      >
        No session selected
      </div>
    );
  }

  const copilotActions = [
    'Draft a suitable response',
    'Summarize the conversation',
    'Suggest tags',
    'Detect intent',
    'Highlight next steps'
  ];
  const isDev = import.meta.env.DEV;
  const workspaceSlaEnabled = slaPolicy?.enabled !== false;
  const fallbackSlaTargetSeconds =
    typeof slaPolicy?.defaultTargetSeconds === "number" && slaPolicy.defaultTargetSeconds > 0
      ? slaPolicy.defaultTargetSeconds
      : 5 * 60;
  const slaTargetSeconds =
    typeof session.slaTargetSeconds === "number" && session.slaTargetSeconds > 0
      ? session.slaTargetSeconds
      : fallbackSlaTargetSeconds;
  const formatDuration = (seconds: number) => {
    const clamped = Math.max(0, Math.round(seconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    if (mins <= 0) return `${secs}s`;
    if (secs === 0) return `${mins}m`;
    return `${mins}m ${secs}s`;
  };
  const getSlaTimerText = () => {
    if (!workspaceSlaEnabled || !session.firstCustomerMessageAt) return null;

    if (typeof session.firstResponseSeconds === "number") {
      return `${formatDuration(session.firstResponseSeconds)} / ${formatDuration(slaTargetSeconds)}`;
    }

    if (session.firstAgentReplyAt) {
      const responseSeconds = Math.round((session.firstAgentReplyAt - session.firstCustomerMessageAt) / 1000);
      return `${formatDuration(responseSeconds)} / ${formatDuration(slaTargetSeconds)}`;
    }

    const elapsedSeconds = Math.round((Date.now() - session.firstCustomerMessageAt) / 1000);
    const remainingSeconds = slaTargetSeconds - elapsedSeconds;
    if (remainingSeconds >= 0) {
      return `${formatDuration(remainingSeconds)} left / ${formatDuration(slaTargetSeconds)}`;
    }
    return `${formatDuration(Math.abs(remainingSeconds))} overdue / ${formatDuration(slaTargetSeconds)}`;
  };
  const slaTimerText = getSlaTimerText();
  const formatDebugTime = (value?: number) => (value ? new Date(value).toLocaleString() : '—');

  const handleCopilotSend = async () => {
    if (!copilotPrompt.trim() || copilotLoading) return;

    const prompt = copilotPrompt.trim();
    setCopilotMessages(prev => [
      ...prev,
      { id: `user-${Date.now()}`, type: 'user', content: prompt, timestamp: Date.now() }
    ]);
    setCopilotPrompt('');
    setCopilotLoading(true);

    try {
      const context = await buildCopilotContext(session, []);
      const response = await copilotService.generateResponse(prompt, context);
      setCopilotMessages(prev => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          type: 'assistant',
          content: response.response,
          timestamp: Date.now(),
          sources: response.sources,
          kbStatus: response.kb_status
        }
      ]);
    } catch (error) {
      console.error('Copilot error:', error);
      setCopilotMessages(prev => [
        ...prev,
        {
          id: `assistant-error-${Date.now()}`,
          type: 'assistant',
          content: 'AI assistant is unavailable right now.',
          timestamp: Date.now()
        }
      ]);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleCopilotKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleCopilotSend();
    }
  };

  const handleCopilotQuickAction = (action: string) => {
    setCopilotPrompt(action);
    requestAnimationFrame(() => {
      copilotInputRef.current?.focus();
      copilotInputRef.current?.setSelectionRange(action.length, action.length);
    });
  };

  return (
    <div className="customer-panel-container">
      <div className="customer-panel-header">
        <div className="panel-tabs">
          <button
            type="button"
            className={`panel-tab ${!isCopilotOpen ? 'is-active' : ''}`}
            onClick={() => setIsCopilotOpen(false)}
            aria-pressed={!isCopilotOpen}
          >
            Conversation details
          </button>
          {aiEnabled && (
            <button
              type="button"
              className={`panel-tab ${isCopilotOpen ? 'is-active' : ''}`}
              onClick={() => setIsCopilotOpen(true)}
              aria-pressed={isCopilotOpen}
            >
              Copilot
              <span className={`copilot-status-dot ${copilotLoading ? 'is-thinking' : 'is-idle'}`} />
            </button>
          )}
        </div>
      </div>
      {!isCopilotOpen && (
      <div className="detail-block">
        <div className="detail-row">
          <span className="detail-label">Assignee</span>
          <div className="detail-value">
            <div className="assignment-dropdown">
              <AssignmentDropdown
                sessionId={session.id}
                widgetId={session.widgetId}
                conversationId={session.conversationId || session.canonicalConversationId || session.id}
                currentAgentId={assignmentDisplayId}
                currentAgentName={assignmentDisplayName}
                assignedUserId={session.assignedUserId}
                onAssignmentSuccess={onAssignmentSuccess}
              />
            </div>
          </div>
        </div>
        {slaTimerText && (
          <div className="detail-row">
            <span className="detail-label">SLA</span>
            <div className="detail-value">
              <span className="detail-value-text">{slaTimerText}</span>
            </div>
          </div>
        )}

        {showAiAssignmentAlert && (
          <div className="detail-alert">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
              <span className="text-sm font-medium text-blue-900 dark:text-blue-100">AI Assignment</span>
            </div>
            {session.assignmentReason && (
              <div className="text-sm text-blue-800 dark:text-blue-200 mb-2">
                <strong>Reason:</strong> {session.assignmentReason}
              </div>
            )}
            {session.assignedAt && (
              <div className="text-xs text-blue-600 dark:text-blue-300">
                Assigned at {new Date(session.assignedAt).toLocaleString()}
              </div>
            )}
          </div>
        )}
      </div>
      )}
      {/* Customer Content */}
      <div className="flex-1 overflow-hidden">
        <div className="h-full overflow-y-auto customer-panel-content">
          {!isCopilotOpen && (
          <div className="detail-sections">
            <div className="detail-section">
              <button
                className="detail-section-header"
                onClick={() => setIsProfileCollapsed(!isProfileCollapsed)}
                aria-expanded={!isProfileCollapsed}
                aria-controls="profile-content"
              >
                <User className="h-[15px] w-[15px] text-primary" />
                <h3>User details</h3>
                {isProfileCollapsed ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
                ) : (
                  <ChevronUp className="h-4 w-4 text-muted-foreground ml-auto" />
                )}
              </button>
              <div className={`detail-section-body ${isProfileCollapsed ? 'is-collapsed' : ''}`} id="profile-content">
                <div className="detail-section-body-content">
                  <ProfileSection session={session} />
                </div>
              </div>
            </div>

            {launchFlags.integrations && isHubSpotConnected && (
              <div className="detail-section">
                <button
                  className="detail-section-header"
                  onClick={() => setIsCrmCollapsed(!isCrmCollapsed)}
                  aria-expanded={!isCrmCollapsed}
                >
                  <Database className="h-[15px] w-[15px] text-primary" />
                  <h3>Company information</h3>
                  {isCrmCollapsed ? (
                    <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
                  ) : (
                    <ChevronUp className="h-4 w-4 text-muted-foreground ml-auto" />
                  )}
                </button>
                <div className={`detail-section-body ${isCrmCollapsed ? 'is-collapsed' : ''}`}>
                  <div className="detail-section-body-content">
                    {isLoading ? (
                      <div className="text-sm text-muted-foreground">Loading CRM data...</div>
                    ) : (
                      <CrmTab session={session} userRole={userRole} />
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="detail-section">
              <button
                className="detail-section-header"
                onClick={() => setIsTagsCollapsed(!isTagsCollapsed)}
                aria-expanded={!isTagsCollapsed}
              >
                <Tags className="h-[15px] w-[15px] text-primary" />
                <h3>Tags</h3>
                {isTagsCollapsed ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
                ) : (
                  <ChevronUp className="h-4 w-4 text-muted-foreground ml-auto" />
                )}
              </button>
              <div className={`detail-section-body ${isTagsCollapsed ? 'is-collapsed' : ''}`}>
                <div className="detail-section-body-content">
                  <TagsManager
                    sessionId={session.id}
                    widgetId={session.widgetId}
                    existingTags={session.tags || []}
                    teamId={session.teamId}
                  />
                </div>
              </div>
            </div>

            <div className="detail-section">
              <button
                className="detail-section-header"
                onClick={() => setIsNotesCollapsed(!isNotesCollapsed)}
                aria-expanded={!isNotesCollapsed}
              >
                <NotepadText className="h-[15px] w-[15px] text-primary" />
                <h3>Notes</h3>
                {isNotesCollapsed ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
                ) : (
                  <ChevronUp className="h-4 w-4 text-muted-foreground ml-auto" />
                )}
              </button>
              <div className={`detail-section-body ${isNotesCollapsed ? 'is-collapsed' : ''}`}>
                <div className="detail-section-body-content">
                  <NotesSection sessionId={session.id} teamId={session.teamId} />
                </div>
              </div>
            </div>
          </div>
          )}

          {aiEnabled && isCopilotOpen && (
            <>
              <div className="copilot-panel">
              <div className="copilot-chat-scroll" ref={copilotContainerRef}>
                    {copilotMessages.map(message => (
                      <div key={message.id} className="copilot-message">
                        <div
                          className={`copilot-chat-bubble copilot-chat-bubble--${message.type}`}
                        >
                          <span>{message.content}</span>
                        </div>
                        {message.type === 'assistant' && message.sources && message.sources.length > 0 && (
                          <div className="copilot-sources">
                            <div className="copilot-sources-title">
                              Used sources ({message.sources.length})
                            </div>
                            <ul className="copilot-sources-list">
                              {message.sources.map((source, idx) => (
                                <li key={`${message.id}-source-${idx}`}>
                                  {source.url ? (
                                    <a href={source.url} target="_blank" rel="noreferrer">
                                      {source.title}
                                    </a>
                                  ) : (
                                    <span>{source.title}</span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {message.type === 'assistant' && message.kbStatus && message.kbStatus !== 'ok' && (
                          <div className="copilot-sources-hint">
                            Sources unavailable ({message.kbStatus}).
                          </div>
                        )}
                      </div>
                    ))}
              </div>
              <div className="copilot-input-bar">
                <div className="copilot-input-container">
                  <input
                    type="text"
                    ref={copilotInputRef}
                    value={copilotPrompt}
                    onChange={event => setCopilotPrompt(event.target.value)}
                    onKeyDown={handleCopilotKeyDown}
                    className="copilot-input-field"
                    placeholder="Ask Copilot…"
                  />
                  <button
                    type="button"
                    className="copilot-submit-btn"
                    aria-label="Submit Copilot prompt"
                    onClick={handleCopilotSend}
                    disabled={copilotLoading}
                  >
                    {copilotLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowUp className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <div className="copilot-quick-actions" aria-label="Quick responses">
                  {copilotActions.map(action => (
                    <button
                      key={action}
                      type="button"
                      className="copilot-quick-action"
                      onClick={() => handleCopilotQuickAction(action)}
                    >
                      {action}
                    </button>
                  ))}
                </div>
                <div className="copilot-hint">Press Enter to send, or edit the prompt.</div>
              </div>
            </div>

            {isDev && (
              <div className="detail-section">
                <button
                  className="detail-section-header"
                  onClick={() => setIsDebugCollapsed(!isDebugCollapsed)}
                  aria-expanded={!isDebugCollapsed}
                >
                  <ArrowUp className="h-[15px] w-[15px] text-primary" />
                  <h3>Debug (dev)</h3>
                  {isDebugCollapsed ? (
                    <ChevronDown className="h-4 w-4 text-muted-foreground ml-auto" />
                  ) : (
                    <ChevronUp className="h-4 w-4 text-muted-foreground ml-auto" />
                  )}
                </button>
                <div className={`detail-section-body ${isDebugCollapsed ? 'is-collapsed' : ''}`}>
                  <div className="detail-section-body-content text-xs text-muted-foreground space-y-1">
                    <div>conversationId: {session.conversationId || '—'}</div>
                    <div>canonicalConversationId: {session.canonicalConversationId || '—'}</div>
                    <div>mergedIntoConversationId: {session.mergedIntoConversationId || '—'}</div>
                    <div>identityId: {session.identityId || '—'}</div>
                    <div>externalUserId: {session.externalUserId || '—'}</div>
                    <div>emailHash: {session.emailHash || '—'}</div>
                    <div>firstCustomerMessageAt: {formatDebugTime(session.firstCustomerMessageAt)}</div>
                    <div>firstAgentReplyAt: {formatDebugTime(session.firstAgentReplyAt)}</div>
                    <div>firstResponseSeconds: {session.firstResponseSeconds ?? '—'}</div>
                    <div>slaTargetSeconds: {slaTargetSeconds}</div>
                    <div>slaStatus: {session.slaStatus || '—'}</div>
                  </div>
                </div>
              </div>
            )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
