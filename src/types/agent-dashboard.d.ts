import '@/services/agentHandover';

// Extend the AgentSession interface to include additional properties
declare module '@/services/agentHandover' {
  interface AgentSession {
    tags?: string[];
    priority?: 'low' | 'medium' | 'high';
    assignments?: Record<string, {
      agentId: string;
      agentName: string;
      assignedBy: string;
      assignedByName: string;
      timestamp: number;
    }>;
  }
}
