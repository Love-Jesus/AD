import { getDatabase, ref, get, set, push, update, remove, onValue, off } from 'firebase/database';
import { getCurrentUserId } from './permissions';

export interface CannedResponse {
  id: string;
  title: string;
  content: string;
  category?: string;
  usageCount?: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  teamId?: string;
}

// Get all canned responses for the current user/team
export const getCannedResponses = async (): Promise<CannedResponse[]> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      console.warn('User not authenticated');
      return [];
    }

    const rtdb = getDatabase();
    const responsesRef = ref(rtdb, `cannedResponses/${userId}`);
    const snapshot = await get(responsesRef);

    if (!snapshot.exists()) {
      return [];
    }

    const responsesData = snapshot.val();
    const responses: CannedResponse[] = [];

    for (const responseId in responsesData) {
      responses.push({
        id: responseId,
        ...responsesData[responseId]
      });
    }

    // Sort by usage count (descending) then by title
    return responses.sort((a, b) => {
      if ((b.usageCount || 0) !== (a.usageCount || 0)) {
        return (b.usageCount || 0) - (a.usageCount || 0);
      }
      return a.title.localeCompare(b.title);
    });
  } catch (error) {
    console.error('Error getting canned responses:', error);
    return [];
  }
};

// Create a new canned response
export const createCannedResponse = async (
  title: string,
  content: string,
  category?: string
): Promise<string> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      throw new Error('User not authenticated');
    }

    const rtdb = getDatabase();
    const responsesRef = ref(rtdb, `cannedResponses/${userId}`);
    const newResponseRef = push(responsesRef);

    const responseData = {
      title: title.trim(),
      content: content.trim(),
      category: category?.trim() || '',
      usageCount: 0,
      createdBy: userId,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await set(newResponseRef, responseData);

    return newResponseRef.key || '';
  } catch (error) {
    console.error('Error creating canned response:', error);
    throw error;
  }
};

// Update an existing canned response
export const updateCannedResponse = async (
  responseId: string,
  updates: Partial<Pick<CannedResponse, 'title' | 'content' | 'category'>>
): Promise<void> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      throw new Error('User not authenticated');
    }

    const rtdb = getDatabase();
    const responseRef = ref(rtdb, `cannedResponses/${userId}/${responseId}`);

    const updateData = {
      ...updates,
      updatedAt: Date.now()
    };

    await update(responseRef, updateData);
  } catch (error) {
    console.error('Error updating canned response:', error);
    throw error;
  }
};

// Delete a canned response
export const deleteCannedResponse = async (responseId: string): Promise<void> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      throw new Error('User not authenticated');
    }

    const rtdb = getDatabase();
    const responseRef = ref(rtdb, `cannedResponses/${userId}/${responseId}`);

    await remove(responseRef);
  } catch (error) {
    console.error('Error deleting canned response:', error);
    throw error;
  }
};

// Increment usage count for a canned response
export const incrementUsageCount = async (responseId: string): Promise<void> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      throw new Error('User not authenticated');
    }

    const rtdb = getDatabase();
    const responseRef = ref(rtdb, `cannedResponses/${userId}/${responseId}`);

    // Get current usage count
    const snapshot = await get(responseRef);
    if (snapshot.exists()) {
      const currentData = snapshot.val();
      const currentUsage = currentData.usageCount || 0;

      // Update with incremented count
      await update(responseRef, {
        usageCount: currentUsage + 1,
        updatedAt: Date.now()
      });
    }
  } catch (error) {
    console.error('Error incrementing usage count:', error);
    // Don't throw error for usage tracking failures
  }
};

// Listen to canned responses changes (for real-time updates)
export const listenToCannedResponses = (
  callback: (responses: CannedResponse[]) => void
): (() => void) => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      console.warn('User not authenticated');
      return () => {};
    }

    const rtdb = getDatabase();
    const responsesRef = ref(rtdb, `cannedResponses/${userId}`);

    const handleResponses = (snapshot: any) => {
      if (!snapshot.exists()) {
        callback([]);
        return;
      }

      const responsesData = snapshot.val();
      const responses: CannedResponse[] = [];

      for (const responseId in responsesData) {
        responses.push({
          id: responseId,
          ...responsesData[responseId]
        });
      }

      // Sort by usage count (descending) then by title
      const sortedResponses = responses.sort((a, b) => {
        if ((b.usageCount || 0) !== (a.usageCount || 0)) {
          return (b.usageCount || 0) - (a.usageCount || 0);
        }
        return a.title.localeCompare(b.title);
      });

      callback(sortedResponses);
    };

    onValue(responsesRef, handleResponses);

    // Return unsubscribe function
    return () => off(responsesRef, 'value', handleResponses);
  } catch (error) {
    console.error('Error setting up canned responses listener:', error);
    return () => {};
  }
};

// Get default canned responses (for new users)
export const getDefaultCannedResponses = (): Omit<CannedResponse, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>[] => {
  return [
    {
      title: "Greeting",
      content: "Hello! Thank you for reaching out. How can I help you today?",
      category: "General",
      usageCount: 0
    },
    {
      title: "Thank you for your inquiry",
      content: "Thank you for your interest! I'd be happy to provide more information about our services.",
      category: "General",
      usageCount: 0
    },
    {
      title: "Please provide more details",
      content: "Could you please provide more details about your specific needs? This will help me assist you better.",
      category: "General",
      usageCount: 0
    },
    {
      title: "Follow up",
      content: "I'm following up on our previous conversation. Do you have any questions or need additional information?",
      category: "Follow-up",
      usageCount: 0
    },
    {
      title: "Schedule a call",
      content: "Would you be available for a quick call to discuss this further? I'd love to learn more about your requirements.",
      category: "Scheduling",
      usageCount: 0
    }
  ];
};

// Initialize default canned responses for new users
export const initializeDefaultCannedResponses = async (): Promise<void> => {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      throw new Error('User not authenticated');
    }

    const existingResponses = await getCannedResponses();

    // Only initialize if user has no responses yet
    if (existingResponses.length === 0) {
      const defaults = getDefaultCannedResponses();

      for (const defaultResponse of defaults) {
        await createCannedResponse(
          defaultResponse.title,
          defaultResponse.content,
          defaultResponse.category
        );
      }

      console.log('Initialized default canned responses for user');
    }
  } catch (error) {
    console.error('Error initializing default canned responses:', error);
    // Don't throw error for initialization failures
  }
};
