import type { DashboardNavItem } from "@kmo/shared/ui";
import type { Profile } from "@kmo/shared/auth";

export const ADMIN_NAV_ITEMS: DashboardNavItem[] = [
  { key: "overview", label: "Overview", to: "/" },
  { key: "vendors", label: "Vendors", to: "/vendors", group: "Vendors" },
  { key: "payouts", label: "Payouts", to: "/payouts", group: "Vendors" },
  { key: "products", label: "Products", to: "/products", group: "Products" },
  { key: "categories", label: "Categories", to: "/categories", group: "Products" },
  { key: "prices", label: "Price updates", to: "/price-updates", group: "Products" },
  { key: "price-approvals", label: "Price approvals", to: "/price-approvals", group: "Products" },
  { key: "reviews", label: "Reviews", to: "/reviews", group: "Products" },
  { key: "orders", label: "Orders", to: "/orders", group: "Orders & delivery" },
  { key: "returns", label: "Returns", to: "/returns", group: "Orders & delivery" },
  { key: "couriers", label: "Couriers", to: "/couriers", group: "Orders & delivery" },
  { key: "courier", label: "Courier requests", to: "/courier-requests", group: "Orders & delivery" },
  { key: "delivery-caps", label: "Delivery caps", to: "/delivery-caps", group: "Orders & delivery" },
  { key: "customers", label: "Customers", to: "/customers", group: "Customers" },
  { key: "journey", label: "Customer journey", to: "/journey", group: "Customers" },
  { key: "loyalty", label: "Loyalty", to: "/loyalty", group: "Customers" },
  { key: "contact", label: "Contact requests", to: "/contact-messages", group: "Customers" },
  { key: "messages", label: "Messages", to: "/messages", group: "Customers" },
  { key: "dropshippers", label: "Dropshippers", to: "/dropshippers", group: "Dropship" },
  { key: "dropship-orders", label: "Dropship orders", to: "/dropship-orders", group: "Dropship" },
  { key: "dropshippers", label: "Dropship growth", to: "/dropship-growth", group: "Dropship" },
  { key: "promotions", label: "Promotions", to: "/promotions", group: "Marketing" },
  { key: "banners", label: "Banners", to: "/banners", group: "Marketing" },
  { key: "testimonials", label: "Testimonials", to: "/testimonials", group: "Marketing" },
  { key: "orders", label: "Game vouchers", to: "/game-vouchers", group: "Marketing" },
  { key: "users", label: "Users & roles", to: "/users", group: "System" },
  { key: "audit-log", label: "Audit log", to: "/audit-log", group: "System" },
  { key: "settings", label: "Settings", to: "/settings", group: "System" },
];

/** Shown only to the super admin (checked on the server); never grantable to staff. */
export const BOOKKEEPING_NAV_ITEM: DashboardNavItem = { key: "bookkeeping", label: "Bookkeeping", to: "/bookkeeping", group: "System" };

/** Modules every staff user can open, whatever the admin granted. */
const STAFF_BASE_MODULES = ["overview"];

/** Whether the signed-in profile may open a dashboard module. Admins open everything. */
export function canAccessModule(profile: Profile | null | undefined, moduleKey: string): boolean {
  if (!profile) return false;
  if (profile.role === "admin") return true;
  if (profile.role !== "staff") return false;
  return STAFF_BASE_MODULES.includes(moduleKey) || profile.admin_modules.includes(moduleKey);
}

/** These live in Settings, Home page. They stay in the menu only for staff who can't open Settings. */
const IN_HOME_SETTINGS = ["promotions", "banners", "testimonials"];

export function visibleNavItems(profile: Profile | null | undefined): DashboardNavItem[] {
  const hasSettings = canAccessModule(profile, "settings");
  return ADMIN_NAV_ITEMS.filter(
    (item) => canAccessModule(profile, item.key) && !(hasSettings && IN_HOME_SETTINGS.includes(item.key)),
  );
}