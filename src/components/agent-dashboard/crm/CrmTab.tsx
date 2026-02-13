import { useState, useEffect } from 'react';
import { AgentSession } from '@/services/agentHandover';
import { HubSpotRole } from '@/services/crm/hubspotUtils';
import { CrmNotConnected } from './CrmNotConnected';
import { ContactSection } from './ContactSection';
import { CompanySection } from './CompanySection';
import { DealSection } from './DealSection';
import { ActivitySection } from './ActivitySection';
import { Separator } from '@/components/ui/separator';
import { Loader2, UserPlus, Copy } from 'lucide-react';
import { 
  lookupContact, 
  lookupCompany, 
  getContactDeals, 
  getContactActivities,
  isHubSpotConnected,
  createContact,
  clearContactCache
} from '@/services/crm/hubspot';
import { Button } from '@/components/ui/button';
import { 
  HubspotContact, 
  HubspotCompany, 
  HubspotDeal, 
  HubspotActivity 
} from '@/services/crm/hubspotTypes';

interface CrmTabProps {
  session: AgentSession;
  userRole: HubSpotRole;
}

export const CrmTab: React.FC<CrmTabProps> = ({ session, userRole }) => {
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  
  const [contact, setContact] = useState<HubspotContact | null>(null);
  const [company, setCompany] = useState<HubspotCompany | null>(null);
  const [deals, setDeals] = useState<HubspotDeal[]>([]);
  const [activities, setActivities] = useState<HubspotActivity[]>([]);
  
  // Check if HubSpot is connected
  useEffect(() => {
    const checkConnection = async () => {
      try {
        const connected = await isHubSpotConnected();
        setIsConnected(connected);
        if (!connected) {
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Error checking HubSpot connection:', err);
        setIsConnected(false);
        setIsLoading(false);
      }
    };
    
    checkConnection();
  }, []);
  
  // Load CRM data if connected
  useEffect(() => {
    if (isConnected && session.visitor.email) {
      loadCrmData(session.visitor.email);
    } else if (isConnected) {
      setIsLoading(false);
    }
  }, [isConnected, session.visitor.email]);
  
  const loadCrmData = async (email: string) => {
    setIsLoading(true);
    setError(null);
    
    try {
      // Look up contact
      const contactResult = await lookupContact(email);
      setContact(contactResult);
      
      if (contactResult) {
        // If contact exists, get related data
        
        // Get company if contact has a company association
        if (contactResult.properties.company_id) {
          const companyResult = await lookupCompany(contactResult.properties.company_id);
          setCompany(companyResult);
        }
        
        // Get deals
        const dealsResult = await getContactDeals(contactResult.id);
        setDeals(dealsResult);
        
        // Get activities
        const activitiesResult = await getContactActivities(contactResult.id);
        setActivities(activitiesResult);
      }
    } catch (err) {
      console.error('Error loading CRM data:', err);
      setError('Failed to load CRM data. Please try again later.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateContact = async () => {
    if (!session.visitor.email) return;
    setIsCreating(true);
    try {
      const nameParts = (session.visitor.name || '').trim().split(' ').filter(Boolean);
      const firstName = nameParts.shift() || '';
      const lastName = nameParts.join(' ');

      await createContact({
        properties: {
          email: session.visitor.email,
          firstname: firstName,
          lastname: lastName,
          phone: session.visitor.phone || ''
        }
      });

      clearContactCache(session.visitor.email);
      await loadCrmData(session.visitor.email);
    } catch (err) {
      console.error('Failed to create contact:', err);
      setError('Failed to create contact. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyEmail = async () => {
    if (!session.visitor.email) return;
    try {
      await navigator.clipboard.writeText(session.visitor.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy email:', err);
    }
  };
  
  // Determine if user can edit/create based on role
  const canEdit = userRole === HubSpotRole.FULL_ACCESS;
  const canCreate = userRole === HubSpotRole.FULL_ACCESS;
  
  // If still checking connection
  if (isConnected === null) {
    return (
      <div className="flex justify-center items-center py-8">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  
  // If not connected to HubSpot
  if (!isConnected) {
    return <CrmNotConnected userRole={userRole} />;
  }
  
  // If loading data
  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-8">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  
  // If error occurred
  if (error) {
    return (
      <div className="text-center py-4 text-destructive">
        <p>{error}</p>
      </div>
    );
  }
  
  // If no email to look up
  if (!session.visitor.email) {
    return (
      <div className="text-center py-4 text-muted-foreground">
        <p>No email address available to look up in CRM.</p>
      </div>
    );
  }
  
  // If contact not found
  if (!contact) {
    return (
      <div className="flex flex-col items-center text-center py-6 text-muted-foreground space-y-3">
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
          <UserPlus className="h-5 w-5 text-primary" />
        </div>
        <div className="space-y-1">
          <p className="text-sm text-foreground font-medium">No contact found</p>
          <p className="text-sm text-muted-foreground">
            We couldn’t find {session.visitor.email} in HubSpot.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            size="sm"
            onClick={handleCreateContact}
            disabled={!canCreate || isCreating}
          >
            <UserPlus className="h-4 w-4 mr-1" />
            {isCreating ? 'Creating...' : 'Create contact'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleCopyEmail}
            disabled={!session.visitor.email}
          >
            <Copy className="h-4 w-4 mr-1" />
            {copied ? 'Copied' : 'Copy email'}
          </Button>
        </div>
      </div>
    );
  }
  
  // Render CRM data
  return (
    <div className="space-y-6 overflow-y-auto max-h-[calc(100vh-200px)] pr-2">
      {/* Contact Section */}
      <ContactSection contact={contact} canEdit={canEdit} />
      
      <Separator />
      
      {/* Company Section (if available) */}
      {company && (
        <>
          <CompanySection company={company} />
          <Separator />
        </>
      )}
      
      {/* Deals Section */}
      <DealSection 
        deals={deals} 
        contactId={contact.id} 
        canCreate={canCreate} 
      />
      
      <Separator />
      
      {/* Activities Section */}
      <ActivitySection 
        activities={activities} 
        contactId={contact.id} 
        canCreate={canCreate} 
      />
    </div>
  );
};
