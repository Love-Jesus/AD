/**
 * Mock HubSpot data service for development
 */

import {
  HubspotContact,
  HubspotCompany,
  HubspotDeal,
  HubspotActivity,
  HubspotTask,
  HubspotPipeline
} from "./hubspotTypes";

// Mock contact data
const mockContacts: Record<string, HubspotContact> = {
  "john@example.com": {
    id: "123",
    properties: {
      email: "john@example.com",
      firstname: "John",
      lastname: "Doe",
      phone: "+1234567890",
      company: "Acme Inc",
      jobtitle: "CTO",
      hs_lead_status: "OPEN",
      lifecyclestage: "opportunity",
      createdate: "2025-01-15T10:30:00.000Z",
      lastmodifieddate: "2025-05-01T14:22:00.000Z"
    },
    createdAt: "2025-01-15T10:30:00.000Z",
    updatedAt: "2025-05-01T14:22:00.000Z"
  },
  "sarah@company.com": {
    id: "456",
    properties: {
      email: "sarah@company.com",
      firstname: "Sarah",
      lastname: "Johnson",
      phone: "+1987654321",
      company: "Tech Solutions",
      jobtitle: "Marketing Director",
      hs_lead_status: "IN_PROGRESS",
      lifecyclestage: "lead",
      createdate: "2025-02-20T09:15:00.000Z",
      lastmodifieddate: "2025-04-28T11:45:00.000Z"
    },
    createdAt: "2025-02-20T09:15:00.000Z",
    updatedAt: "2025-04-28T11:45:00.000Z"
  },
  "michael@startup.io": {
    id: "789",
    properties: {
      email: "michael@startup.io",
      firstname: "Michael",
      lastname: "Smith",
      phone: "+1122334455",
      company: "Startup.io",
      jobtitle: "CEO",
      hs_lead_status: "QUALIFIED",
      lifecyclestage: "customer",
      createdate: "2024-11-05T16:20:00.000Z",
      lastmodifieddate: "2025-05-02T10:10:00.000Z"
    },
    createdAt: "2024-11-05T16:20:00.000Z",
    updatedAt: "2025-05-02T10:10:00.000Z"
  }
};

// Mock company data
const mockCompanies: Record<string, HubspotCompany> = {
  "Acme Inc": {
    id: "789",
    properties: {
      name: "Acme Inc",
      domain: "acme.com",
      industry: "Technology",
      website: "https://acme.com",
      phone: "+18001234567",
      address: "123 Main St",
      city: "San Francisco",
      state: "CA",
      zip: "94105",
      country: "United States",
      annualrevenue: "10000000",
      numberofemployees: "250"
    }
  },
  "Tech Solutions": {
    id: "101112",
    properties: {
      name: "Tech Solutions",
      domain: "techsolutions.com",
      industry: "IT Services",
      website: "https://techsolutions.com",
      phone: "+18009876543",
      address: "456 Market St",
      city: "New York",
      state: "NY",
      zip: "10001",
      country: "United States",
      annualrevenue: "5000000",
      numberofemployees: "120"
    }
  },
  "Startup.io": {
    id: "131415",
    properties: {
      name: "Startup.io",
      domain: "startup.io",
      industry: "Software",
      website: "https://startup.io",
      phone: "+18005551234",
      address: "789 Venture Blvd",
      city: "Austin",
      state: "TX",
      zip: "73301",
      country: "United States",
      annualrevenue: "2000000",
      numberofemployees: "35"
    }
  }
};

