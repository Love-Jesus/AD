import { Building2, Globe, Users, TrendingUp, MapPin } from 'lucide-react';
import { HubspotCompany } from '@/services/crm/hubspotTypes';

interface CompanySectionProps {
  company: HubspotCompany;
}

export const CompanySection: React.FC<CompanySectionProps> = ({ company }) => {
  // Format revenue to display in a readable format
  const formatRevenue = (revenue: string | undefined): string => {
    if (!revenue) return 'Not available';
    
    const num = parseFloat(revenue);
    if (isNaN(num)) return revenue;
    
    if (num >= 1000000000) {
      return `$${(num / 1000000000).toFixed(1)}B`;
    } else if (num >= 1000000) {
      return `$${(num / 1000000).toFixed(1)}M`;
    } else if (num >= 1000) {
      return `$${(num / 1000).toFixed(1)}K`;
    } else {
      return `$${num.toFixed(0)}`;
    }
  };
  
  // Format employee count to display in a readable format
  const formatEmployeeCount = (count: string | undefined): string => {
    if (!count) return 'Not available';
    
    const num = parseInt(count, 10);
    if (isNaN(num)) return count;
    
    if (num >= 1000) {
      return `${(num / 1000).toFixed(1)}K`;
    } else {
      return num.toString();
    }
  };
  
  return (
    <div className="company-section">
      <div className="flex items-center gap-2 mb-3">
        <Building2 className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-medium">Company Information</h3>
      </div>
      
      <div className="space-y-3">
        {/* Company Name */}
        <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          <div className="text-sm font-medium">{company.properties.name || 'Unknown Company'}</div>
        </div>
        
        {/* Website */}
        {company.properties.domain && (
          <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
            <Globe className="h-4 w-4 text-muted-foreground" />
            <a 
              href={`https://${company.properties.domain}`} 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-sm text-primary hover:underline truncate"
            >
              {company.properties.domain}
            </a>
          </div>
        )}
        
        {/* Location */}
        {(company.properties.city || company.properties.country) && (
          <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <div className="text-sm">
              {[
                company.properties.city,
                company.properties.state,
                company.properties.country
              ].filter(Boolean).join(', ')}
            </div>
          </div>
        )}
        
        {/* Employee Count */}
        {company.properties.numberofemployees && (
          <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
            <Users className="h-4 w-4 text-muted-foreground" />
            <div className="text-sm">
              {formatEmployeeCount(company.properties.numberofemployees)} employees
            </div>
          </div>
        )}
        
        {/* Annual Revenue */}
        {company.properties.annualrevenue && (
          <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <div className="text-sm">
              Annual Revenue: {formatRevenue(company.properties.annualrevenue)}
            </div>
          </div>
        )}
        
        {/* Industry */}
        {company.properties.industry && (
          <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <div className="text-sm">
              Industry: {company.properties.industry}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
