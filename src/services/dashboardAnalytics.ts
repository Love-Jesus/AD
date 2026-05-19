/**
 * Real-time Dashboard Analytics Service
 * Connects to Firebase collections to provide live dashboard data
 */

import { 
  collection, 
  doc,
  query, 
  where, 
  orderBy, 
  limit, 
  getDocs, 
  onSnapshot, 
  Timestamp,
  QuerySnapshot,
  DocumentData
} from 'firebase/firestore';
import { auth, db, getAppCheckToken } from '@/lib/firebase';
import { normalizeConversationStatus } from '@/lib/conversationLifecycle';
import { getFunctionsBaseUrl } from '@/lib/runtime-config';

// Types for dashboard data
export interface DashboardMetrics {
  timestamp?: string | Date;
  lastUpdated?: any;
  totalLeads: number;
  totalInteractions: number;
  totalWidgets: number;
  activeWidgets: number;
  widgetPerformance: Array<{ name: string; interactions: number; leads: number; conversion: number }>;
  leadSources: Array<{ source: string; percentage: number }>;
  needsAttention: {
    unassigned: number;
    waitingCustomer: number;
    waitingInternal: number;
    remindersDue: number;
    breached: number;
  };

  // AI & Automation
  aiResolutionRate: MetricData;
  leadCaptureRate: MetricData;
  aiResponseAccuracy: MetricData;
  automationROI: MetricData;
  
  // Team & Operations
  demoConversionRate: MetricData;
  leadResponseTime: MetricData;
  activeConversations: MetricData;
  customerSatisfaction: MetricData;
  agentEfficiency: MetricData;
  averageResponseTime: MetricData;
  escalationRate: MetricData;
  peakHoursCoverage: MetricData;
  
  // Widget Performance
  widgetEngagementRate: MetricData;
  leadQualityScore: MetricData;
  demoBookingRate: MetricData;
  monthlyDemoGrowth: MetricData;
  
  // Charts data
  leadGenerationOverTime: TimeSeriesData[];
  botIntentAnalytics: CategoryData[];
  channelDistribution: ChannelData;
  conversionFunnel: FunnelData;
  recentActivity: ActivityData[];
}

export interface MetricData {
  value: number;
  change: number;
  target?: number;
  thresholds?: { good: number; warning: number; red: number };
  contextualInsight?: string;
  sparklineData?: Array<{ value: number }>;
}

export interface TimeSeriesData {
  month: string;
  chats: number;
  leads: number;
}

export interface CategoryData {
  name: string;
  value: number;
}

export interface ChannelData {
  aiChat: number;
  manualChat: number;
  demoRequests: number;
  callRequests: number;
}

export interface FunnelData {
  interaction: number;
  lead: number;
  demoBooked: number;
}

export interface ActivityData {
  type: string;
  company: string;
  action: string;
  timestamp: Date;
  priority: string;
}

export interface TeamMemberData {
  id: string;
  name: string;
  email: string;
  status: 'online' | 'away' | 'offline';
  role: string;
  metrics: {
    chatsHandled: number;
    avgResponseTime: number;
    satisfaction: number;
    conversionRate: number;
  };
}

class DashboardAnalyticsService {
  private teamId: string | null = null;
  private listeners: Array<() => void> = [];

  private normalizeMetric(metric: Partial<MetricData> | undefined, fallback: MetricData): MetricData {
    const value = Number(metric?.value);
    const change = Number(metric?.change);
    return {
      value: Number.isFinite(value) ? value : fallback.value,
      change: Number.isFinite(change) ? change : fallback.change,
      target: metric?.target ?? fallback.target,
      thresholds: metric?.thresholds ?? fallback.thresholds,
      contextualInsight: metric?.contextualInsight ?? fallback.contextualInsight,
      sparklineData: Array.isArray(metric?.sparklineData) ? metric.sparklineData : fallback.sparklineData
    };
  }

