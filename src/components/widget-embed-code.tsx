import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { 
  Card, 
  CardContent, 
  CardDescription, 
  CardFooter,
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { Code, Copy, Check, ExternalLink } from "lucide-react";

interface WidgetEmbedCodeProps {
  widgetId: string;
  widgetName: string;
  onClose?: () => void;
  onError?: () => void;
}

export function WidgetEmbedCode({ widgetId, widgetName, onClose, onError }: WidgetEmbedCodeProps) {
  const [embedCode, setEmbedCode] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const widgetScriptSrc =
    import.meta.env.VITE_WIDGET_SCRIPT_URL || "https://widget.adealo.com/widget.js";

  useEffect(() => {
    setIsLoading(true);
    setError(null);

    if (!widgetId) {
      setError("Missing widget ID. Please select a widget first.");
      setIsLoading(false);
      if (onError) onError();
      return;
    }

    const scriptTag = `<script src="${widgetScriptSrc}" data-widget-id="${widgetId}" async></script>`;
    setEmbedCode(scriptTag);
    setIsLoading(false);
  }, [widgetId, widgetScriptSrc, onError]);

  // Handle copy to clipboard
  const handleCopy = () => {
    navigator.clipboard.writeText(embedCode);
    setCopied(true);
    
    // Reset copied state after 2 seconds
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Code className="h-5 w-5 text-primary" />
          <CardTitle>Widget Embed Code</CardTitle>
        </div>
        <CardDescription>
          Copy this code and paste it into your website to display the "{widgetName}" widget
        </CardDescription>
      </CardHeader>
      
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center items-center py-8">
            <div className="animate-spin h-8 w-8 border-4 border-primary rounded-full border-t-transparent"></div>
          </div>
        ) : error ? (
          <div className="space-y-4">
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-md text-red-500">
              {error}
            </div>
            <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-md text-sm text-muted-foreground">
              Select an active widget to generate its install snippet.
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4">
              <h3 className="text-sm font-medium mb-2">Instructions:</h3>
              <ol className="list-decimal pl-5 text-sm text-muted-foreground space-y-1">
                <li>Copy the code below</li>
                <li>Paste it just before the closing <code className="bg-muted px-1 py-0.5 rounded">&lt;/body&gt;</code> tag in your HTML</li>
                <li>The widget will automatically appear on your website</li>
              </ol>
            </div>
            
            <div className="relative">
              <pre className="p-4 bg-muted rounded-md overflow-auto max-h-[300px] text-xs">
                <code>{embedCode}</code>
              </pre>
              
              <Button 
                size="sm" 
                variant="ghost" 
                className="absolute top-2 right-2"
                onClick={handleCopy}
              >
                {copied ? (
                  <Check className="h-4 w-4 text-green-500" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            
            <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-md text-amber-700 text-sm">
              <p className="flex items-start gap-2">
                <span className="mt-0.5">⚠️</span>
                <span>
                  Make sure your widget is <strong>Active</strong> for it to appear on your website. 
                  You can change the widget status from the Widgets page.
                </span>
              </p>
            </div>
          </>
        )}
      </CardContent>
      
      <CardFooter className="flex justify-between">
        {onClose && (
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        )}
        
        <Button 
          variant="link" 
          className="ml-auto text-primary"
          onClick={() => window.open('https://docs.adealo.com/widgets/installation', '_blank')}
        >
          <ExternalLink className="h-4 w-4 mr-1" />
          View Documentation
        </Button>
      </CardFooter>
    </Card>
  );
}
