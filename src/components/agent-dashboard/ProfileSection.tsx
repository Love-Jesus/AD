import React, { useMemo, useState, useRef } from 'react';
import { LucideIcon, User, Mail, Store, UserCheck, Clock, Calendar, Hash, Edit3, Check, X, Phone, ChevronDown, ChevronUp } from 'lucide-react';
import { AgentSession, updateAgentSession } from '@/services/agentHandover';
import { format } from 'date-fns';
import { getDatabase, ref, get } from 'firebase/database';

interface ProfileSectionProps {
  session: AgentSession;
}

const isPermissionDeniedError = (error: unknown): boolean => {
  const asAny = error as { code?: string; message?: string };
  if (
    typeof asAny?.code === 'string' &&
    (asAny.code.includes('permission-denied') || asAny.code.includes('permission_denied'))
  ) {
    return true;
  }
  const message = typeof asAny?.message === 'string' ? asAny.message.toLowerCase() : '';
  return (
    message.includes('permission denied') ||
    message.includes('permission_denied') ||
    message.includes('insufficient permissions')
  );
};

export const ProfileSection: React.FC<ProfileSectionProps> = ({ session }) => {
  const visitor = useMemo(
    () =>
      session.visitor || {
        firstSeen: 0,
        url: '',
        referrer: '',
        userAgent: '',
        email: '',
        name: '',
        phone: '',
        qualificationAnswers: {}
      },
    [session.visitor]
  );
  const visitorCompany = (visitor as { company?: string } | null)?.company || '';
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const fetchedSessionKeyRef = useRef<string | null>(null);
  
  // Keep track of the last known good values
  const lastKnownValuesRef = useRef({
    name: visitor.name || '',
    email: visitor.email || '',
    company: visitorCompany || '',
    phone: visitor.phone || '',
  });

  // Editing state
  const [editedName, setEditedName] = useState(lastKnownValuesRef.current.name);
  const [editedEmail, setEditedEmail] = useState(lastKnownValuesRef.current.email);
  const [editedCompany, setEditedCompany] = useState(lastKnownValuesRef.current.company);
  const [editedPhone, setEditedPhone] = useState(lastKnownValuesRef.current.phone);

  // Handle real-time updates within the same session (preserve non-null values)
  React.useEffect(() => {
    // Don't update while editing or saving
    if (isEditing || isSaving) return;

    // For real-time updates within the same session, preserve existing non-null values
    // but allow new non-null values to override
    const newName = visitor?.name?.trim() ? visitor.name : lastKnownValuesRef.current.name;
    const newEmail = visitor?.email?.trim() ? visitor.email : lastKnownValuesRef.current.email;
    const newCompany = visitorCompany?.trim() ? visitorCompany : lastKnownValuesRef.current.company;
    const newPhone = visitor?.phone?.trim() ? visitor.phone : lastKnownValuesRef.current.phone;

    // Only update if values actually changed
    if (newName !== lastKnownValuesRef.current.name ||
        newEmail !== lastKnownValuesRef.current.email ||
        newCompany !== lastKnownValuesRef.current.company ||
        newPhone !== lastKnownValuesRef.current.phone) {

      lastKnownValuesRef.current = {
        name: newName,
        email: newEmail,
        company: newCompany,
        phone: newPhone,
      };

      setEditedName(newName);
      setEditedEmail(newEmail);
      setEditedCompany(newCompany);
      setEditedPhone(newPhone);
    }
  }, [visitor, visitorCompany, isEditing, isSaving]);

  // Handle session switches - fetch latest data from database when session ID changes
  React.useEffect(() => {
    if (isEditing || isSaving) return;
    const sessionKey = `${session.widgetId || ''}:${session.id || ''}`;
    if (fetchedSessionKeyRef.current === sessionKey) return;
    fetchedSessionKeyRef.current = sessionKey;

    const fallbackValues = {
      name: visitor.name || '',
      email: visitor.email || '',
      company: visitorCompany || '',
      phone: visitor.phone || '',
    };

    if (
      !session.id ||
      !session.widgetId ||
      session.channelType === 'email' ||
      fallbackValues.name ||
      fallbackValues.email ||
      fallbackValues.company ||
      fallbackValues.phone
    ) {
      lastKnownValuesRef.current = fallbackValues;
      setEditedName(fallbackValues.name);
      setEditedEmail(fallbackValues.email);
      setEditedCompany(fallbackValues.company);
      setEditedPhone(fallbackValues.phone);
      return;
    }

    const fetchVisitorData = async () => {
      try {
        const rtdb = getDatabase();
        const visitorRef = ref(rtdb, `widget_sessions/${session.widgetId}/${session.id}/visitor`);
        const snapshot = await get(visitorRef);

        let newValues;
        if (snapshot.exists()) {
          const visitorData = snapshot.val();
          newValues = {
            name: visitorData.name || '',
            email: visitorData.email || '',
            company: visitorData.company || '',
            phone: visitorData.phone || '',
          };
        } else {
          // Fallback to session prop data if no database data
          newValues = {
            name: visitor.name || '',
            email: visitor.email || '',
            company: visitorCompany || '',
            phone: visitor.phone || '',
          };
        }

        lastKnownValuesRef.current = newValues;
        setEditedName(newValues.name);
        setEditedEmail(newValues.email);
        setEditedCompany(newValues.company);
        setEditedPhone(newValues.phone);
      } catch (error) {
        if (!isPermissionDeniedError(error)) {
          console.error('Error fetching visitor data:', error);
        }
        // Fallback to session prop data on error
        const newValues = {
          name: visitor.name || '',
          email: visitor.email || '',
          company: visitorCompany || '',
          phone: visitor.phone || '',
        };

        lastKnownValuesRef.current = newValues;
        setEditedName(newValues.name);
        setEditedEmail(newValues.email);
        setEditedCompany(newValues.company);
        setEditedPhone(newValues.phone);
      }
    };

    fetchVisitorData();
  }, [
    session.id,
    session.widgetId,
    session.channelType,
    isEditing,
    isSaving,
    visitor.name,
    visitor.email,
    visitor.phone,
    visitorCompany
  ]);

  // Format dates for display
  const formattedFirstSeen = React.useMemo(() => {
    return visitor.firstSeen ? format(new Date(visitor.firstSeen), 'PPP') : 'N/A';
  }, [visitor.firstSeen]);

  const formattedLastActive = React.useMemo(() => {
    const timestamp = session.lastMessageTimestamp || session.createdAt;
    return timestamp ? format(new Date(timestamp), 'p') : 'N/A';
  }, [session.lastMessageTimestamp, session.createdAt]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Update only the specific visitor fields using flat paths
      const updates: Record<string, string | null> = {};

      if (editedName.trim() !== (lastKnownValuesRef.current.name || '')) {
        updates['visitor/name'] = editedName.trim() || null;
      }
      if (editedEmail.trim() !== (lastKnownValuesRef.current.email || '')) {
        updates['visitor/email'] = editedEmail.trim() || null;
      }
      if (editedPhone.trim() !== (lastKnownValuesRef.current.phone || '')) {
        updates['visitor/phone'] = editedPhone.trim() || null;
      }
      if (editedCompany.trim() !== (lastKnownValuesRef.current.company || '')) {
        updates['visitor/company'] = editedCompany.trim() || null;
      }

      if (Object.keys(updates).length > 0) {
        await updateAgentSession(session.widgetId, session.id, updates as any);

        // Update last known values immediately with the saved values
        lastKnownValuesRef.current = {
          name: editedName.trim(),
          email: editedEmail.trim(),
          company: editedCompany.trim(),
          phone: editedPhone.trim(),
        };
      }

      // Exit edit mode
      setIsEditing(false);

    } catch (error) {
      console.error('Failed to save profile:', error);
      // Reset to last known values on error
      setEditedName(lastKnownValuesRef.current.name);
      setEditedEmail(lastKnownValuesRef.current.email);
      setEditedPhone(lastKnownValuesRef.current.phone);
      setEditedCompany(lastKnownValuesRef.current.company);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditedName(lastKnownValuesRef.current.name);
    setEditedEmail(lastKnownValuesRef.current.email);
    setEditedPhone(lastKnownValuesRef.current.phone);
    setEditedCompany(lastKnownValuesRef.current.company);
    setIsEditing(false);
  };

  // Display values - always use edited state (which contains last known good values)
  const displayName = editedName.trim();
  const displayEmail = editedEmail || '';
  const displayCompany = editedCompany || '';
  const displayPhone = editedPhone || '';
  const compactSessionId = useMemo(() => {
    if (!session.id) return 'Unknown';
    return session.id
      .replace(/^session_/, '')
      .split('_')
      .filter(Boolean)
      .slice(0, 2)
      .join('-')
      .slice(0, 18);
  }, [session.id]);

  const renderValue = (value: string, placeholder = 'Not provided') => {
    if (value && value.trim()) {
      return <span className="block truncate text-sm text-foreground">{value}</span>;
    }
    return <span className="block truncate text-sm text-muted-foreground">{placeholder}</span>;
  };

  const renderFieldRow = (
    label: string,
    content: React.ReactNode,
    _Icon?: LucideIcon,
    _iconSizeClass = 'h-4 w-4',
    actions?: React.ReactNode
  ) => (
    <div className="profile-row">
      <span className="profile-label">{label}</span>
      <div className="profile-value">{content}</div>
      {actions && <div className="profile-actions">{actions}</div>}
    </div>
  );

  const renderEditControls = () => {
    if (isEditing) {
      return (
        <div className="flex items-center gap-1">
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="profile-action-btn profile-action-save"
            aria-label="Save changes"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleCancel}
            disabled={isSaving}
            className="profile-action-btn profile-action-cancel"
            aria-label="Cancel editing"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

      return (
        <button
          onClick={() => setIsEditing(true)}
          className="profile-action-btn profile-action-edit"
          aria-label="Edit profile"
        >
        <Edit3 className="h-3.5 w-3.5" />
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {renderFieldRow(
          'Name',
          isEditing ? (
            <input
              type="text"
              value={editedName}
              onChange={(e) => setEditedName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              className="w-full px-2 py-1 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Visitor name"
            />
          ) : (
            renderValue(displayName)
          ),
          User,
          'h-4 w-4'
        )}

        {renderFieldRow(
          'Email',
          isEditing ? (
            <input
              type="email"
              value={editedEmail}
              onChange={(e) => setEditedEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              className="w-full px-2 py-1 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="email@example.com"
            />
          ) : (
            renderValue(displayEmail)
          ),
          Mail
        )}

        {renderFieldRow(
          'Company',
          isEditing ? (
            <input
              type="text"
              value={editedCompany}
              onChange={(e) => setEditedCompany(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              className="w-full px-2 py-1 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Company name"
            />
          ) : (
            renderValue(displayCompany)
          ),
          Store
        )}

        {renderFieldRow(
          'Phone',
          isEditing ? (
            <input
              type="tel"
              value={editedPhone}
              onChange={(e) => setEditedPhone(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              className="w-full px-2 py-1 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Phone number"
            />
          ) : (
            renderValue(displayPhone)
          ),
          Phone
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-2">
        <button
          type="button"
          onClick={() => setShowDetails(!showDetails)}
          className="profile-toggle"
          aria-expanded={showDetails}
        >
          {showDetails ? 'Show less' : 'Show all'}
          {showDetails ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
        {renderEditControls()}
      </div>

      {showDetails && (
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-xs font-medium text-muted-foreground">Type</span>
            <span className="text-sm text-foreground ml-auto">User</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-xs font-medium text-muted-foreground">First seen</span>
            <span className="text-sm text-foreground ml-auto">{formattedFirstSeen}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-xs font-medium text-muted-foreground">Last active</span>
            <span className="text-sm text-foreground ml-auto">{formattedLastActive}</span>
          </div>
          <div className="flex items-center gap-2">
            <Hash className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-xs font-medium text-muted-foreground">User ID</span>
            <span className="text-xs text-muted-foreground ml-auto tabular-nums" title={session.id || undefined}>
              {compactSessionId}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
