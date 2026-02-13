import { useState } from 'react';
import { Clock, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { HubspotActivity } from '@/services/crm/hubspotTypes';
import { createTask, clearContactCache } from '@/services/crm/hubspot';

interface ActivitySectionProps {
  activities: HubspotActivity[];
  contactId: string;
  canCreate: boolean;
}

export const ActivitySection: React.FC<ActivitySectionProps> = ({ activities, contactId, canCreate }) => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newTask, setNewTask] = useState({
    title: '',
    description: '',
    dueDate: ''
  });
  
  // Format date to display in a readable format
  const formatDate = (dateString: string | undefined): string => {
    if (!dateString) return '';
    
    try {
      const date = new Date(dateString);
      return date.toLocaleString();
    } catch {
      return dateString;
    }
  };
  
  // Handle opening the create task dialog
  const handleOpenDialog = () => {
    // Set default due date to tomorrow
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 1);
    
    setNewTask({
      title: '',
      description: '',
      dueDate: dueDate.toISOString().split('T')[0]
    });
    
    setIsDialogOpen(true);
  };
  
  // Handle creating a new task
  const handleCreateTask = async () => {
    setIsSubmitting(true);
    
    try {
      await createTask({
        properties: {
          subject: newTask.title,
          content: newTask.description,
          hs_timestamp: new Date(newTask.dueDate).toISOString()
        }
      }, contactId);
      
      // Clear cache to ensure fresh data on next load
      clearContactCache('');
      
      setIsDialogOpen(false);
      setNewTask({
        title: '',
        description: '',
        dueDate: ''
      });
    } catch (error) {
      console.error('Error creating task:', error);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  return (
    <div className="activity-section">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-medium">Activities</h3>
        </div>
        
        {canCreate && (
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-8 px-2"
            onClick={handleOpenDialog}
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            <span className="text-xs">New Task</span>
          </Button>
        )}
      </div>
      
      {activities.length === 0 ? (
        <div className="text-sm text-muted-foreground text-center py-4">
          No activities found for this contact.
        </div>
      ) : (
        <div className="space-y-3">
          {activities.map(activity => (
            <div 
              key={activity.id} 
              className="p-3 rounded-md transition-colors"
            >
              <div className="flex items-center justify-between mb-1">
                <div className="font-medium text-sm">{activity.title}</div>
                <div className="text-xs text-muted-foreground">
                  {formatDate(activity.timestamp)}
                </div>
              </div>
              
              <div className="text-xs text-muted-foreground">
                {activity.type}
              </div>
              
              {activity.description && (
                <div className="mt-2 text-sm">
                  {activity.description}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      
      {/* Create Task Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Task</DialogTitle>
          </DialogHeader>
          
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="task-title">Title</Label>
              <Input 
                id="task-title"
                value={newTask.title}
                onChange={(e) => setNewTask(prev => ({ ...prev, title: e.target.value }))}
                placeholder="Enter task title"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="task-description">Description</Label>
              <Textarea 
                id="task-description"
                value={newTask.description}
                onChange={(e) => setNewTask(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Enter task description"
                rows={3}
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="task-due-date">Due Date</Label>
              <Input 
                id="task-due-date"
                type="date"
                value={newTask.dueDate}
                onChange={(e) => setNewTask(prev => ({ ...prev, dueDate: e.target.value }))}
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
              onClick={handleCreateTask}
              disabled={isSubmitting || !newTask.title || !newTask.dueDate}
            >
              Create Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
