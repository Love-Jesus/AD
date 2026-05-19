import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { User, ChevronDown, UserPlus } from 'lucide-react';
import { collection, getDocs, getDoc, doc, query, where } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { assignChatSession } from '@/services/agentHandover';
import { toast } from '@/components/ui/use-toast';
import { useTeamContext } from '@/hooks/useTeamContext';

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== 'removed' && status !== 'invited';
};

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

interface AssignmentDropdownProps {
  sessionId: string;
  widgetId: string;
  conversationId?: string;
  currentAgentId?: string;
  currentAgentName?: string;
  assignedUserId?: string;
  onAssignmentSuccess?: (agentId: string, agentName: string) => void; // Add callback for optimistic updates
}

export const AssignmentDropdown: React.FC<AssignmentDropdownProps> = ({
  sessionId,
  widgetId,
  conversationId,
  currentAgentId,
  currentAgentName,
  assignedUserId,
  onAssignmentSuccess
}) => {
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);

  // Use team context instead of localStorage
  const teamContext = useTeamContext();

  // Load teammates using the same logic as AgentDashboardPage
  const loadTeammates = useCallback(async () => {
    try {
      setLoading(true);

      if (!teamContext.currentTeamId) {
        console.warn('No team ID available for loading teammates');
        return;
      }

      console.log('Loading teammates for team:', teamContext.currentTeamId);

      const teamList: TeamMember[] = [];
      const processedUserIds = new Set<string>();

      // First, get the team owner from the teams collection
      try {
        const teamDocRef = doc(db, 'teams', teamContext.currentTeamId);
        const teamDoc = await getDoc(teamDocRef);

        if (teamDoc.exists()) {
          const teamData = teamDoc.data();
          const ownerId = teamData.ownerId;

          console.log('Found team owner:', ownerId);

          if (ownerId) {
            processedUserIds.add(ownerId);

            // Get owner's profile
            let displayName = 'Team Owner';
            let avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent('Team Owner')}&background=dc2626&color=fff&size=40`;

            try {
              const userProfileRef = doc(db, 'users', ownerId);
              const userProfileDoc = await getDoc(userProfileRef);

              if (userProfileDoc.exists()) {
                const userProfile = userProfileDoc.data();

                // Try multiple fields to get the display name
                if (userProfile.displayName && userProfile.displayName.trim()) {
                  displayName = userProfile.displayName.trim();
                } else if (userProfile.name && userProfile.name.trim()) {
                  displayName = userProfile.name.trim();
                } else if (userProfile.firstName && userProfile.lastName) {
                  displayName = `${userProfile.firstName} ${userProfile.lastName}`.trim();
                } else if (userProfile.firstName && userProfile.firstName.trim()) {
                  displayName = userProfile.firstName.trim();
                } else if (userProfile.email) {
                  // Extract name from email
                  const emailName = userProfile.email.split('@')[0];
                  displayName = emailName.replace(/[._-]/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase());
                }

                // Use photoURL if available
                if (userProfile.photoURL) {
                  avatar = userProfile.photoURL;
                } else if (displayName) {
                  // Generate avatar from name
                  const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
                  avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=dc2626&color=fff&size=40&font-size=0.6`;
                }
              }
            } catch (userError: unknown) {
              // Handle permissions error gracefully
              const error = userError as { code?: string };
              if (error?.code === 'permission-denied') {
                console.log(`No permission to access profile for owner ${ownerId}, skipping`);
                return;
              } else {
                console.error(`Error fetching owner profile for ${ownerId}:`, userError);
              }
            }

            // Only add to team list if we have a valid display name
            if (displayName) {
              teamList.push({
                id: ownerId,
                name: displayName,
                email: '',
                avatar: avatar
              });
            }
          }
        }
      } catch (teamError) {
        console.warn('Error fetching team owner:', teamError);
      }

      // Then, get team members from teamMembers collection (flat structure)
      const teamMembersRef = collection(db, 'teamMembers');
      const teamMembersQuery = query(
        teamMembersRef,
        where('teamId', '==', teamContext.currentTeamId)
      );

      const teamMembersSnapshot = await getDocs(teamMembersQuery);
      console.log('Found team members documents:', teamMembersSnapshot.docs.length);

      for (const memberDoc of teamMembersSnapshot.docs) {
        const memberData = memberDoc.data() as {
          userId: string;
          teamId: string;
          role: 'admin' | 'member';
          status?: string;
        };
        if (!isActiveTeamMemberStatus(memberData.status)) {
          continue;
        }
        const userId = memberData.userId;

        // Skip if we already processed this user (e.g., team owner)
        if (processedUserIds.has(userId)) {
          console.log('Skipping already processed user:', userId);
          continue;
        }

        console.log('Processing team member:', userId, 'with role:', memberData.role);
        processedUserIds.add(userId);

        // Get user profile for display name and avatar
        let displayName = 'Team Member';
        let avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent('Team Member')}&background=6366f1&color=fff&size=40`;

        try {
          const userProfileRef = doc(db, 'users', userId);
          const userProfileDoc = await getDoc(userProfileRef);
          if (userProfileDoc.exists()) {
            const userProfile = userProfileDoc.data();
            displayName = userProfile.displayName || userProfile.email?.split('@')[0] || 'Team Member';

            console.log('Found user profile for', userId, ':', displayName);

            // Use photoURL if available
            if (userProfile.photoURL) {
              avatar = userProfile.photoURL;
            } else {
              // Generate avatar from name
              const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
              const bgColor = memberData.role === 'admin' ? 'f59e0b' : '6366f1'; // Orange for admin, blue for member
              avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=${bgColor}&color=fff&size=40&font-size=0.6`;
            }
          } else {
            console.warn('No user profile found for:', userId);
          }
        } catch (userError) {
          console.warn(`Error fetching user profile for ${userId}:`, userError);
          // Even on error, generate a basic avatar
          avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent('TM')}&background=6b7280&color=fff&size=40`;
        }

        teamList.push({
          id: userId,
          name: displayName,
          email: '',
          avatar: avatar
        });
      }

      console.log('Final teammates list:', teamList.map(t => ({ id: t.id, name: t.name })));
      setTeamMembers(teamList);
    } catch (error) {
      console.error('Error loading teammates:', error);
    } finally {
      setLoading(false);
    }
  }, [teamContext.currentTeamId]);

  useEffect(() => {
    if (teamContext.isInitialized && teamContext.currentTeamId) {
      void loadTeammates();
    }
  }, [teamContext.isInitialized, teamContext.currentTeamId, loadTeammates]);

  const formatAssignError = (error: unknown) => {
    const asAny = error as {
      code?: string;
      message?: string;
      details?: unknown;
      customData?: { details?: unknown };
    };
    const code = asAny?.code || 'unknown';
    const details = asAny?.details || asAny?.customData?.details || null;
    const message = asAny?.message || 'Failed to assign agent.';
    return {
      code,
      message,
      details
    };
  };
  
  const handleAssign = async (agentId: string, agentName: string) => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('User not authenticated');
      
      await assignChatSession(
        widgetId,
        sessionId,
        agentId,
        'manual_assign',
        'manual_assign',
        undefined,
        { conversationId: conversationId || sessionId }
      );
      
      // Call optimistic update callback
      if (onAssignmentSuccess) {
        onAssignmentSuccess(agentId, agentName);
      }

      toast({
        title: 'Agent Assigned',
        description: `${agentName} has been assigned to this conversation`,
      });
    } catch (error) {
      const formattedError = formatAssignError(error);
      console.error('Error assigning agent:', {
        widgetId,
        sessionId,
        conversationId,
        teamId: teamContext.currentTeamId,
        ...formattedError
      });
      toast({
        title: 'Error',
        description: `Failed to assign agent (${formattedError.code}).`,
      });
    }
  };
  
  const handleSelfAssign = async () => {
    const user = auth.currentUser;
    if (!user) {
      toast({
        title: 'Error',
        description: 'You must be logged in to assign yourself',
      });
      return;
    }
    
    await handleAssign(user.uid, user.displayName || 'Agent');
  };
  
  const assignedMember = assignedUserId
    ? teamMembers.find(member => member.id === assignedUserId)
    : null;
  const displayName = currentAgentName || assignedMember?.name || (loading ? 'Loading...' : 'Unassigned');

  const effectiveAgentId = currentAgentId || assignedUserId;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button 
          variant="outline" 
          className="w-full justify-between rounded-full h-9 px-3 text-sm assignment-trigger"
          disabled={loading}
        >
          <div className="flex items-center gap-2 min-w-0">
            <User className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm assignment-name">
              {displayName}
            </span>
          </div>
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Assign To</DropdownMenuLabel>
        
        <DropdownMenuSeparator />
        
        {/* Self-assign option */}
        <DropdownMenuItem 
          onClick={handleSelfAssign}
          disabled={effectiveAgentId === auth.currentUser?.uid}
        >
          <UserPlus className="h-4 w-4 mr-2" />
          <span>Assign to me</span>
        </DropdownMenuItem>
        
        <DropdownMenuSeparator />
        
        {/* Team members */}
        {teamMembers.length > 0 ? (
          teamMembers.map(member => (
            <DropdownMenuItem
              key={member.id}
              onClick={() => handleAssign(member.id, member.name)}
              disabled={effectiveAgentId === member.id}
            >
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                  <User className="h-3 w-3 text-primary" />
                </div>
                <span>{member.name}</span>
              </div>
            </DropdownMenuItem>
          ))
        ) : (
          <div className="px-2 py-1.5 text-sm text-muted-foreground text-center">
            No team members found
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
