import { useState } from 'react';
import { User, Mail, Phone, Building2, MapPin, Edit, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { HubspotContact } from '@/services/crm/hubspotTypes';
import { createContact } from '@/services/crm/hubspot';
import { clearContactCache } from '@/services/crm/hubspot';

interface ContactSectionProps {
  contact: HubspotContact;
  canEdit: boolean;
}

export const ContactSection: React.FC<ContactSectionProps> = ({ contact, canEdit }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editedContact, setEditedContact] = useState<Partial<HubspotContact>>({
    properties: { ...contact.properties }
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const handleEdit = () => {
    setIsEditing(true);
  };
  
  const handleCancel = () => {
    setEditedContact({ properties: { ...contact.properties } });
    setIsEditing(false);
  };
  
  const handleChange = (field: string, value: string) => {
    setEditedContact({
      ...editedContact,
      properties: {
        ...editedContact.properties,
        [field]: value
      }
    });
  };
  
  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      await createContact({
        id: contact.id,
        properties: editedContact.properties
      });
      
      // Clear cache to ensure fresh data on next load
      if (contact.properties.email) {
        clearContactCache(contact.properties.email);
      }
      
      setIsEditing(false);
    } catch (error) {
      console.error('Error updating contact:', error);
    } finally {
      setIsSubmitting(false);
    }
  };
  
  return (
    <div className="contact-section">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-medium">Contact Information</h3>
        </div>
        
        {canEdit && !isEditing && (
          <Button 
            variant="ghost" 
            size="sm" 
            className="h-8 px-2"
            onClick={handleEdit}
          >
            <Edit className="h-3.5 w-3.5 mr-1" />
            <span className="text-xs">Edit</span>
          </Button>
        )}
        
        {isEditing && (
          <div className="flex items-center gap-1">
            <Button 
              variant="ghost" 
              size="sm" 
              className="h-8 px-2 text-destructive hover:text-destructive"
              onClick={handleCancel}
              disabled={isSubmitting}
            >
              <X className="h-3.5 w-3.5 mr-1" />
              <span className="text-xs">Cancel</span>
            </Button>
            
            <Button 
              variant="ghost" 
              size="sm" 
              className="h-8 px-2 text-primary hover:text-primary"
              onClick={handleSave}
              disabled={isSubmitting}
            >
              <Check className="h-3.5 w-3.5 mr-1" />
              <span className="text-xs">Save</span>
            </Button>
          </div>
        )}
      </div>
      
      <div className="space-y-3">
        {/* Name */}
        <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
          <User className="h-4 w-4 text-muted-foreground" />
          {isEditing ? (
            <Input 
              value={editedContact.properties?.firstname || ''}
              onChange={(e) => handleChange('firstname', e.target.value)}
              placeholder="First name"
              className="h-8 text-sm"
            />
          ) : (
            <div className="text-sm">
              {contact.properties.firstname || ''} {contact.properties.lastname || ''}
            </div>
          )}
        </div>
        
        {/* Email */}
        <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
          <Mail className="h-4 w-4 text-muted-foreground" />
          <div className="text-sm">{contact.properties.email || 'No email'}</div>
        </div>
        
        {/* Phone */}
        <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
          <Phone className="h-4 w-4 text-muted-foreground" />
          {isEditing ? (
            <Input 
              value={editedContact.properties?.phone || ''}
              onChange={(e) => handleChange('phone', e.target.value)}
              placeholder="Phone number"
              className="h-8 text-sm"
            />
          ) : (
            <div className="text-sm">{contact.properties.phone || 'No phone'}</div>
          )}
        </div>
        
        {/* Company */}
        <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          {isEditing ? (
            <Input 
              value={editedContact.properties?.company || ''}
              onChange={(e) => handleChange('company', e.target.value)}
              placeholder="Company name"
              className="h-8 text-sm"
            />
          ) : (
            <div className="text-sm">{contact.properties.company || 'No company'}</div>
          )}
        </div>
        
        {/* Location */}
        <div className="grid grid-cols-[20px_1fr] gap-2 items-center">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          {isEditing ? (
            <Input 
              value={editedContact.properties?.city || ''}
              onChange={(e) => handleChange('city', e.target.value)}
              placeholder="City"
              className="h-8 text-sm"
            />
          ) : (
            <div className="text-sm">
              {[
                contact.properties.city,
                contact.properties.state,
                contact.properties.country
              ].filter(Boolean).join(', ') || 'No location'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
