import * as React from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
// Import icons from lucide-react
import {
  BarChart3,
  Inbox,
  User,
  Mail,
  Plus,
  Settings,
  CreditCard,
  Bot,
  Moon,
  ChevronDown,
  ChevronLeft,
  LogOut
} from 'lucide-react';

import { AdealoLogo } from "@/components/adealo-logo";
import { cn } from "@/lib/utils"; // Corrected syntax here
import { auth } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import "./intercom-sidebar.css";
import { setAgentAway, getAgentAwayStatus, listenToAgentAwayStatus } from "@/services/agentStatus";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { useTheme } from "@/components/theme-provider";
import { getCurrentUserTeam } from "@/services/teams";

// Type definitions
type NavItem = {
  title: string;
  url?: string; // Make url optional for parent items
  icon: React.ElementType;
  description: string;
  badge?: number;
  items?: NavItem[];
  isActive?: boolean;
};

type NavSection = {
  title?: string;
  items: NavItem[];
};

type UserData = {
  name: string;
  email: string;
  avatar?: string;
};

// Function to get navigation items based on user role
const getNavigationData = (
  isAdmin: boolean,
  hasTeam: boolean,
  isPremium: boolean,
  isAgencyPlan: boolean
) => {
  // Common data for all users
  const currentUser = auth.currentUser;
  const userData: UserData = {
    name: currentUser?.displayName || currentUser?.email || "User",
    email: currentUser?.email || "",
    avatar: currentUser?.photoURL || undefined,
  };
  
  // Main navigation section (Analytics lives in the footer)
  const mainNav: NavSection = {
    items: []
  };
  
  // Core features section (no title)
  const coreNav: NavSection = {
    items: [
      {
        title: "Communications",
        url: "/chat",
        icon: Inbox,
        description: "Manage customer conversations",
      },
    ]
  };
  
  // Admin-specific items
  if (isAdmin) {
    coreNav.items.push({
      title: "Widgets",
      url: isAgencyPlan ? "/widget" : "/settings?section=channels-messenger",
      icon: Plus,
      description: isAgencyPlan
        ? "Create and manage widgets for your website"
        : "Edit your messenger and install it on your site",
    });
    coreNav.items.push({
      title: "AI Agents",
      url: isAgencyPlan ? "/agents" : "/settings?section=channels-agents",
      icon: Bot,
      description: isAgencyPlan
        ? "Create and manage AI agents"
        : "Edit your AI agent configuration",
    });
  } else {
    coreNav.items.push({
      title: "Widgets",
      url: "/settings?section=channels-messenger",
      icon: Bot,
      description: "Edit your messenger and install it on your site",
    });
  }
  
  // Only show pricing if user doesn't have a team (not paying) and isn't premium
  if (!hasTeam && !isPremium) {
    coreNav.items.push({
      title: "Pricing",
      url: "/pricing",
      icon: CreditCard,
      description: "View and compare subscription plans",
    });
  }
  
  return {
    user: userData,
    sections: [mainNav, coreNav]
  };
};

