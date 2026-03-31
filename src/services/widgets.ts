
import {
  collection,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  documentId,
  Timestamp,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  FirestoreError,
  DocumentSnapshot
} from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { Widget, defaultWidget } from '@/components/widget-editor/widget-types';
export type { Widget }; // Re-export Widget type
import { FirebaseError } from 'firebase/app';
import { logger } from '@/utils/logger';
import { getBaselineAllowedOrigins } from '@/lib/runtime-config';
import { fetchUserTeamsDirectly } from '@/services/getUserTeams';

// Collection reference
const widgetsCollection = () => collection(db, 'widgets');
const isAgencyWorkspace = (teamData: Record<string, any>) =>
  teamData?.planType === 'agency' || teamData?.subscriptionTier === 'enterprise';

const normalizeOrigin = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed === '*' || trimmed.startsWith('*.') || /^https?:\/\/[^/\s]+:\*$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
};

const buildOriginsFromConnectedUrl = (connectedUrl?: string): string[] => {
  if (!connectedUrl) return [];

  try {
    const url = new URL(connectedUrl);
    const hostname = url.hostname.replace(/^www\./, '');
    if (!hostname) return [];

    const origins = new Set<string>();
    origins.add(url.origin);

    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return Array.from(origins);
    }

    origins.add(`https://${hostname}`);
    origins.add(`https://www.${hostname}`);
    origins.add(`http://${hostname}`);
    origins.add(`http://www.${hostname}`);
    return Array.from(origins);
  } catch {
    return [];
  }
};

const mergeAllowedOrigins = (widget: Widget): string[] => {
  const candidates = [
    ...getBaselineAllowedOrigins(),
    ...buildOriginsFromConnectedUrl(widget.connectedUrl),
    ...((widget.security?.allowedOrigins || []) as string[]),
    ...((widget.allowedOrigins || []) as string[])
  ];

  const normalized = new Set<string>();
  candidates.forEach((candidate) => {
    const origin = normalizeOrigin(candidate);
    if (origin) {
      normalized.add(origin);
    }
  });

  return Array.from(normalized);
};

const stripUndefined = (value: unknown): unknown => {
  if (value === undefined) {
    return undefined;
  }

  if (Array.isArray(value)) {
    return value
      .map(item => stripUndefined(item))
      .filter(item => item !== undefined);
  }

  if (
    value &&
    typeof value === 'object' &&
    !(value instanceof Date) &&
    !(value instanceof Timestamp)
  ) {
    return Object.entries(value as Record<string, unknown>).reduce(
      (acc, [key, entry]) => {
        const cleaned = stripUndefined(entry);
        if (cleaned !== undefined) {
          acc[key] = cleaned;
        }
        return acc;
      },
      {} as Record<string, unknown>
    );
  }

  return value;
};

