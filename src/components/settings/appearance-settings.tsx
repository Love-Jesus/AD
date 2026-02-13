import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Save, Palette, Monitor, Sun, Moon } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useTheme } from "@/components/theme-provider";

type Theme = 'light' | 'dark' | 'system';

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const [isSaving, setIsSaving] = useState(false);

  const handleThemeChange = (theme: Theme) => {
    setTheme(theme);
  };

  const handleSaveSettings = async () => {
    setIsSaving(true);
    try {
      // In a real implementation, save to Firestore
      await new Promise(resolve => setTimeout(resolve, 500)); // Simulate API call
      
      toast({
        title: "Settings saved",
        description: "Your appearance preferences have been updated.",
      });
    } catch (error) {
      console.error("Error saving settings:", error);
      toast({
        title: "Error",
        description: "Failed to save settings. Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const getThemeIcon = (theme: Theme) => {
    switch (theme) {
      case 'light':
        return <Sun className="h-4 w-4" />;
      case 'dark':
        return <Moon className="h-4 w-4" />;
      case 'system':
        return <Monitor className="h-4 w-4" />;
    }
  };

  const getThemeDescription = (theme: Theme) => {
    switch (theme) {
      case 'light':
        return 'Always use light mode';
      case 'dark':
        return 'Always use dark mode';
      case 'system':
        return 'Use system preference';
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5" />
            Theme
          </CardTitle>
          <CardDescription>
            Choose how the interface looks and feels.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <Label className="text-base font-medium">Color scheme</Label>
            <RadioGroup
              value={theme}
              onValueChange={(value) => handleThemeChange(value as Theme)}
              className="space-y-3"
            >
              {(['light', 'dark', 'system'] as const).map((theme) => (
                <div key={theme} className="flex items-center space-x-3">
                  <RadioGroupItem value={theme} id={theme} />
                  <Label 
                    htmlFor={theme} 
                    className="flex items-center gap-3 cursor-pointer flex-1"
                  >
                    <div className="flex items-center gap-2">
                      {getThemeIcon(theme)}
                      <span className="font-medium capitalize">{theme}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {getThemeDescription(theme)}
                    </span>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          {/* Theme Preview */}
          <div className="space-y-3">
            <Label className="text-base font-medium">Preview</Label>
            <div className="grid grid-cols-3 gap-3">
              {/* Light Preview */}
              <div className="relative">
                <div className="rounded-lg border-2 border-muted overflow-hidden">
                  <div className="bg-white p-3 space-y-2">
                    <div className="h-2 bg-gray-200 rounded"></div>
                    <div className="h-2 bg-gray-100 rounded w-3/4"></div>
                    <div className="h-6 bg-blue-500 rounded text-xs text-white flex items-center justify-center">
                      Button
                    </div>
                  </div>
                </div>
                <p className="text-xs text-center mt-1 text-muted-foreground">Light</p>
              </div>

              {/* Dark Preview */}
              <div className="relative">
                <div className="rounded-lg border-2 border-muted overflow-hidden">
                  <div className="bg-gray-900 p-3 space-y-2">
                    <div className="h-2 bg-gray-700 rounded"></div>
                    <div className="h-2 bg-gray-800 rounded w-3/4"></div>
                    <div className="h-6 bg-blue-600 rounded text-xs text-white flex items-center justify-center">
                      Button
                    </div>
                  </div>
                </div>
                <p className="text-xs text-center mt-1 text-muted-foreground">Dark</p>
              </div>

              {/* System Preview */}
              <div className="relative">
                <div className="rounded-lg border-2 border-muted overflow-hidden">
                  <div className="bg-gradient-to-br from-white to-gray-900 p-3 space-y-2">
                    <div className="h-2 bg-gradient-to-r from-gray-200 to-gray-700 rounded"></div>
                    <div className="h-2 bg-gradient-to-r from-gray-100 to-gray-800 rounded w-3/4"></div>
                    <div className="h-6 bg-blue-500 rounded text-xs text-white flex items-center justify-center">
                      Auto
                    </div>
                  </div>
                </div>
                <p className="text-xs text-center mt-1 text-muted-foreground">System</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Additional Appearance Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Interface</CardTitle>
          <CardDescription>
            Customize the interface to your preferences.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-dashed border-muted-foreground/25 p-6 text-center">
            <p className="text-sm text-muted-foreground">
              Additional interface customization options will be available in future updates.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button 
          onClick={handleSaveSettings} 
          disabled={isSaving}
          className="w-full sm:w-auto"
        >
          <Save className="h-4 w-4 mr-2" />
          {isSaving ? "Saving..." : "Save Preferences"}
        </Button>
      </div>
    </div>
  );
}
