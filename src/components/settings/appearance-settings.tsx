import { Palette } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

type Theme = "light" | "dark" | "system";

type ThemeOption = {
  value: Theme;
  label: string;
};

const themeOptions: ThemeOption[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();

  return (
    <Card className="overflow-hidden border-border/60 bg-card shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Palette className="h-4 w-4 text-muted-foreground" />
          Theme
        </CardTitle>
        <CardDescription className="text-xs">Choose how the interface looks.</CardDescription>
      </CardHeader>
      <CardContent className="pt-0 pb-4">
        <div className="flex flex-col gap-2.5 rounded-lg border border-border/60 bg-muted/[0.06] p-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] font-medium leading-none tracking-[-0.01em] text-foreground">Interface theme</p>
          <div
            role="radiogroup"
            aria-label="Interface theme"
            className="grid w-full grid-cols-3 rounded-md bg-muted p-0.5 sm:w-auto"
          >
            {themeOptions.map((option) => {
              const isActive = theme === option.value;

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setTheme(option.value)}
                  role="radio"
                  aria-checked={isActive}
                  className={cn(
                    "flex h-7 min-w-[72px] items-center justify-center rounded-[7px] px-2.5 text-[12px] font-medium leading-none transition-colors duration-150",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    isActive
                      ? "bg-background text-foreground shadow-[0_1px_2px_rgba(15,23,42,0.14),0_0_0_1px_hsl(var(--border)/0.55)]"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
