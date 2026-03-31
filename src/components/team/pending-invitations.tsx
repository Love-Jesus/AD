import { useState, useEffect } from 'react';
import { Mail, Clock, X, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { 
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { getTeamInvitations, deleteInvitation, resendInvitation } from '@/services/invitations';
import { getCurrentUserId } from '@/services/permissions';
import { getCurrentUserTeam } from '@/services/teams';
import { toast } from '@/components/ui/use-toast';
import { Invitation } from '@/types/invitation';

interface PendingInvitationsProps {
  onInvitationChange?: () => void;
}

export function PendingInvitations({ onInvitationChange }: PendingInvitationsProps) {
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInvitations = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const userId = getCurrentUserId();
      if (!userId) {
        setError('You must be logged in to view invitations');
        setIsLoading(false);
        return;
      }

      const team = await getCurrentUserTeam(userId);
      if (!team) {
        setError('You must be part of a team to view invitations');
        setIsLoading(false);
        return;
      }

      const teamInvitations = await getTeamInvitations(team.id);
      
      // Filter for pending invitations only
      const pendingInvitations = teamInvitations.filter(
        invitation => invitation.status === 'pending'
      );
      
      setInvitations(pendingInvitations);
    } catch (err) {
      console.error('Error loading invitations:', err);
      setError('Failed to load invitations. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadInvitations();
  }, []);

  const handleCancelInvitation = async (invitationId: string, email: string) => {
    if (!confirm(`Are you sure you want to cancel the invitation for ${email}?`)) {
      return;
    }

    try {
      await deleteInvitation(invitationId);
      
      // Update local state
      setInvitations(invitations.filter(inv => inv.id !== invitationId));
      
      toast({
        title: 'Invitation cancelled',
        description: `Invitation for ${email} has been cancelled`,
      });

      // Notify parent component
      if (onInvitationChange) {
        onInvitationChange();
      }
    } catch (err) {
      console.error('Error cancelling invitation:', err);
      toast({
        title: 'Error',
        description: 'Failed to cancel invitation. Please try again.',
      });
    }
  };

  const handleResendInvitation = async (invitation: Invitation) => {
    try {
      if (!invitation.id) {
        toast({
          title: 'Error',
          description: 'Invalid invitation ID',
        });
        return;
      }

      // Use the resend invitation service
      await resendInvitation(invitation.id);
      
      toast({
        title: 'Invitation resent',
        description: `A new invitation has been sent to ${invitation.email}`,
      });

      // Reload invitations to show updated status
      await loadInvitations();

      // Notify parent component
      if (onInvitationChange) {
        onInvitationChange();
      }
    } catch (err) {
      console.error('Error resending invitation:', err);
      const details = err instanceof Error ? err.message : 'Check invitation status and try again.';
      toast({
        title: 'Could not resend invitation',
        description: details,
      });
    }
  };

  const formatDate = (timestamp: unknown) => {
    if (!timestamp) return 'Unknown';
    
    try {
      // Handle Firestore Timestamp
      const timestampObj = timestamp as { toDate?: () => Date };
      const date = timestampObj.toDate ? timestampObj.toDate() : new Date(timestamp as string | number);
      return date.toLocaleDateString();
    } catch {
      return 'Unknown';
    }
  };

  const isExpired = (expiresAt: unknown) => {
    if (!expiresAt) return false;
    
    try {
      const timestampObj = expiresAt as { toDate?: () => Date };
      const expireDate = timestampObj.toDate ? timestampObj.toDate() : new Date(expiresAt as string | number);
      return expireDate < new Date();
    } catch {
      return false;
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Pending Invitations</h3>
        <div className="text-center py-4 text-muted-foreground">
          Loading invitations...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-medium">Pending Invitations</h3>
        <div className="text-center py-4 text-destructive">{error}</div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-medium">Pending Invitations</h3>
        <Button variant="outline" size="sm" onClick={loadInvitations}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {invitations.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          No pending invitations found.
        </div>
      ) : (
        <div className="border rounded-lg overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.map((invitation) => (
                <TableRow key={invitation.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      {invitation.email}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={invitation.role === 'admin' ? 'default' : 'secondary'}>
                      {invitation.role}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatDate(invitation.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      {isExpired(invitation.expiresAt) ? (
                        <Badge variant="destructive">Expired</Badge>
                      ) : (
                        <Badge variant="outline">Pending</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleResendInvitation(invitation)}
                      >
                        <RefreshCw className="h-4 w-4 mr-1" />
                        Resend
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCancelInvitation(invitation.id!, invitation.email)}
                      >
                        <X className="h-4 w-4 mr-1" />
                        Cancel
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
