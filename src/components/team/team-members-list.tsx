import { useState, useEffect } from 'react';
import { MoreHorizontal, UserPlus, Shield, User, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { InviteMemberDialog } from './invite-member-dialog';
import { PendingInvitations } from './pending-invitations';
import { getTeamMembers, updateTeamMemberRole, removeTeamMember, TeamMember } from '@/services/teamMembers';
import { getCurrentUserId, currentUserHasPermission, Permission } from '@/services/permissions';
import { getCurrentUserTeam } from '@/services/teams';
import { getUserProfiles, UserProfile, getUserProfile } from '@/services/users';
import { toast } from '@/components/ui/use-toast';
import { Toaster } from '@/components/ui/use-toast';

interface TeamMemberWithUser extends TeamMember {
  user: {
    id: string;
    displayName: string;
    email: string;
    photoURL?: string;
  };
}

interface Team {
  id: string;
  name: string;
  ownerId: string;
  createdAt: any;
}

export function TeamMembersList() {
  const [members, setMembers] = useState<TeamMemberWithUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [canInvite, setCanInvite] = useState(false);
  const [canManageMembers, setCanManageMembers] = useState(false);
  const [canChangeRoles, setCanChangeRoles] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [, setCurrentUserProfile] = useState<UserProfile | null>(null);
  const [, setIsEmptyTeam] = useState(false);
  const [team, setTeam] = useState<Team | null>(null);

  // Load team members
  const loadTeamMembers = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const userId = getCurrentUserId();
      setCurrentUserId(userId);
      
      if (!userId) {
        setError('You must be logged in to view team members');
        setIsLoading(false);
        return;
      }

      console.log('Loading team members for user:', userId);

      const teamData = await getCurrentUserTeam(userId);
      if (!teamData) {
        setError('You must be part of a team to view team members');
        setIsLoading(false);
        return;
      }

      setTeam(teamData);
      console.log('Found team:', teamData.id, 'owned by:', teamData.ownerId);
      
      // Check permissions
      try {
        const canInviteMembers = await currentUserHasPermission(teamData.id, Permission.INVITE_MEMBER);
        const canChangeRoles = await currentUserHasPermission(teamData.id, Permission.CHANGE_MEMBER_ROLE);
        const canRemoveMembers = await currentUserHasPermission(teamData.id, Permission.REMOVE_MEMBER);

        setCanInvite(canInviteMembers);
        setCanManageMembers(canChangeRoles || canRemoveMembers);
        setCanChangeRoles(canChangeRoles);

        console.log('Permissions - Invite:', canInviteMembers, 'Manage:', canChangeRoles || canRemoveMembers, 'Change Roles:', canChangeRoles);
        console.log('Team data:', teamData);
        console.log('Current user ID:', userId);
        console.log('Is owner?', teamData.ownerId === userId);
      } catch (permissionError) {
        console.warn('Error checking permissions:', permissionError);
        // For team owners, default to true if permission check fails
        const isOwner = teamData.ownerId === userId;
        setCanInvite(isOwner);
        setCanManageMembers(isOwner);
        setCanChangeRoles(isOwner);
        console.log('Defaulting permissions to:', isOwner, '(user is owner)');
      }

      // Get current user profile
      const userProfile = await getUserProfile(userId);
      setCurrentUserProfile(userProfile);

      // Get team members
      console.log('Fetching team members for team:', teamData.id);
      let teamMembers: TeamMember[];
      try {
        teamMembers = await getTeamMembers(teamData.id);
        console.log('teamMembers ok', teamMembers.length);
      } catch (e) {
        console.error('getTeamMembers failed', e);
        throw e;
      }

      // Store team owner ID for UI logic
      setCurrentUserId(userId);

      // Check if this is an empty team (only the current user or no members)
      if (teamMembers.length <= 1) {
        setIsEmptyTeam(true);
        setMembers([]);
        setIsLoading(false);
        return;
      }

      // Get user IDs and filter out any undefined/null values
      const userIds = teamMembers
        .map(member => member.userId)
        .filter(userId => userId && typeof userId === 'string');

      if (userIds.length === 0) {
        setIsEmptyTeam(true);
        setMembers([]);
        setIsLoading(false);
        return;
      }

      // Fetch user profiles for all team members
      let userProfiles: UserProfile[];
      try {
        userProfiles = await getUserProfiles(userIds);
        console.log('getUserProfiles ok', userProfiles.length);
      } catch (e) {
        console.error('getUserProfiles failed', e);
        throw e;
      }
      
      // Create a map of userId to user profile for quick lookup
      const userProfileMap = new Map<string, UserProfile>();
      userProfiles.forEach(profile => {
        userProfileMap.set(profile.uid, profile);
      });
      
      // Combine team member data with user profiles
      const membersWithUsers: TeamMemberWithUser[] = teamMembers
        .filter(member => member.userId && userProfileMap.has(member.userId))
        .map(member => {
          const userProfile = userProfileMap.get(member.userId);
          return {
            ...member,
            user: {
              id: member.userId,
              displayName: userProfile?.displayName || 'Unknown User',
              email: userProfile?.email || 'unknown@example.com',
              photoURL: undefined // Add photoURL support later if needed
            }
          };
        });
      
      setMembers(membersWithUsers);
      console.log('Successfully loaded team members:', membersWithUsers.length);
    } catch (err) {
      console.error('Error loading team members:', err);
      
      // Provide more specific error messages
      let errorMessage = 'Failed to load team members. Please try again.';
      if (err instanceof Error) {
        if (err.message.includes('permissions')) {
          errorMessage = 'You don\'t have permission to view team members. Please contact your team administrator.';
        } else if (err.message.includes('Missing or insufficient permissions')) {
          errorMessage = 'Permission denied. This might be a temporary issue - please try refreshing the page.';
        }
      }
      
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTeamMembers();
  }, []);

  const handleRoleChange = async (userId: string, newRole: 'admin' | 'member') => {
    try {
      await updateTeamMemberRole(userId, newRole);
      
      // Update local state
      setMembers(members.map(member => 
        member.userId === userId 
          ? { ...member, role: newRole } 
          : member
      ));
      
      toast({
        title: 'Role updated',
        description: `User role has been updated to ${newRole}`,
      });
    } catch (err) {
      console.error('Error updating role:', err);
      toast({
        title: 'Error',
        description: 'Failed to update user role. Please try again.',
      });
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!confirm('Are you sure you want to remove this team member?')) {
      return;
    }
    
    try {
      await removeTeamMember(userId);
      
      // Update local state
      setMembers(members.filter(member => member.userId !== userId));
      
      toast({
        title: 'Member removed',
        description: 'Team member has been removed successfully',
      });
    } catch (err) {
      console.error('Error removing member:', err);
      toast({
        title: 'Error',
        description: 'Failed to remove team member. Please try again.',
      });
    }
  };

  if (isLoading) {
    return <div className="text-center py-8">Loading team members...</div>;
  }

  if (error) {
    return <div className="text-center py-8 text-destructive">{error}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-semibold tracking-tight">Team Members</h2>
        {canInvite && (
          <Button onClick={() => setInviteDialogOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" />
            Invite Member
          </Button>
        )}
      </div>
      
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-muted/40">
              <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">User</th>
              <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Role</th>
              <th className="text-left px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Status</th>
              <th className="text-right px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {members.map((member) => (
              <tr key={member.userId} className="bg-transparent transition hover:bg-muted/50">
                <td className="px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-muted flex items-center justify-center">
                      {member.user.photoURL ? (
                        <img 
                          src={member.user.photoURL} 
                          alt={member.user.displayName} 
                          className="h-9 w-9 rounded-full object-cover"
                        />
                      ) : (
                        <User className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div>
                      <div className="font-medium text-foreground">{member.user.displayName}</div>
                      <div className="text-xs text-muted-foreground">{member.user.email}</div>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-4">
                  <div className="flex items-center gap-1">
                    {member.userId === team?.ownerId ? (
                      <>
                        <Shield className="h-4 w-4 text-amber-600" />
                        <span className="font-semibold text-amber-700 dark:text-amber-200">Owner</span>
                      </>
                    ) : member.role === 'admin' ? (
                      <>
                        <Shield className="h-4 w-4 text-foreground" />
                        <span className="text-foreground">Admin</span>
                      </>
                    ) : (
                      <>
                        <User className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Member</span>
                      </>
                    )}
                  </div>
                </td>
                <td className="px-5 py-4">
                  <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-200">
                    Active
                  </span>
                </td>
                <td className="px-5 py-4 text-right">
                  {currentUserId !== member.userId && member.userId !== team?.ownerId && canManageMembers && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Open menu</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {canChangeRoles && (
                          <DropdownMenuItem
                            onClick={() => handleRoleChange(
                              member.userId,
                              member.role === 'admin' ? 'member' : 'admin'
                            )}
                          >
                            {member.role === 'admin' ? (
                              <>
                                <User className="mr-2 h-4 w-4" />
                                <span>Change to Member</span>
                              </>
                            ) : (
                              <>
                                <Shield className="mr-2 h-4 w-4" />
                                <span>Change to Admin</span>
                              </>
                            )}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => handleRemoveMember(member.userId)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          <span>Remove from Team</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      
      {members.length === 0 && (
        <div className="text-center py-8 text-muted-foreground">
          No team members found. Invite someone to get started.
        </div>
      )}
      
      {/* Pending Invitations Section */}
      {canInvite && (
        <PendingInvitations onInvitationChange={loadTeamMembers} />
      )}
      
      <InviteMemberDialog 
        open={inviteDialogOpen} 
        onOpenChange={setInviteDialogOpen}
        onInviteSent={loadTeamMembers}
      />
      
      <Toaster />
    </div>
  );
}
