import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Bell, Mail, Volume2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { auth } from "@/lib/firebase";
import { listenToNotificationSettings, saveNotificationSettings } from "@/services/notifications";

interface NotificationSettings {
  email: {
    teamUpdates: boolean;
    billingUpdates: boolean;
    leadAlerts: boolean;
  };
  push: {
    enabled: boolean;
    sound: boolean;
  };
}

const serializeSettings = (value: NotificationSettings) =>
  JSON.stringify({
    email: value.email,
    push: value.push,
  });

export function NotificationSettings() {
  const [settings, setSettings] = useState<NotificationSettings>({
    email: {
      teamUpdates: true,
      billingUpdates: true,
      leadAlerts: true,
    },
    push: {
      enabled: true,
      sound: false,
    },
  });
  const [isSaving, setIsSaving] = useState(false);
  const [hasSaved, setHasSaved] = useState(false);
  const hasLoadedSettingsRef = useRef(false);
  const persistedSnapshotRef = useRef<string>("");

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    const unsubscribe = listenToNotificationSettings(userId, (data) => {
      const nextSettings: NotificationSettings = {
        email: {
          teamUpdates: data.emailTeamUpdates ?? true,
          billingUpdates: data.emailBillingUpdates ?? true,
          leadAlerts: data.emailLeadAlerts ?? true,
        },
        push: {
          enabled: data.pushEnabled,
          sound: data.pushSound
        }
      };
      persistedSnapshotRef.current = serializeSettings(nextSettings);
      setSettings((prev) => (
        serializeSettings(prev) === persistedSnapshotRef.current ? prev : nextSettings
      ));
      hasLoadedSettingsRef.current = true;
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!hasLoadedSettingsRef.current) return;
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    const currentSnapshot = serializeSettings(settings);
    if (currentSnapshot === persistedSnapshotRef.current) return;

    setHasSaved(false);
    const timeoutId = setTimeout(() => {
      const persist = async () => {
        setIsSaving(true);
        try {
          await saveNotificationSettings(userId, {
            pushEnabled: settings.push.enabled,
            pushSound: settings.push.sound,
            emailTeamUpdates: settings.email.teamUpdates,
            emailBillingUpdates: settings.email.billingUpdates,
            emailLeadAlerts: settings.email.leadAlerts,
          });
          persistedSnapshotRef.current = currentSnapshot;
          setHasSaved(true);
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

      void persist();
    }, 350);

    return () => clearTimeout(timeoutId);
  }, [settings]);

  const handleEmailSettingChange = (key: keyof NotificationSettings['email'], value: boolean) => {
    setSettings(prev => ({
      ...prev,
      email: {
        ...prev.email,
        [key]: value
      }
    }));
  };

  const handlePushSettingChange = (key: keyof NotificationSettings['push'], value: boolean) => {
    setSettings(prev => ({
      ...prev,
      push: {
        ...prev.push,
        [key]: value
      }
    }));
  };

  const requestNotificationPermission = async () => {
    if ('Notification' in window) {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        handlePushSettingChange('enabled', true);
        toast({
          title: "Notifications enabled",
          description: "You'll now receive browser notifications.",
        });
      } else {
        toast({
          title: "Permission denied",
          description: "Please enable notifications in your browser settings.",
        });
        handlePushSettingChange('enabled', false);
      }
    }
  };

  const handlePushToggle = async (checked: boolean) => {
    if (!('Notification' in window)) {
      handlePushSettingChange('enabled', false);
      return;
    }
    if (checked && Notification.permission === 'default') {
      await requestNotificationPermission();
      return;
    }
    if (checked && Notification.permission === 'denied') {
      toast({
        title: "Permission denied",
        description: "Please enable notifications in your browser settings.",
      });
      handlePushSettingChange('enabled', false);
      return;
    }
    handlePushSettingChange('enabled', checked);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            Email Notifications
          </CardTitle>
          <CardDescription>
            Choose which email notifications you'd like to receive.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="team-updates">Team invitations and updates</Label>
                <p className="text-sm text-muted-foreground">
                  Get notified when you're invited to teams or when team settings change
                </p>
              </div>
              <Switch
                id="team-updates"
                checked={settings.email.teamUpdates}
                onCheckedChange={(checked) => handleEmailSettingChange('teamUpdates', checked)}
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="billing-updates">Billing and subscription changes</Label>
                <p className="text-sm text-muted-foreground">
                  Important updates about your subscription and billing
                </p>
              </div>
              <Switch
                id="billing-updates"
                checked={settings.email.billingUpdates}
                onCheckedChange={(checked) => handleEmailSettingChange('billingUpdates', checked)}
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="lead-alerts">New leads captured</Label>
                <p className="text-sm text-muted-foreground">
                  Get notified when new leads are captured through your widgets
                </p>
              </div>
              <Switch
                id="lead-alerts"
                checked={settings.email.leadAlerts}
                onCheckedChange={(checked) => handleEmailSettingChange('leadAlerts', checked)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Browser Notifications
          </CardTitle>
          <CardDescription>
            Manage your browser notification preferences.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="push-enabled">Enable browser notifications</Label>
                <p className="text-sm text-muted-foreground">
                  Receive real-time notifications in your browser
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!settings.push.enabled && 'Notification' in window && Notification.permission === 'default' && (
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={requestNotificationPermission}
                  >
                    Enable
                  </Button>
                )}
                <Switch
                  id="push-enabled"
                  checked={settings.push.enabled}
                  onCheckedChange={handlePushToggle}
                  disabled={'Notification' in window && Notification.permission === 'denied'}
                />
              </div>
            </div>

            {settings.push.enabled && (
              <>
                <Separator />
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="sound-enabled" className="flex items-center gap-2">
                      <Volume2 className="h-4 w-4" />
                      Sound notifications
                    </Label>
                    <p className="text-sm text-muted-foreground">
                      Play a sound when you receive notifications
                    </p>
                  </div>
                  <Switch
                    id="sound-enabled"
                    checked={settings.push.sound}
                    onCheckedChange={(checked) => handlePushSettingChange('sound', checked)}
                  />
                </div>
              </>
            )}
          </div>

          {'Notification' in window && Notification.permission === 'denied' && (
            <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4 dark:border-yellow-800 dark:bg-yellow-950">
              <p className="text-sm text-yellow-800 dark:text-yellow-200">
                Browser notifications are blocked. Please enable them in your browser settings to receive notifications.
              </p>
            </div>
          )}

          <div className="pt-1 text-xs text-muted-foreground">
            {isSaving ? "Saving changes…" : hasSaved ? "Saved" : "Changes save automatically"}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