const toSafeDate = (value: unknown): Date | null => {
  if (!value) return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (value instanceof Timestamp) {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'number') {
    const millis = value > 1e12 ? value : value * 1000;
    const date = new Date(millis);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'object') {
    const maybeTimestamp = value as {
      toDate?: () => Date;
      seconds?: number;
      nanoseconds?: number;
      _seconds?: number;
      _nanoseconds?: number;
    };

    if (typeof maybeTimestamp.toDate === 'function') {
      try {
        const date = maybeTimestamp.toDate();
        return Number.isNaN(date.getTime()) ? null : date;
      } catch {
        return null;
      }
    }

    const seconds =
      typeof maybeTimestamp.seconds === 'number'
        ? maybeTimestamp.seconds
        : typeof maybeTimestamp._seconds === 'number'
          ? maybeTimestamp._seconds
          : null;
    const nanoseconds =
      typeof maybeTimestamp.nanoseconds === 'number'
        ? maybeTimestamp.nanoseconds
        : typeof maybeTimestamp._nanoseconds === 'number'
          ? maybeTimestamp._nanoseconds
          : 0;

    if (seconds !== null) {
      const millis = seconds * 1000 + Math.floor(nanoseconds / 1e6);
      const date = new Date(millis);
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }

  return null;
};

// Convert Firestore data to Widget
const convertToWidget = (doc: DocumentSnapshot): Widget => {
  const data = doc.data() || {};
  
  const security = (data as { security?: { allowedOrigins?: string[] } }).security || {};
  const allowedOrigins =
    (data as { allowedOrigins?: string[] }).allowedOrigins || security.allowedOrigins;

  const baseWidget = {
    id: doc.id,
    name: data.base?.name || data.name || 'Unnamed Widget',
    type: data.type || "MultiWidget",
    status: data.base?.status || data.status || 'draft',
    createdAt: toSafeDate(data.base?.createdAt) || toSafeDate(data.createdAt) || new Date(),
    updatedAt: toSafeDate(data.base?.updatedAt) || toSafeDate(data.updatedAt) || new Date(),
    connectedUrl: data.connectedUrl || data.base?.connectedUrl,
    connectedDomain: data.connectedDomain || data.base?.connectedDomain,
    allowedOrigins,
    security: data.security,
    teamId: data.teamId || data.base?.teamId,
    agentId: data.agentId || data.base?.agentId,
    routing: data.routing || data.base?.routing,
    teamMembers: Array.isArray(data.teamMembers) ? data.teamMembers : [],
    stats: data.stats || {
      views: 0,
      interactions: 0,
      leads: 0
    },
    base: data.base || {},
    design: data.design || {},
    content: data.content || {},
    behavior: data.behavior || {},
    integration: data.integration || {}
  };
  
  return baseWidget as Widget;
};

/**
 * Get the current team ID with proper validation
 * Throws an error if no valid team ID is found
 */
const normalizeStoredTeamId = (value: string | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string' && parsed.trim()) {
        return parsed.trim();
      }
    } catch {
      return trimmed;
    }
  }
  return trimmed;
};

const resolveCurrentTeamId = async (): Promise<string> => {
  const storedTeamId = normalizeStoredTeamId(localStorage.getItem('currentTeamId'));
  const hasStoredTeamId = !!storedTeamId;

  try {
    const teams = await fetchUserTeamsDirectly();
    if (!teams.length) {
      if (hasStoredTeamId) {
        return storedTeamId!;
      }
      throw new WidgetError(
        'No team context found. Please ensure you are properly logged in and have team access.',
        'missing-team-context'
      );
    }

    if (hasStoredTeamId && teams.includes(storedTeamId!)) {
      return storedTeamId!;
    }

    const recoveredTeamId = teams[0];
    localStorage.setItem('currentTeamId', recoveredTeamId);
    logger.warn('Recovered invalid currentTeamId from memberships', {
      previousTeamId: hasStoredTeamId ? storedTeamId : null,
      recoveredTeamId
    });
    return recoveredTeamId;
  } catch (error) {
    if (hasStoredTeamId) {
      logger.warn('Falling back to stored currentTeamId after membership lookup failed', {
        storedTeamId,
        error
      });
      return storedTeamId!;
    }
    throw error;
  }
};

// Convert Widget to Firestore data
const convertToFirestore = (widget: Widget, teamId: string) => {
  // Create a new object without the id property
  const firestoreData = { ...widget };
  
  // Remove the id property if it exists
  if ('id' in firestoreData) {
    delete firestoreData.id;
  }
  
  const userId = auth.currentUser?.uid;
  if (!userId) {
    throw new WidgetError('User not authenticated', 'unauthenticated');
  }

  return {
    ...(stripUndefined(firestoreData) as Record<string, unknown>),
    createdAt: widget.createdAt ? Timestamp.fromDate(widget.createdAt) : Timestamp.now(),
    updatedAt: Timestamp.now(),
    userId,
    teamId
  };
};

// Define admin emails in a configuration array for better maintainability
const ADMIN_EMAILS = ['junior.hallberg@gmail.com'];

