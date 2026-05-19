import { useEffect, useMemo, useState } from 'react';
import { Check, Inbox, Shield, User, X } from 'lucide-react';
import { 
  Dialog, 
  DialogClose,
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { createInvitation } from '@/services/invitations';
import { getCurrentUserId } from '@/services/permissions';
import { getCurrentUserTeam } from '@/services/teams';
import type { Team } from '@/services/teams';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInviteSent?: () => void;
  team?: Team | null;
}

export function InviteMemberDialog({ 
  open, 
  onOpenChange,
  onInviteSent,
  team
}: InviteMemberDialogProps) {
  const [emailsInput, setEmailsInput] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const teamInboxes = useMemo(
    () => (team?.teamInboxes || []).filter((inbox) => inbox?.id && inbox?.status !== 'invalid'),
    [team?.teamInboxes]
  );

  const parsedEmails = useMemo(() => {
    const unique = new Set(
      emailsInput
        .split(/[\s,;]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    );
    return Array.from(unique);
  }, [emailsInput]);

  const invalidEmails = useMemo(
    () => parsedEmails.filter((item) => !isValidEmail(item)),
    [parsedEmails]
  );
  const validEmails = useMemo(
    () => parsedEmails.filter((item) => isValidEmail(item)),
    [parsedEmails]
  );

  const previewEmails = validEmails.slice(0, 6);
  const remainingCount = Math.max(validEmails.length - previewEmails.length, 0);

  useEffect(() => {
    if (!open) {
      setEmailsInput('');
      setRole('member');
      setSelectedInboxIds([]);
      setError(null);
      setIsLoading(false);
    } else {
      setSelectedInboxIds(teamInboxes.map((inbox) => inbox.id));
    }
  }, [open, teamInboxes]);

  const toggleInbox = (inboxId: string) => {
    setSelectedInboxIds((current) =>
      current.includes(inboxId)
        ? current.filter((id) => id !== inboxId)
        : [...current, inboxId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (parsedEmails.length === 0) {
        setError('Please enter at least one email address');
        setIsLoading(false);
        return;
      }

      if (invalidEmails.length > 0) {
        setError(`Invalid email: ${invalidEmails[0]}`);
        setIsLoading(false);
        return;
      }

      if (parsedEmails.length > 50) {
        setError('You can invite up to 50 emails at once.');
        setIsLoading(false);
        return;
      }

      const userId = getCurrentUserId();
      if (!userId) {
        setError('You must be logged in to invite team members');
        setIsLoading(false);
        return;
      }

      const team = await getCurrentUserTeam(userId);
      if (!team) {
        setError('You must be part of a team to invite members');
        setIsLoading(false);
        return;
      }

      // Get the team owner ID - this is critical for security rules!
      const teamOwnerId = team.ownerId;
      if (!teamOwnerId) {
        setError('Team owner information is missing');
        setIsLoading(false);
        return;
      }

      const results = await Promise.all(
        parsedEmails.map(async (email) => {
          try {
            await createInvitation(email, team.id, role, userId, teamOwnerId, {
              teamInboxIds: selectedInboxIds
            });
            return { email, ok: true as const };
          } catch {
            return { email, ok: false as const };
          }
        })
      );

      const successCount = results.filter((item) => item.ok).length;
      const failed = results.filter((item) => !item.ok).map((item) => item.email);

      if (successCount > 0) {
        toast({
          title: successCount === 1 ? 'Invitation sent' : 'Invitations sent',
          description:
            successCount === 1
              ? `An invitation has been sent to ${results.find((item) => item.ok)?.email}.`
              : `${successCount} invitations were sent.`,
        });
      }

      if (failed.length > 0) {
        setError(
          `Failed for ${failed.length} email${failed.length > 1 ? 's' : ''}: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}`
        );
      }

      // Reset form
      if (successCount > 0) {
        setEmailsInput('');
        setRole('member');
        setSelectedInboxIds([]);
        onOpenChange(false);
        if (onInviteSent) {
          onInviteSent();
        }
      }
    } catch (err) {
      console.error('Error sending invitation:', err);
      setError(
        err instanceof Error
          ? `Could not send invitations. ${err.message}`
          : 'Could not send invitations. Check team permissions and try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[18px] border border-border/70 bg-background p-0 shadow-[0_24px_70px_-42px_rgba(15,23,42,0.42)] sm:max-w-[560px]">
        <DialogClose className="absolute right-4 top-4 z-10 inline-flex h-6 w-6 items-center justify-center border-0 bg-transparent p-0 text-muted-foreground transition hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:pointer-events-none">
          <X className="h-4 w-4" strokeWidth={2.25} />
          <span className="sr-only">Close</span>
        </DialogClose>
        <div className="border-b border-border/70 px-5 pb-4 pt-5">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="pr-10 text-[22px] font-semibold tracking-[-0.03em] text-foreground">
              Invite members
            </DialogTitle>
            <DialogDescription className="max-w-[34ch] pr-8 text-sm leading-5 text-muted-foreground">
              Add people, choose their role, and select inbox access.
            </DialogDescription>
          </DialogHeader>
        </div>

        <form onSubmit={handleSubmit} className="flex max-h-[min(78vh,660px)] flex-col">
          <div className="grid min-h-0 gap-5 overflow-y-auto px-5 py-4">
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="emails" className="text-sm font-medium text-foreground">Email addresses</Label>
                <span className="text-xs text-muted-foreground">
                  {validEmails.length}/50 valid
                </span>
              </div>
              <Textarea
                id="emails"
                placeholder="alex@company.com, sam@company.com, taylor@company.com"
                value={emailsInput}
                onChange={(e) => setEmailsInput(e.target.value)}
                className="min-h-[86px] rounded-xl border-border/70 bg-muted/15 px-3.5 py-3 text-sm leading-6 shadow-none focus-visible:ring-1"
                required
              />

              {(validEmails.length > 0 || invalidEmails.length > 0) && (
                <div className="rounded-xl border border-border/70 bg-muted/15 p-2.5">
                  <div className="flex flex-wrap gap-2">
                    {previewEmails.map((email) => (
                      <span
                        key={email}
                        className={cn(
                          'inline-flex items-center rounded-full border px-3 py-1 text-sm',
                          isValidEmail(email)
                            ? 'border-border bg-background text-foreground'
                            : 'border-destructive/30 bg-destructive/10 text-destructive'
                        )}
                      >
                        {email}
                      </span>
                    ))}
                    {remainingCount > 0 && (
                      <span className="inline-flex items-center rounded-full border border-dashed border-border bg-background px-3 py-1 text-sm text-muted-foreground">
                        +{remainingCount} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-2">
              <Label className="text-sm font-medium text-foreground">Role</Label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: 'member' as const, label: 'Member', icon: User },
                  { value: 'admin' as const, label: 'Admin', icon: Shield }
                ].map((option) => {
                  const Icon = option.icon;
                  const selected = role === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setRole(option.value)}
                      className={cn(
                        'flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition',
                        selected
                          ? 'border-foreground/20 bg-foreground text-background dark:bg-foreground dark:text-background'
                          : 'border-border/70 bg-background hover:bg-muted/20'
                      )}
                      aria-pressed={selected}
                    >
                      <span className="inline-flex items-center gap-2 text-sm font-medium">
                        <Icon className="h-4 w-4" />
                        {option.label}
                      </span>
                      <Check className={cn('h-4 w-4', selected ? 'opacity-100' : 'opacity-0')} />
                    </button>
                  );
                })}
              </div>
            </div>

            {teamInboxes.length > 0 && (
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-3">
                  <Label className="text-sm font-medium text-foreground">Inbox access</Label>
                  <button
                    type="button"
                    className="text-xs font-medium text-muted-foreground transition hover:text-foreground"
                    onClick={() =>
                      setSelectedInboxIds(
                        selectedInboxIds.length === teamInboxes.length
                          ? []
                          : teamInboxes.map((inbox) => inbox.id)
                      )
                    }
                  >
                    {selectedInboxIds.length === teamInboxes.length ? 'Clear' : 'Select all'}
                  </button>
                </div>
                <div className="grid gap-2">
                  {teamInboxes.map((inbox) => {
                    const selected = selectedInboxIds.includes(inbox.id);
                    return (
                      <button
                        key={inbox.id}
                        type="button"
                        onClick={() => toggleInbox(inbox.id)}
                        className={cn(
                          'flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition',
                          selected
                            ? 'border-foreground/20 bg-muted/35'
                            : 'border-border/70 bg-background hover:bg-muted/20'
                        )}
                        aria-pressed={selected}
                      >
                        <span className="min-w-0 inline-flex items-center gap-2">
                          <Inbox className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-foreground">
                              {inbox.name || 'Team inbox'}
                            </span>
                            {inbox.mailboxAddress && (
                              <span className="block truncate text-xs text-muted-foreground">
                                {inbox.mailboxAddress}
                              </span>
                            )}
                          </span>
                        </span>
                        <span
                          className={cn(
                            'ml-3 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition',
                            selected
                              ? 'border-foreground bg-foreground text-background'
                              : 'border-border bg-background text-transparent'
                          )}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(invalidEmails.length > 0 || error) && (
              <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                {error ?? `Invalid email: ${invalidEmails[0]}`}
              </div>
            )}
          </div>

          <DialogFooter className="sticky bottom-0 border-t border-border/70 bg-background/98 px-5 py-3 backdrop-blur">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading} className="rounded-xl">
              {isLoading ? 'Sending...' : parsedEmails.length > 1 ? 'Send Invitations' : 'Send Invitation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
