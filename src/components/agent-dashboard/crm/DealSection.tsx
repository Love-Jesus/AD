import { useState } from 'react';
import { DollarSign, Plus, Calendar, TrendingUp, Tag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { HubspotDeal } from '@/services/crm/hubspotTypes';
import { createDeal, getPipelines, clearContactCache } from '@/services/crm/hubspot';

interface DealSectionProps {
  deals: HubspotDeal[];
  contactId: string;
  canCreate: boolean;
}

export const DealSection: React.FC<DealSectionProps> = ({ deals, contactId, canCreate }) => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newDeal, setNewDeal] = useState({
    name: '',
    amount: '',
    pipeline: '',
    stage: '',
    closeDate: ''
  });
  const [pipelines, setPipelines] = useState<Array<{ id: string, label: string, stages: Array<{ id: string, label: string }> }>>([]);
  const [selectedPipeline, setSelectedPipeline] = useState<string | null>(null);
  
  // Format deal amount to display in a readable format
  const formatAmount = (amount: string | undefined): string => {
    if (!amount) return 'Not set';
    
    const num = parseFloat(amount);
    if (isNaN(num)) return amount;
    
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(num);
  };
  
  // Format date to display in a readable format
  const formatDate = (dateString: string | undefined): string => {
    if (!dateString) return 'Not set';
    
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString();
    } catch {
      return dateString;
    }
  };
  
  // Get stage label from stage ID
  const getStageName = (stageId: string | undefined): string => {
    if (!stageId) return 'Unknown';
    
    for (const pipeline of pipelines) {
      const stage = pipeline.stages.find(s => s.id === stageId);
      if (stage) return stage.label;
    }
    
    return 'Unknown';
  };
  
  // Handle opening the create deal dialog
  const handleOpenDialog = async () => {
    try {
      // Load pipelines if not already loaded
      if (pipelines.length === 0) {
        const pipelinesData = await getPipelines();
        setPipelines(pipelinesData);
        
        // Set default pipeline and stage
        if (pipelinesData.length > 0) {
          setSelectedPipeline(pipelinesData[0].id);
          setNewDeal(prev => ({
            ...prev,
            pipeline: pipelinesData[0].id,
            stage: pipelinesData[0].stages[0]?.id || ''
          }));
        }
      }
      
      // Set default close date to 30 days from now
      const closeDate = new Date();
      closeDate.setDate(closeDate.getDate() + 30);
      setNewDeal(prev => ({
        ...prev,
        closeDate: closeDate.toISOString().split('T')[0]
      }));
      
      setIsDialogOpen(true);
    } catch (error) {
      console.error('Error loading pipelines:', error);
    }
  };
  
  // Handle pipeline change
  const handlePipelineChange = (pipelineId: string) => {
    setSelectedPipeline(pipelineId);
    
    // Set default stage for the selected pipeline
    const pipeline = pipelines.find(p => p.id === pipelineId);
    if (pipeline && pipeline.stages.length > 0) {
      setNewDeal(prev => ({
        ...prev,
        pipeline: pipelineId,
        stage: pipeline.stages[0].id
      }));
    }
  };
  
  // Handle creating a new deal
  const handleCreateDeal = async () => {
    setIsSubmitting(true);
    
    try {
      await createDeal({
        properties: {
          dealname: newDeal.name,
          amount: newDeal.amount,
          pipeline: newDeal.pipeline,
          dealstage: newDeal.stage,
          closedate: newDeal.closeDate
        }
      }, contactId);
      
      // Clear cache to ensure fresh data on next load
      clearContactCache('');
      
      setIsDialogOpen(false);
      setNewDeal({
        name: '',
        amount: '',
        pipeline: '',
        stage: '',
        closeDate: ''
      });
    } catch (error) {
      console.error('Error creating deal:', error);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  return (
    <div className="deal-section">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-medium">Deals</h3>
        </div>
        
        {canCreate && (
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-8 px-2"
            onClick={handleOpenDialog}
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            <span className="text-xs">New Deal</span>
          </Button>
        )}
      </div>
      
      {deals.length === 0 ? (
        <div className="text-sm text-muted-foreground text-center py-4">
          No deals found for this contact.
        </div>
      ) : (
        <div className="space-y-3">
          {deals.map(deal => (
            <div 
              key={deal.id} 
              className="p-3 rounded-md transition-colors"
            >
              <div className="font-medium text-sm mb-2">{deal.properties.dealname}</div>
              
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-1">
                  <DollarSign className="h-3 w-3 text-muted-foreground" />
                  <span>{formatAmount(deal.properties.amount)}</span>
                </div>
                
                <div className="flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-muted-foreground" />
                  <span>{formatDate(deal.properties.closedate)}</span>
                </div>
                
                <div className="flex items-center gap-1">
                  <TrendingUp className="h-3 w-3 text-muted-foreground" />
                  <span>{deal.properties.probability ? `${deal.properties.probability}%` : 'N/A'}</span>
                </div>
                
                <div className="flex items-center gap-1">
                  <Tag className="h-3 w-3 text-muted-foreground" />
                  <span>{getStageName(deal.properties.dealstage)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      
      {/* Create Deal Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Deal</DialogTitle>
          </DialogHeader>
          
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="deal-name">Deal Name</Label>
              <Input 
                id="deal-name"
                value={newDeal.name}
                onChange={(e) => setNewDeal(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Enter deal name"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="deal-amount">Amount</Label>
              <Input 
                id="deal-amount"
                type="number"
                value={newDeal.amount}
                onChange={(e) => setNewDeal(prev => ({ ...prev, amount: e.target.value }))}
                placeholder="Enter deal amount"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="deal-pipeline">Pipeline</Label>
              <Select 
                value={newDeal.pipeline} 
                onValueChange={handlePipelineChange}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select pipeline" />
                </SelectTrigger>
                <SelectContent>
                  {pipelines.map(pipeline => (
                    <SelectItem key={pipeline.id} value={pipeline.id}>
                      {pipeline.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="deal-stage">Stage</Label>
              <Select 
                value={newDeal.stage} 
                onValueChange={(value) => setNewDeal(prev => ({ ...prev, stage: value }))}
                disabled={!selectedPipeline}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select stage" />
                </SelectTrigger>
                <SelectContent>
                  {selectedPipeline && pipelines
                    .find(p => p.id === selectedPipeline)?.stages
                    .map(stage => (
                      <SelectItem key={stage.id} value={stage.id}>
                        {stage.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="deal-close-date">Close Date</Label>
              <Input 
                id="deal-close-date"
                type="date"
                value={newDeal.closeDate}
                onChange={(e) => setNewDeal(prev => ({ ...prev, closeDate: e.target.value }))}
              />
            </div>
          </div>
          
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => setIsDialogOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleCreateDeal}
              disabled={isSubmitting || !newDeal.name || !newDeal.pipeline || !newDeal.stage}
            >
              Create Deal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
