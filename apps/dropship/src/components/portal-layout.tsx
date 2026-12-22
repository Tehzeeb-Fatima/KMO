import { useEffect } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { DashboardShell, type DashboardNavItem } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import kmoIcon from "../assets/kmo-icon.png";

const CUSTOMER_URL = import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com";

const NAV: DashboardNavItem[] = [
  { key: "catalog", label: "Products", to: "/" },
  { key: "new-order", label: "New order", to: "/new-order" },
  { key: "orders", label: "My orders", to: "/orders" },
  { key: "wallet", label: "Wallet", to: "/wallet" },
  { key: "rates", label: "KMO charges", to: "/rates" },
  { key: "store", label: "My store", to: "/store" },
  { key: "rewards", label: "Rewards", to: "/rewards" },
  { key: "invite", label: "Invite and earn", to: "/invite" },
  { key: "profile", label: "My profile", to: "/profile" },
];

const META: Record<string, { key: string; title: string; subtitle: string }> = {
  "/profile": { key: "profile", title: "My profile", subtitle: "Your details and payout account" },
  "/new-order": { key: "new-order", title: "New order", subtitle: "Order for your customer" },
  "/orders": { key: "orders", title: "My orders", subtitle: "Status and profit of every order" },
  "/rates": { key: "rates", title: "KMO charges", subtitle: "Commission and delivery by city and weight" },
  "/wallet": { key: "wallet", title: "Wallet", subtitle: "Your profit and payouts" },
  "/store": { key: "store", title: "My store", subtitle: "Your own page with your prices" },
  "/rewards": { key: "rewards", title: "Rewards", subtitle: "Your level and the weekly top sellers" },
  "/invite": { key: "invite", title: "Invite and earn", subtitle: "Bring a friend, get a bonus on their sales" },
};
const CATALOG = { key: "catalog", title: "Products", subtitle: "Pick products to sell at your own price" };

export function PortalLayout() {
  const { profile, user, signOut } = useAuth();
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const meta = META[location.pathname] ?? CATALOG;
  const name = profile?.full_name || user?.email || "D";
  const initials = name
    .split(" ")
    .map((p) => p.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <DashboardShell
      brand="KMO Dropship"
      logoSrc={kmoIcon}
      navItems={NAV}
      activeKey={meta.key}
      title={meta.title}
      subtitle={meta.subtitle}
      avatarInitials={initials || "D"}
      onSignOut={() => void signOut()}
      homeUrl={CUSTOMER_URL}
      LinkComponent={NavLink}
    >
      <Outlet />
    </DashboardShell>
  );
}
