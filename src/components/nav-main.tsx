import { Link, useLocation } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";

type NavItem = {
  title: string;
  url: string;
  icon?: LucideIcon;
  items?: Array<{ title: string; url: string; isActive?: boolean }>;
};

export function NavMain({ items }: { items: NavItem[] }) {
  const location = useLocation();

  return (
    <SidebarMenu>
      {items.map((item) => {
        const Icon = item.icon;
        const active = location.pathname === item.url || location.pathname.startsWith(`${item.url}/`);

        return (
          <SidebarMenuItem key={item.title}>
            <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
              <Link to={item.url}>
                {Icon ? <Icon /> : null}
                <span>{item.title}</span>
              </Link>
            </SidebarMenuButton>

            {item.items && item.items.length > 0 ? (
              <SidebarMenuSub>
                {item.items.map((subItem) => {
                  const subActive = subItem.isActive || location.pathname === subItem.url;
                  return (
                    <SidebarMenuSubItem key={`${item.title}-${subItem.title}`}>
                      <SidebarMenuSubButton asChild isActive={subActive}>
                        <Link to={subItem.url}>
                          <span>{subItem.title}</span>
                        </Link>
                      </SidebarMenuSubButton>
                    </SidebarMenuSubItem>
                  );
                })}
              </SidebarMenuSub>
            ) : null}
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}
