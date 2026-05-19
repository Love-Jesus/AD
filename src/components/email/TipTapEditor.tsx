import { useEditor, EditorContent } from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import Heading from '@tiptap/extension-heading';
import BulletList from '@tiptap/extension-bullet-list';
import OrderedList from '@tiptap/extension-ordered-list';
import ListItem from '@tiptap/extension-list-item';
import Blockquote from '@tiptap/extension-blockquote';
import HardBreak from '@tiptap/extension-hard-break';
import CodeBlock from '@tiptap/extension-code-block';
import BoldExtension from '@tiptap/extension-bold';
import ItalicExtension from '@tiptap/extension-italic';
import Strike from '@tiptap/extension-strike';
import Code from '@tiptap/extension-code';
import History from '@tiptap/extension-history';
import Image from '@tiptap/extension-image';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import TextAlign from '@tiptap/extension-text-align';
import Typography from '@tiptap/extension-typography';
import Mention from '@tiptap/extension-mention';
import Link from '@tiptap/extension-link';
import './TipTapEditor.css';
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Image as ImageIcon,
  CheckSquare,
  Link as LinkIcon,
  AtSign,
  Paperclip,
  Zap
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useState, useCallback, useRef, useEffect } from 'react';
import { SlashCommands } from './SlashCommands';

interface Teammate {
  userId: string;
  name: string;
  avatar: string;
  online: boolean;
}

interface CannedResponse {
  id: string;
  title: string;
  content: string;
  category?: string;
  usageCount?: number;
}

interface TipTapEditorProps {
  content: string;
  onChange: (content: string) => void;
  teammates?: Teammate[];
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  onMention?: (userId: string, name: string) => void;
  mode?: 'chat' | 'email';
  onSend?: (content?: string) => void;
  onEscape?: () => void;
  isInternal?: boolean;
  onFileUpload?: (file: File) => Promise<{ url: string, name: string }>;
  onContentEmpty?: (isEmpty: boolean) => void;
  cannedResponses?: CannedResponse[];
  onCannedResponseSelect?: (response: CannedResponse) => void;
  toolbarVariant?: 'default' | 'compact' | 'none';
}

