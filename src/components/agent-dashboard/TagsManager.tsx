import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Plus, X, Check } from "lucide-react";
import { getDatabase, ref, get, set, push } from 'firebase/database';
import { auth } from '@/lib/firebase';

interface Tag {
  id: string;
  name: string;
  color: string;
  createdBy: string;
  createdAt: number;
}

interface TagsManagerProps {
  sessionId: string;
  widgetId: string;
  existingTags: string[];
  teamId: string;
}

const isPermissionDeniedError = (error: unknown): boolean => {
  const asAny = error as { code?: string; message?: string };
  if (
    typeof asAny?.code === 'string' &&
    (asAny.code.includes('permission-denied') || asAny.code.includes('permission_denied'))
  ) {
    return true;
  }
  const message = typeof asAny?.message === 'string' ? asAny.message.toLowerCase() : '';
  return (
    message.includes('permission denied') ||
    message.includes('permission_denied') ||
    message.includes('insufficient permissions')
  );
};

export const TagsManager: React.FC<TagsManagerProps> = ({
  sessionId,
  widgetId,
  existingTags = [],
  teamId
}) => {
  const [tags, setTags] = useState<Tag[]>([]);
  const [sessionTags, setSessionTags] = useState<Tag[]>([]);
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('#3B82F6'); // Default blue
  const [loading, setLoading] = useState(true);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [availableTagsLoaded, setAvailableTagsLoaded] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const sessionKeyRef = useRef<string | null>(null);
  const deniedSessionTagsRef = useRef<Set<string>>(new Set());
  const existingTagsKey = useMemo(
    () => Array.from(new Set(existingTags)).filter(Boolean).sort().join('|'),
    [existingTags]
  );

  // Predefined colors for tags
  const tagColors = [
    '#3B82F6', // Blue
    '#10B981', // Green
    '#F59E0B', // Yellow
    '#EF4444', // Red
    '#8B5CF6', // Purple
    '#EC4899', // Pink
    '#6B7280', // Gray
  ];

  useEffect(() => {
    const loadAvailableTags = async () => {
      if (!teamId) {
        setAvailableTags([]);
        setAvailableTagsLoaded(true);
        return;
      }
      try {
        console.log('Loading available tags from database...');
        const rtdb = getDatabase();
        const tagsRef = ref(rtdb, `tags/${teamId}`);
        const tagsSnapshotAll = await get(tagsRef);

        if (tagsSnapshotAll.exists()) {
          const tagsDataAll = tagsSnapshotAll.val();
          console.log('Raw tags data from database:', tagsDataAll);
          const tagsListAll: Tag[] = [];

          for (const tagId in tagsDataAll) {
            tagsListAll.push({
              id: tagId,
              ...tagsDataAll[tagId],
            });
          }

          console.log('Processed tags list:', tagsListAll);
          setAvailableTags(tagsListAll);
        } else {
          console.log('No tags found in database');
          setAvailableTags([]);
        }
      } catch (error) {
        console.error('Error loading available tags:', error);
      } finally {
        setAvailableTagsLoaded(true);
      }
    };

    loadAvailableTags();
  }, [teamId]);

  useEffect(() => {
    const loadTags = async () => {
      try {
        // Set all available tags for selection
        setTags(availableTags);

        const normalizedExistingTags = existingTagsKey ? existingTagsKey.split('|') : [];
        if (normalizedExistingTags.length > 0) {
          const fromProps = availableTags.filter((tag) => normalizedExistingTags.includes(tag.id));
          setSessionTags(fromProps);
          setLoading(false);
          setIsReady(true);
          return;
        }

        const sessionKey = `${widgetId}:${sessionId}`;
        if (deniedSessionTagsRef.current.has(sessionKey)) {
          setSessionTags([]);
          setLoading(false);
          setIsReady(true);
          return;
        }

        const rtdb = getDatabase();
        const sessionTagsRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/tags`);
        const tagsSnapshot = await get(sessionTagsRef);

        if (tagsSnapshot.exists()) {
          const tagsData = tagsSnapshot.val();
          const tagsList: string[] = Array.isArray(tagsData) ? tagsData : [];

          // Get session tags
          if (normalizedExistingTags.length > 0) {
            const sessionTagsList = availableTags.filter((tag) => normalizedExistingTags.includes(tag.id));
            setSessionTags(sessionTagsList);
          } else {
            const sessionTagsList = availableTags.filter((tag) => tagsList.includes(tag.id));
            setSessionTags(sessionTagsList);
          }
        } else {
          setSessionTags([]);
        }

      setLoading(false);
      setIsReady(true);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        const sessionKey = `${widgetId}:${sessionId}`;
        deniedSessionTagsRef.current.add(sessionKey);
        setSessionTags([]);
      } else {
        console.error('Error loading tags:', error);
      }
      setLoading(false);
      setIsReady(true);
    }
    };

    if (!availableTagsLoaded) return;

    const sessionKey = `${widgetId}:${sessionId}`;
    const isSessionChange = sessionKeyRef.current !== sessionKey;
    if (isSessionChange) {
      sessionKeyRef.current = sessionKey;
      setLoading(true);
      setIsReady(false);
    }

    if (availableTags.length > 0) {
      loadTags();
    } else {
      setLoading(false);
      setTags([]);
      setSessionTags([]);
      setIsReady(true);
    }
  }, [sessionId, widgetId, availableTags, availableTagsLoaded, existingTagsKey]);

  const handleAddTag = async (tagId: string) => {
    try {
      const rtdb = getDatabase();
      const sessionTagsRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/tags`);

      // Get existing tags
      const snapshot = await get(sessionTagsRef);
      const currentTags = snapshot.exists() ? snapshot.val() : [];

      let updatedTags: string[] = [];
      if (Array.isArray(currentTags)) {
        // Add tag if it doesn't exist
        if (!currentTags.includes(tagId)) {
          updatedTags = [...currentTags, tagId];
        } else {
          updatedTags = currentTags;
        }
      } else {
        updatedTags = [tagId];
      }

      await set(sessionTagsRef, updatedTags);

      // Update local state
      const tagToAdd = tags.find((t) => t.id === tagId);
      if (tagToAdd) {
        setSessionTags((prev) => [...prev, tagToAdd]);
      }

      setIsAddingTag(false);
    } catch (error) {
      console.error('Error adding tag:', error);
    }
  };

  const handleRemoveTag = async (tagId: string) => {
    try {
      const rtdb = getDatabase();
      const sessionTagsRef = ref(rtdb, `widget_sessions/${widgetId}/${sessionId}/tags`);

      const snapshot = await get(sessionTagsRef);
      let currentTags: string[] = [];
      if (snapshot.exists() && snapshot.val() !== null) {
        currentTags = Array.isArray(snapshot.val()) ? snapshot.val() : [];
      }

      // Remove tag
      const updatedTags = currentTags.filter((id: string) => id !== tagId);
      await set(sessionTagsRef, updatedTags);

      // Update local state
      setSessionTags((prev) => prev.filter((tag) => tag.id !== tagId));
    } catch (error) {
      console.error('Error removing tag:', error);
    }
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) return;

    try {
      const user = auth.currentUser;
      if (!user) throw new Error('User not authenticated');

      const rtdb = getDatabase();
      const tagsRef = ref(rtdb, `tags/${teamId}`);
      const newTagRef = push(tagsRef);

      const newTag = {
        name: newTagName.trim(),
        color: newTagColor,
        createdBy: user.uid,
        createdAt: Date.now(),
      };

      await set(newTagRef, newTag);

      // Add the new tag to the session
      const tagId = newTagRef.key;
      if (tagId) {
        await handleAddTag(tagId);

        // Update local state
        const createdTag: Tag = {
          id: tagId,
          ...newTag,
        };

        setTags((prev) => [...prev, createdTag]);
        setSessionTags((prev) => [...prev, createdTag]);
      }

      // Reset form
      setNewTagName('');
      setNewTagColor('#3B82F6');
      setIsAddingTag(false);
    } catch (error) {
      console.error('Error creating tag:', error);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 h-7">
        {loading ? (
          <div className="flex gap-1">
            {/* Skeleton loader mimicking tags */}
            
          </div>
        ) : sessionTags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {sessionTags.map((tag) => (
              <Badge
                key={tag.id}
                style={{ backgroundColor: tag.color, color: '#FFFFFF' }}
                className="flex items-center gap-1 px-2 py-1"
              >
                {tag.name}
                <button
                  onClick={() => handleRemoveTag(tag.id)}
                  className="ml-1 hover:bg-primary/10 rounded-full p-0.5"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        ) : isReady ? (
          <span className="text-xs text-muted-foreground flex items-center h-6">
            No tags
          </span>
        ) : (
          <span className="text-xs text-muted-foreground flex items-center h-6 opacity-0">
            No tags
          </span>
        )}

        <Popover open={isAddingTag} onOpenChange={setIsAddingTag}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="tags-add-btn" aria-label="Add tag">
              +
            </Button>
          </PopoverTrigger>
          <PopoverContent className="tags-popover">
            <div className="space-y-3">
              <h4 className="tags-popover-title">Add tag</h4>

              <div className="space-y-2">
                <h5 className="tags-popover-section">Select existing</h5>
                <div className="grid grid-cols-2 gap-1 max-h-32 overflow-y-auto">
                  {tags
                    .filter((t) => !sessionTags.some((st) => st.id === t.id))
                    .map((tag) => (
                      <Badge
                        key={tag.id}
                        style={{ backgroundColor: tag.color, color: '#FFFFFF' }}
                        className="tags-option"
                        onClick={() => handleAddTag(tag.id)}
                      >
                        {tag.name}
                        <Plus className="h-3 w-3 ml-1" />
                      </Badge>
                    ))}
                  {tags.filter((t) => !sessionTags.some((st) => st.id === t.id)).length === 0 && (
                    <span className="text-xs text-muted-foreground">No existing tags available.</span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h5 className="tags-popover-section">Create new</h5>
                <div className="space-y-2">
                  <Input
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="Tag name"
                    className="h-8"
                  />

                  <div className="flex flex-wrap gap-1">
                    {tagColors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={`tags-color-swatch ${
                          color === newTagColor ? 'is-active' : ''
                        }`}
                        style={{ backgroundColor: color }}
                        onClick={() => setNewTagColor(color)}
                      >
                        {color === newTagColor && <Check className="h-3 w-3 text-white" />}
                      </button>
                    ))}
                  </div>

                  <Button
                    onClick={handleCreateTag}
                    disabled={!newTagName.trim()}
                    size="sm"
                    className="w-full mt-2 tags-create-btn"
                  >
                    Create Tag
                  </Button>
                </div>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
};
