import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardShell, NotificationBell, type NotificationItem } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import {
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@kmo/shared/api";
import { ADMIN_NAV_ITEMS, BOOKKEEPING_NAV_ITEM, visibleNavItems } from "../dashboard-nav";
import { AdminSearch } from "../components/admin-search";
import { isSuperAdmin } from "../lib/bookkeeping";
import kmoIcon from "../assets/kmo-icon.png";
import { supabase } from "../lib/supabase";

const CUSTOMER_URL = import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com";

const TITLES: Record<string, { title: string; subtitle?: string }> = {
  "/": { title: "Overview", subtitle: "Platform-wide performance" },
  "/vendors": { title: "Vendors", subtitle: "Manage vendor accounts" },
  "/orders": { title: "Orders", subtitle: "All orders across vendors" },
  "/products": { title: "Products", subtitle: "Catalogue moderation" },
  "/customers": { title: "Customers", subtitle: "Registered shoppers" },
  "/payouts": { title: "Payouts", subtitle: "Vendor payouts and commission" },
  "/categories": { title: "Categories", subtitle: "Storefront category tree" },
  "/couriers": { title: "Couriers", subtitle: "Courier fee slabs by city and weight" },
  "/courier-requests": { title: "Courier requests", subtitle: "Review and push vendor booking requests to Courier Fast Service" },
  "/promotions": { title: "Promotions", subtitle: "Homepage deals with a countdown" },
  "/loyalty": { title: "Loyalty", subtitle: "Customer reward points and vendor tiers" },
  "/returns": { title: "Returns", subtitle: "Review return requests" },
  "/reviews": { title: "Reviews", subtitle: "Review moderation" },
  "/contact-messages": { title: "Contact requests", subtitle: "Messages from the contact form" },
  "/audit-log": { title: "Audit log", subtitle: "Recent admin actions" },
  "/settings": { title: "Settings", subtitle: "Platform configuration" },
  "/bookkeeping": { title: "Bookkeeping", subtitle: "Expenses and partner accounts — super admin only" },
};

function HeaderNotifications() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: items } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => listMyNotifications(supabase),
    // also refreshes when the tab is opened again; more often fills the database's logs
    refetchInterval: 2 * 60_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(supabase, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const markAllMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(supabase),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const list: NotificationItem[] = items ?? [];
  const unreadCount = list.filter((n) => !n.read_at).length;

  return (
    <NotificationBell
      items={list}
      unreadCount={unreadCount}
      onMarkAllRead={() => markAllMutation.mutate()}
      onItemClick={(n) => {
        if (!n.read_at) markReadMutation.mutate(n.id);
        if (n.link) navigate(n.link);
      }}
    />
  );
}

export function DashboardLayout() {
  const { profile, signOut } = useAuth();
  const location = useLocation();

  // A new page starts at the top, not wherever the last one was scrolled to.
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
  }, [location.pathname]);
  // Bookkeeping is listed only for the super admin account.
  const { data: superAdmin } = useQuery({
    queryKey: ["is-super-admin"],
    queryFn: isSuperAdmin,
    enabled: profile?.role === "admin",
    staleTime: 5 * 60 * 1000,
  });
  const navItems = superAdmin ? [...visibleNavItems(profile), BOOKKEEPING_NAV_ITEM] : visibleNavItems(profile);
  const activeItem =
    [...ADMIN_NAV_ITEMS, BOOKKEEPING_NAV_ITEM].find((item) =>
      item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to),
    ) ?? ADMIN_NAV_ITEMS[0];
  const meta = TITLES[location.pathname] ?? { title: activeItem.label };

  const initials = (profile?.full_name ?? "A")
    .split(" ")
    .map((p) => p.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <DashboardShell
      logoSrc={kmoIcon}
      navItems={navItems}
      activeKey={activeItem.key}
      title={meta.title}
      subtitle={meta.subtitle}
      avatarInitials={initials || "A"}
      onSignOut={() => void signOut()}
      headerRight={
        <>
          <AdminSearch />
          <HeaderNotifications />
        </>
      }
      homeUrl={CUSTOMER_URL}
      LinkComponent={NavLink}
    >
      <Outlet />
    </DashboardShell>
  );
}