  private emptyMetrics(): DashboardMetrics {
    const zero: MetricData = {
      value: 0,
      change: 0,
      target: 0,
      thresholds: { good: 0, warning: 0, red: 0 },
      contextualInsight: '',
      sparklineData: []
    };

    return {
      timestamp: new Date().toISOString(),
      totalLeads: 0,
      totalInteractions: 0,
      totalWidgets: 0,
      activeWidgets: 0,
      widgetPerformance: [],
      leadSources: [],
      needsAttention: {
        unassigned: 0,
        waitingCustomer: 0,
        waitingInternal: 0,
        remindersDue: 0,
        breached: 0
      },
      aiResolutionRate: { ...zero, target: 80, thresholds: { good: 80, warning: 70, red: 60 } },
      leadCaptureRate: { ...zero, target: 20, thresholds: { good: 20, warning: 10, red: 5 } },
      aiResponseAccuracy: { ...zero, target: 95, thresholds: { good: 95, warning: 85, red: 75 } },
      automationROI: { ...zero, target: 15000, thresholds: { good: 15000, warning: 10000, red: 5000 } },
      demoConversionRate: { ...zero, target: 15, thresholds: { good: 15, warning: 10, red: 5 } },
      leadResponseTime: { ...zero, target: 30, thresholds: { good: 30, warning: 60, red: 90 } },
      activeConversations: { ...zero, target: 20, thresholds: { good: 20, warning: 30, red: 40 } },
      customerSatisfaction: { ...zero, target: 90, thresholds: { good: 90, warning: 80, red: 70 } },
      agentEfficiency: { ...zero, target: 18, thresholds: { good: 18, warning: 12, red: 8 } },
      averageResponseTime: { ...zero, target: 120, thresholds: { good: 60, warning: 90, red: 120 } },
      escalationRate: { ...zero, target: 5, thresholds: { good: 5, warning: 15, red: 25 } },
      peakHoursCoverage: { ...zero, target: 95, thresholds: { good: 95, warning: 80, red: 70 } },
      widgetEngagementRate: { ...zero, target: 20, thresholds: { good: 20, warning: 15, red: 10 } },
      leadQualityScore: { ...zero, target: 75, thresholds: { good: 75, warning: 60, red: 45 } },
      demoBookingRate: { ...zero, target: 15, thresholds: { good: 15, warning: 10, red: 5 } },
      monthlyDemoGrowth: { ...zero, target: 20, thresholds: { good: 20, warning: 10, red: 0 } },
      leadGenerationOverTime: [],
      botIntentAnalytics: [],
      channelDistribution: { aiChat: 0, manualChat: 0, demoRequests: 0, callRequests: 0 },
      conversionFunnel: { interaction: 0, lead: 0, demoBooked: 0 },
      recentActivity: []
    };
  }

  private normalizeDashboardMetrics(input: Partial<DashboardMetrics> | undefined): DashboardMetrics {
    const fallback = this.emptyMetrics();
    const source = input || {};
    return {
      ...fallback,
      ...source,
      totalLeads: Number.isFinite(Number(source.totalLeads)) ? Number(source.totalLeads) : fallback.totalLeads,
      totalInteractions: Number.isFinite(Number(source.totalInteractions)) ? Number(source.totalInteractions) : fallback.totalInteractions,
      totalWidgets: Number.isFinite(Number(source.totalWidgets)) ? Number(source.totalWidgets) : fallback.totalWidgets,
      activeWidgets: Number.isFinite(Number(source.activeWidgets)) ? Number(source.activeWidgets) : fallback.activeWidgets,
      widgetPerformance: Array.isArray(source.widgetPerformance) ? source.widgetPerformance : fallback.widgetPerformance,
      leadSources: Array.isArray(source.leadSources) ? source.leadSources : fallback.leadSources,
      needsAttention: {
        ...fallback.needsAttention,
        ...(source.needsAttention || {})
      },
      aiResolutionRate: this.normalizeMetric(source.aiResolutionRate, fallback.aiResolutionRate),
      leadCaptureRate: this.normalizeMetric(source.leadCaptureRate, fallback.leadCaptureRate),
      aiResponseAccuracy: this.normalizeMetric(source.aiResponseAccuracy, fallback.aiResponseAccuracy),
      automationROI: this.normalizeMetric(source.automationROI, fallback.automationROI),
      demoConversionRate: this.normalizeMetric(source.demoConversionRate, fallback.demoConversionRate),
      leadResponseTime: this.normalizeMetric(source.leadResponseTime, fallback.leadResponseTime),
      activeConversations: this.normalizeMetric(source.activeConversations, fallback.activeConversations),
      customerSatisfaction: this.normalizeMetric(source.customerSatisfaction, fallback.customerSatisfaction),
      agentEfficiency: this.normalizeMetric(source.agentEfficiency, fallback.agentEfficiency),
      averageResponseTime: this.normalizeMetric(source.averageResponseTime, fallback.averageResponseTime),
      escalationRate: this.normalizeMetric(source.escalationRate, fallback.escalationRate),
      peakHoursCoverage: this.normalizeMetric(source.peakHoursCoverage, fallback.peakHoursCoverage),
      widgetEngagementRate: this.normalizeMetric(source.widgetEngagementRate, fallback.widgetEngagementRate),
      leadQualityScore: this.normalizeMetric(source.leadQualityScore, fallback.leadQualityScore),
      demoBookingRate: this.normalizeMetric(source.demoBookingRate, fallback.demoBookingRate),
      monthlyDemoGrowth: this.normalizeMetric(source.monthlyDemoGrowth, fallback.monthlyDemoGrowth),
      leadGenerationOverTime: Array.isArray(source.leadGenerationOverTime) ? source.leadGenerationOverTime : fallback.leadGenerationOverTime,
      botIntentAnalytics: Array.isArray(source.botIntentAnalytics) ? source.botIntentAnalytics : fallback.botIntentAnalytics,
      channelDistribution: source.channelDistribution || fallback.channelDistribution,
      conversionFunnel: source.conversionFunnel || fallback.conversionFunnel,
      recentActivity: Array.isArray(source.recentActivity) ? source.recentActivity : fallback.recentActivity
    };
  }