// Custom error type for widget-related errors
export class WidgetError extends Error {
  code?: string;
  
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'WidgetError';
    this.code = code;
  }
}

/**
 * Utility function to handle query timeouts
 * @param queryPromise The Firebase query promise
 * @param timeoutMs Timeout in milliseconds
 */
async function withTimeout<T>(queryPromise: Promise<T>, timeoutMs = 10000): Promise<T> {
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new WidgetError('Query timed out', 'timeout')), timeoutMs);
  });
  
  return Promise.race([queryPromise, timeoutPromise]);
}

async function logWidgetAuthzDebug(userId: string, teamId: string, userEmail?: string | null) {
  try {
    const teamMemberRef = doc(db, 'teamMembers', userId);
    const userRef = doc(db, 'users', userId);
    const teamRef = doc(db, 'teams', teamId);
    const debugWidgetId = import.meta.env.VITE_DEBUG_WIDGET_ID as string | undefined;

    const [teamMemberDoc, userDoc, teamDoc, widgetDoc] = await Promise.all([
      getDocFromServer(teamMemberRef).catch((error) => ({ error })),
      getDocFromServer(userRef).catch((error) => ({ error })),
      getDocFromServer(teamRef).catch((error) => ({ error })),
      debugWidgetId
        ? getDocFromServer(doc(db, 'widgets', debugWidgetId)).catch((error) => ({ error }))
        : Promise.resolve(null)
    ]);

    logger.error('Widget authz debug (permission-denied)', {
      userId,
      userEmail,
      currentTeamId: teamId,
      teamMemberExists: (teamMemberDoc as { exists?: () => boolean }).exists?.() ?? false,
      teamMemberData: (teamMemberDoc as { data?: () => unknown }).data?.() ?? null,
      teamMemberError: (teamMemberDoc as { error?: unknown }).error || null,
      userExists: (userDoc as { exists?: () => boolean }).exists?.() ?? false,
      userRole: (userDoc as { data?: () => { role?: string } }).data?.()?.role ?? null,
      userError: (userDoc as { error?: unknown }).error || null,
      teamExists: (teamDoc as { exists?: () => boolean }).exists?.() ?? false,
      teamOwnerId: (teamDoc as { data?: () => { ownerId?: string } }).data?.()?.ownerId ?? null,
      teamError: (teamDoc as { error?: unknown }).error || null,
      debugWidgetId,
      debugWidgetExists: (widgetDoc as { exists?: () => boolean } | null)?.exists?.() ?? false,
      debugWidgetData: (widgetDoc as { data?: () => unknown } | null)?.data?.() ?? null,
      debugWidgetError: (widgetDoc as { error?: unknown } | null)?.error || null
    });
  } catch (debugError) {
    logger.error('Widget authz debug failed:', debugError);
  }
}

/**
 * Check if a user is an admin
 * @param userId User ID to check
 * @param userEmail User email to check
 */
async function isUserAdmin(userId: string, userEmail: string | null | undefined): Promise<boolean> {
  try {
    // Check if email is in admin list
    if (userEmail && ADMIN_EMAILS.includes(userEmail)) {
      return true;
    }

    // Check user role in database
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (userDoc.exists()) {
      const userData = userDoc.data();
      return userData.role === 'admin' || userData.role === 'super_admin';
    }
    return false;
  } catch (error) {
    logger.error('Error checking user role:', error);
    return false;
  }
}

