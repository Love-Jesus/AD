import { useState, useEffect } from 'react';

interface EmailIframeProps {
  html: string;
  className?: string;
  height?: string | number;
}

export const EmailIframe: React.FC<EmailIframeProps> = ({ 
  html, 
  className = '', 
  height = '100%' 
}) => {
  const [iframeSrc, setIframeSrc] = useState('');

  useEffect(() => {
    // Create a full HTML document for the iframe with base styling
    const iframeHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <style>
            body {
              margin: 0;
              padding: 16px;
              color: #fff;
              background-color: transparent;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
            }
            img {
              max-width: 100%;
              height: auto;
            }
            a {
              color: #3C7EFF;
            }
          </style>
        </head>
        <body>
          ${html}
        </body>
      </html>
    `;
    
    // Use data URI to set the iframe content
    setIframeSrc(`data:text/html;charset=utf-8,${encodeURIComponent(iframeHtml)}`);
  }, [html]);

  return (
    <iframe
      src={iframeSrc}
      className={className}
      style={{ 
        width: '100%', 
        height: typeof height === 'number' ? `${height}px` : height, 
        border: 'none',
        backgroundColor: 'transparent'
      }}
      title="Email Content"
      sandbox="allow-same-origin"
    />
  );
};
