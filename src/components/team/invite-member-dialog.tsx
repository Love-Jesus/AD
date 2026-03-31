import { useEffect, useMemo, useState } from 'react';
import { Check, Shield, User, X } from 'lucide-react';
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
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInviteSent?: () => void;
}

export function InviteMemberDialog({ 
  open, 
  onOpenChange,
  onInviteSent
}: InviteMemberDialogProps) {
  const [emailsInput, setEmailsInput] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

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
      setError(null);
      setIsLoading(false);
    }
  }, [open]);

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
            await createInvitation(email, team.id, role, userId, teamOwnerId);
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
      <DialogContent className="rounded-[22px] border border-border/70 bg-background p-0 shadow-[0_18px_48px_-36px_rgba(15,23,42,0.28)] sm:max-w-[520px]">
        <DialogClose className="absolute right-4 top-4 z-10 inline-flex h-5 w-5 items-center justify-center p-0 text-muted-foreground transition hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none">
          <X className="h-4 w-4" strokeWidth={2.25} />
          <span className="sr-only">Close</span>
        </DialogClose>
        <div className="border-b border-border/70 bg-[linear-gradient(180deg,rgba(248,250,252,0.9),rgba(248,250,252,0.55))] px-5 pb-3 pt-5 dark:bg-[linear-gradient(180deg,rgba(15,23,42,0.95),rgba(15,23,42,0.72))]">
          <DialogHeader className="space-y-2 text-left">
            <DialogTitle className="pr-10 text-[22px] font-semibold tracking-[-0.03em] text-foreground">
              Invite people
            </DialogTitle>
            <DialogDescription className="max-w-[40ch] pr-8 text-sm leading-6 text-muted-foreground">
              Paste one or many email addresses. We will clean duplicates automatically and send each person the same role.
            </DialogDescription>
          </DialogHeader>
        </div>

        <form onSubmit={handleSubmit} className="flex max-h-[min(78vh,680px)] flex-col">
          <div className="grid min-h-0 gap-4 overflow-y-auto px-5 py-4">
            <div className="grid gap-2.5">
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
                className="min-h-[96px] rounded-2xl border-border/70 bg-muted/20 px-4 py-3 text-sm leading-6 shadow-none focus-visible:ring-1"
                required
              />
              <p className="text-xs leading-5 text-muted-foreground">
                Separate with commas, spaces, semicolons, or line breaks. Bulk free-text entry is supported.
              </p>

              {(validEmails.length > 0 || invalidEmails.length > 0) && (
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                      Invite preview
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {validEmails.length} valid
                      {invalidEmails.length > 0 ? `, ${invalidEmails.length} invalid` : ''}
                    </p>
                  </div>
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

            <div className="grid gap-2.5">
              <Label className="text-sm font-medium text-foreground">Role</Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setRole('member')}
                  className={cn(
                    'group rounded-[18px] border px-4 py-3 text-left transition',
                    role === 'member'
                      ? 'border-foreground/15 bg-muted/35'
                      : 'border-border/70 bg-background hover:bg-muted/20'
                  )}
                  aria-pressed={role === 'member'}
                >
                  <div className="mb-2.5 flex items-start justify-between gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-muted text-muted-foreground transition group-hover:text-foreground">
                      <User className="h-4 w-4" />
                    </div>
                    <span
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full border transition',
                        role === 'member'
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-background text-transparent'
                      )}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <span className="block font-medium text-foreground">Member</span>
                  <span className="mt-1 block text-sm leading-5 text-muted-foreground">
                    Standard workspace access for daily collaboration.
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setRole('admin')}
                  className={cn(
                    'group rounded-[18px] border px-4 py-3 text-left transition',
                    role === 'admin'
                      ? 'border-foreground/15 bg-muted/35'
                      : 'border-border/70 bg-background hover:bg-muted/20'
                  )}
                  aria-pressed={role === 'admin'}
                >
                  <div className="mb-2.5 flex items-start justify-between gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-muted text-muted-foreground transition group-hover:text-foreground">
                      <Shield className="h-4 w-4" />
                    </div>
                    <span
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full border transition',
                        role === 'admin'
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-background text-transparent'
                      )}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <span className="block font-medium text-foreground">Admin</span>
                  <span className="mt-1 block text-sm leading-5 text-muted-foreground">
                    Can manage workspace members, roles, and team settings.
                  </span>
                </button>
              </div>
            </div>

            {(invalidEmails.length > 0 || error) && (
              <div className="rounded-2xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error ?? `Invalid email: ${invalidEmails[0]}`}
              </div>
            )}

            <div className="rounded-2xl border border-border/70 bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
              Everyone in this batch receives the same role. If you need mixed roles, send a second invite batch.
            </div>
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