// Get all widgets for current user/team
export const getWidgets = async (): Promise<Widget[]> => {
  try {
    // Check authentication state
    const userId = auth.currentUser?.uid;
    const userEmail = auth.currentUser?.email;
    
    if (!userId) {
      throw new WidgetError('User not authenticated. Please log in and try again.', 'unauthenticated');
    }
    
    // Get team ID with proper validation
    const teamId = await resolveCurrentTeamId();

    logger.debug('Auth state:', {
      isAuthenticated: !!auth.currentUser,
      userId,
      teamId,
      email: userEmail
    });

    try {
      // First try to fetch real data
      logger.debug('Attempting to fetch real widget data from Firestore...');

      // Check if the user is an admin
      const isAdmin = await isUserAdmin(userId, userEmail);
      logger.debug('Is admin:', isAdmin);
      
      let querySnapshot;
      
      if (isAdmin) {
        // For admins, get all widgets without filtering by teamId
        logger.debug('Admin accessing widgets - getting all widgets');

        // Try to get all widgets without any filtering or ordering
        const q = query(widgetsCollection());

        // Execute query with timeout handling
        logger.debug('Executing Firestore query for all widgets...');
        try {
          querySnapshot = await withTimeout(getDocs(q));
        } catch (adminQueryError) {
          logger.warn('Admin widget list failed, falling back to teamId query', adminQueryError);
          const qFallback = query(
            widgetsCollection(),
            where('teamId', '==', teamId)
          );
          querySnapshot = await withTimeout(getDocs(qFallback));

          if (querySnapshot.empty) {
            const qFallbackBase = query(
              widgetsCollection(),
              where('base.teamId', '==', teamId)
            );
            querySnapshot = await withTimeout(getDocs(qFallbackBase));
          }
        }
      } else {
        // For regular users, filter by teamId
        logger.debug(`Creating Firestore query for widgets with teamId: ${teamId}`);

        // Standardize on using a normalized teamId field
        // First try with the standard location (teamId)
        try {
          const q = query(
            widgetsCollection(),
            where('teamId', '==', teamId)
          );

          logger.debug('Executing Firestore query with teamId...');
          querySnapshot = await withTimeout(getDocs(q));

          // If no results, try with legacy location (base.teamId)
          if (querySnapshot.empty) {
            logger.debug('No results with teamId, trying with base.teamId...');
            const q2 = query(
              widgetsCollection(),
              where('base.teamId', '==', teamId)
            );
            querySnapshot = await withTimeout(getDocs(q2));
          }
        } catch (error) {
          logger.error('Error with teamId query, trying with base.teamId:', error);
          const q2 = query(
            widgetsCollection(),
            where('base.teamId', '==', teamId)
          );
          querySnapshot = await withTimeout(getDocs(q2));
        }
      }

      logger.debug(`Query completed. Found ${querySnapshot.docs.length} widgets.`);
      
      return querySnapshot.docs.map(convertToWidget);
    } catch (error) {
      logger.error('Error fetching real widget data:', error);

      // If we get a permission error, throw it instead of falling back
      if (error instanceof FirestoreError || error instanceof FirebaseError) {
        if (error.code === 'permission-denied') {
          await logWidgetAuthzDebug(userId, teamId, userEmail);
        }
        throw new WidgetError(`Failed to fetch widgets: ${error.message}`, error.code);
      }

      // For other errors, return empty array instead of creating fake widgets
      logger.warn('Unable to fetch widgets, returning empty array');
      return [];
    }
  } catch (error) {
    // Enhanced error logging with specific error types
    if (error instanceof FirestoreError || error instanceof FirebaseError) {
      logger.error(`Firebase error (${error.code}):`, error.message);

      // Provide user-friendly error messages based on error code
      switch (error.code) {
        case 'permission-denied':
          throw new WidgetError('You do not have permission to access these widgets. Please check your account permissions.', error.code);
        case 'unavailable':
          throw new WidgetError('Database is currently unavailable. Please try again later.', error.code);
        case 'unauthenticated':
          throw new WidgetError('Your session has expired. Please log in again.', error.code);
        default:
          throw new WidgetError(`Database error: ${error.message}`, error.code);
      }
    } else if (error instanceof WidgetError) {
      // Rethrow WidgetError instances
      throw error;
    } else {
      // Generic error
      logger.error('Error getting widgets:', error);
      throw new WidgetError('An unexpected error occurred while fetching widgets.', 'unknown');
    }
  }
};

