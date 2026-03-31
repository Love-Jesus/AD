import { useState } from 'react';
import { Mail, Inbox, Send as SendIcon, Trash, Star, RefreshCw, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmailList } from './EmailList';
import { EmailThread } from './EmailThread';
import { EmailComposer } from './EmailComposer';
import { useEmailIntegration } from '@/hooks/useEmailIntegration';
import { toUserFacingEmailSendMessage } from '@/services/email-error-map';

export const EmailPanel = () => {
  const [activeFolder, setActiveFolder] = useState<'inbox' | 'sent' | 'starred' | 'trash'>('inbox');
  const [isComposing, setIsComposing] = useState(false);
  const emailIntegration = useEmailIntegration();
  
  const handleComposeNew = () => {
    emailIntegration.composeEmail();
    setIsComposing(true);
  };
  
  const handleCloseCompose = () => {
    setIsComposing(false);
  };
  
  const handleSendEmail = async (emailData: {
    to: { name?: string; email: string }[];
    cc?: { name?: string; email: string }[];
    bcc?: { name?: string; email: string }[];
    subject: string;
    body: string;
    attachments?: File[];
    threadId?: string;
    inReplyTo?: string;
    fromAlias?: string;
  }) => {
    const success = await emailIntegration.sendEmail(emailData);
    if (!success) {
      throw new Error(emailIntegration.error || toUserFacingEmailSendMessage(undefined));
    }
    if (success) {
      setIsComposing(false);
    }
    return success;
  };
  
  return (
    <div className="flex flex-col h-full">
      {/* Email Header */}
      <div className="p-4 border-b border-gray-800 flex justify-between items-center">
        <h2 className="text-xl font-semibold flex items-center gap-2">
          <Mail className="h-5 w-5" />
          <span>Email</span>
        </h2>
        <div className="flex items-center gap-2">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => emailIntegration.refreshEmails()}
            className="bg-gray-800/50 hover:bg-gray-700 text-gray-200"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Button 
            variant="default" 
            size="sm" 
            onClick={handleComposeNew}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            <Plus className="h-4 w-4 mr-2" />
            Compose
          </Button>
        </div>
      </div>
      
      {/* Email Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="w-48 border-r border-gray-800 p-4">
          <nav className="space-y-1">
            <button 
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md transition-colors ${activeFolder === 'inbox' ? 'bg-blue-600/20 text-blue-400' : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-200'}`}
              onClick={() => setActiveFolder('inbox')}
            >
              <Inbox className="h-4 w-4" />
              <span>Inbox</span>
              {emailIntegration.unreadCount > 0 && (
                <span className="ml-auto bg-blue-600 text-white text-xs rounded-full px-2 py-0.5">
                  {emailIntegration.unreadCount}
                </span>
              )}
            </button>
            <button 
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md transition-colors ${activeFolder === 'sent' ? 'bg-blue-600/20 text-blue-400' : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-200'}`}
              onClick={() => setActiveFolder('sent')}
            >
              <SendIcon className="h-4 w-4" />
              <span>Sent</span>
            </button>
            <button 
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md transition-colors ${activeFolder === 'starred' ? 'bg-blue-600/20 text-blue-400' : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-200'}`}
              onClick={() => setActiveFolder('starred')}
            >
              <Star className="h-4 w-4" />
              <span>Starred</span>
            </button>
            <button 
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md transition-colors ${activeFolder === 'trash' ? 'bg-blue-600/20 text-blue-400' : 'text-gray-400 hover:bg-gray-800/50 hover:text-gray-200'}`}
              onClick={() => setActiveFolder('trash')}
            >
              <Trash className="h-4 w-4" />
              <span>Trash</span>
            </button>
          </nav>
        </div>
        
        {/* Main Content */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {isComposing ? (
            <EmailComposer 
              onClose={handleCloseCompose} 
              onSend={handleSendEmail}
              initialData={emailIntegration.draftEmail}
              mailboxId={emailIntegration.mailboxId}
            />
          ) : emailIntegration.selectedEmail ? (
            <EmailThread 
              email={emailIntegration.selectedEmail} 
              onReply={() => {
                if (emailIntegration.selectedEmail) {
                  emailIntegration.replyToEmail(emailIntegration.selectedEmail);
                  setIsComposing(true);
                }
              }}
              onForward={() => {
                if (emailIntegration.selectedEmail) {
                  emailIntegration.forwardEmail(emailIntegration.selectedEmail);
                  setIsComposing(true);
                }
              }}
              onDelete={() => {
                if (emailIntegration.selectedEmail) {
                  emailIntegration.deleteEmail(emailIntegration.selectedEmail);
                }
              }}
              onBack={() => emailIntegration.selectEmail(null)}
            />
          ) : (
            <EmailList 
              emails={emailIntegration.emails.filter(email => {
                // For now, we'll use a simplified filtering logic based on available properties
                if (activeFolder === 'inbox') return true; // Show all emails in inbox for now
                if (activeFolder === 'sent') return false; // No sent emails for now
                if (activeFolder === 'starred') return email.starred;
                if (activeFolder === 'trash') return false; // No trash emails for now
                return true;
              })}
              onSelectEmail={emailIntegration.selectEmail}
              onDeleteEmail={emailIntegration.deleteEmail}
              onStarEmail={emailIntegration.starEmail}
            />
          )}
        </div>
      </div>
    </div>
  );
};
