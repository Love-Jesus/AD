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
  const [isCreating, setIsCreating] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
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
        case 'Enter':
          if (isCreating) return;
          event.preventDefault();
          if (selectedIndex < filteredResponses.length) {
            onSelectResponse(filteredResponses[selectedIndex]);
            onClose();
          }
          break;
        case 'ArrowDown':
          if (isCreating) return;
          event.preventDefault();
          setSelectedIndex(prev =>
            prev < filteredResponses.length - 1 ? prev + 1 : prev
          );
          break;
        case 'ArrowUp':
          if (isCreating) return;
          event.preventDefault();
          setSelectedIndex(prev => prev > 0 ? prev - 1 : prev);
          break;
        case 'Escape':
          event.preventDefault();
          if (isCreating) {
            setIsCreating(false);
          } else {
            onClose();
          }
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCreating, selectedIndex, filteredResponses, onSelectResponse, onClose]);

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

  const startCreateNew = () => {
    setDraftTitle(searchQuery.trim());
    setDraftContent('');
    setIsCreating(true);
  };

  const handleCreateNew = () => {
    const title = draftTitle.trim();
    const content = draftContent.trim();
    if (!onCreateNew || !title || !content) return;
    onCreateNew(title, content);
    setIsCreating(false);
    onClose();
  };

  return (
    <div
      ref={containerRef}
      className="fixed z-50 min-w-[360px] max-w-[440px] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl"
      style={{
        top: position?.top || '50%',
        left: position?.left || '50%',
        transform: position ? 'translate(0, 0)' : 'translate(-50%, -50%)'
      }}
    >
      {/* Header */}
      <div className="border-b border-border bg-muted/20 p-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-semibold text-foreground">Saved replies</div>
              <div className="text-xs text-muted-foreground">Insert and edit before sending</div>
            </div>
          </div>
          {onCreateNew && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={startCreateNew}
              className="h-8 w-8 rounded-full border-0 bg-transparent p-0 text-muted-foreground shadow-none hover:bg-accent/60 hover:text-foreground"
              aria-label="Create saved reply"
              title="Create saved reply"
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}
        </div>
        <Input
          ref={inputRef}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search saved replies..."
          className="h-9 rounded-full border-border bg-background px-4 text-sm text-foreground placeholder:text-muted-foreground"
        />
      </div>

      {/* Content */}
      <div className="max-h-[360px] overflow-y-auto p-2">
        {isCreating && (
          <div className="m-1 rounded-2xl border border-border bg-card p-3 shadow-sm">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              New saved reply
            </div>
            <Input
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              placeholder="Reply name"
              className="mb-2 h-9 rounded-xl border-border bg-background text-sm"
            />
            <textarea
              value={draftContent}
              onChange={(event) => setDraftContent(event.target.value)}
              placeholder="Write the reply your team can reuse..."
              className="min-h-[96px] w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
            />
            <div className="mt-3 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreating(false)}
                className="h-8 rounded-full px-3 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleCreateNew}
                disabled={!draftTitle.trim() || !draftContent.trim()}
                className="h-8 rounded-full px-3 text-xs"
              >
                Save reply
              </Button>
            </div>
          </div>
        )}
        {filteredResponses.length === 0 && searchQuery.trim() ? (
          <div className="p-5 text-center text-muted-foreground">
            <div className="text-sm mb-2">No responses found</div>
            {onCreateNew && (
              <Button
                variant="outline"
                size="sm"
                onClick={startCreateNew}
                className="rounded-full border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
              >
                <Plus className="h-3 w-3 mr-1" />
                Create reply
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
                className={`group w-full rounded-2xl p-3 text-left transition-colors hover:bg-accent/60 ${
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
                      <div className="mt-2 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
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
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 rounded-full border-0 bg-transparent p-0 text-muted-foreground shadow-none opacity-70 hover:bg-accent/60 hover:text-foreground group-hover:opacity-100"
                        aria-label={`Edit ${response.title}`}
                        title={`Edit ${response.title}`}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onEditResponse(response);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {onDeleteResponse && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 rounded-full border-0 bg-transparent p-0 text-muted-foreground shadow-none opacity-70 hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
                        aria-label={`Delete ${response.title}`}
                        title={`Delete ${response.title}`}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onDeleteResponse(response);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                )}
              </button>
            ))}

            {/* Create New Option */}
            {onCreateNew && searchQuery.trim() && filteredResponses.length > 0 && (
              <button
                onClick={startCreateNew}
                className={`w-full rounded-2xl p-3 text-left transition-colors hover:bg-accent/60 ${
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
      <div className="flex items-center justify-between border-t border-border bg-muted/10 px-3 py-2">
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
              className="h-7 rounded-full px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <Settings className="h-3 w-3 mr-1" />
              Manage
            </Button>
          )}
          <div className="text-xs text-muted-foreground">
            Enter selects · Esc closes
          </div>
        </div>
      </div>
    </div>
  );
};
