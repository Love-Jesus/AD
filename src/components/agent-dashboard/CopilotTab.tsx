import React, { useState, useRef, useEffect } from 'react';
import { Send, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { copilotService, buildCopilotContext, CopilotAction } from '@/services/copilotService';
import { AgentSession } from '@/services/agentHandover';
import { toast } from '@/components/ui/use-toast';

interface CopilotTabProps {
  currentSession: AgentSession | null;
  teamMembers: Array<{userId: string, name: string, avatar: string, online: boolean}>;
}

interface CopilotMessage {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: number;
  suggestedActions?: CopilotAction[];
}

export const CopilotTab: React.FC<CopilotTabProps> = ({
  currentSession,
  teamMembers
}) => {
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      type: 'assistant',
      content: "Hi! I'm your AI assistant. I can help you respond to customers, suggest actions, or answer questions about your conversations.\n\nWhat would you like help with?",
      timestamp: Date.now()
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lastRequestTime, setLastRequestTime] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return;

    // Rate limiting - prevent spam
    const now = Date.now();
    if (now - lastRequestTime < 2000) {
      toast({
        title: "Please wait",
        description: "Please wait a moment before sending another message"
      });
      return;
    }
    setLastRequestTime(now);

    const userMessage: CopilotMessage = {
      id: `user-${Date.now()}`,
      type: 'user',
      content: inputValue.trim(),
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    const currentQuery = inputValue.trim();
    setInputValue('');
    setIsLoading(true);

    try {
      // Build context for Copilot
      const context = await buildCopilotContext(currentSession, teamMembers);

      // Get Copilot response
      const response = await copilotService.generateResponse(currentQuery, context);

      const assistantMessage: CopilotMessage = {
        id: `assistant-${Date.now()}`,
        type: 'assistant',
        content: response.response,
        timestamp: Date.now(),
        suggestedActions: response.suggestedActions
      };

      setMessages(prev => [...prev, assistantMessage]);

    } catch (error) {
      console.error('Copilot error:', error);

      let errorContent = 'Sorry, I encountered an error. Please try again.';

      // Provide more specific error messages
      const errorMsg = error instanceof Error ? error.message : String(error);
      if (errorMsg.includes('unavailable') || errorMsg.includes('functions')) {
        errorContent = 'AI assistant is currently unavailable. Please check your connection and try again.';
      } else if (errorMsg.includes('quota') || errorMsg.includes('rate limit') || errorMsg.includes('busy')) {
        errorContent = 'AI assistant is temporarily busy. Please try again in a moment.';
      } else if (errorMsg.includes('permission') || errorMsg.includes('auth') || errorMsg.includes('logged in')) {
        errorContent = 'Authentication issue. Please refresh the page and try again.';
      } else if (errorMsg.includes('timeout') || errorMsg.includes('timed out')) {
        errorContent = 'Request timed out. Please try again.';
      }

      const errorMessageObj: CopilotMessage = {
        id: `error-${Date.now()}`,
        type: 'assistant',
        content: errorContent,
        timestamp: Date.now()
      };
      setMessages(prev => [...prev, errorMessageObj]);

      toast({
        title: "❌ Error",
        description: errorContent
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleActionClick = async (action: CopilotAction) => {
    // Check if we have a valid session for actions that require it
    const requiresSession = ['assign', 'note', 'close', 'snooze', 'priority', 'crm_update'];
    if (requiresSession.includes(action.type) && !currentSession) {
      toast({
        title: "⚠️ Session Required",
        description: "Please select a customer conversation first to use this action"
      });
      return;
    }

    // Show confirmation for sensitive actions
    if (action.requiresConfirmation) {
      const confirmed = window.confirm(`Are you sure you want to ${action.label}?\n\n${action.description}`);
      if (!confirmed) return;
    }

    try {
      // Build context for action execution
      const context = await buildCopilotContext(currentSession, teamMembers);

      // Validate action has required data for specific action types
      if (!action.value) {
        if (action.type === 'assign') {
          toast({
            title: "⚠️ Action Incomplete",
            description: "No team member was specified for assignment"
          });
          return;
        }
        if (action.type === 'note' || action.type === 'tag') {
          toast({
            title: "⚠️ Action Incomplete",
            description: `No ${action.type} content was provided`
          });
          return;
        }
      }

      // Execute the action
      const result = await copilotService.executeAction(action, context);

      toast({
        title: result.success ? "✓ Action Completed" : "✗ Action Failed",
        description: result.message
      });

      // Add confirmation message to chat
      const confirmationMessage: CopilotMessage = {
        id: `confirmation-${Date.now()}`,
        type: 'assistant',
        content: result.success 
          ? `✓ ${result.message}` 
          : `✗ ${result.message}`,
        timestamp: Date.now()
      };

      setMessages(prev => [...prev, confirmationMessage]);

    } catch (error) {
      console.error('Action execution error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      toast({
        title: "❌ Action Failed",
        description: errorMessage
      });

      // Add error message to chat
      const errorMessageObj: CopilotMessage = {
        id: `error-${Date.now()}`,
        type: 'assistant',
        content: `Failed to execute action: ${errorMessage}`,
        timestamp: Date.now()
      };
      setMessages(prev => [...prev, errorMessageObj]);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="flex flex-col h-full bg-background text-foreground">
      {/* Header */}
      <div className="p-4 border-b border-border bg-primary/5">
        <div className="flex items-center gap-3">
          <Sparkles className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">AI Copilot</h2>
          <Badge variant="secondary" className="text-xs">Beta</Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Your AI assistant for customer conversations
        </p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((message) => (
          <div key={message.id} className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] ${message.type === 'user' ? 'ml-auto' : ''}`}>
              <Card className={`${
                message.type === 'user'
                  ? 'bg-primary border-primary text-primary-foreground'
                  : 'bg-card border-border'
              }`}>
                <CardContent className="p-3">
                  <p className={`text-sm whitespace-pre-wrap leading-relaxed ${
                    message.type === 'user' ? 'text-primary-foreground' : 'text-foreground'
                  }`}>
                    {message.content}
                  </p>

                  {/* Suggested Actions - Filter out invalid actions */}
                  {message.suggestedActions && message.suggestedActions.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <p className={`text-xs font-medium ${
                        message.type === 'user' ? 'text-primary-foreground/75' : 'text-muted-foreground'
                      }`}>
                        {currentSession ? 'Suggested actions:' : '💡 Select a conversation to see actions'}
                      </p>
                      {currentSession && message.suggestedActions
                        .filter(action => 
                          action.label && 
                          action.type &&
                          !action.label.toLowerCase().includes('no session') &&
                          !action.label.toLowerCase().includes('not specified') &&
                          !action.label.toLowerCase().includes('error')
                        )
                        .map((action, index) => (
                        <Button
                          key={`${action.type}-${index}`}
                          variant="outline"
                          size="sm"
                          className={`w-full justify-start text-xs h-auto py-2 px-3 ${
                            message.type === 'user'
                              ? 'border-primary-foreground/30 bg-primary-foreground/10 hover:bg-primary-foreground/20 text-primary-foreground'
                              : 'border-border hover:bg-accent'
                          }`}
                          onClick={() => handleActionClick(action)}
                        >
                          <span className="mr-2">⚡</span>
                          <span className="flex-1 text-left">{action.label}</span>
                          {action.requiresConfirmation && (
                            <Badge 
                              variant="secondary" 
                              className="ml-2 text-xs shrink-0"
                            >
                              Confirm
                            </Badge>
                          )}
                        </Button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="max-w-[80%]">
              <Card className="bg-card border-border">
                <CardContent className="p-3">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    <span className="text-sm text-muted-foreground">Thinking...</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-4 border-t border-border bg-muted/30">
        <div className="relative">
          <Textarea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyPress}
            placeholder="Ask Copilot for help..."
            className="flex-1 min-h-[60px] max-h-[120px] resize-none bg-input border-border text-foreground placeholder-muted-foreground pr-12"
            disabled={isLoading}
          />
          <Button
            onClick={handleSendMessage}
            disabled={!inputValue.trim() || isLoading}
            size="sm"
            className="absolute right-2 bottom-2 h-8 w-8 p-0 rounded-full bg-primary hover:bg-primary/90 transition-colors shadow-sm"
          >
            {isLoading ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
          💬 Try: "Help me respond" • "Assign to Sarah" • "Add a note" • "Close this ticket"
        </p>
      </div>
    </div>
  );
};
