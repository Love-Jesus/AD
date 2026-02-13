import { useState } from 'react';
import { Search, Star, Trash, Clock, ChevronRight } from 'lucide-react';
import { EmailType } from '@/services/microsoftMail';
import { formatDistanceToNow } from 'date-fns';

export interface EmailListProps {
  emails: EmailType[];
  onSelectEmail: (email: EmailType) => void;
  onStarEmail?: (email: EmailType, starred: boolean) => void;
  onDeleteEmail?: (email: EmailType) => void;
}

export const EmailList: React.FC<EmailListProps> = ({ 
  emails, 
  onSelectEmail,
  onStarEmail,
  onDeleteEmail
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  
  const filteredEmails = emails.filter(email => {
    const searchLower = searchQuery.toLowerCase();
    return (
      email.subject?.toLowerCase().includes(searchLower) ||
      email.snippet?.toLowerCase().includes(searchLower) ||
      email.from.email.toLowerCase().includes(searchLower) ||
      email.from.name?.toLowerCase().includes(searchLower)
    );
  });
  
  return (
    <div className="flex flex-col h-full">
      {/* Search bar */}
      <div className="p-4 border-b border-gray-800">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="search"
            placeholder="Search emails..."
            className="w-full pl-10 h-10 rounded-md border border-gray-700 bg-gray-800/50 text-gray-200 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all duration-200"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>
      
      {/* Email list */}
      <div className="flex-1 overflow-y-auto">
        {filteredEmails.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-500">
            <div className="mb-2">No emails found</div>
            {searchQuery && <div>Try a different search term</div>}
          </div>
        ) : (
          <ul className="divide-y divide-gray-800">
            {filteredEmails.map((email) => (
              <li 
                key={email.id} 
                className={`hover:bg-gray-800/50 transition-colors duration-200 cursor-pointer ${email.unread ? 'bg-gray-800/20' : ''}`}
              >
                <div className="p-4" onClick={() => onSelectEmail(email)}>
                  <div className="flex justify-between items-start mb-1">
                    <div className="font-medium truncate flex items-center gap-2 max-w-[70%]">
                      {email.unread && (
                        <div className="h-2 w-2 rounded-full bg-blue-500 flex-shrink-0"></div>
                      )}
                      <span className={`truncate ${email.unread ? 'font-semibold text-white' : 'text-gray-300'}`}>
                        {email.from.name || email.from.email}
                      </span>
                    </div>
                    <div className="text-xs text-gray-400 flex items-center gap-1 flex-shrink-0">
                      <Clock className="h-3 w-3" />
                      {formatDistanceToNow(new Date(email.date), { addSuffix: true })}
                    </div>
                  </div>
                  <div className={`text-sm ${email.unread ? 'font-medium text-white' : 'text-gray-300'} mb-1 truncate`}>
                    {email.subject || '(No subject)'}
                  </div>
                  <div className="text-xs text-gray-400 truncate">
                    {email.snippet || 'No preview available'}
                  </div>
                </div>
                <div className="flex border-t border-gray-800/50">
                  {onStarEmail && (
                    <button 
                      className="flex-1 py-2 text-gray-400 hover:text-yellow-400 transition-colors duration-200 flex items-center justify-center"
                      onClick={() => onStarEmail(email, !email.starred)}
                    >
                      <Star className={`h-4 w-4 ${email.starred ? 'fill-yellow-400 text-yellow-400' : ''}`} />
                    </button>
                  )}
                  {onDeleteEmail && (
                    <button 
                      className="flex-1 py-2 text-gray-400 hover:text-red-400 transition-colors duration-200 flex items-center justify-center"
                      onClick={() => onDeleteEmail(email)}
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  )}
                  <button 
                    className="flex-1 py-2 text-gray-400 hover:text-blue-400 transition-colors duration-200 flex items-center justify-center"
                    onClick={() => onSelectEmail(email)}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