// Removed unused getMockWidgets function

// Get widget by ID
export const getWidgetById = async (widgetId: string): Promise<Widget | null> => {
  try {
    const widgetDoc = await getDoc(doc(widgetsCollection(), widgetId));
    
    if (!widgetDoc.exists()) {
      return null;
    }
    
    return convertToWidget(widgetDoc);
  } catch (error) {
    if (
      (error instanceof FirestoreError || error instanceof FirebaseError) &&
      error.code === 'permission-denied'
    ) {
      // Some rulesets are stricter on direct get() than list/query.
      // Fallback to team-scoped query to avoid blocking valid team members.
      const teamId = await resolveCurrentTeamId();
      const byTeamQuery = query(
        widgetsCollection(),
        where('teamId', '==', teamId),
        where(documentId(), '==', widgetId)
      );
      const byTeamSnap = await withTimeout(getDocs(byTeamQuery));
      if (!byTeamSnap.empty) {
        return convertToWidget(byTeamSnap.docs[0]);
      }

      const byBaseTeamQuery = query(
        widgetsCollection(),
        where('base.teamId', '==', teamId),
        where(documentId(), '==', widgetId)
      );
      const byBaseTeamSnap = await withTimeout(getDocs(byBaseTeamQuery));
      if (!byBaseTeamSnap.empty) {
        return convertToWidget(byBaseTeamSnap.docs[0]);
      }
    }

    console.error('Error getting widget:', error);
    throw error;
  }
};

const buildPrimaryWidgetDocId = (teamId: string) => `primary_widget_${teamId}`;

const buildPrimaryWidgetName = (teamName?: string): string => {
  const base =
    (teamName || 'workspace')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'workspace';
  return `${base}_messenger`;
};

const getTeamWidgets = async (teamId: string): Promise<Widget[]> => {
  const byTeam = await getDocs(query(widgetsCollection(), where('teamId', '==', teamId)));
  if (!byTeam.empty) {
    return byTeam.docs.map(convertToWidget);
  }

  const byBaseTeam = await getDocs(query(widgetsCollection(), where('base.teamId', '==', teamId)));
  return byBaseTeam.docs.map(convertToWidget);
};

export const ensurePrimaryWidget = async (options?: {
  teamId?: string;
  teamName?: string;
}): Promise<{ widget: Widget; created: boolean }> => {
  const userId = auth.currentUser?.uid;
  if (!userId) {
    throw new WidgetError('User not authenticated. Please log in and try again.', 'unauthenticated');
  }

  const teamId = options?.teamId || (await resolveCurrentTeamId());
  const existingWidgets = await getTeamWidgets(teamId);
  if (existingWidgets.length > 0) {
    const sorted = [...existingWidgets].sort(
      (a, b) => (b.updatedAt?.getTime?.() || 0) - (a.updatedAt?.getTime?.() || 0)
    );
    const primaryWidget = sorted[0];

    if (primaryWidget?.id && primaryWidget.status !== 'active') {
      await updateDoc(doc(db, 'widgets', primaryWidget.id), {
        status: 'active',
        updatedAt: serverTimestamp()
      });

      return {
        widget: {
          ...primaryWidget,
          status: 'active',
          updatedAt: new Date()
        },
        created: false
      };
    }

    return { widget: primaryWidget, created: false };
  }

  const docId = buildPrimaryWidgetDocId(teamId);
  const widgetRef = doc(db, 'widgets', docId);
  try {
    const existingPrimary = await getDoc(widgetRef);
    if (existingPrimary.exists()) {
      return { widget: convertToWidget(existingPrimary), created: false };
    }
  } catch (error) {
    if (!(error instanceof FirestoreError) || error.code !== 'permission-denied') {
      throw error;
    }
    logger.warn('Primary widget doc exists but is temporarily unreadable; continuing with self-heal write', {
      teamId,
      docId
    });
  }

  const candidate: Widget = {
    ...defaultWidget,
    status: 'active',
    name: buildPrimaryWidgetName(options?.teamName),
    createdAt: new Date(),
    updatedAt: new Date()
  };
  const allowedOrigins = mergeAllowedOrigins(candidate);
  const payload = stripUndefined({
    ...candidate,
    allowedOrigins,
    security: {
      ...(candidate.security || {}),
      allowedOrigins
    },
    userId,
    teamId,
    isPrimary: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }) as Record<string, unknown>;

  await setDoc(widgetRef, payload, { merge: true });
  const createdSnap = await getDoc(widgetRef);
  if (!createdSnap.exists()) {
    throw new WidgetError('Failed to create primary widget.', 'unknown');
  }

  return { widget: convertToWidget(createdSnap), created: true };
};

