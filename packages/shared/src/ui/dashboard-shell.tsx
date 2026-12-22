import * as React from "react";
import { ChevronDown, LogOut, Menu } from "lucide-react";
import { cn } from "../lib/utils";

export interface DashboardNavItem {
  key: string;
  label: string;
  to: string;
  /** Items sharing a group sit under one heading that opens like a dropdown. */
  group?: string;
}

export interface DashboardLinkProps {
  to: string;
  className?: string;
  children?: React.ReactNode;
}

const DefaultLink = ({ to, className, children }: DashboardLinkProps) => (
  <a href={to} className={className}>
    {children}
  </a>
);

/** Consecutive runs of items: ungrouped items alone, grouped ones gathered under their group (in first-seen order). */
function navSections(items: DashboardNavItem[]): { group?: string; items: DashboardNavItem[] }[] {
  const out: { group?: string; items: DashboardNavItem[] }[] = [];
  const byGroup = new Map<string, DashboardNavItem[]>();
  for (const item of items) {
    if (!item.group) {
      out.push({ items: [item] });
      continue;
    }
    const list = byGroup.get(item.group);
    if (list) list.push(item);
    else {
      const fresh = [item];
      byGroup.set(item.group, fresh);
      out.push({ group: item.group, items: fresh });
    }
  }
  return out;
}

/**
 * The dark-plum sidebar + white topbar app shell shared by the vendor and
 * admin dashboards (identical styling in both source mockups — see
 * /design-reference/NOTES.md). Router-agnostic: pass your router's Link
 * component (e.g. react-router-dom's NavLink) as `LinkComponent`.
 */
export function DashboardShell({
  brand = "Karachi Mart",
  logoSrc,
  navItems,
  activeKey,
  title,
  subtitle,
  avatarLabel,
  avatarInitials,
  onSignOut,
  headerRight,
  homeUrl,
  LinkComponent = DefaultLink,
  children,
}: {
  brand?: string;
  /** App-resolved logo URL/import (each bundler handles static image imports
   *  differently, so the shared component takes the resolved string rather
   *  than importing the asset itself). Falls back to a text badge if omitted. */
  logoSrc?: string;
  navItems: DashboardNavItem[];
  activeKey: string;
  title: string;
  subtitle?: string;
  avatarLabel?: string;
  avatarInitials: string;
  /** Shows a "Sign out" option under the avatar when provided. */
  onSignOut?: () => void;
  /** Rendered in the header, just before the avatar (e.g. a notification bell). */
  headerRight?: React.ReactNode;
  /** Where the sidebar logo/brand goes when clicked — the main storefront. */
  homeUrl?: string;
  LinkComponent?: React.ComponentType<DashboardLinkProps>;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  // Phones get the sidebar as a slide-in drawer instead of a fixed column.
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const narrow = collapsed && !drawerOpen;
  const menuRef = React.useRef<HTMLDivElement>(null);
  // Which sidebar groups the user opened or closed; untouched groups open when they hold the current page.
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>({});

  function renderItem(item: DashboardNavItem, sub = false) {
    const active = item.key === activeKey;
    return (
      <span key={item.to} onClick={() => setDrawerOpen(false)}>
        <LinkComponent
          to={item.to}
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-white/80 transition-colors hover:bg-sidebar-primary/60",
            sub ? "py-2" : "py-2.5",
            active && "bg-sidebar-primary text-white",
            narrow && "justify-center px-0",
          )}
        >
          {sub ? null : (
            <span
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold",
                active ? "bg-accent text-white" : "bg-sidebar-accent text-white/80",
              )}
            >
              {item.label.charAt(0)}
            </span>
          )}
          {!narrow && <span className="truncate">{item.label}</span>}
        </LinkComponent>
      </span>
    );
  }

  React.useEffect(() => {
    if (!menuOpen) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuOpen]);

  return (
    <div className="flex min-h-screen bg-bg">
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden
        />
      ) : null}
      <aside
        className={cn(
          "flex-col bg-sidebar text-white transition-[width]",
          drawerOpen
            ? "fixed inset-y-0 left-0 z-50 flex w-[260px] overflow-y-auto"
            : "hidden shrink-0 lg:flex",
          !drawerOpen && (collapsed ? "lg:w-[68px]" : "lg:w-[232px]"),
        )}
      >
        <a
          href={homeUrl ?? "/"}
          title="Go to the storefront"
          className="flex items-center gap-2 px-5 py-5 hover:opacity-85"
        >
          {logoSrc ? (
            <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full bg-[#f5ece2]">
              <img src={logoSrc} alt={brand} className="h-full w-full object-cover" />
            </span>
          ) : (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-sm font-bold text-white">
              {brand.slice(0, 2).toUpperCase()}
            </span>
          )}
          {!narrow && (
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-sidebar-muted">
              Karachi Mart
            </span>
          )}
        </a>

        <nav className="flex flex-1 flex-col gap-1 px-3">
          {navSections(navItems).map((section) => {
            if (!section.group || narrow) {
              return section.items.map((item) => renderItem(item));
            }
            const hasActive = section.items.some((i) => i.key === activeKey);
            const open = openGroups[section.group] ?? hasActive;
            return (
              <div key={"g:" + section.group}>
                <button
                  type="button"
                  onClick={() => setOpenGroups((g) => ({ ...g, [section.group!]: !open }))}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-white transition-colors hover:bg-sidebar-primary/60",
                    hasActive && !open && "bg-sidebar-primary/40",
                  )}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-xs font-bold text-white/80">
                    {section.group.charAt(0)}
                  </span>
                  <span className="flex-1 truncate">{section.group}</span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} strokeWidth={2.5} />
                </button>
                {open ? (
                  <div className="ml-5 mt-1 flex flex-col gap-0.5 border-l border-white/10 pl-2">
                    {section.items.map((item) => renderItem(item, true))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        {onSignOut ? (
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className={cn(
              "mx-3 mt-4 flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-white/80 hover:bg-sidebar-primary/60",
              narrow && "justify-center px-0",
            )}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
            {!narrow && <span>Sign out</span>}
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="mx-3 mb-4 mt-1 hidden rounded-lg px-3 py-2 text-left text-xs font-medium text-sidebar-muted hover:bg-sidebar-primary/40 lg:block"
        >
          {narrow ? "→" : "← Collapse"}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-20 flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-8 sm:py-[18px]">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-ink lg:hidden"
            >
              <Menu className="h-5 w-5" strokeWidth={2} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-extrabold tracking-[-0.025em] text-ink sm:text-[19px]">
                {title}
              </h1>
              {subtitle ? (
                <p className="hidden truncate text-[12.5px] text-muted sm:block">{subtitle}</p>
              ) : null}
            </div>
          </div>
          <div className="relative flex shrink-0 items-center gap-2 sm:gap-3" ref={menuRef}>
            {avatarLabel ? (
              <span className="hidden text-sm text-muted sm:inline">{avatarLabel}</span>
            ) : null}
            {headerRight}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Account menu"
              className="flex items-center gap-1.5 rounded-full border border-border py-1 pl-1 pr-2 transition-colors hover:bg-surface-alt"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                {avatarInitials}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-muted" strokeWidth={2.5} />
            </button>
            {menuOpen && onSignOut ? (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+8px)] z-50 w-40 overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2.5 text-left text-[13px] font-semibold text-danger hover:bg-surface-alt"
                >
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-hidden px-4 py-5 sm:px-8 sm:py-7">{children}</main>
      </div>
    </div>
  );
}
