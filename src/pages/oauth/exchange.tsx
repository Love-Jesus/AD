import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Spinner } from '../../components/ui/spinner';

/**
 * OAuth Exchange Page
 * 
 * This page handles the OAuth callback from Nylas.
 * It exchanges the authorization code for an access token.
 */
const OAuthExchangePage = () => {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Processing authentication...');
  const navigate = useNavigate();

  useEffect(() => {
    const processOAuth = async () => {
      try {
        // Get code from URL
        const urlParams = new URLSearchParams(window.location.search);
        const code = urlParams.get('code');
        const state = urlParams.get('state');
        
        if (!code) {
          setStatus('error');
          setMessage('Error: No authorization code received');
          return;
        }

        // Exchange code for token
        const functions = getFunctions();
        const exchangeCodeForToken = httpsCallable(functions, 'exchangeCodeForToken');
        
        setMessage('Exchanging authorization code for access token...');
        const result = await exchangeCodeForToken({ code, state });
        const data = result.data as { success: boolean, grantId: string };
        
        if (data.success) {
          setStatus('success');
          setMessage('Successfully connected to Nylas!');
          
          // Redirect to dashboard after a short delay
          setTimeout(() => {
            navigate('/dashboard/agent');
          }, 2000);
        } else {
          setStatus('error');
          setMessage('Failed to connect to Nylas');
        }
      } catch (error) {
        console.error('Error processing OAuth:', error);
        setStatus('error');
        setMessage('An error occurred while connecting to Nylas');
      }
    };
    
    processOAuth();
  }, [navigate]);
  
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-900">
      <div className="p-8 bg-gray-800 rounded-lg shadow-lg text-center max-w-md w-full">
        <h1 className="text-2xl font-bold text-white mb-4">Nylas Authentication</h1>
        
        <div className="mb-6">
          <p className="text-gray-300 mb-4">{message}</p>
          
          {status === 'loading' && (
            <div className="flex justify-center">
              <Spinner size="lg" />
            </div>
          )}
          
          {status === 'success' && (
            <div className="text-green-400 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span>Success!</span>
            </div>
          )}
          
          {status === 'error' && (
            <div className="text-red-400 flex items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span>Error</span>
            </div>
          )}
        </div>
        
        {status === 'error' && (
          <button
            onClick={() => navigate('/dashboard/agent')}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
          >
            Return to Dashboard
          </button>
        )}
      </div>
    </div>
  );
};

export default OAuthExchangePage;