// Create a new widget
export const createWidget = async (widget: Widget): Promise<string> => {
  try {
    const userId = auth.currentUser?.uid;
    const userEmail = auth.currentUser?.email;
    
    if (!userId) {
      throw new WidgetError('User not authenticated. Please log in and try again.', 'unauthenticated');
    }
    
    // Log the current user's email for debugging
    logger.debug('Current user email:', userEmail);

    const teamId = await resolveCurrentTeamId();
    const teamSnap = await getDoc(doc(db, 'teams', teamId));
    if (!teamSnap.exists()) {
      throw new WidgetError('Workspace not found.', 'not-found');
    }

    if (!isAgencyWorkspace(teamSnap.data() || {})) {
      throw new WidgetError(
        'This plan includes one messenger. Edit the existing messenger instead.',
        'plan-limit-exceeded'
      );
    }

    // Check if the user is an admin
    const isAdmin = await isUserAdmin(userId, userEmail || null);
    logger.debug('Is admin:', isAdmin);

    // If the user is not an admin, check for subscription or credits
    if (!isAdmin) {
      logger.debug('Regular user creating widget - checking subscription/credits');

      try {
        // Check if user has enough widget credits
        const userCreditsDoc = await getDoc(doc(db, 'userCredits', userId));

        if (userCreditsDoc.exists()) {
          const userCredits = userCreditsDoc.data();
          const widgetCredits = userCredits.widgetCredits || { total: 0, used: 0 };
          const remainingCredits = widgetCredits.total - widgetCredits.used;

          logger.debug('Widget credits:', {
            total: widgetCredits.total,
            used: widgetCredits.used,
            remaining: remainingCredits
          });

          if (remainingCredits <= 0) {
            logger.error('User has no widget credits remaining');
            // For now, we'll allow the widget creation even if the user has no credits
            // In the future, we might want to throw an error here
          }
        } else {
          logger.debug('User has no credits document');
          // For now, we'll allow the widget creation even if the user has no credits document
        }
      } catch (error) {
        logger.error('Error checking widget credits:', error);
        // Continue even if we can't check the credits
      }
    } else {
      logger.debug('Admin user creating widget - bypassing subscription/credits checks');
    }
    
    const allowedOrigins = mergeAllowedOrigins(widget);
    const normalizedWidget: Widget = {
      ...widget,
      allowedOrigins,
      security: {
        ...(widget.security || {}),
        allowedOrigins
      }
    };

    const firestoreData = convertToFirestore(normalizedWidget, teamId);
    const docRef = await addDoc(widgetsCollection(), firestoreData);
    return docRef.id;
  } catch (error) {
    console.error('Error creating widget:', error);
    if (error instanceof WidgetError) {
      throw error;
    } else if (error instanceof FirestoreError || error instanceof FirebaseError) {
      throw new WidgetError(`Failed to create widget: ${error.message}`, error.code);
    } else {
      throw new WidgetError('Failed to create widget due to an unexpected error', 'unknown');
    }
  }
};

