import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase';
import { getPrimaryTeamId } from '@/services/getUserTeams';

/**
 * Check if HubSpot is connected for the current team
 */
export const isAuthenticated = async (): Promise<boolean> => {
  const teamId = await getPrimaryTeamId();
  if (!teamId) return false;
  const teamSnap = await getDoc(doc(db, 'teams', teamId));
  const data = teamSnap.data();
  return !!(data?.hubspot_connection_id || data?.hubspot_connected);
};

/**
 * Connect to HubSpot using server-side OAuth
 */
export const connectHubSpot = async (): Promise<void> => {
  const teamId = await getPrimaryTeamId();
  if (!teamId) {
    throw new Error('No team found');
  }

  const getAuthUrl = httpsCallable(functions, 'getHubSpotAuthUrl');
  const result = await getAuthUrl({ teamId });
  const data = result.data as { auth_url?: string };
  const authUrl = data.auth_url;

  if (!authUrl) {
    throw new Error('Missing auth URL');
  }

  const popup = window.open(authUrl, 'hubspotOAuth', 'width=600,height=700');
  if (!popup) {
    throw new Error('Popup blocked');
  }

  await new Promise<void>((resolve, reject) => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.data.type !== 'hubspot-oauth') return;
      window.removeEventListener('message', handleMessage);

      if (event.data.error) {
        reject(new Error(event.data.error));
        return;
      }

      const connectionId = event.data.connection_id as string | undefined;
      if (!connectionId) {
        reject(new Error('Missing connection_id'));
        return;
      }

      try {
        await updateDoc(doc(db, 'teams', teamId), {
          hubspot_connection_id: connectionId,
          hubspot_connected: true,
          hubspot_connected_at: new Date().toISOString()
        });
        resolve();
      } catch (err) {
        reject(err as Error);
      }
    };

    window.addEventListener('message', handleMessage);

    const timeout = setTimeout(() => {
      window.removeEventListener('message', handleMessage);
      reject(new Error('OAuth timeout'));
    }, 300000);

    const cleanup = () => clearTimeout(timeout);
    popup.addEventListener('beforeunload', cleanup);
  });
};

/**
 * Disconnect HubSpot by clearing the team connection reference
 */
export const disconnect = async (): Promise<void> => {
  const teamId = await getPrimaryTeamId();
  if (!teamId) {
    throw new Error('No team found');
  }

  await updateDoc(doc(db, 'teams', teamId), {
    hubspot_connection_id: null,
    hubspot_connected: false,
    hubspot_connected_at: null,
    hubspot_hub_id: null,
    hubspot_hub_domain: null
  });
};