  /**
   * Initialize the service with team ID
   */
  async initialize(teamId: string) {
    this.teamId = teamId;
    console.log('Dashboard Analytics initialized for team:', teamId);
  }

  /**
   * Get comprehensive dashboard metrics
   */
  async getDashboardMetrics(timePeriod: string = '30d'): Promise<DashboardMetrics> {
    if (!this.teamId) {
      throw new Error('Analytics service not initialized with team ID');
    }

    try {
      const user = auth.currentUser;
      if (!user) {
        throw new Error('Authentication required');
      }
      const token = await user.getIdToken();

      // Call the deployed Cloud Function instead of direct Firestore access
      const baseUrl = (getFunctionsBaseUrl() || 'https://us-central1-adealo-ce238.cloudfunctions.net').replace(/\/$/, '');
      const functionUrl = `${baseUrl}/getDashboardMetrics`;
      const appCheckToken = await getAppCheckToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      };
      if (appCheckToken) {
        headers['X-Firebase-AppCheck'] = appCheckToken;
      }

      const response = await fetch(`${functionUrl}?teamId=${this.teamId}&timePeriod=${timePeriod}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      
      if (!result.success) {
        throw new Error(result.error || 'Failed to fetch dashboard metrics');
      }

      console.log('Dashboard metrics fetched successfully from Cloud Function');
      return this.normalizeDashboardMetrics(result.data);
    } catch (error) {
      console.error('Error fetching dashboard metrics:', error);
      throw error; // Don't fallback to mock data - let the UI handle the error state
    }
  }


  /**
   * Get widget interactions data
   */
  private async getWidgetInteractions(dateRange: { start: Date; end: Date }) {
    const interactionsQuery = query(
      collection(db, 'widget-interactions'),
      where('teamId', '==', this.teamId),
      where('timestamp', '>=', Timestamp.fromDate(dateRange.start)),
      where('timestamp', '<=', Timestamp.fromDate(dateRange.end)),
      orderBy('timestamp', 'desc')
    );

    const snapshot = await getDocs(interactionsQuery);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  /**
   * Get leads data
   */
  private async getLeads(dateRange: { start: Date; end: Date }) {
    const leadsQuery = query(
      collection(db, 'leads'),
      where('teamId', '==', this.teamId),
      where('createdAt', '>=', Timestamp.fromDate(dateRange.start)),
      where('createdAt', '<=', Timestamp.fromDate(dateRange.end)),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(leadsQuery);
    return this.processLeadsSnapshot(snapshot);
  }

  /**
   * Set up real-time listeners for dashboard metrics
   */
  setupRealTimeListeners(callback: (metrics: Partial<DashboardMetrics>) => void): () => void {
    if (!this.teamId) {
      console.error('Cannot setup listeners: No team ID');
      return () => {};
    }

    try {
      const metricsRef = doc(db, 'dashboardMetrics', this.teamId);
      const unsubscribe = onSnapshot(
        metricsRef,
        (snapshot) => {
          if (!snapshot.exists()) return;
          callback(this.normalizeDashboardMetrics(snapshot.data() as Partial<DashboardMetrics>));
        },
        (error) => {
          console.error('❌ Dashboard metrics listener error:', error);
        }
      );

      return () => {
        console.log('🧹 Cleaning up real-time listeners');
        unsubscribe();
      };
    } catch (error) {
      console.error('❌ Error setting up real-time listeners:', error);
      return () => {};
    }
  }

  /**
   * Process leads snapshot
   */
  private processLeadsSnapshot(snapshot: QuerySnapshot<DocumentData>) {
    return snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        createdAt: data.createdAt?.toDate() || new Date(),
      };
    });
  }

  /**
   * Process chat sessions snapshot
   */
  private processChatSessionsSnapshot(snapshot: QuerySnapshot<DocumentData>) {
    return snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        createdAt: data.createdAt?.toDate() || new Date(),
        endedAt: data.endedAt?.toDate(),
      };
    });
  }

  /**
   * Process team members snapshot
   */
  private processTeamMembersSnapshot(snapshot: QuerySnapshot<DocumentData>): TeamMemberData[] {
    return snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name || data.email?.split('@')[0] || 'Unknown',
        email: data.email || '',
        status: this.calculateAgentStatus(data.lastSeen?.toDate()),
        role: data.role || 'agent',
        metrics: {
          chatsHandled: data.chatsHandled || 0,
          avgResponseTime: data.avgResponseTime || 0,
          satisfaction: data.satisfaction || 0,
          conversionRate: data.conversionRate || 0,
        }
      };
    });
  }

  /**
   * Calculate agent status based on last seen
   */
  private calculateAgentStatus(lastSeen?: Date): 'online' | 'away' | 'offline' {
    if (!lastSeen) return 'offline';
    
    const now = new Date();
    const diffMinutes = (now.getTime() - lastSeen.getTime()) / (1000 * 60);
    
    if (diffMinutes < 5) return 'online';
    if (diffMinutes < 30) return 'away';
    return 'offline';
  }

  /**
   * Calculate all dashboard metrics
   */
  private calculateMetrics(data: {
    widgetInteractions: DocumentData[];
    leads: DocumentData[];
    chatSessions: DocumentData[];
    teamMembers: TeamMemberData[];
    aiUsage: DocumentData[];
    timePeriod: string;
  }): DashboardMetrics {
    
    const { widgetInteractions, leads, chatSessions, teamMembers } = data;
    
    // Calculate AI metrics
    const totalChats = chatSessions.length;
    const aiResolvedChats = chatSessions.filter(session =>
      normalizeConversationStatus(session.status) === 'resolved' && !session.agentConnected
    ).length;
    const aiResolutionRate = totalChats > 0 ? (aiResolvedChats / totalChats) * 100 : 0;

    // Calculate lead metrics
    const totalInteractions = widgetInteractions.length;
    const totalLeads = leads.length;
    const leadCaptureRate = totalInteractions > 0 ? (totalLeads / totalInteractions) * 100 : 0;

    // Calculate demo metrics
    const demoLeads = leads.filter(lead => lead.type === 'demo_booking').length;
    const demoBookingRate = totalLeads > 0 ? (demoLeads / totalLeads) * 100 : 0;

    // Calculate team metrics
    const activeAgents = teamMembers.filter(member => member.status === 'online').length;
    const avgResponseTime = this.calculateAverageResponseTime(chatSessions);
    const activeSessions = chatSessions.filter(
      session => normalizeConversationStatus(session.status) !== 'resolved'
    ).length;

    // Generate time series data
    const leadGenerationOverTime = this.generateTimeSeriesData(leads, chatSessions);
    
    // Generate bot intent analytics
    const botIntentAnalytics = this.generateBotIntentAnalytics(chatSessions);

    // Calculate channel distribution
    const channelDistribution = this.calculateChannelDistribution(chatSessions);

    // Generate recent activity
    const recentActivity = this.generateRecentActivity(leads, widgetInteractions);

    return {
      totalLeads,
      totalInteractions,
      totalWidgets: 0,
      activeWidgets: 0,
      widgetPerformance: [],
      leadSources: [],
      needsAttention: {
        unassigned: 0,
        waitingCustomer: 0,
        waitingInternal: 0,
        remindersDue: 0,
        breached: 0
      },

      // AI & Automation
      aiResolutionRate: {
        value: Math.round(aiResolutionRate),
        change: this.calculateChange(aiResolutionRate, 72), // Mock previous value
        target: 80,
        thresholds: { good: 80, warning: 70, red: 60 },
        contextualInsight: '% of AI chats that end without human handoff.',
        sparklineData: this.generateSparklineData(aiResolutionRate)
      },
      leadCaptureRate: {
        value: Math.round(leadCaptureRate * 10) / 10,
        change: this.calculateChange(leadCaptureRate, 12.8),
        target: 20,
        thresholds: { good: 20, warning: 10, red: 5 },
        contextualInsight: '% of widget interactions that become qualified leads.',
        sparklineData: this.generateSparklineData(leadCaptureRate)
      },
      aiResponseAccuracy: {
        value: 92,
        change: 0.8,
        target: 95,
        thresholds: { good: 95, warning: 85, red: 75 },
        contextualInsight: '% of AI responses that don\'t get escalated within 2 minutes.',
        sparklineData: this.generateSparklineData(92)
      },
      automationROI: {
        value: 12000,
        change: 7.5,
        target: 15000,
        thresholds: { good: 15000, warning: 10000, red: 5000 },
        contextualInsight: 'Cost saved per month from AI handling vs human agents.',
        sparklineData: this.generateSparklineData(12000, 1000)
      },

      // Team & Operations
      demoConversionRate: {
        value: Math.round(demoBookingRate),
        change: this.calculateChange(demoBookingRate, 10.2),
        target: 15,
        thresholds: { good: 15, warning: 10, red: 5 },
        contextualInsight: '% of widget interactions that convert to scheduled demos.'
      },
      leadResponseTime: {
        value: Math.round(avgResponseTime),
        change: this.calculateChange(avgResponseTime, 52, true),
        target: 30,
        thresholds: { good: 30, warning: 60, red: 90 },
        contextualInsight: 'How fast agents respond to captured leads.'
      },
      activeConversations: {
        value: activeSessions,
        change: this.calculateChange(activeSessions, 20),
        target: 20,
        thresholds: { good: 20, warning: 30, red: 40 },
        contextualInsight: 'Current number of ongoing chats across all agents.'
      },
      customerSatisfaction: {
        value: 95,
        change: 1.2,
        target: 90,
        thresholds: { good: 90, warning: 80, red: 70 },
        contextualInsight: '% of customers rating interactions positively.'
      },
      agentEfficiency: {
        value: Math.round(totalChats / Math.max(activeAgents, 1)),
        change: 1.5,
        target: 18,
        thresholds: { good: 18, warning: 12, red: 8 },
        contextualInsight: 'Tickets resolved per agent per day.'
      },
      averageResponseTime: {
        value: Math.round(avgResponseTime),
        change: -10.0,
        target: 120,
        thresholds: { good: 60, warning: 90, red: 120 },
        contextualInsight: 'Average time for agents to send first response (seconds).'
      },
      escalationRate: {
        value: Math.round(((totalChats - aiResolvedChats) / Math.max(totalChats, 1)) * 100),
        change: -1.5,
        target: 5,
        thresholds: { good: 5, warning: 15, red: 25 },
        contextualInsight: '% of AI chats handed off to humans.'
      },
      peakHoursCoverage: {
        value: Math.round((activeAgents / Math.max(teamMembers.length, 1)) * 100),
        change: 0.5,
        target: 95,
        thresholds: { good: 95, warning: 80, red: 70 },
        contextualInsight: '% agent availability during highest demand periods.'
      },

      // Widget Performance
      widgetEngagementRate: {
        value: Math.round((totalInteractions / Math.max(totalInteractions + 1000, 1)) * 100 * 10) / 10,
        change: 2.1,
        target: 20,
        thresholds: { good: 20, warning: 15, red: 10 },
        contextualInsight: '% of website visitors who interact with widget.'
      },
      leadQualityScore: {
        value: Math.round((demoLeads / Math.max(totalLeads, 1)) * 100),
        change: 3.5,
        target: 75,
        thresholds: { good: 75, warning: 60, red: 45 },
        contextualInsight: '% of captured leads that book demos/calls.'
      },
      demoBookingRate: {
        value: Math.round(demoBookingRate * 10) / 10,
        change: 2.8,
        target: 15,
        thresholds: { good: 15, warning: 10, red: 5 },
        contextualInsight: '% of widget interactions that convert to scheduled demos.'
      },
      monthlyDemoGrowth: {
        value: 24.3,
        change: 5.2,
        target: 20,
        thresholds: { good: 20, warning: 10, red: 0 },
        contextualInsight: 'Month-over-month growth in demos booked.'
      },

      // Charts data
      leadGenerationOverTime,
      botIntentAnalytics,
      channelDistribution,
      conversionFunnel: {
        interaction: totalInteractions,
        lead: totalLeads,
        demoBooked: demoLeads
      },
      recentActivity
    };
  }

  /**
   * Calculate lead-specific metrics for real-time updates
   */
  private calculateLeadMetrics(leads: DocumentData[]): Partial<DashboardMetrics> {
    const totalLeads = leads.length;
    const demoLeads = leads.filter(lead => lead.type === 'demo_booking').length;
    const demoBookingRate = totalLeads > 0 ? (demoLeads / totalLeads) * 100 : 0;

    return {
      demoBookingRate: {
        value: Math.round(demoBookingRate * 10) / 10,
        change: 2.8,
        target: 15,
        thresholds: { good: 15, warning: 10, red: 5 },
        contextualInsight: '% of widget interactions that convert to scheduled demos.'
      },
      recentActivity: this.generateRecentActivity(leads, [])
    };
  }

  /**
   * Calculate chat-specific metrics for real-time updates
   */
  private calculateChatMetrics(chatSessions: DocumentData[]): Partial<DashboardMetrics> {
    const activeSessions = chatSessions.filter(session => session.status === 'active').length;
    const avgResponseTime = this.calculateAverageResponseTime(chatSessions);

    return {
      activeConversations: {
        value: activeSessions,
        change: this.calculateChange(activeSessions, 20),
        target: 20,
        thresholds: { good: 20, warning: 30, red: 40 },
        contextualInsight: 'Current number of ongoing chats across all agents.'
      },
      averageResponseTime: {
        value: Math.round(avgResponseTime),
        change: -10.0,
        target: 120,
        thresholds: { good: 60, warning: 90, red: 120 },
        contextualInsight: 'Average time for agents to send first response (seconds).'
      }
    };
  }

  /**
   * Calculate team-specific metrics for real-time updates
   */
  private calculateTeamMetrics(teamMembers: TeamMemberData[]): Partial<DashboardMetrics> {
    const activeAgents = teamMembers.filter(member => member.status === 'online').length;
    const totalAgents = teamMembers.length;

    return {
      peakHoursCoverage: {
        value: Math.round((activeAgents / Math.max(totalAgents, 1)) * 100),
        change: 0.5,
        target: 95,
        thresholds: { good: 95, warning: 80, red: 70 },
        contextualInsight: '% agent availability during highest demand periods.'
      }
    };
  }

  /**
   * Generate time series data for charts
   */
  private generateTimeSeriesData(leads: DocumentData[], chatSessions: DocumentData[]): TimeSeriesData[] {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const currentMonth = new Date().getMonth();
    
    return months.slice(0, currentMonth + 1).map((month, index) => {
      const monthLeads = leads.filter(lead => {
        const leadMonth = lead.createdAt?.getMonth();
        return leadMonth === index;
      }).length;
      
      const monthChats = chatSessions.filter(session => {
        const sessionMonth = session.createdAt?.getMonth();
        return sessionMonth === index;
      }).length;

      return {
        month,
        chats: monthChats || Math.floor(Math.random() * 100) + 50, // Fallback to mock data
        leads: monthLeads || Math.floor(Math.random() * 30) + 10
      };
    });
  }

  /**
   * Generate bot intent analytics
   */
  private generateBotIntentAnalytics(chatSessions: DocumentData[]): CategoryData[] {
    // This would analyze actual chat messages for intents
    // For now, return structured data based on session types
    const intents = {
      'Pricing': 0,
      'Support': 0,
      'Demo Request': 0,
      'Feature Inquiry': 0,
      'Other': 0
    };

    chatSessions.forEach(session => {
      if (session.type === 'demo_booking') intents['Demo Request']++;
      else if (session.type === 'support') intents['Support']++;
      else if (session.messages?.some((msg: DocumentData) => msg.text?.toLowerCase().includes('price'))) intents['Pricing']++;
      else if (session.messages?.some((msg: DocumentData) => msg.text?.toLowerCase().includes('feature'))) intents['Feature Inquiry']++;
      else intents['Other']++;
    });

    return Object.entries(intents).map(([name, value]) => ({ name, value }));
  }

  /**
   * Calculate channel distribution
   */
  private calculateChannelDistribution(chatSessions: DocumentData[]): ChannelData {
    const distribution = {
      aiChat: 0,
      manualChat: 0,
      demoRequests: 0,
      callRequests: 0
    };

    chatSessions.forEach(session => {
      if (session.type === 'demo_booking') distribution.demoRequests++;
      else if (session.type === 'call_request') distribution.callRequests++;
      else if (session.agentConnected) distribution.manualChat++;
      else distribution.aiChat++;
    });

    return distribution;
  }

  /**
   * Generate recent activity
   */
  private generateRecentActivity(leads: DocumentData[], interactions: DocumentData[]): ActivityData[] {
    const activities: ActivityData[] = [];

    // Add lead activities
    leads.slice(0, 3).forEach(lead => {
      activities.push({
        type: 'lead',
        company: lead.company || lead.name || 'Unknown Company',
        action: 'New lead captured',
        timestamp: lead.createdAt || new Date(),
        priority: lead.type === 'demo_booking' ? 'high' : 'medium'
      });
    });

    // Add interaction activities
    interactions.slice(0, 2).forEach(interaction => {
      activities.push({
        type: 'widget',
        company: interaction.company || 'Unknown Company',
        action: 'Widget interaction',
        timestamp: interaction.timestamp?.toDate() || new Date(),
        priority: 'low'
      });
    });

    return activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime()).slice(0, 5);
  }

  /**
   * Calculate average response time
   */
  private calculateAverageResponseTime(chatSessions: DocumentData[]): number {
    const responseTimes = chatSessions
      .filter(session => session.firstResponseTime)
      .map(session => session.firstResponseTime);

    if (responseTimes.length === 0) return 45; // Default fallback

    return responseTimes.reduce((sum, time) => sum + time, 0) / responseTimes.length;
  }

  /**
   * Calculate percentage change
   */
  private calculateChange(current: number, previous: number, reverse = false): number {
    if (previous === 0) return 0;
    const change = ((current - previous) / previous) * 100;
    return reverse ? -change : change;
  }

  /**
   * Generate sparkline data
   */
  private generateSparklineData(currentValue: number, variance = 5): Array<{ value: number }> {
    const data = [];
    for (let i = 6; i >= 0; i--) {
      const variation = (Math.random() - 0.5) * variance;
      data.push({ value: Math.max(0, currentValue + variation - (i * 0.5)) });
    }
    return data;
  }

  /**
   * Get date range based on time period
   */
  private getDateRange(timePeriod: string): { start: Date; end: Date } {
    const end = new Date();
    const start = new Date();

    switch (timePeriod) {
      case '7d':
        start.setDate(end.getDate() - 7);
        break;
      case '30d':
        start.setDate(end.getDate() - 30);
        break;
      case '90d':
        start.setDate(end.getDate() - 90);
        break;
      case 'year':
        start.setFullYear(end.getFullYear() - 1);
        break;
      case 'all':
        start.setFullYear(2020); // Set to a very early date
        break;
      default:
        start.setDate(end.getDate() - 30);
    }

    return { start, end };
  }


  /**
   * Clean up listeners
   */
  cleanup() {
    this.listeners.forEach(unsubscribe => unsubscribe());
    this.listeners = [];
  }
}

// Export singleton instance
export const dashboardAnalytics = new DashboardAnalyticsService();
export default dashboardAnalytics;
