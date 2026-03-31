import { useEffect, useMemo, useRef, useState } from "react";
import { Widget } from "./widget-types";
import { getWidgetScriptUrl } from "@/lib/runtime-config";

interface EmbeddedWidgetPreviewProps {
  widget: Widget;
  previewDevice: 'desktop' | 'mobile' | 'tablet';
}

export function EmbeddedWidgetPreview({ widget, previewDevice }: EmbeddedWidgetPreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const widgetScriptSrc = getWidgetScriptUrl();

  // Create a minimal HTML page that loads the widget script with the current configuration
  const previewHtml = useMemo(() => {
    // Convert the widget configuration to a JSON string
    const widgetConfigJson = JSON.stringify(widget, null, 2);
    
    // Determine the initial widget state based on previewState
    const initialWidgetState = widget.previewState || 'initial';
    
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
            padding: 20px;
            line-height: 1.5;
          }
          .content {
            max-width: 800px;
            margin: 0 auto;
          }
          h1 { font-size: 24px; margin-bottom: 16px; }
          p { margin-bottom: 16px; }
          .placeholder {
            background-color: #f1f5f9;
            border-radius: 8px;
            height: 200px;
            margin-bottom: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #64748b;
            font-size: 14px;
          }
        </style>
      </head>
      <body>
        <div class="content">
          <h1>Example Website</h1>
          <p>This is a preview of how your widget will appear on your website. The widget configuration updates in real-time as you make changes in the editor.</p>
          
          <div class="placeholder">Content Area</div>
          
          <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nullam in dui mauris. Vivamus hendrerit arcu sed erat molestie vehicula. Sed auctor neque eu tellus rhoncus ut eleifend nibh porttitor.</p>
          
          <p>Ut aliquam sollicitudin leo. Cras elementum ultrices diam. Maecenas ligula massa, varius a, semper congue, euismod non, mi.</p>
        </div>

        <script>
          // Set the widget configuration
          window.widgetConfig = ${widgetConfigJson};
          
          // Add widget ID if available
          window.ADEALO_WIDGET_ID = "${widget.id || 'preview'}";
          
          // Set the initial widget state
          window.ADEALO_WIDGET_INITIAL_STATE = "${initialWidgetState}";
          
          // Add a script to control the widget state after it loads
          window.addEventListener('load', function() {
            setTimeout(function() {
              // This will be picked up by the widget.js script to set the initial state
              const widgetEvent = new CustomEvent('adealo-widget-set-state', { 
                detail: { state: "${initialWidgetState}" } 
              });
              window.dispatchEvent(widgetEvent);
            }, 500);
          });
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

  // Get container class based on device
  const getContainerClass = () => {
    switch (previewDevice) {
      case 'mobile':
        return 'w-[320px] mx-auto';
      case 'tablet':
        return 'w-[768px] mx-auto';
      case 'desktop':
      default:
        return 'w-full';
    }
  };

  return (
    <div className={getContainerClass()}>
      <iframe
        ref={iframeRef}
        className="w-full h-full border-0 rounded-lg"
        style={{ height: '700px' }}
        srcDoc={previewHtml}
        onLoad={() => setIframeLoaded(true)}
        title="Widget Preview"
        sandbox="allow-scripts allow-same-origin"
      />
    </div>
  );
}
