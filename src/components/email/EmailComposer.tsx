import { useState, useRef, useEffect } from 'react';
import { X, Send, Paperclip, ChevronDown, ChevronUp, Minus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmailAddress } from '@/services/microsoftMail';
import { useEmailSettings } from '@/hooks/useEmailSettings';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toUserFacingEmailSendMessage } from '@/services/email-error-map';

export interface EmailComposerProps {
  initialData?: {
    to?: EmailAddress[];
    cc?: EmailAddress[];
    bcc?: EmailAddress[];
    subject?: string;
    body?: string;
    threadId?: string;
    inReplyTo?: string;
  };
  onSend: (emailData: {
    to: EmailAddress[];
    cc?: EmailAddress[];
    bcc?: EmailAddress[];
    subject: string;
    body: string;
    attachments?: File[];
    threadId?: string;
    inReplyTo?: string;
    fromAlias?: string;
  }) => Promise<boolean>;
  onClose: () => void;
  mailboxId?: string | null;
}

export const EmailComposer: React.FC<EmailComposerProps> = ({
  initialData = {},
  onSend,
  onClose,
  mailboxId = null
}) => {
  const [to, setTo] = useState<string>(initialData.to?.map(recipient => recipient.email).join(', ') || '');
  const [cc, setCc] = useState<string>(initialData.cc?.map(recipient => recipient.email).join(', ') || '');
  const [bcc, setBcc] = useState<string>(initialData.bcc?.map(recipient => recipient.email).join(', ') || '');
  const [subject, setSubject] = useState<string>(initialData.subject || '');
  const [body, setBody] = useState<string>(initialData.body || '');
  const [showCcBcc, setShowCcBcc] = useState<boolean>(Boolean(initialData.cc?.length || initialData.bcc?.length));
  const [attachments, setAttachments] = useState<File[]>([]);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [fromAlias, setFromAlias] = useState<string>('');

  const { settings: emailSettings } = useEmailSettings(mailboxId);
  const aliasOptions = (emailSettings.allowedAliases || []).filter(Boolean);
  const displayFromName = emailSettings.fromName || 'Support';
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  
  useEffect(() => {
    // Focus on the "To" field if empty, otherwise focus on the body
    if (!to) {
      document.getElementById('email-to')?.focus();
    } else {
      bodyTextareaRef.current?.focus();
    }
  }, [to]);

  useEffect(() => {
    const defaultAlias = emailSettings.defaultAlias || aliasOptions[0] || '';
    if ((!fromAlias || (fromAlias && !aliasOptions.includes(fromAlias))) && defaultAlias) {
      setFromAlias(defaultAlias);
    }
  }, [aliasOptions, emailSettings.defaultAlias, fromAlias]);
  
  const handleAddAttachment = () => {
    fileInputRef.current?.click();
  };
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setAttachments(prev => [...prev, ...newFiles]);
    }
  };
  
  const handleRemoveAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };
  
  const parseEmailAddresses = (input: string): EmailAddress[] => {
    if (!input.trim()) return [];
    
    return input.split(',').map(email => {
      const trimmedEmail = email.trim();
      const match = trimmedEmail.match(/^(.+)<(.+)>$/);
      
      if (match) {
        return {
          name: match[1].trim(),
          email: match[2].trim()
        };
      }
      
      return {
        email: trimmedEmail
      };
    });
  };
  
  const handleSend = async () => {
    // Validate email
    if (!to) {
      setError('Please specify at least one recipient');
      return;
    }
    
    setIsSending(true);
    setError(null);
    
    const emailData = {
      to: parseEmailAddresses(to),
      cc: cc ? parseEmailAddresses(cc) : undefined,
      bcc: bcc ? parseEmailAddresses(bcc) : undefined,
      subject,
      body,
      attachments,
      threadId: initialData.threadId,
      inReplyTo: initialData.inReplyTo,
      fromAlias: fromAlias || undefined
    };
    
    try {
      const success = await onSend(emailData);
      
      if (!success) {
        setError(toUserFacingEmailSendMessage(undefined));
        setIsSending(false);
      }
    } catch (err: any) {
      setError(toUserFacingEmailSendMessage(err));
      setIsSending(false);
      console.error('Error sending email:', err);
    }
  };
  
  return (
    <div className="flex flex-col h-full border border-gray-800 rounded-md bg-gray-900/50 overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-gray-800 flex justify-between items-center">
        <h3 className="text-lg font-medium">New Message</h3>
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={onClose}
          className="text-gray-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
      
      {/* Email form */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* From field */}
        <div className="flex items-center">
          <label className="w-16 text-sm text-gray-400">From:</label>
          {aliasOptions.length > 0 ? (
            <Select value={fromAlias || emailSettings.defaultAlias || aliasOptions[0]} onValueChange={setFromAlias}>
              <SelectTrigger className="h-8 flex-1 border-white/10 bg-white/5 text-xs text-slate-200">
                <SelectValue placeholder="Select from address" />
              </SelectTrigger>
              <SelectContent>
                {aliasOptions.map((alias) => (
                  <SelectItem key={alias} value={alias}>
                    {displayFromName} &lt;{alias}&gt;
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className="text-sm text-gray-200">Connected inbox</span>
          )}
        </div>

        {/* To field */}
        <div className="flex items-center">
          <label htmlFor="email-to" className="w-16 text-sm text-gray-400">To:</label>
          <input
            id="email-to"
            type="text"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="flex-1 bg-transparent border-none focus:outline-none text-gray-200"
            placeholder="recipient@example.com"
          />
          <button 
            className="text-gray-400 hover:text-white"
            onClick={() => setShowCcBcc(!showCcBcc)}
          >
            {showCcBcc ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
        
        {/* CC and BCC fields */}
        {showCcBcc && (
          <>
            <div className="flex items-center">
              <label htmlFor="email-cc" className="w-16 text-sm text-gray-400">Cc:</label>
              <input
                id="email-cc"
                type="text"
                value={cc}
                onChange={(e) => setCc(e.target.value)}
                className="flex-1 bg-transparent border-none focus:outline-none text-gray-200"
                placeholder="cc@example.com"
              />
            </div>
            <div className="flex items-center">
              <label htmlFor="email-bcc" className="w-16 text-sm text-gray-400">Bcc:</label>
              <input
                id="email-bcc"
                type="text"
                value={bcc}
                onChange={(e) => setBcc(e.target.value)}
                className="flex-1 bg-transparent border-none focus:outline-none text-gray-200"
                placeholder="bcc@example.com"
              />
            </div>
          </>
        )}
        
        {/* Subject field */}
        <div className="flex items-center">
          <label htmlFor="email-subject" className="w-16 text-sm text-gray-400">Subject:</label>
          <input
            id="email-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="flex-1 bg-transparent border-none focus:outline-none text-gray-200"
            placeholder="Subject"
          />
        </div>
        
        <hr className="border-gray-800" />
        
        {/* Body */}
        <textarea
          ref={bodyTextareaRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="w-full h-64 bg-transparent border-none focus:outline-none text-gray-200 resize-none"
          placeholder="Write your message here..."
        />
        
        {/* Attachments */}
        {attachments.length > 0 && (
          <div className="space-y-2">
            <div className="text-sm text-gray-400">Attachments:</div>
            <div className="space-y-2">
              {attachments.map((file, index) => (
                <div 
                  key={index} 
                  className="flex items-center justify-between p-2 bg-gray-800/50 rounded-md"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-gray-700 rounded flex items-center justify-center text-xs text-gray-300">
                      {file.name.split('.').pop()?.toUpperCase() || 'FILE'}
                    </div>
                    <div>
                      <div className="text-sm truncate max-w-[200px]">{file.name}</div>
                      <div className="text-xs text-gray-400">{Math.round(file.size / 1024)} KB</div>
                    </div>
                  </div>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => handleRemoveAttachment(index)}
                    className="text-gray-400 hover:text-red-400"
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        
        {/* Error message */}
        {error && (
          <div className="text-red-400 text-sm">{error}</div>
        )}
        
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          multiple
        />
      </div>
      
      {/* Footer */}
      <div className="p-4 border-t border-gray-800 flex justify-between items-center">
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleAddAttachment}
            className="bg-gray-800/50 hover:bg-gray-700 text-gray-200"
          >
            <Paperclip className="h-4 w-4 mr-1" />
            Attach
          </Button>
        </div>
        <div className="flex gap-2">
          <Button 
            variant="outline" 
            size="sm" 
            onClick={onClose}
            className="bg-gray-800/50 hover:bg-gray-700 text-gray-200"
          >
            Discard
          </Button>
          <Button 
            variant="default" 
            size="sm" 
            onClick={handleSend}
            disabled={isSending}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isSending ? (
              <div className="flex items-center gap-1">
                <div className="animate-spin h-4 w-4 border-2 border-white rounded-full border-t-transparent"></div>
                <span>Sending...</span>
              </div>
            ) : (
              <>
                <Send className="h-4 w-4 mr-1" />
                Send
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};
