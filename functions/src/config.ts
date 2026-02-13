import * as fs from 'fs';
import * as path from 'path';

// Direct environment variable loading for Windows compatibility
try {
  // Try to load environment variables from .env file
  const envPath = path.resolve(process.cwd(), 'functions', '.env');
  console.log('Attempting to load .env from:', envPath);

  if (fs.existsSync(envPath)) {
    console.log('.env file found at:', envPath);
    const envContent = fs.readFileSync(envPath, 'utf8');

    // Parse .env file and set environment variables
    envContent.split('\n').forEach(line => {
      const match = line.match(/^([^=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim();
        if (key && value && !process.env[key]) {
          process.env[key] = value;
          console.log(`Set environment variable: ${key}`);
        }
      }
    });
  } else {
    console.log('No .env file found at:', envPath);
    console.log('Current working directory:', process.cwd());
    console.log('Using environment variables set in index.ts or system environment');
  }
} catch (error) {
  console.error('Error loading .env file:', error);
  console.log('Using environment variables set in index.ts or system environment');
}

// In Firebase Functions v2, functions.config() is deprecated
// Use environment variables directly or Firebase App Config
const config = {};

// Helper function to get environment variable from multiple sources
const getEnv = (configPath: string[], envVar: string): string | undefined => {
  // Try to get from functions.config()
  let value: any = config;
  for (const key of configPath) {
    value = value?.[key];
    if (value === undefined) break;
  }
  
  // If not found in functions.config(), try process.env
  if (value === undefined) {
    value = process.env[envVar];
  }
  
  return value;
};

export default {
  ipinfo: {
    accessToken: getEnv(['ipinfo', 'access_token'], 'IPINFO_ACCESS_TOKEN'),
  },
  sendgrid: {
    apiKey: getEnv(['sendgrid', 'api_key'], 'SENDGRID_API_KEY'),
  },
  stripe: {
    secretKey: getEnv(['stripe', 'secret_key'], 'STRIPE_SECRET_KEY'),
    webhookSecret: getEnv(['stripe', 'webhook_secret'], 'STRIPE_WEBHOOK_SECRET'),
    publishableKey: getEnv(['stripe', 'publishable_key'], 'STRIPE_PUBLISHABLE_KEY'),
  },
  firebase: {
    databaseURL: getEnv(['firebase', 'database_url'], 'DATABASE_URL'),
    projectId: getEnv(['firebase', 'project_id'], 'PROJECT_ID'),
    storageBucket: getEnv(['firebase', 'storage_bucket'], 'STORAGE_BUCKET'),
  },
  nodeEnv: getEnv(['node_env'], 'NODE_ENV') || 'development',
};

// Log configuration for debugging
console.log('Configuration loaded:', {
  ipinfo: { accessToken: '***' }, // Mask sensitive data
  sendgrid: { apiKey: '***' },
  stripe: { secretKey: '***', webhookSecret: '***', publishableKey: '***' },
  firebase: {
    databaseURL: getEnv(['firebase', 'database_url'], 'DATABASE_URL'),
    projectId: getEnv(['firebase', 'project_id'], 'PROJECT_ID'),
    storageBucket: getEnv(['firebase', 'storage_bucket'], 'STORAGE_BUCKET'),
  },
  nodeEnv: getEnv(['node_env'], 'NODE_ENV') || 'development',
});
