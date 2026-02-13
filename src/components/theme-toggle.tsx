"use client"

import { Moon, Sun, Laptop } from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export interface ThemeToggleProps {
  onOpenChange?: (open: boolean) => void;
}

export function ThemeToggle({ onOpenChange }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-8 w-8 rounded-full hover:bg-muted/20 transition-all duration-200 relative flex items-center justify-center"
        >
          <Sun className={`h-[16px] w-[16px] transition-all text-muted-foreground/80 absolute ${theme === 'dark' ? '-rotate-90 scale-0' : 'rotate-0 scale-100'}`} />
          <Moon className={`h-[16px] w-[16px] transition-all text-muted-foreground/80 absolute ${theme === 'dark' ? 'rotate-0 scale-100' : 'rotate-90 scale-0'}`} />
          <span className="sr-only">Toggle theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="rounded-md">
        <DropdownMenuItem 
          onClick={() => setTheme("light")} 
          className="focus:bg-muted/20 rounded-sm mx-1 px-3 py-1.5 text-sm"
        >
          <Sun className="mr-2.5 h-3.5 w-3.5 text-muted-foreground/80" />
          <span>Light</span>
        </DropdownMenuItem>
        <DropdownMenuItem 
          onClick={() => setTheme("dark")} 
          className="focus:bg-muted/20 rounded-sm mx-1 px-3 py-1.5 text-sm"
        >
          <Moon className="mr-2.5 h-3.5 w-3.5 text-muted-foreground/80" />
          <span>Dark</span>
        </DropdownMenuItem>
        <DropdownMenuItem 
          onClick={() => setTheme("system")} 
          className="focus:bg-muted/20 rounded-sm mx-1 px-3 py-1.5 text-sm"
        >
          <Laptop className="mr-2.5 h-3.5 w-3.5 text-muted-foreground/80" />
          <span>System</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
