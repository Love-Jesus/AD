import * as React from "react"
import {
  Bot,
  Settings,
  LayoutDashboard,
  Zap,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  MessageSquare,
  PlusSquare,
  HelpCircle,
  Sparkles
} from "lucide-react"

import { NavMain } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import { Button } from "@/components/ui/button"
import { AdealoLogo } from "@/components/adealo-logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarGroup,
  SidebarSeparator,
  useSidebar
} from "@/components/ui/sidebar"

// Function to get navigation items based on user role
const getNavigationData = (isAdmin: boolean, hasTeam: boolean, isPremium: boolean) => {
  // Common data for all users
  const userData = {
    name: "User",
    email: "user@example.com",
    avatar: "/avatars/user.jpg",
  };
  
  // Main navigation - Dashboard for everyone
  const mainNav = [
    {
      title: "Dashboard",
      url: "/dashboard",
      icon: LayoutDashboard,
      description: "Overview of your activities",
      items: isAdmin ? [
        {
          title: "Analytics",
          url: "/dashboard/analytics",
          isActive: false
        }
      ] : []
    }
  ];
  
  // Core features - different for admin vs regular users
  const coreNav = [
    {
      title: "Inbox",
      url: "/chat",
      icon: MessageSquare,
      description: "Manage customer conversations",
      items: []
    },
    {
      title: "Leads",
      url: "/leads",
      icon: Zap,
      description: "Track and manage leads captured from your website",
      items: []
    }
  ];
  
  // Admin-specific items
  if (isAdmin) {
    coreNav.push(
      {
        title: "Widgets",
        url: "/widget",
        icon: PlusSquare,
        description: "Create and manage widgets for your website",
        items: []
      },
      {
        title: "AI Agents",
        url: "/agents",
        icon: Bot,
        description: "Create and manage AI agents",
        items: []
      }
    );
  } else {
    // Regular user still gets widgets but not create widget
    coreNav.push({
      title: "Widgets",
      url: "/widget",
      icon: Bot,
      description: "View and manage widgets",
      items: []
    });
  }
  
  // Only show pricing if user doesn't have a team (not paying)
  if (!hasTeam && !isPremium) {
    coreNav.push({
      title: "Pricing",
      url: "/pricing",
      icon: CreditCard,
      description: "View and compare subscription plans",
      items: []
    });
  }
  
  // Settings and help - for all users
  const teamNav = [
    {
      title: "Settings",
      url: "/settings",
      icon: Settings,
      description: "Configure your workspace and account settings",
      items: []
    },
    {
      title: "Help",
      url: "#",
      icon: HelpCircle,
      description: "Get help and documentation",
      items: []
    }
  ];
  
  // Add upgrade CTA if not premium
  if (!isPremium) {
    teamNav.push({
      title: "Upgrade to Pro",
      url: "/upgrade",
      icon: Sparkles,
      description: "Get access to premium features",
      items: []
    });
  }
  
  return {
    user: userData,
    mainNav,
    coreNav,
    teamNav
  };
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { toggleSidebar } = useSidebar();
  
  // Check if user is admin - this is a placeholder
  // In a real implementation, you would check user roles/permissions
  const isAdmin = true;
  
  // Determine if user has a team (is paying)
  // This is a placeholder - in a real implementation, you would check if the user has a team
  const hasTeam = true; 
  
  // Determine if user has premium features
  const isPremium = false;
  
  // Get navigation data based on user role
  const data = React.useMemo(() => getNavigationData(isAdmin, hasTeam, isPremium), [isAdmin, hasTeam, isPremium]);
  return (
    <Sidebar 
      collapsible="icon" 
      {...props} 
      className="glass-sidebar overflow-hidden"
      style={{ 
        width: 'auto', 
        maxWidth: '15rem', 
        maxHeight: '100vh',
        overflowX: 'hidden', // Prevent horizontal scrollbar
        overflowY: 'hidden', // Prevent vertical scrollbar
        boxSizing: 'border-box' // Ensure padding is included in width
      }}
    >
      <SidebarHeader className="p-3 pb-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center">
            <div className="flex items-center">
              {/* Logo for expanded state only */}
              <div className="group-data-[state=expanded]:block group-data-[state=collapsed]:hidden">
                <AdealoLogo className="h-5 w-auto" />
              </div>
              {/* Maximize button for collapsed state */}
              <Button
                variant="ghost"
                size="sm"
                className="group-data-[state=expanded]:hidden group-data-[state=collapsed]:flex p-1 h-8 w-8 rounded-md hover:bg-muted/20 items-center justify-center"
                onClick={toggleSidebar}
                title="Maximize Sidebar"
              >
                <ChevronRight className="h-4 w-4 text-muted-foreground/80" />
                <span className="sr-only">Maximize Sidebar</span>
              </Button>
            </div>
          </div>
          
          {/* Minimize button that only shows when sidebar is expanded and not hovered */}
          <Button
            variant="ghost"
            size="sm"
            className="p-1 h-7 w-7 rounded-full hover:bg-muted/20 group-data-[state=collapsed]:hidden"
            onClick={toggleSidebar}
            title="Minimize Sidebar"
          >
            <ChevronLeft className="h-4 w-4 text-muted-foreground/80" />
            <span className="sr-only">Minimize Sidebar</span>
          </Button>
        </div>
      </SidebarHeader>
      
      <SidebarContent className="px-3 py-1 overflow-y-auto">
        {/* Main Navigation */}
        <SidebarGroup className="mb-1">
          <NavMain items={data.mainNav} />
        </SidebarGroup>
        
        {/* Separator after Dashboard for admin users */}
        {isAdmin && <SidebarSeparator className="my-2 bg-border/30" />}
        
        {/* Core Features */}
        <SidebarGroup className="mb-2">
          <NavMain items={data.coreNav} />
        </SidebarGroup>
        
        <SidebarSeparator className="my-2 bg-border/30" />
        
        {/* Team Management and Settings */}
        <SidebarGroup>
          <NavMain items={data.teamNav} />
        </SidebarGroup>
      </SidebarContent>
      
      <SidebarFooter className="border-t border-sidebar-border/20 p-3">
        <div className="flex items-center justify-end">
          {/* User profile */}
          <div className="group-data-[collapsible=icon]:hidden">
            <NavUser user={data.user} />
          </div>
        </div>
      </SidebarFooter>
      
      {/* SidebarRail removed */}
    </Sidebar>
  )
}
