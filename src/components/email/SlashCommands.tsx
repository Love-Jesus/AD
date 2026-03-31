import React, { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Zap, Plus, Settings, Pencil, Trash2 } from 'lucide-react';

interface CannedResponse {
  id: string;
  title: string;
  content: string;
  category?: string;
  usageCount?: number;
}

interface SlashCommandsProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectResponse: (response: CannedResponse) => void;
  cannedResponses: CannedResponse[];
  onCreateNew?: (title: string, content: string) => void;
  onManageResponses?: () => void;
  onEditResponse?: (response: CannedResponse) => void;
  onDeleteResponse?: (response: CannedResponse) => void;
  position?: { top: number; left: number };
}

export const SlashCommands: React.FC<SlashCommandsProps> = ({
  isOpen,
  onClose,
  onSelectResponse,
  cannedResponses,
  onCreateNew,
  onManageResponses,
  onEditResponse,
  onDeleteResponse,
  position
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Filter responses based on search query
  const filteredResponses = cannedResponses.filter(response =>
    response.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    response.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (response.category && response.category.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  // Reset selected index when filtered responses change
  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery, filteredResponses.length]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return;

      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          setSelectedIndex(prev =>
            prev < filteredResponses.length - 1 ? prev + 1 : prev
          );
          break;
        case 'ArrowUp':
          event.preventDefault();
          setSelectedIndex(prev => prev > 0 ? prev - 1 : prev);
          break;
        case 'Enter':
          event.preventDefault();
          if (selectedIndex < filteredResponses.length) {
            onSelectResponse(filteredResponses[selectedIndex]);
            onClose();
          }
          break;
        case 'Escape':
          event.preventDefault();
          onClose();
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedIndex, filteredResponses, onSelectResponse, onClose]);

  // Handle clicks outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleResponseSelect = (response: CannedResponse) => {
    onSelectResponse(response);
    onClose();
  };

  const handleCreateNew = () => {
    if (onCreateNew && searchQuery.trim()) {
      // Create a new response with the search query as title
      onCreateNew(searchQuery.trim(), '');
    }
    onClose();
  };

  return (
    <div
      ref={containerRef}
      className="fixed z-50 min-w-[320px] max-w-[400px] overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-2xl"
      style={{
        top: position?.top || '50%',
        left: position?.left || '50%',
        transform: position ? 'translate(0, 0)' : 'translate(-50%, -50%)'
      }}
    >
      {/* Header */}
      <div className="border-b border-border bg-muted/30 p-3">
        <div className="flex items-center gap-2 mb-2">
          <Zap className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium text-foreground">Canned Responses</span>
        </div>
        <Input
          ref={inputRef}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search responses..."
          className="border-border bg-background text-foreground placeholder:text-muted-foreground"
        />
      </div>

      {/* Content */}
      <div className="max-h-[300px] overflow-y-auto">
        {filteredResponses.length === 0 && searchQuery.trim() ? (
          <div className="p-3 text-center text-muted-foreground">
            <div className="text-sm mb-2">No responses found</div>
            {onCreateNew && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleCreateNew}
                className="border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
              >
                <Plus className="h-3 w-3 mr-1" />
                Create "{searchQuery}"
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Responses List */}
            {filteredResponses.map((response, index) => (
              <button
                key={response.id}
                onClick={() => handleResponseSelect(response)}
                className={`w-full border-b border-border/70 p-3 text-left transition-colors hover:bg-accent/60 ${
                  index === selectedIndex ? 'bg-accent/70 text-accent-foreground' : ''
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {response.title}
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {response.content.length > 80
                        ? `${response.content.substring(0, 80)}...`
                        : response.content
                      }
                    </div>
                    {response.category && (
                      <div className="mt-1 text-xs text-primary">
                        {response.category}
                      </div>
                    )}
                  </div>
                  {response.usageCount !== undefined && response.usageCount > 0 && (
                    <div className="ml-2 flex-shrink-0 text-xs text-muted-foreground">
                      {response.usageCount} uses
                    </div>
                  )}
                </div>
                {(onEditResponse || onDeleteResponse) && (
                  <div className="mt-2 flex items-center justify-end gap-1">
                    {onEditResponse && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 border-border bg-background/60 px-2 text-xs text-foreground hover:bg-accent hover:text-accent-foreground"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onEditResponse(response);
                        }}
                      >
                        <Pencil className="h-3 w-3 mr-1" />
                        Edit
                      </Button>
                    )}
                    {onDeleteResponse && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 border-border bg-background/60 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onDeleteResponse(response);
                        }}
                      >
                        <Trash2 className="h-3 w-3 mr-1" />
                        Delete
                      </Button>
                    )}
                  </div>
                )}
              </button>
            ))}

            {/* Create New Option */}
            {onCreateNew && searchQuery.trim() && filteredResponses.length > 0 && (
              <button
                onClick={handleCreateNew}
                className={`w-full border-b border-border/70 p-3 text-left transition-colors hover:bg-accent/60 ${
                  selectedIndex === filteredResponses.length ? 'bg-accent/70 text-accent-foreground' : ''
                }`}
              >
                <div className="flex items-center gap-2 text-foreground">
                  <Plus className="h-4 w-4" />
                  <span className="text-sm">Create "{searchQuery}"</span>
                </div>
              </button>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-border bg-muted/20 p-2">
        <div className="text-xs text-muted-foreground">
          {filteredResponses.length} response{filteredResponses.length !== 1 ? 's' : ''}
        </div>
        <div className="flex items-center gap-1">
          {onManageResponses && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onManageResponses();
                onClose();
              }}
              className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <Settings className="h-3 w-3 mr-1" />
              Manage
            </Button>
          )}
          <div className="text-xs text-muted-foreground">
            ↑↓ to navigate • Enter to select • Esc to close
          </div>
        </div>
      </div>
    </div>
  );
};
