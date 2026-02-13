import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { auth } from '@/lib/firebase';

/**
 * Uploads a file to Firebase Storage and returns the download URL
 * @param file The file to upload
 * @param path Optional path within storage (defaults to 'uploads')
 * @returns Promise with the download URL and file name
 */
export const uploadFile = async (
  file: File,
  path = 'uploads'
): Promise<{ url: string; name: string }> => {
  // Validate file size (max 10MB)
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File size exceeds maximum limit of 10MB`);
  }

  // Get current user ID for organizing files
  const userId = auth.currentUser?.uid;
  if (!userId) {
    throw new Error('User not authenticated');
  }

  try {
    const storage = getStorage();
    
    // Create a unique filename to prevent collisions
    const fileExtension = file.name.split('.').pop();
    const uniqueFileName = `${uuidv4()}.${fileExtension}`;
    
    // Create the full path including user ID for organization
    const fullPath = `${path}/${userId}/${uniqueFileName}`;
    const storageRef = ref(storage, fullPath);
    
    // Upload the file
    await uploadBytes(storageRef, file);
    
    // Get the download URL
    const downloadUrl = await getDownloadURL(storageRef);
    
    return {
      url: downloadUrl,
      name: file.name
    };
  } catch (error) {
    console.error('Error uploading file:', error);
    throw new Error('Failed to upload file. Please try again.');
  }
};

/**
 * Validates if a file type is allowed
 * @param file The file to validate
 * @returns Boolean indicating if the file type is allowed
 */
export const isAllowedFileType = (file: File): boolean => {
  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'text/csv'
  ];
  
  return allowedTypes.includes(file.type);
};

/**
 * Uploads multiple files to Firebase Storage
 * @param files Array of files to upload
 * @param path Optional path within storage
 * @returns Promise with array of download URLs and file names
 */
export const uploadMultipleFiles = async (
  files: File[],
  path = 'uploads'
): Promise<Array<{ url: string; name: string }>> => {
  // Limit to 5 files at a time
  const MAX_FILES = 5;
  if (files.length > MAX_FILES) {
    throw new Error(`Cannot upload more than ${MAX_FILES} files at once`);
  }
  
  // Validate all files before uploading
  for (const file of files) {
    if (!isAllowedFileType(file)) {
      throw new Error(`File type not allowed: ${file.name}`);
    }
    
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`File size exceeds maximum limit of 10MB: ${file.name}`);
    }
  }
  
  // Upload all files concurrently
  const uploadPromises = files.map(file => uploadFile(file, path));
  return Promise.all(uploadPromises);
};
