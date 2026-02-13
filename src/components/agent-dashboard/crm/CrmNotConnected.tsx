import { Button } from '@/components/ui/button';
import { HubSpotRole } from '@/services/crm/hubspotUtils';
import { connectHubSpot } from '@/services/crm/hubspotAuth';
import { Database, AlertTriangle } from 'lucide-react';

interface CrmNotConnectedProps {
  userRole: HubSpotRole;
}

export const CrmNotConnected: React.FC<CrmNotConnectedProps> = ({ userRole }) => {
  const handleConnect = async () => {
    try {
      await connectHubSpot();
    } catch (error) {
      console.error('Error connecting to HubSpot:', error);
    }
  };

  const canConnect = userRole === HubSpotRole.FULL_ACCESS;

  return (
    <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-4">
      <div className="bg-muted/30 p-4 rounded-full">
        <Database className="h-10 w-10 text-muted-foreground" />
      </div>
      
      <h3 className="text-lg font-medium">CRM Not Connected</h3>
      
      <p className="text-sm text-muted-foreground max-w-xs">
        Connect your HubSpot account to view and manage contact information, deals, and activities.
      </p>
      
      {canConnect ? (
        <Button 
          variant="default" 
          className="mt-4"
          onClick={handleConnect}
        >
          Connect HubSpot
        </Button>
      ) : (
        <div className="flex items-center gap-2 text-amber-500 text-sm mt-2">
          <AlertTriangle className="h-4 w-4" />
          <span>You need admin permissions to connect HubSpot</span>
        </div>
      )}
    </div>
  );
};
