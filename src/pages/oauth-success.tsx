import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

export default function OAuthSuccess() {
  const [searchParams] = useSearchParams();

  useEffect(() => {
    const error = searchParams.get('error');
    const type = searchParams.get('type');
    const connectionId = searchParams.get('connection_id');

    if (window.opener) {
      // Send message back to parent window
      if (type === 'microsoft') {
        window.opener.postMessage(
          { type: 'microsoft-oauth', connection_id: connectionId, error },
          window.location.origin
        );
      } else {
        window.opener.postMessage(
          { type: 'google-oauth', connection_id: connectionId, error },
          window.location.origin
        );
      }
      window.close();
    }
  }, [searchParams]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <h1 className="text-2xl font-bold mb-2">
          {searchParams.get('type') === 'microsoft' ? 'Connecting Microsoft...' : 'Connecting Google Calendar...'}
        </h1>
        <p className="text-muted-foreground">You can close this window.</p>
      </div>
    </div>
  );
}
