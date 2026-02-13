import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { User, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { getDatabase, ref, push, set, onValue, off, remove } from 'firebase/database';
import { getCurrentUserId } from '@/services/permissions';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { toast } from '@/components/ui/use-toast';
import { AnimatePresence, motion } from 'framer-motion';

interface Note {
  id: string;
  text: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  mentions?: string[];
}

interface NotesSectionProps {
  sessionId: string;
  teamId: string;
}

// Maximum characters to show before truncating
const MAX_CHARS = 150;

// Format relative time
const formatRelativeTime = (timestamp: number): string => {
  const now = Date.now();
  const diff = now - timestamp;
  
  // Less than a minute
  if (diff < 60 * 1000) {
    return 'Just now';
  }
  
  // Less than an hour
  if (diff < 60 * 60 * 1000) {
    const minutes = Math.floor(diff / (60 * 1000));
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  }
  
  // Less than a day
  if (diff < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(diff / (60 * 60 * 1000));
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  }
  
  // Less than a week
  if (diff < 7 * 24 * 60 * 60 * 1000) {
    const days = Math.floor(diff / (24 * 60 * 60 * 1000));
    return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  }
  
  // Format as date
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: true
  });
};

export const NotesSection: React.FC<NotesSectionProps> = ({ sessionId, teamId }) => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [newNote, setNewNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const notesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  
  // Check if current user is admin
  useEffect(() => {
    const checkIfAdmin = async () => {
      try {
        // This is a placeholder - implement actual admin check based on your auth system
        const userId = getCurrentUserId();
        if (!userId) return;
        
        const rtdb = getDatabase();
        const userRef = ref(rtdb, `users/${userId}`);
        onValue(userRef, (snapshot) => {
          if (snapshot.exists()) {
            const userData = snapshot.val();
            setIsAdmin(userData.role === 'admin');
          }
        }, { onlyOnce: true });
        
      } catch (error) {
        console.error('Error checking admin status:', error);
      }
    };
    
    checkIfAdmin();
  }, []);
  
  useEffect(() => {
    const loadNotes = async () => {
      setLoading(true);
      try {
        if (!teamId) {
          setNotes([]);
          setLoading(false);
          return;
        }
        const rtdb = getDatabase();
        const notesRef = ref(rtdb, `notes/${teamId}/${sessionId}`);
        
        // Set up real-time listener for notes
        const unsubscribe = onValue(notesRef, (snapshot) => {
          if (!snapshot.exists()) {
            setNotes([]);
            setLoading(false);
            return;
          }
          
          const notesData = snapshot.val();
          const notesList: Note[] = [];
          
          for (const noteId in notesData) {
            notesList.push({
              id: noteId,
              ...notesData[noteId]
            });
          }
          
          // Sort by timestamp (descending)
          setNotes(notesList.sort((a, b) => b.createdAt - a.createdAt));
          setLoading(false);
        });
        
        return () => {
          off(notesRef);
          unsubscribe();
        };
      } catch (error) {
        console.error('Error loading notes:', error);
        setLoading(false);
      }
    };
    
    loadNotes();
  }, [sessionId, teamId]);
  
  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('User not authenticated');
      
      const rtdb = getDatabase();
      const notesRef = ref(rtdb, `notes/${teamId}/${sessionId}`);
      const newNoteRef = push(notesRef);
      
      // Extract mentions from text
      const mentionRegex = /@(\w+)/g;
      const mentions: string[] = [];
      let match;
      
      while ((match = mentionRegex.exec(newNote)) !== null) {
        mentions.push(match[1]);
      }
      
      // Create note data object without mentions field initially
      const noteData: {
        text: string;
        createdBy: string;
        createdByName: string;
        createdAt: number;
        mentions?: string[];
      } = {
        text: newNote,
        createdBy: user.uid,
        createdByName: user.displayName || 'Unknown User',
        createdAt: Date.now()
      };
      
      // Only add mentions field if there are mentions
      if (mentions.length > 0) {
        noteData.mentions = mentions;
      }
      
      await set(newNoteRef, noteData);
      setNewNote('');
      
      // Scroll to the top after adding a new note
      if (notesContainerRef.current) {
        notesContainerRef.current.scrollTop = 0;
      }
      
      // Focus the input field after sending
      if (inputRef.current) {
        inputRef.current.focus();
      }
    } catch (error) {
      console.error('Error adding note:', error);
      toast({
        title: "Error",
        description: "Failed to add note. Please try again."
      });
    }
  };
  
  const handleDeleteNote = async (noteId: string) => {
    try {
      const rtdb = getDatabase();
      const noteRef = ref(rtdb, `notes/${teamId}/${sessionId}/${noteId}`);
      await remove(noteRef);
      
      toast({
        title: "Note Deleted",
        description: "The note has been removed successfully."
      });
    } catch (error) {
      console.error('Error deleting note:', error);
      toast({
        title: "Error",
        description: "Failed to delete note. Please try again."
      });
    }
  };
  
  const toggleNoteExpansion = (noteId: string) => {
    setExpandedNotes(prev => ({
      ...prev,
      [noteId]: !prev[noteId]
    }));
  };
  
  const canDeleteNote = (note: Note) => {
    const currentUserId = getCurrentUserId();
    return currentUserId === note.createdBy || isAdmin;
  };
  
  const shouldTruncate = (text: string) => {
    return text.length > MAX_CHARS;
  };
  
  const getTruncatedText = (text: string, isExpanded: boolean) => {
    if (!shouldTruncate(text) || isExpanded) {
      return text;
    }
    return text.substring(0, MAX_CHARS) + '...';
  };
  
  return (
    <div className="flex flex-col">
      <div className="flex flex-col">
        {/* Notes container with fixed height and scrolling */}
        <AnimatePresence>
          {!loading && notes.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              ref={notesContainerRef}
              className="flex-1 overflow-y-auto mb-4 space-y-3 max-h-[300px]"
              style={{ scrollBehavior: 'smooth' }}
            >
              {notes.map(note => {
                const isExpanded = expandedNotes[note.id] || false;
                const needsTruncation = shouldTruncate(note.text);
                
                return (
                  <motion.div
                    key={note.id}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-lg p-3 transition-all duration-200 group shadow-sm hover:shadow"
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-2 mb-1.5">
                        <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                          <User className="h-3 w-3 text-primary" />
                        </div>
                        <span className="text-xs font-medium">{note.createdByName}</span>
                        <span className="text-xs text-muted-foreground">
                          {formatRelativeTime(note.createdAt)}
                        </span>
                      </div>
                      
                      {canDeleteNote(note) && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={() => handleDeleteNote(note.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Delete note</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                    
                    <div className="text-sm whitespace-pre-wrap font-light leading-relaxed text-foreground/90">
                      {getTruncatedText(note.text, isExpanded)}
                    </div>
                    
                    {needsTruncation && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-1 h-6 px-2 text-xs text-muted-foreground hover:text-primary"
                        onClick={() => toggleNoteExpansion(note.id)}
                      >
                        {isExpanded ? (
                          <><ChevronUp className="h-3 w-3 mr-1" /> Show less</>
                        ) : (
                          <><ChevronDown className="h-3 w-3 mr-1" /> Show more</>
                        )}
                      </Button>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
        
        {/* Fixed input area at the bottom */}
        <div className="mt-auto">
          <Textarea
            ref={inputRef}
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Add a note..."
            className="min-h-[80px] resize-none w-full border-muted-foreground/20 focus:border-primary/30 transition-colors"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleAddNote();
              }
            }}
          />
        </div>
      </div>
    </div>
  );
};
