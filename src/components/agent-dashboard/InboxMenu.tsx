import React, { useEffect, useState } from 'react';
import {
  Inbox,
  AtSign,
  Users,
  ChevronDown,
  ChevronUp,
  User,
  Bot,
  CheckCircle2,
  Route,
} from 'lucide-react';
import { AgentSession } from '@/services/agentHandover';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import './InboxMenu.css';

interface InboxMenuProps {
  activeSection: string;
  onSectionChange: (section: string) => void;
  showAIAgentSection?: boolean;
  unreadCounts: {
    all: number;
    inbox: number;
    mentions: number;
    unassigned: number;
    snoozed: number;
    closed: number;
    aiActive: number;
    aiRouted: number;
    aiResolved: number;
    whatsapp: number;
    phone: number;
    tickets: number;
    leadsNew: number;
    leadsInProgress: number;
    leadsConverted: number;
  };
  sessions?: AgentSession[]; // Optional sessions for calculating real counts
  teamId?: string; // Optional team ID for filtering
  userId?: string; // Optional user ID for filtering
  onManageTeamInboxes?: () => void;
  onInviteTeammates?: () => void;
}

export const InboxMenu: React.FC<InboxMenuProps> = ({
  activeSection,
  onSectionChange,
  showAIAgentSection = true,
  unreadCounts,
  teamId,
  onManageTeamInboxes,
  onInviteTeammates
}) => {
  const [isAiAgentCollapsed, setIsAiAgentCollapsed] = useState(false);
  const [isTeamInboxesCollapsed, setIsTeamInboxesCollapsed] = useState(false);
  const [teamInboxes, setTeamInboxes] = useState<Array<{ id: string; name: string }>>([]);
  const hasTeamInboxes = teamInboxes.length > 0;
  const showTeamInboxes = false;

  useEffect(() => {
    if (!teamId) {
      setTeamInboxes([]);
      return;
    }

    const teamRef = doc(db, "teams", teamId);
    const unsubscribe = onSnapshot(
      teamRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          setTeamInboxes([]);
          return;
        }

        const data = snapshot.data() as {
          teamInboxes?: Array<{ id?: string; name?: string; status?: string }>;
        };
        const nextInboxes = (data.teamInboxes || [])
          .filter(
            (inbox): inbox is { id: string; name: string; status?: string } =>
              Boolean(inbox?.id && inbox?.name) && inbox?.status !== "invalid"
          )
          .map((inbox) => ({ id: inbox.id, name: inbox.name }));
        setTeamInboxes(nextInboxes);
      },
      () => {
        setTeamInboxes([]);
      }
    );

    return () => unsubscribe();
  }, [teamId]);

  return (
    <div className="inbox-menu-container agent-panel flex flex-col overflow-x-hidden">
      <div className="inbox-menu-header">
        <span className="inbox-menu-title">Inbox</span>
      </div>
      {/* BETA: Write button disabled for beta version */}
      {/* 
      <div className="p-4 flex items-center justify-end gap-4">
        <button
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold"
          style={{
            background: 'linear-gradient(135deg, rgba(30, 30, 30, 0.3) 0%, rgba(50, 50, 50, 0.3) 50%, rgba(70, 70, 70, 0.3) 100%)',
            backdropFilter: 'blur(16px) saturate(120%)',
            WebkitBackdropFilter: 'blur(16px) saturate(120%)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(255, 255, 255, 0.05)',
            color: 'var(--foreground)',
            transition: 'all 0.4s cubic-bezier(0.645, 0.045, 0.355, 1)',
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.filter = 'brightness(1.1)';
            e.currentTarget.style.boxShadow = '0 6px 16px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(255, 255, 255, 0.1)';
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.filter = 'brightness(1)';
            e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15), 0 0 0 1px rgba(255, 255, 255, 0.05)';
          }}
        >
          <span style={{ color: 'var(--muted-foreground)' }}>Write</span>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
            <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
          </svg>
        </button>
      </div>
      */}

      <div className="flex-1 overflow-y-auto bg-transparent">
        <nav className="space-y-1 p-2 bg-transparent">
	          <div className="inbox-group">
            <button
              className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                activeSection === 'inbox' ? 'active' : ''
              }`}
              onClick={() => onSectionChange('inbox')}
            >
              <User className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
              <span className="intercom-sidebar-nav-text">My inbox</span>
              {unreadCounts.inbox > 0 && (
                <span className="inbox-count ml-auto">{unreadCounts.inbox}</span>
              )}
            </button>

            <button
              className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                activeSection === 'all' ? 'active' : ''
              } all-messages-link`}
              onClick={() => onSectionChange('all')}
            >
              <Inbox className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
              <span className="intercom-sidebar-nav-text">All messages</span>
              {unreadCounts.all > 0 && (
                <span className="inbox-count ml-auto">{unreadCounts.all}</span>
              )}
            </button>

            <button
              className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                activeSection === 'unassigned' ? 'active' : ''
              }`}
              onClick={() => onSectionChange('unassigned')}
            >
              <Users className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
              <span className="intercom-sidebar-nav-text">Unassigned</span>
              {unreadCounts.unassigned > 0 && (
                <span className="inbox-count ml-auto">{unreadCounts.unassigned}</span>
              )}
            </button>

	            <button
	              className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
	                activeSection === 'mentions' ? 'active' : ''
	              }`}
	              onClick={() => onSectionChange('mentions')}
	            >
	              <AtSign className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
	              <span className="intercom-sidebar-nav-text">Mentions</span>
	              {unreadCounts.mentions > 0 && (
	                <span className="inbox-count ml-auto">{unreadCounts.mentions}</span>
	              )}
	            </button>
	          </div>

	          {/* Snoozed/Resolved moved to the Open filter in list header */}

          {/* BETA: Sales Section disabled for beta version */}
          {/*
          <p className="px-3 text-xs font-medium uppercase tracking-wider mt-4">
            Sales
          </p>

          <button
            className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
              activeSection === 'leads' ? 'active' : ''
            }`}
            onClick={() => onSectionChange('leads')}
          >
            <Briefcase className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
            <span className="intercom-sidebar-nav-text">Leads</span>
          </button>
          */}

          {showAIAgentSection && (
            <>
              {/* AI Agent Section */}
              <div
                className="section-label-row is-collapsible"
                onClick={() => setIsAiAgentCollapsed(!isAiAgentCollapsed)}
              >
                <span>AI Agent</span>
                <div className="transition-transform duration-200">
                  {isAiAgentCollapsed ? (
                    <ChevronDown size={12} color="var(--muted-foreground)" />
                  ) : (
                    <ChevronUp size={12} color="var(--muted-foreground)" />
                  )}
                </div>
              </div>

              {!isAiAgentCollapsed && (
                <>
                  <button
                    className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                      activeSection === 'ai-active' ? 'active' : ''
                    }`}
                    onClick={() => onSectionChange('ai-active')}
                  >
                    <Bot className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
                    <span className="intercom-sidebar-nav-text">Active AI chats</span>
                    {unreadCounts.aiActive > 0 && (
                      <span className="inbox-count ml-auto">{unreadCounts.aiActive}</span>
                    )}
                  </button>
                  <button
                    className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                      activeSection === 'ai-routed' ? 'active' : ''
                    }`}
                    onClick={() => onSectionChange('ai-routed')}
                  >
                    <Route className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
                    <span className="intercom-sidebar-nav-text">Routed by AI</span>
                    {unreadCounts.aiRouted > 0 && (
                      <span className="inbox-count ml-auto">{unreadCounts.aiRouted}</span>
                    )}
                  </button>
                  <button
                    className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                      activeSection === 'ai-resolved' ? 'active' : ''
                    }`}
                    onClick={() => onSectionChange('ai-resolved')}
                  >
                    <CheckCircle2 className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
                    <span className="intercom-sidebar-nav-text">Resolved by AI</span>
                    {unreadCounts.aiResolved > 0 && (
                      <span className="inbox-count ml-auto">{unreadCounts.aiResolved}</span>
                    )}
                  </button>
                </>
              )}
            </>
          )}

          {showTeamInboxes && <div
            className={`section-label-row ${hasTeamInboxes ? 'is-collapsible' : ''}`}
            onClick={hasTeamInboxes ? () => setIsTeamInboxesCollapsed(!isTeamInboxesCollapsed) : undefined}
          >
            <span>Team Inboxes</span>
            <div className="section-label-actions">
              <span
                role="button"
                tabIndex={0}
                className="team-inbox-add-btn"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onManageTeamInboxes?.();
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    onManageTeamInboxes?.();
                  }
                }}
                aria-label="Manage Team Inboxes"
                title="Manage Team Inboxes"
              >
                <span className="team-inbox-plus" aria-hidden="true">+</span>
              </span>
              {hasTeamInboxes &&
                (isTeamInboxesCollapsed ? (
                  <ChevronDown size={12} color="var(--muted-foreground)" />
                ) : (
                  <ChevronUp size={12} color="var(--muted-foreground)" />
                ))}
            </div>
          </div>}

          {showTeamInboxes && hasTeamInboxes && !isTeamInboxesCollapsed && (
            teamInboxes.length > 0 ? (
              teamInboxes.map((inbox) => (
                <button
                  key={inbox.id}
                  type="button"
                  className={`w-full flex items-center gap-0.1 px-3 py-2 text-sm rounded-md intercom-sidebar-nav-link ${
                    activeSection === `team-inbox:${inbox.id}` ? 'active' : ''
                  }`}
                  onClick={() => onSectionChange(`team-inbox:${inbox.id}`)}
                >
                  <Inbox className="h-[15px] w-[15px] intercom-sidebar-nav-icon" />
                  <span className="intercom-sidebar-nav-text">{inbox.name}</span>
                </button>
              ))
            ) : null
          )}

          {onInviteTeammates && (
            <div
              className="section-label-row is-collapsible"
              role="button"
              tabIndex={0}
              onClick={onInviteTeammates}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onInviteTeammates();
                }
              }}
            >
              <span>Teammates</span>
              <div className="section-label-actions">
                <span
                  role="button"
                  tabIndex={0}
                  className="team-inbox-add-btn"
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onInviteTeammates();
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      onInviteTeammates();
                    }
                  }}
                  aria-label="Invite teammate"
                  title="Invite teammate"
                >
                  <span className="team-inbox-plus" aria-hidden="true">+</span>
                </span>
              </div>
            </div>
          )}

        </nav>
      </div>
    </div>
  );
};