// Mock deal data
const mockDeals: Record<string, HubspotDeal[]> = {
  "123": [
    {
      id: "deal1",
      properties: {
        dealname: "Enterprise Software Package",
        amount: "50000",
        dealstage: "presentationscheduled",
        pipeline: "default",
        closedate: "2025-06-30",
        createdate: "2025-04-15",
        hs_lastmodifieddate: "2025-05-01",
        hs_probability: "70",
        dealtype: "newbusiness"
      },
      associations: {
        contacts: [{ id: "123" }],
        companies: [{ id: "789" }]
      }
    },
    {
      id: "deal2",
      properties: {
        dealname: "Support Contract Renewal",
        amount: "25000",
        dealstage: "contractsent",
        pipeline: "default",
        closedate: "2025-05-15",
        createdate: "2025-03-10",
        hs_lastmodifieddate: "2025-04-28",
        hs_probability: "90",
        dealtype: "existingbusiness"
      },
      associations: {
        contacts: [{ id: "123" }],
        companies: [{ id: "789" }]
      }
    }
  ],
  "456": [
    {
      id: "deal3",
      properties: {
        dealname: "Marketing Campaign",
        amount: "15000",
        dealstage: "qualifiedtobuy",
        pipeline: "default",
        closedate: "2025-07-15",
        createdate: "2025-04-20",
        hs_lastmodifieddate: "2025-04-28",
        hs_probability: "50",
        dealtype: "newbusiness"
      },
      associations: {
        contacts: [{ id: "456" }],
        companies: [{ id: "101112" }]
      }
    }
  ],
  "789": [
    {
      id: "deal4",
      properties: {
        dealname: "SaaS Platform Subscription",
        amount: "36000",
        dealstage: "closedwon",
        pipeline: "default",
        closedate: "2025-04-30",
        createdate: "2025-02-15",
        hs_lastmodifieddate: "2025-04-30",
        hs_probability: "100",
        dealtype: "newbusiness"
      },
      associations: {
        contacts: [{ id: "789" }],
        companies: [{ id: "131415" }]
      }
    }
  ]
};

// Mock activities
const mockActivities: Record<string, HubspotActivity[]> = {
  "123": [
    {
      id: "act1",
      type: "EMAIL",
      timestamp: "2025-05-01T14:22:00.000Z",
      title: "Email Sent: Follow-up on Demo",
      description: "Sent a follow-up email regarding the software demo.",
      contactId: "123"
    },
    {
      id: "act2",
      type: "MEETING",
      timestamp: "2025-04-28T10:00:00.000Z",
      title: "Meeting: Product Demo",
      description: "Conducted a product demonstration for the enterprise package.",
      contactId: "123",
      dealId: "deal1"
    },
    {
      id: "act3",
      type: "CALL",
      timestamp: "2025-04-25T15:30:00.000Z",
      title: "Call: Initial Discussion",
      description: "Discussed requirements and potential solutions.",
      contactId: "123"
    }
  ],
  "456": [
    {
      id: "act4",
      type: "EMAIL",
      timestamp: "2025-04-28T11:45:00.000Z",
      title: "Email Sent: Proposal",
      description: "Sent marketing campaign proposal.",
      contactId: "456",
      dealId: "deal3"
    },
    {
      id: "act5",
      type: "CALL",
      timestamp: "2025-04-26T09:15:00.000Z",
      title: "Call: Budget Discussion",
      description: "Discussed budget constraints and campaign options.",
      contactId: "456",
      dealId: "deal3"
    }
  ],
  "789": [
    {
      id: "act6",
      type: "EMAIL",
      timestamp: "2025-05-02T10:10:00.000Z",
      title: "Email Sent: Welcome",
      description: "Sent welcome email with onboarding information.",
      contactId: "789",
      dealId: "deal4"
    },
    {
      id: "act7",
      type: "MEETING",
      timestamp: "2025-04-30T14:00:00.000Z",
      title: "Meeting: Contract Signing",
      description: "Finalized and signed the subscription contract.",
      contactId: "789",
      dealId: "deal4"
    }
  ]
};

// Mock tasks
const mockTasks: Record<string, HubspotTask[]> = {
  "123": [
    {
      id: "task1",
      properties: {
        hs_task_subject: "Prepare proposal",
        hs_task_status: "NOT_STARTED",
        hs_task_priority: "HIGH",
        hs_task_body: "Create detailed proposal for enterprise software package.",
        hs_timestamp: "2025-05-05T09:00:00.000Z",
        hs_task_type: "TODO"
      },
      associations: {
        contacts: [{ id: "123" }],
        deals: [{ id: "deal1" }]
      }
    }
  ],
  "456": [
    {
      id: "task2",
      properties: {
        hs_task_subject: "Schedule follow-up call",
        hs_task_status: "NOT_STARTED",
        hs_task_priority: "MEDIUM",
        hs_task_body: "Schedule call to discuss campaign details.",
        hs_timestamp: "2025-05-06T10:00:00.000Z",
        hs_task_type: "CALL"
      },
      associations: {
        contacts: [{ id: "456" }],
        deals: [{ id: "deal3" }]
      }
    }
  ],
  "789": [
    {
      id: "task3",
      properties: {
        hs_task_subject: "Onboarding check-in",
        hs_task_status: "NOT_STARTED",
        hs_task_priority: "HIGH",
        hs_task_body: "Check in on onboarding progress.",
        hs_timestamp: "2025-05-10T11:00:00.000Z",
        hs_task_type: "CALL"
      },
      associations: {
        contacts: [{ id: "789" }],
        deals: [{ id: "deal4" }]
      }
    }
  ]
};

