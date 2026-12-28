import { Link, useRouterState } from "@tanstack/react-router";
import { FileText, Truck, Receipt, LayoutDashboard, FolderOpen, Users, Settings, ShieldCheck } from "lucide-react";
import { useAccount } from "./AccountControls";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import logo from "@/assets/ain-logo.png.asset.json";

const main = [
  { title: "Dashboard", to: "/", icon: LayoutDashboard, exact: true },
  { title: "Profit & Loss", to: "/profitloss", icon: Receipt },
  { title: "All Documents", to: "/documents", icon: FolderOpen },
  { title: "Customers", to: "/customers", icon: Users },
  { title: "Company Settings", to: "/settings", icon: Settings },
] as const;

const create = [
  { title: "Create Quotation", type: "quotation", icon: FileText },
  { title: "Create Delivery Note", type: "delivery-note", icon: Truck },
  { title: "Create Tax Invoice", type: "tax-invoice", icon: Receipt },
] as const;

export function AppSidebar() {
  const { state, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const path = useRouterState({ select: (r) => r.location.pathname });
  const close = () => setOpenMobile(false);
  const { access } = useAccount();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link to="/" onClick={close} className="flex items-center gap-3 px-1 py-1.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-card">
            <img src={logo.url} alt="" className="h-8 w-8 object-contain" />
          </span>
          {!collapsed && (
            <span className="leading-tight">
              <span className="block text-[13px] font-semibold tracking-wide text-sidebar-foreground">AIN GENERAL</span>
              <span className="block text-[11px] font-medium tracking-[0.12em] text-sidebar-primary">TRADING LLC</span>
            </span>
          )}
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Create</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {create.map((item) => {
                const active = path === `/create/${item.type}`;
                return (
                  <SidebarMenuItem key={item.type}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <Link to="/create/$type" params={{ type: item.type }} search={{ from: undefined }} onClick={close}>
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Manage</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {main.map((item) => {
                const active = "exact" in item ? path === item.to : path.startsWith(item.to);
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <Link to={item.to} onClick={close}>
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
              {access?.isOwner && (
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={path === "/ain-control-access"} tooltip="Owner panel">
                    <Link to="/ain-control-access" onClick={close}>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Owner panel</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      {!collapsed && (
        <SidebarFooter className="border-t border-sidebar-border">
          <p className="px-2 py-1 text-[11px] leading-snug text-sidebar-foreground/60">
            Invoices, delivery notes & Profit & Loss: shared with the team. Quotations, customers & settings: this computer.
          </p>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
