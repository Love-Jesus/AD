export interface Invitation {
  id?: string;
  email: string;
  teamId: string;
  teamOwnerId: string;
  token: string;
  status: 'pending' | 'accepted' | 'expired';
  role: 'admin' | 'member';
  createdBy: string;
  createdAt: any; // Firestore Timestamp
  expiresAt: any; // Firestore Timestamp
  updatedAt: any; // Firestore Timestamp
  emailSent?: boolean;
  emailSentAt?: any; // Firestore Timestamp
  teamName?: string; // Optional, populated by invitation lookup endpoint
}
