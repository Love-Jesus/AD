import { useEffect, useMemo, useRef, useState } from "react";
import { Widget } from "./widget-types";
import { getWidgetScriptUrl } from "@/lib/runtime-config";

interface SimpleWidgetPreviewProps {
  widget: Widget;
  className?: string;
}

export function SimpleWidgetPreview({ widget, className }: SimpleWidgetPreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const widgetScriptSrc = getWidgetScriptUrl();

  // Create a minimal HTML page that loads the widget script with the current configuration
  const previewHtml = useMemo(() => {
    // Convert the widget configuration to a JSON string
    const widgetConfigJson = JSON.stringify(widget, null, 2);
    
    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Widget Preview</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
            margin: 0;
            padding: 10px;
            line-height: 1.5;
            background-color: #f9fafb;
            color: #111827;
          }
          
          @media (prefers-color-scheme: dark) {
            body {
              background-color: #1f2937;
              color: #f9fafb;
            }
            .placeholder {
              background-color: #374151 !important;
              color: #9ca3af !important;
            }
            p {
              color: #d1d5db;
            }
          }
          
          .content {
            max-width: 800px;
            margin: 0 auto;
          }
          h1 { 
            font-size: 16px; 
            margin-bottom: 8px; 
          }
          p { 
            margin-bottom: 8px;
            font-size: 12px;
          }
          .placeholder {
            background-color: #e5e7eb;
            border-radius: 6px;
            height: 60px;
            margin-bottom: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #6b7280;
            font-size: 12px;
          }
        </style>
      </head>
      <body>
        <div class="content">
          <h1>Example Website</h1>
          <div class="placeholder">Content Area</div>
          <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
        </div>

        <script>
          // Set the widget configuration
          window.widgetConfig = ${widgetConfigJson};
          
          // Add widget ID if available
          window.ADEALO_WIDGET_ID = "${widget.id || 'preview'}";
        </script>
        
        <!-- Load the actual widget script -->
        <script src="${widgetScriptSrc}"></script>
      </body>
      </html>
    `;
  }, [widget, widgetScriptSrc]);

  // Update the iframe content when the widget configuration changes
  useEffect(() => {
    if (iframeRef.current && iframeLoaded) {
      try {
        // Get the iframe document
        const iframeDoc = iframeRef.current.contentDocument || 
                         (iframeRef.current.contentWindow?.document);
        
        if (iframeDoc) {
          // Write the new HTML content
          iframeDoc.open();
          iframeDoc.write(previewHtml);
          iframeDoc.close();
        }
      } catch (error) {
        console.error("Error updating iframe content:", error);
      }
    }
  }, [iframeLoaded, previewHtml]);

  return (
    <div className={`rounded-lg overflow-hidden border shadow-md ${className || ''}`}>
      <div 
        className="text-xs p-1.5 text-white font-medium"
        style={{ backgroundColor: widget.design.primaryColor }}
      >
        Widget Preview
      </div>
      <iframe
        ref={iframeRef}
        className="w-full border-0"
        style={{ height: '200px', width: '250px' }}
        srcDoc={previewHtml}
        onLoad={() => setIframeLoaded(true)}
        title="Widget Preview"
        sandbox="allow-scripts allow-same-origin"
      />
    </div>
  );
}