// Mock pipelines
const mockPipelines: HubspotPipeline[] = [
  {
    id: "default",
    label: "Sales Pipeline",
    displayOrder: 0,
    stages: [
      {
        id: "appointmentscheduled",
        label: "Appointment Scheduled",
        displayOrder: 0,
        probability: 0.2
      },
      {
        id: "qualifiedtobuy",
        label: "Qualified To Buy",
        displayOrder: 1,
        probability: 0.4
      },
      {
        id: "presentationscheduled",
        label: "Presentation Scheduled",
        displayOrder: 2,
        probability: 0.6
      },
      {
        id: "decisionmakerboughtin",
        label: "Decision Maker Bought-In",
        displayOrder: 3,
        probability: 0.8
      },
      {
        id: "contractsent",
        label: "Contract Sent",
        displayOrder: 4,
        probability: 0.9
      },
      {
        id: "closedwon",
        label: "Closed Won",
        displayOrder: 5,
        probability: 1.0
      },
      {
        id: "closedlost",
        label: "Closed Lost",
        displayOrder: 6,
        probability: 0.0
      }
    ]
  }
];

// Mock API functions
export const mockHubspotApi = {
  // Authentication
  isAuthenticated: () => true,
  
  // Contacts
  getContactByEmail: async (email: string): Promise<HubspotContact | null> => {
    return mockContacts[email] || null;
  },
  
  createContact: async (contact: Partial<HubspotContact>): Promise<HubspotContact> => {
    const email = contact.properties?.email || "";
    if (!email) throw new Error("Email is required");
    
    const newId = `mock_${Date.now()}`;
    const newContact: HubspotContact = {
      id: newId,
      properties: {
        ...contact.properties,
        createdate: new Date().toISOString(),
        lastmodifieddate: new Date().toISOString()
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    mockContacts[email] = newContact;
    return newContact;
  },
  
  // Companies
  getCompanyById: async (id: string): Promise<HubspotCompany | null> => {
    return Object.values(mockCompanies).find(company => company.id === id) || null;
  },
  
  getCompanyByDomain: async (domain: string): Promise<HubspotCompany | null> => {
    return Object.values(mockCompanies).find(company => company.properties.domain === domain) || null;
  },
  
  // Deals
  getDealsForContact: async (contactId: string): Promise<HubspotDeal[]> => {
    return mockDeals[contactId] || [];
  },
  
  createDeal: async (deal: Partial<HubspotDeal>, contactId: string): Promise<HubspotDeal> => {
    const newId = `mock_deal_${Date.now()}`;
    const newDeal: HubspotDeal = {
      id: newId,
      properties: {
        ...deal.properties,
        createdate: new Date().toISOString(),
        hs_lastmodifieddate: new Date().toISOString()
      },
      associations: {
        contacts: [{ id: contactId }]
      }
    };
    
    if (!mockDeals[contactId]) {
      mockDeals[contactId] = [];
    }
    
    mockDeals[contactId].push(newDeal);
    return newDeal;
  },
  
  // Activities
  getActivitiesForContact: async (contactId: string): Promise<HubspotActivity[]> => {
    return mockActivities[contactId] || [];
  },
  
  // Tasks
  getTasksForContact: async (contactId: string): Promise<HubspotTask[]> => {
    return mockTasks[contactId] || [];
  },
  
  createTask: async (task: Partial<HubspotTask>, contactId: string): Promise<HubspotTask> => {
    const newId = `mock_task_${Date.now()}`;
    const newTask: HubspotTask = {
      id: newId,
      properties: {
        ...task.properties,
        hs_timestamp: new Date().toISOString()
      },
      associations: {
        contacts: [{ id: contactId }]
      }
    };
    
    if (!mockTasks[contactId]) {
      mockTasks[contactId] = [];
    }
    
    mockTasks[contactId].push(newTask);
    return newTask;
  },
  
  // Pipelines
  getPipelines: async (): Promise<HubspotPipeline[]> => {
    return mockPipelines;
  }
};