// Navigation item component
const NavLink: React.FC<{
  item: NavItem;
  collapsed: boolean;
  hoverExpanded: boolean;
}> = ({ item, collapsed, hoverExpanded }) => {
  const Icon = item.icon;
  const location = useLocation();
  const hasSubItems = item.items && item.items.length > 0;
  const [isExpanded, setIsExpanded] = React.useState(false);

  // Determine if the current item or any of its sub-items are active
  const isActive = React.useMemo(() => {
    if (item.url) {
      const currentLocation = `${location.pathname}${location.search}`;
      if (currentLocation === item.url || location.pathname === item.url) return true;
    }
    if (hasSubItems) {
      return item.items?.some(subItem => location.pathname.startsWith(subItem.url || '')) || false;
    }
    return false;
  }, [location.pathname, location.search, item.url, hasSubItems, item.items]);

  // Expand parent if any sub-item is active, or collapse if sidebar is collapsed
  React.useEffect(() => {
    if (collapsed && !hoverExpanded) {
      setIsExpanded(false);
    } else if (hasSubItems && isActive && (!collapsed || hoverExpanded)) { // Only expand if not collapsed, or if collapsed but hover-expanded
      setIsExpanded(true);
    }
  }, [hasSubItems, isActive, collapsed, hoverExpanded]);

  const handleLinkClick = (e: React.MouseEvent) => {
    if (hasSubItems) {
      e.preventDefault(); // Prevent navigation for parent item
      setIsExpanded(!isExpanded);
    }
  };

  return (
    <li className="intercom-sidebar-nav-item">
      <Link 
        to={item.url || '#'} // Use '#' if no direct URL for parent
        className={`intercom-sidebar-nav-link ${isActive ? 'active' : ''} ${hasSubItems ? 'has-sub-items' : ''}`}
        title={collapsed ? item.title : undefined}
        onClick={handleLinkClick}
      >
        <span className="intercom-sidebar-nav-icon">
          {item.title === "Inbox" ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="size-6">
              <path fillRule="evenodd" d="M6.912 3a3 3 0 0 0-2.868 2.118l-2.411 7.838a3 3 0 0 0-.133.882V18a3 3 0 0 0 3 3h15a3 3 0 0 0 3-3v-4.162c0-.299-.045-.596-.133-.882l-2.412-7.838A3 3 0 0 0 17.088 3H6.912Zm13.823 9.75-2.213-7.191A1.5 1.5 0 0 0 17.088 4.5H6.912a1.5 1.5 0 0 0-1.434 1.059L3.265 12.75H6.11a3 3 0 0 1 2.684 1.658l.256.513a1.5 1.5 0 0 0 1.342.829h3.218a1.5 1.5 0 0 0 1.342-.83l.256-.512a3 3 0 0 1 2.684-1.658h2.844Z" clipRule="evenodd" />
            </svg>
          ) : (
            <Icon className="w-5 h-5" />
          )}
        </span>
        <span className="intercom-sidebar-nav-text">{item.title}</span>
        {item.badge && (
          <span className="intercom-sidebar-badge">{item.badge}</span>
        )}
        {hasSubItems && (!collapsed || (collapsed && hoverExpanded)) && ( // Show chevron if not collapsed, or if collapsed but hover-expanded
          <ChevronDown 
            className={`w-4 h-4 ml-auto transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} 
          />
        )}
      </Link>
      {hasSubItems && isExpanded && (!collapsed || (collapsed && hoverExpanded)) && ( // Show submenu if expanded and not collapsed, or if collapsed but hover-expanded
        <ul className="intercom-sidebar-sub-nav">
          {item.items?.map(subItem => (
            <li key={subItem.title} className="intercom-sidebar-sub-nav-item">
              <Link 
                to={subItem.url || '#'} 
                className={`intercom-sidebar-sub-nav-link ${location.pathname === subItem.url ? 'active' : ''}`}
                title={collapsed ? subItem.title : undefined}
              >
                <span className="intercom-sidebar-sub-nav-text">{subItem.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

// Navigation section component
const NavSection: React.FC<{
  section: NavSection;
  collapsed: boolean;
  hoverExpanded: boolean; // Add hoverExpanded prop
}> = ({ section, collapsed, hoverExpanded }) => {
  return (
    <div className="intercom-sidebar-section">
      <ul className="intercom-sidebar-nav">
        {section.items.map((item) => (
          <NavLink key={item.title} item={item} collapsed={collapsed} hoverExpanded={hoverExpanded} />
        ))}
      </ul>
    </div>
  );
};

// Profile hover menu component
const ProfileHoverMenu: React.FC<{
  user: UserData;
  collapsed: boolean;
  onLogout: () => void;
}> = ({ user, collapsed, onLogout }) => {
  const [showMenu, setShowMenu] = React.useState(false);
  const [awayMode, setAwayMode] = React.useState(false);
  const { theme, setTheme } = useTheme();
  const [menuTimer, setMenuTimer] = React.useState<NodeJS.Timeout | null>(null);
  const [menuPosition, setMenuPosition] = React.useState({ top: 0, left: 0 });
  const triggerRef = React.useRef<HTMLDivElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const isDarkMode = theme === "dark";

  // Load initial away status and set up real-time listener when component mounts
  React.useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    const loadAwayStatus = async () => {
      try {
        // Load initial status
        const isAway = await getAgentAwayStatus();
        setAwayMode(isAway);

        // Set up real-time listener for status changes
        unsubscribe = listenToAgentAwayStatus((newAwayStatus: boolean) => {
          setAwayMode(newAwayStatus);
        });
      } catch (error) {
        console.error('Error loading initial away status:', error);
      }
    };

    loadAwayStatus();

    // Cleanup listener on unmount
    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  const calculateMenuPosition = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = 296;
      
      // Use actual menu height if available, otherwise fallback to estimate
      let menuHeight = 400; // Default estimate
      if (menuRef.current) {
        const menuRect = menuRef.current.getBoundingClientRect();
        menuHeight = menuRect.height;
      }
      
      let left = rect.right - 2; // Move 2 pixels to the left of the Profile button
      let top = rect.bottom - menuHeight; // Align bottom of menu with bottom of button
      
      // Ensure menu doesn't go off screen
      if (left + menuWidth > window.innerWidth) {
        left = window.innerWidth - menuWidth - 16;
      }
      
      // If menu would go above screen, position it below the button instead
      if (top < 16) {
        top = rect.bottom + 8;
      }
      
      setMenuPosition({ top, left });
    }
  };

  // Effect to recalculate position after menu renders
  React.useEffect(() => {
    if (showMenu && menuRef.current) {
      // Small delay to ensure menu is fully rendered
      const timer = setTimeout(() => {
        calculateMenuPosition();
      }, 10);
      return () => clearTimeout(timer);
    }
  }, [showMenu, collapsed]);

  const handleMouseEnter = () => {
    if (menuTimer) {
      clearTimeout(menuTimer);
      setMenuTimer(null);
    }
    calculateMenuPosition();
    setShowMenu(true);
  };

  const handleMouseLeave = () => {
    const timer = setTimeout(() => {
      setShowMenu(false);
      setMenuTimer(null);
    }, 200); // Reverted delay for faster closing
    setMenuTimer(timer);
  };

  const handleAwayToggle = async () => {
    const newAwayMode = !awayMode;
    setAwayMode(newAwayMode);
    
    try {
      await setAgentAway(newAwayMode);
      console.log(`Agent status set to ${newAwayMode ? 'away' : 'available'}`);
    } catch (error) {
      console.error('Error updating agent status:', error);
      // Revert the state if the update failed
      setAwayMode(!newAwayMode);
    }
  };

  const menuContent = showMenu ? (
    <div 
      ref={menuRef}
      className="profile-hover-menu-portal"
      style={{
        position: 'fixed',
        top: menuPosition.top,
        left: menuPosition.left,
        zIndex: 999999,
        width: '296px',
        overflow: 'hidden',
        animation: 'profileMenuSlideIn 0.2s ease-out',
        borderRadius: '14px'
      }}
    >
      <div className="profile-menu-section profile-menu-user">
        <Link to="/settings?section=profile" className="user-info-link">
          <div className="user-info-header profile-user-header">
            <div className="user-avatar-large">
              {user.avatar ? (
                <img src={user.avatar} alt="Profile" />
              ) : (
                <User className="w-8 h-8" />
              )}
              <span className={`status-indicator-large ${awayMode ? 'away' : 'online'}`}></span>
            </div>
            <div className="user-details">
              <div className="user-name">{user.name}</div>
              <div className="user-email">{user.email}</div>
            </div>
          </div>
        </Link>
      </div>

      <div className="profile-menu-divider" />

      <div className="profile-menu-section profile-menu-actions">
        <button
          type="button"
          className="profile-plain-row profile-action-row-button"
          onClick={handleAwayToggle}
          aria-pressed={awayMode}
        >
          <span className="profile-action-left">
            <span>Away mode</span>
          </span>
          <span className={`toggle-switch ${awayMode ? 'active' : ''}`} aria-hidden="true">
            <span className="toggle-slider"></span>
          </span>
        </button>

        <Link to="/settings?section=preferences" className="profile-action-row" onClick={() => setShowMenu(false)}>
          <span className="profile-action-left">
            <Mail className="w-4 h-4" />
            <span>Email Preferences</span>
          </span>
        </Link>

        <button
          type="button"
          className="profile-plain-row profile-action-row-button"
          onClick={() => setTheme(isDarkMode ? "light" : "dark")}
          aria-pressed={isDarkMode}
        >
          <span className="profile-action-left">
            <Moon className="w-4 h-4" />
            <span>{isDarkMode ? "Light Mode" : "Dark Mode"}</span>
          </span>
          <span className={`toggle-switch ${isDarkMode ? 'active' : ''}`} aria-hidden="true">
            <span className="toggle-slider"></span>
          </span>
        </button>
      </div>

      <div className="profile-menu-divider" />

      <div className="profile-menu-section logout-section">
        <button className="logout-button" onClick={onLogout} type="button">
          <LogOut className="w-4 h-4" />
          <span>Log out</span>
        </button>
      </div>
    </div>
  ) : null;

  return (
    <div
      className="profile-hover-area-wrapper"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <li className="intercom-sidebar-nav-item profile-menu-container">
        <div
          ref={triggerRef}
          className="intercom-sidebar-nav-link profile-trigger"
          title={collapsed ? "Profile" : undefined}
        >
          <span className="intercom-sidebar-nav-icon">
            {user.avatar ? (
              <img src={user.avatar} alt="Profile" className="profile-avatar" />
            ) : (
              <User className="w-4 h-4" />
            )}
            <span className={`status-indicator ${awayMode ? 'away' : 'online'}`}></span>
          </span>
          <span className="intercom-sidebar-nav-text">Profile</span>
        </div>
      </li>
      {menuContent && createPortal(menuContent, document.body)}
    </div>
  );
};

// User profile component
const UserProfile: React.FC<{
  user: UserData;
  collapsed: boolean;
}> = ({ user, collapsed }) => {
  const handleLogout = async () => {
    try {
      await signOut(auth);
      // Redirect will be handled by auth state change
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  return <ProfileHoverMenu user={user} collapsed={collapsed} onLogout={handleLogout} />;
};

// Main sidebar component
export const IntercomSidebar: React.FC = () => {
  // Initialize state from localStorage or default values
  const [collapsed, setCollapsed] = React.useState(() => {
    const savedState = localStorage.getItem('sidebar_collapsed');
    return savedState ? savedState === 'true' : false;
  });
  
  const [hoverExpanded, setHoverExpanded] = React.useState(false);
  const retractTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearRetractTimer = React.useCallback(() => {
    if (retractTimerRef.current) {
      clearTimeout(retractTimerRef.current);
      retractTimerRef.current = null;
    }
  }, []);
  const [notificationMenuOpen, setNotificationMenuOpen] = React.useState(false);
  const [isAgencyPlan, setIsAgencyPlan] = React.useState(false);
  const notificationMenuOpenRef = React.useRef(false);
  const scheduleCollapse = React.useCallback(() => {
    if (notificationMenuOpenRef.current) {
      return;
    }
    clearRetractTimer();
    const timer = setTimeout(() => {
      retractTimerRef.current = null;
      if (!notificationMenuOpenRef.current) {
        setHoverExpanded(false);
      }
    }, 300);
    retractTimerRef.current = timer;
  }, [clearRetractTimer]);
  
  // Save state to localStorage whenever it changes
  React.useEffect(() => {
    localStorage.setItem('sidebar_collapsed', String(collapsed));
  }, [collapsed]);

  React.useEffect(() => {
    notificationMenuOpenRef.current = notificationMenuOpen;
    if (!notificationMenuOpen && collapsed) {
      scheduleCollapse();
    }
  }, [notificationMenuOpen, collapsed, scheduleCollapse]);

  React.useEffect(() => {
    if (!collapsed) {
      clearRetractTimer();
    }
  }, [collapsed, clearRetractTimer]);

  React.useEffect(() => {
    return () => {
      clearRetractTimer();
    };
  }, [clearRetractTimer]);
  
  // Check if user is admin - this is a placeholder
  const isAdmin = true;
  
  // Determine if user has a team (is paying)
  const hasTeam = true; 
  
  // Determine if user has premium features
  const isPremium = false;

  React.useEffect(() => {
    let isMounted = true;

    const loadTeamContext = async () => {
      const userId = auth.currentUser?.uid;
      if (!userId) return;

      try {
        const team = await getCurrentUserTeam(userId);
        if (!isMounted) return;
        const canManageMultiple =
          (team?.planType === "agency" || team?.subscriptionTier === "enterprise") &&
          (team?.subscriptionStatus === "active" || team?.subscriptionStatus === "trialing");
        setIsAgencyPlan(Boolean(canManageMultiple));
      } catch (error) {
        console.error("Failed to load sidebar team context:", error);
      }
    };

    void loadTeamContext();

    return () => {
      isMounted = false;
    };
  }, []);
  
  // Get current location for active state
  const location = useLocation();
  
  // Get navigation data based on user role
  const data = React.useMemo(
    () => {
      const navData = getNavigationData(isAdmin, hasTeam, isPremium, isAgencyPlan);
      
      // Update isActive based on current location
      navData.sections.forEach(section => {
        section.items.forEach(item => {
          const currentLocation = `${location.pathname}${location.search}`;
          item.isActive = currentLocation === item.url || location.pathname === item.url;
        });
      });
      
      return navData;
    },
    [isAdmin, hasTeam, isPremium, isAgencyPlan, location.pathname, location.search]
  );
  
  // State to prevent hover expansion right after collapsing
  const [recentlyCollapsed, setRecentlyCollapsed] = React.useState(false);
  
  // Handle toggle click
  const handleToggle = () => {
    clearRetractTimer();
    if (collapsed) {
      setCollapsed(false);
    } else {
      setCollapsed(true);
      setHoverExpanded(false);
      setRecentlyCollapsed(true);
      setTimeout(() => {
        setRecentlyCollapsed(false);
      }, 500);
    }
  };
  
  // Handle hover enter
  const handleHoverEnter = () => {
    clearRetractTimer();
    if (collapsed && !recentlyCollapsed) {
      setHoverExpanded(true);
    }
  };
  
  // Handle hover leave with debounce
  const handleHoverLeave = () => {
    if (collapsed) {
      scheduleCollapse();
    }
  };
  
  // Removed handleThemeDropdownChange
  
  const notificationDrivenHover = collapsed && notificationMenuOpen;
  const effectiveHoverExpanded = hoverExpanded || notificationDrivenHover;

  // Determine sidebar classes
  const sidebarClasses = [
    'intercom-sidebar',
    collapsed ? 'collapsed' : '',
    collapsed && effectiveHoverExpanded ? 'hover-expanded' : ''
  ].filter(Boolean).join(' ');
  
  return (
    <>
      {collapsed && (
        <div 
          className="intercom-sidebar-hover-area"
          onMouseEnter={handleHoverEnter}
        />
      )}
      
      <div 
        className={`${sidebarClasses} glass-sidebar`}
        onMouseEnter={handleHoverEnter}
        onMouseLeave={handleHoverLeave}
      >
        <div className="intercom-sidebar-header" style={{ justifyContent: "flex-start", padding: "0" }}>
          <div 
            className={cn(
              "intercom-sidebar-logo",
              "adealo-logo-container"
            )}
          >
            <AdealoLogo 
              className="h-auto w-auto"
              useIcon
            />
          </div>
          
          {collapsed ? (
            <button 
              className="intercom-sidebar-toggle"
              onClick={handleToggle}
              title="Expand sidebar"
            >
              <span className="intercom-sidebar-nav-icon">
                <ChevronLeft className="w-4 h-4 rotate-180" />
              </span>
            </button>
          ) : (
            <button 
              className="intercom-sidebar-toggle"
              onClick={handleToggle}
              title="Collapse sidebar"
            >
              <span className="intercom-sidebar-nav-icon">
                <ChevronLeft className="w-4 h-4" />
              </span>
            </button>
          )}
        </div>
        
        <div className="intercom-sidebar-content">
          {data.sections.map((section, index) => (
            <React.Fragment key={index}>
          <NavSection section={section} collapsed={collapsed} hoverExpanded={effectiveHoverExpanded} />
              {index < data.sections.length - 1 && (
                <div className="intercom-sidebar-separator" />
              )}
            </React.Fragment>
          ))}
        </div>
        
        <div className="intercom-sidebar-footer">
          {/* Manually added Settings and Help links */}
          <NotificationBell
            collapsed={collapsed}
            hoverExpanded={effectiveHoverExpanded}
            onMenuOpenChange={setNotificationMenuOpen}
          />
          <NavLink 
            item={{
              title: "Analytics",
              url: "/dashboard/strategic-overview",
              icon: BarChart3,
              description: "Performance and operational insights",
            }}
            collapsed={collapsed}
            hoverExpanded={effectiveHoverExpanded}
          />
          <NavLink 
            item={{
              title: "Settings",
              url: "/settings",
              icon: Settings,
              description: "Configure your workspace and account settings",
            }}
            collapsed={collapsed}
            hoverExpanded={effectiveHoverExpanded}
          />

          <UserProfile user={data.user} collapsed={collapsed} />
        </div>
      </div>
    </>
  );
};