// Update an existing widget
export const updateWidget = async (widget: Widget): Promise<void> => {
  try {
    if (!widget.id) {
      throw new WidgetError('Widget ID is required for updates', 'invalid-argument');
    }
    
    const allowedOrigins = mergeAllowedOrigins(widget);
    const normalizedWidget: Widget = {
      ...widget,
      allowedOrigins,
      security: {
        ...(widget.security || {}),
        allowedOrigins
      }
    };

    const widgetTeamId =
      typeof (normalizedWidget as unknown as { teamId?: unknown }).teamId === 'string'
        ? ((normalizedWidget as unknown as { teamId?: string }).teamId || '').trim()
        : '';
    const teamId = widgetTeamId || (await resolveCurrentTeamId());
    if (widgetTeamId) {
      localStorage.setItem('currentTeamId', widgetTeamId);
    }
    const firestoreData = convertToFirestore(normalizedWidget, teamId);
    await updateDoc(doc(widgetsCollection(), widget.id), firestoreData);
  } catch (error) {
    console.error('Error updating widget:', error);
    if (error instanceof WidgetError) {
      throw error;
    } else if (error instanceof FirestoreError || error instanceof FirebaseError) {
      throw new WidgetError(`Failed to update widget: ${error.message}`, error.code);
    } else {
      throw new WidgetError('Failed to update widget due to an unexpected error', 'unknown');
    }
  }
};

// Delete a widget
export const deleteWidget = async (widgetId: string): Promise<void> => {
  try {
    await deleteDoc(doc(widgetsCollection(), widgetId));
  } catch (error) {
    console.error('Error deleting widget:', error);
    if (error instanceof FirestoreError || error instanceof FirebaseError) {
      throw new WidgetError(`Failed to delete widget: ${error.message}`, error.code);
    } else {
      throw new WidgetError('Failed to delete widget due to an unexpected error', 'unknown');
    }
  }
};

// Update widget status
export const updateWidgetStatus = async (widgetId: string, status: 'active' | 'inactive' | 'draft'): Promise<void> => {
  try {
    await updateDoc(doc(widgetsCollection(), widgetId), {
      status,
      updatedAt: Timestamp.now()
    });
  } catch (error) {
    console.error('Error updating widget status:', error);
    if (error instanceof FirestoreError || error instanceof FirebaseError) {
      throw error;
    } else {
      throw new WidgetError('Failed to update widget status due to an unexpected error', 'unknown');
    }
  }
};

export const updateWidgetRouting = async (widgetId: string, routing: Widget["routing"]): Promise<void> => {
  try {
    await updateDoc(doc(widgetsCollection(), widgetId), {
      routing,
      updatedAt: Timestamp.now()
    });
  } catch (error) {
    console.error('Error updating widget routing:', error);
    if (error instanceof FirestoreError || error instanceof FirebaseError) {
      throw error;
    } else {
      throw new WidgetError('Failed to update widget routing due to an unexpected error', 'unknown');
    }
  }
};

// Increment widget stats
export const incrementWidgetStats = async (widgetId: string, stat: 'views' | 'interactions' | 'leads'): Promise<void> => {
  try {
    const widgetRef = doc(widgetsCollection(), widgetId);
    const widgetDoc = await getDoc(widgetRef);
    
    if (!widgetDoc.exists()) {
      throw new WidgetError('Widget not found', 'not-found');
    }
    
    const data = widgetDoc.data();
    const stats = data.stats || { views: 0, interactions: 0, leads: 0 };
    
    stats[stat] = (stats[stat] || 0) + 1;
    
    await updateDoc(widgetRef, {
      stats,
      updatedAt: Timestamp.now()
    });
  } catch (error) {
    console.error(`Error incrementing ${stat}:`, error);
    if (error instanceof WidgetError) {
      throw error;
    } else if (error instanceof FirestoreError || error instanceof FirebaseError) {
      throw new WidgetError(`Failed to increment widget stats: ${error.message}`, error.code);
    } else {
      throw new WidgetError('Failed to increment widget stats due to an unexpected error', 'unknown');
    }
  }
};