export const TipTapEditor: React.FC<TipTapEditorProps> = ({
  content,
  onChange,
  teammates = [],
  // Removed unused placeholder prop
  className = '',
  style,
  onMention,
  mode = 'email',
  onSend,
  onEscape,
  isInternal = false,
  onFileUpload,
  onContentEmpty,
  cannedResponses = [],
  onCannedResponseSelect,
  toolbarVariant = 'default'
}) => {
  // Store reference to previous content for comparison
  const prevContentRef = useRef(content);
  const [showImageInput, setShowImageInput] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [showSlashCommands, setShowSlashCommands] = useState(false);
  const [slashCommandPosition, setSlashCommandPosition] = useState<{ top: number; left: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // Custom mention suggestion handler
  const mentionSuggestion = {
    items: ({ query }: { query: string }) => {
      const filteredTeammates = teammates
        .filter(teammate => 
          teammate.name.toLowerCase().includes(query.toLowerCase())
        )
        .slice(0, 5);
      return filteredTeammates;
    },
    render: () => {
      let popup: HTMLElement;
      let selectedIndex = 0;

      return {
        onStart: (props: { clientRect: () => DOMRect | null }) => {
          popup = document.createElement('div');
          popup.className = 'bg-gray-800 border border-gray-700 rounded-md shadow-lg overflow-hidden z-50';
          popup.style.position = 'absolute';
          
          if (props.clientRect) {
            const rect = props.clientRect();
            if (rect) {
              popup.style.left = `${rect.left}px`;
              popup.style.top = `${rect.top + rect.height}px`;
            }
          }
          
          document.body.appendChild(popup);
        },
        onUpdate: (props: { clientRect: () => DOMRect | null; items: Teammate[]; command: (item: { id: string; label: string }) => void }) => {
          if (props.clientRect) {
            const rect = props.clientRect();
            if (rect) {
              popup.style.left = `${rect.left}px`;
              popup.style.top = `${rect.top + rect.height}px`;
            }
          }
          
          popup.innerHTML = `
            <div class="py-1">
              ${props.items.length
                ? props.items.map((item: Teammate, index: number) => `
                  <button
                    class="flex items-center gap-2 w-full px-3 py-2 text-left text-sm ${index === selectedIndex ? 'bg-gray-700' : 'hover:bg-gray-700'}"
                    data-index="${index}"
                  >
                    <div class="relative">
                      <img src="${item.avatar}" class="w-6 h-6 rounded-full" onerror="this.src='https://via.placeholder.com/32'"/>
                      <div class="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ${item.online ? 'bg-green-500' : 'bg-gray-500'}"></div>
                    </div>
                    <span class="text-gray-200">${item.name}</span>
                  </button>
                `).join('')
                : '<div class="px-3 py-2 text-sm text-gray-400">No results</div>'
              }
            </div>
          `;
          
          // Add click event listeners
          popup.querySelectorAll('button').forEach(button => {
            button.addEventListener('click', () => {
              const index = parseInt(button.getAttribute('data-index') || '0');
              const item = props.items[index];
              
              // Call the command to insert the mention
              props.command({ 
                id: item.userId, 
                label: item.name 
              });
              
              // Trigger onMention callback if provided
              if (onMention) {
                onMention(item.userId, item.name);
              }
            });
          });
        },
        onKeyDown: (props: { event: KeyboardEvent; items: Teammate[]; command: (item: { id: string; label: string }) => void }) => {
          // Handle keyboard navigation
          if (props.event.key === 'ArrowDown') {
            props.event.preventDefault();
            selectedIndex = (selectedIndex + 1) % props.items.length;
            const buttons = popup.querySelectorAll('button');
            buttons.forEach((button, index) => {
              if (index === selectedIndex) {
                button.classList.add('bg-gray-700');
              } else {
                button.classList.remove('bg-gray-700');
              }
            });
            return true;
          }
          
          if (props.event.key === 'ArrowUp') {
            props.event.preventDefault();
            selectedIndex = (selectedIndex - 1 + props.items.length) % props.items.length;
            const buttons = popup.querySelectorAll('button');
            buttons.forEach((button, index) => {
              if (index === selectedIndex) {
                button.classList.add('bg-gray-700');
              } else {
                button.classList.remove('bg-gray-700');
              }
            });
            return true;
          }
          
          if (props.event.key === 'Enter' && props.items.length > 0) {
            props.event.preventDefault();
            const item = props.items[selectedIndex];
            
            // Call the command to insert the mention
            props.command({ 
              id: item.userId, 
              label: item.name 
            });
            
            // Trigger onMention callback if provided
            if (onMention) {
              onMention(item.userId, item.name);
            }
            
            return true;
          }
          
          return false;
        },
        onExit: () => {
          popup.remove();
        },
      };
    },
  };

  // Configure extensions based on mode
  const getExtensions = () => {
    const baseExtensions = [
      // Core extensions (replacing StarterKit)
      Document,
      Paragraph,
      Text,
      ...(mode === 'email' ? [Heading] : []), // Only include heading in email mode
      BulletList,
      OrderedList,
      ListItem,
      Blockquote,
      HardBreak,
      ...(mode === 'email' ? [CodeBlock] : []), // Only include code block in email mode
      BoldExtension,
      ItalicExtension,
      Strike,
      Code,
      History,

      // Additional extensions
      Image,
      Link.configure({
        openOnClick: false,
      }),
      Mention.configure({
        HTMLAttributes: {
          class: 'mention',
          style: 'color: #3b82f6; font-weight: 500;',
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        suggestion: mentionSuggestion as any,
      }),
    ];

    // Add email-specific extensions
    if (mode === 'email') {
      return [
        ...baseExtensions,
        TaskList,
        TaskItem.configure({
          nested: true,
        }),
        TextAlign.configure({
          types: ['heading', 'paragraph'],
        }),
        Typography,
      ];
    }

    return baseExtensions;
  };

  const editor = useEditor({
    extensions: getExtensions(),
    content,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      prevContentRef.current = html;
      onChange(html);
      
      // Check if content is truly empty (just empty paragraphs)
      if (onContentEmpty) {
        // This regex checks if the content is empty or just contains empty paragraphs
        const isEmpty = !html || html === '' || html === '<p></p>' || html.replace(/<p><\/p>/g, '').trim() === '';
        onContentEmpty(isEmpty);
      }
    },
    editorProps: {
      attributes: {
        class: `prose prose-invert max-w-none focus:outline-none ${mode === 'chat' ? 'min-h-[80px]' : 'min-h-[200px]'} px-4 ${mode === 'chat' ? 'py-0' : 'py-2'}`,
        style: 'height: 100%',
      },
    },
  }, [teammates]); // Add teammates as a dependency to re-initialize editor when teammates change

  useEffect(() => {
    if (!editor) return;
    const normalizedContent = content || "";
    if (normalizedContent !== prevContentRef.current && normalizedContent !== editor.getHTML()) {
      editor.commands.setContent(normalizedContent, false);
      prevContentRef.current = normalizedContent;
      onContentEmpty?.(!normalizedContent || normalizedContent === "<p></p>");
    }
  }, [content, editor, onContentEmpty]);

  // Handle key down events with proper dependency updates
  useEffect(() => {
    if (!editor) return;

    const handleKeyDown = (view: { state: { doc: { textContent: string } } }, event: KeyboardEvent) => {
      console.log('TipTap handleKeyDown triggered:', event.key, 'shiftKey:', event.shiftKey, 'mode:', mode);

      // Handle slash command trigger
      if (event.key === '/' && !event.ctrlKey && !event.metaKey) {
        console.log('🔥 SLASH COMMAND DETECTED!');
        console.log('Canned responses available:', cannedResponses.length);
        console.log('Canned responses:', cannedResponses);

        console.log('Opening slash commands - responses available');

        if (cannedResponses.length > 0) {
          console.log('✅ Opening slash commands modal');
          event.preventDefault();

          // Calculate position for slash commands popup
          if (editorRef.current) {
            const editorRect = editorRef.current.getBoundingClientRect();
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0) {
              const range = selection.getRangeAt(0);
              const rect = range.getBoundingClientRect();
              setSlashCommandPosition({
                top: rect.bottom + window.scrollY,
                left: Math.min(rect.left + window.scrollX, editorRect.right - 320) // Keep within editor bounds
              });
            }
          }

          setShowSlashCommands(true);
          return true;
        }
      }

      // Close slash commands on Escape
      if (event.key === 'Escape' && showSlashCommands) {
        setShowSlashCommands(false);
        return true;
      }

      if (event.key === 'Escape' && onEscape) {
        onEscape();
        return true;
      }

      if (mode === 'email' && event.key === 'Enter' && (event.metaKey || event.ctrlKey) && onSend) {
        const textContent = view.state.doc.textContent.trim();
        if (textContent) {
          event.preventDefault();
          const html = editor.getHTML() || '';
          onSend(html);
          editor.commands.clearContent(true);
          return true;
        }
      }

      // Handle Enter key to send message in chat mode
      if (mode === 'chat' && event.key === 'Enter' && !event.shiftKey && onSend) {
        console.log('Enter key detected in chat mode');

        // Check if the editor has meaningful content before sending
        const textContent = view.state.doc.textContent.trim();
        console.log('Content check - textContent:', textContent, 'isEmpty:', !textContent);

        if (textContent) {
          console.log('FIXED: Content found, calling onSend with content:', textContent);
          event.preventDefault();

          // Get the current HTML content from the editor
          const html = editor.getHTML() || '';
          console.log('FIXED: HTML content being sent:', html);

          // Call onSend with the actual HTML content
          onSend(html);

          // Clear the editor after sending
          editor.commands.clearContent(true);

          return true;
        } else {
          console.log('No content, preventing default but not sending');
          event.preventDefault();
          return true;
        }
      }
      return false;
    };

    // Update the editor's handleKeyDown
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        handleKeyDown,
      },
    });
  }, [editor, mode, onSend, onEscape, showSlashCommands, cannedResponses]); // Update when dependencies change

  // Effect to handle content changes from parent component - moved after editor is defined
  useEffect(() => {
    // If content was previously not empty and is now empty, force a complete reset
    if (editor && prevContentRef.current && prevContentRef.current !== '' && (content === '' || content === '<p></p>')) {
      // Clear the editor content completely
      editor.commands.clearContent(true);
    }
    
    prevContentRef.current = content;
  }, [content, editor]);

  const handleFileUpload = useCallback(async (file: File) => {
    if (!onFileUpload) {
      console.error('File upload handler not provided');
      return;
    }
    
    try {
      setIsUploading(true);
      const { url, name } = await onFileUpload(file);
      
      if (editor) {
        // If it's an image, insert it as an image
        if (file.type.startsWith('image/')) {
          editor.chain().focus().setImage({ src: url, alt: name }).run();
        } else {
          // Otherwise insert as a link
          editor
            .chain()
            .focus()
            .setLink({ href: url, target: '_blank' })
            .insertContent(name)
            .run();
        }
      }
    } catch (error) {
      console.error('Error uploading file:', error);
    } finally {
      setIsUploading(false);
    }
  }, [editor, onFileUpload]);
  
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      Array.from(e.target.files).forEach(file => {
        handleFileUpload(file);
      });
    }
  };
  
  const triggerFileUpload = () => {
    fileInputRef.current?.click();
  };
  
  const addImage = useCallback(() => {
    if (editor && imageUrl) {
      editor.chain().focus().setImage({ src: imageUrl }).run();
      setImageUrl('');
      setShowImageInput(false);
    }
  }, [editor, imageUrl]);

  const addLink = useCallback(() => {
    if (editor && linkUrl) {
      // Use the Link extension's commands
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .unsetLink()
        .run();
        
      // Then set the link in a separate command
      editor
        .chain()
        .focus()
        .setLink({ href: linkUrl })
        .run();
      
      setLinkUrl('');
      setShowLinkInput(false);
    }
  }, [editor, linkUrl]);

  const handleLinkClick = useCallback(() => {
    if (editor) {
      setShowLinkInput(true);
    }
  }, [editor]);

  // Define these callbacks outside of the conditional rendering
  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      
      if (!onFileUpload || !editor) return;
      
      const files = Array.from(event.dataTransfer.files);
      files.forEach(file => {
        handleFileUpload(file);
      });
    },
    [editor, onFileUpload, handleFileUpload]
  );
  
  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
  }, []);

  if (!editor) {
    return null;
  }

  const showToolbar = toolbarVariant !== 'none';
  const useCompactToolbar = toolbarVariant === 'compact' || (toolbarVariant === 'default' && mode === 'chat');

  return (
    <div
      className={`${mode === 'chat' ? 'border-0 bg-transparent chat-mode' : 'border border-border rounded-md bg-card'} ${isInternal ? 'internal-note' : 'normal-note'} ${className}`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      style={{
        ...(mode === 'chat' ? {backgroundColor: 'transparent', boxShadow: 'none'} : {}),
        ...style
      }}
    >
      {showToolbar && (useCompactToolbar ? (
        // Simplified toolbar for chat mode
        <div className="flex items-center gap-1 p-1 border-b border-border h-8">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={`h-6 w-6 p-0 ${editor.isActive('bold') ? 'bg-muted' : ''}`}
              aria-label="Bold"
            >
              <Bold className="h-3 w-3" />
            </Button>
            
            <Button
              variant="ghost"
              size="sm"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={`h-6 w-6 p-0 ${editor.isActive('italic') ? 'bg-muted' : ''}`}
              aria-label="Italic"
            >
              <Italic className="h-3 w-3" />
            </Button>
            
            <Button
              variant="ghost"
              size="sm"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className={`h-6 w-6 p-0 ${editor.isActive('bulletList') ? 'bg-muted' : ''}`}
              aria-label="Bullet List"
            >
              <List className="h-3 w-3" />
            </Button>
          </div>
          
          <div className="h-4 w-px bg-border mx-1"></div>
          
          <div className="flex items-center gap-1">
            {cannedResponses.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowSlashCommands(true);
                  setSlashCommandPosition(null); // Center it initially
                }}
                className="h-6 w-6 p-0"
                aria-label="Canned Responses"
              >
                <Zap className="h-3 w-3" />
              </Button>
            )}

            {onFileUpload && (
              <Button
                variant="ghost"
                size="sm"
                onClick={triggerFileUpload}
                className="h-6 w-6 p-0"
                aria-label="Upload File"
                disabled={isUploading}
              >
                <Paperclip className="h-3 w-3" />
              </Button>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => editor.chain().focus().insertContent('@').run()}
              className="h-6 w-6 p-0"
              aria-label="Mention User"
            >
              <AtSign className="h-3 w-3" />
            </Button>
          </div>
        </div>
      ) : (
        // Full toolbar for email mode
        <div className="flex flex-wrap items-center gap-1 p-2 border-b border-border">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`h-8 w-8 ${editor.isActive('bold') ? 'bg-muted' : ''}`}
            aria-label="Bold"
          >
            <Bold className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`h-8 w-8 ${editor.isActive('italic') ? 'bg-muted' : ''}`}
            aria-label="Italic"
          >
            <Italic className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`h-8 w-8 ${editor.isActive('bulletList') ? 'bg-muted' : ''}`}
            aria-label="Bullet List"
          >
            <List className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={`h-8 w-8 ${editor.isActive('orderedList') ? 'bg-muted' : ''}`}
            aria-label="Ordered List"
          >
            <ListOrdered className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            className={`h-8 w-8 ${editor.isActive('taskList') ? 'bg-muted' : ''}`}
            aria-label="Task List"
          >
            <CheckSquare className="h-4 w-4" />
          </Button>
          
          <div className="h-6 w-px bg-border mx-1"></div>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            className={`h-8 w-8 ${editor.isActive({ textAlign: 'left' }) ? 'bg-muted' : ''}`}
            aria-label="Align Left"
          >
            <AlignLeft className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            className={`h-8 w-8 ${editor.isActive({ textAlign: 'center' }) ? 'bg-muted' : ''}`}
            aria-label="Align Center"
          >
            <AlignCenter className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            className={`h-8 w-8 ${editor.isActive({ textAlign: 'right' }) ? 'bg-muted' : ''}`}
            aria-label="Align Right"
          >
            <AlignRight className="h-4 w-4" />
          </Button>
          
          <div className="h-6 w-px bg-border mx-1"></div>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLinkClick}
            className={`h-8 w-8 ${editor.isActive('link') ? 'bg-muted' : ''}`}
            aria-label="Insert Link"
          >
            <LinkIcon className="h-4 w-4" />
          </Button>
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setShowImageInput(!showImageInput)}
            className="h-8 w-8"
            aria-label="Insert Image from URL"
          >
            <ImageIcon className="h-4 w-4" />
          </Button>
          
          {onFileUpload && (
            <Button
              variant="ghost"
              size="icon"
              onClick={triggerFileUpload}
              className="h-8 w-8"
              aria-label="Upload File"
              disabled={isUploading}
            >
              <Paperclip className="h-4 w-4" />
            </Button>
          )}
          
          <Button
            variant="ghost"
            size="icon"
            onClick={() => editor.chain().focus().insertContent('@').run()}
            className="h-8 w-8"
            aria-label="Mention User"
          >
            <AtSign className="h-4 w-4" />
          </Button>
        </div>
      ))}
      
      {showImageInput && (
        <div className="p-2 border-b border-gray-700 flex items-center gap-2">
          <input
            type="text"
            placeholder="Enter image URL"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="flex-1 bg-gray-700 border border-gray-600 rounded-md px-3 py-1 text-sm text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                addImage();
              }
            }}
          />
          <Button
            variant="default"
            size="sm"
            onClick={addImage}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            Add
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowImageInput(false)}
            className="text-gray-400 hover:text-white"
          >
            Cancel
          </Button>
        </div>
      )}
      
      {showLinkInput && (
        <div className="p-2 border-b border-gray-700 flex items-center gap-2">
          <input
            type="text"
            placeholder="Enter URL"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            className="flex-1 bg-gray-700 border border-gray-600 rounded-md px-3 py-1 text-sm text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                addLink();
              }
            }}
          />
          <Button
            variant="default"
            size="sm"
            onClick={addLink}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            Add
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowLinkInput(false)}
            className="text-gray-400 hover:text-white"
          >
            Cancel
          </Button>
        </div>
      )}
      
      {/* Hidden file input for uploads */}
      {onFileUpload && (
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileInputChange}
          className="hidden"
          multiple
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
        />
      )}
      
      <EditorContent
        editor={editor}
        className={`overflow-y-auto ${mode === 'chat' ? 'editor-content-chat' : ''}`}
        style={mode === 'chat' ? { minHeight: '40px', maxHeight: '120px' } : {}}
      />

      {/* Slash Commands Modal */}
      <SlashCommands
        isOpen={showSlashCommands}
        onClose={() => setShowSlashCommands(false)}
        onSelectResponse={(response) => {
          if (editor && onCannedResponseSelect) {
            // Insert the response content at cursor position
            editor.chain().focus().insertContent(response.content).run();
            onCannedResponseSelect(response);
          }
        }}
        cannedResponses={cannedResponses}
        position={slashCommandPosition || undefined}
      />
    </div>
  );
};
