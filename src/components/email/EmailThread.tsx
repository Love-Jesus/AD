import { useState } from 'react';
import { ArrowLeft, Reply, Forward, Trash, ChevronDown, ChevronUp, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmailType } from '@/services/microsoftMail';
import { formatDistanceToNow } from 'date-fns';

export interface EmailThreadProps {
  email: EmailType;
  onReply: () => void;
  onForward: () => void;
  onDelete: () => void;
  onBack: () => void;
}

export const EmailThread: React.FC<EmailThreadProps> = ({
  email,
  onReply,
  onForward,
  onDelete,
  onBack
}) => {
  const [expandedEmails, setExpandedEmails] = useState<Record<string, boolean>>({
    [email.id]: true
  });
  
  const toggleExpand = (id: string) => {
    setExpandedEmails(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };
  
  return (
    <div className="flex flex-col h-full">
      {/* Email header */}
      <div className="p-4 border-b border-gray-800 flex justify-between items-center">
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            className="mr-2 text-gray-400 hover:text-white hover:bg-gray-800"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="text-lg font-semibold truncate max-w-md">{email.subject || '(No subject)'}</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={onReply}
            className="text-gray-400 hover:text-white hover:bg-gray-800"
          >
            <Reply className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onForward}
            className="text-gray-400 hover:text-white hover:bg-gray-800"
          >
            <Forward className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onDelete}
            className="text-gray-400 hover:text-red-400 hover:bg-gray-800"
          >
            <Trash className="h-4 w-4" />
          </Button>
        </div>
      </div>
      
      {/* Email content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          {/* Main email */}
          <div className="bg-gray-800/50 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-gray-700 flex justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center text-white font-semibold">
                    {email.from.name ? email.from.name.charAt(0).toUpperCase() : email.from.email.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-medium">{email.from.name || email.from.email}</div>
                    <div className="text-sm text-gray-400">{email.from.email}</div>
                  </div>
                </div>
                <div className="mt-2 text-sm text-gray-400">
                  To: {email.to.map(recipient => recipient.name || recipient.email).join(', ')}
                  {email.cc && email.cc.length > 0 && (
                    <div>Cc: {email.cc.map(recipient => recipient.name || recipient.email).join(', ')}</div>
                  )}
                </div>
              </div>
              <div className="text-sm text-gray-400 flex items-center gap-2">
                <span>{formatDistanceToNow(new Date(email.date), { addSuffix: true })}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => toggleExpand(email.id)}
                  className="text-gray-400 hover:text-white hover:bg-gray-700 h-8 w-8"
                >
                  {expandedEmails[email.id] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            
            {expandedEmails[email.id] && (
              <div className="p-4">
                {email.attachments && email.attachments.length > 0 && (
                  <div className="mb-4 p-3 bg-gray-700/50 rounded-md">
                    <div className="text-sm font-medium mb-2 flex items-center gap-1">
                      <Paperclip className="h-4 w-4" />
                      <span>Attachments ({email.attachments.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {email.attachments.map(attachment => (
                        <div
                          key={attachment.id}
                          className="flex items-center gap-2 p-2 bg-gray-700 rounded-md text-sm"
                        >
                          <Paperclip className="h-3 w-3 text-gray-400" />
                          <span className="truncate max-w-[150px]">{attachment.filename}</span>
                          <span className="text-xs text-gray-400">
                            {(attachment.size / 1024).toFixed(0)} KB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div 
                  className="prose prose-invert max-w-none"
                  dangerouslySetInnerHTML={{ __html: email.body }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
