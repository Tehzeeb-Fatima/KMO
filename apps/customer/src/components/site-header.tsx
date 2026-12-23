"use client";

import { cachedShopCategories } from "@/lib/cached-public";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ShoppingCart, Store, User } from "lucide-react";
import { listCartItems, listShopCategories } from "@kmo/shared/api";
import { mainCategories } from "@kmo/shared/lib";
import { useAuth } from "@kmo/shared/auth";
import { useDropshipPanel } from "@/lib/dropship-panel";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n/language-context";
import { LanguageSwitcher } from "@/components/language-switcher";

const VENDOR_URL = process.env.NEXT_PUBLIC_VENDOR_URL ?? "https://vendor.karachimartonline.com";
const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "https://admin.karachimartonline.com";

export function SiteHeader() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  // Vendor store pages hide the category strip on mobile / PWA.
  const pathname = usePathname();
  const onStorePage = pathname?.startsWith("/store/") ?? false;
  // the home page has its own category row
  const onHome = pathname === "/";

  const { data: cartItems } = useQuery({
    queryKey: ["cart"],
    queryFn: () => listCartItems(supabase),
    enabled: !!user,
  });
  const { data: categories } = useQuery({
    queryKey: ["shop-categories"],
    queryFn: () => cachedShopCategories(),
  });

  const cartCount = cartItems?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  const dropshipPanel = useDropshipPanel();
  const loggedIn = !!user && !user.is_anonymous;
  const accountHref = !loggedIn
    ? "/login"
    : profile?.role === "admin"
      ? ADMIN_URL
      : profile?.role === "vendor"
        ? VENDOR_URL
        : "/account";
  const accountLabel = !loggedIn
    ? t.header.signIn
    : profile?.role === "admin"
      ? t.header.adminDashboard
      : profile?.role === "vendor"
        ? t.header.vendorDashboard
        : (profile?.full_name?.split(" ")[0] ?? t.header.account);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    router.push(query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : "/search");
  }

  return (
    <header className="print:hidden">
      {/* row 1 — logo / search / deliver-to / sign in / cart */}
      <div className="flex items-center gap-4 bg-surface px-4 py-[18px] sm:gap-7 sm:px-10">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[#f5ece2]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/kmo-icon.png" alt="" className="h-full w-full object-cover" />
          </span>
          <span className="hidden leading-[1.05] sm:block">
            <span className="block text-[18.5px] font-extrabold tracking-[-0.028em] text-ink-dark">
              Karachi Mart
            </span>
            <span className="block font-mono text-[10.5px] tracking-[0.22em] text-accent">
              ONLINE
            </span>
          </span>
        </Link>

        <form
          onSubmit={handleSearch}
          className="hidden min-w-0 max-w-[640px] flex-1 items-center gap-3 rounded-full border border-border bg-surface-alt py-[5px] pl-[18px] pr-[5px] sm:flex"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.header.searchPlaceholder}
            className="min-w-0 flex-1 truncate bg-transparent text-[15.5px] text-ink outline-none placeholder:text-muted-table"
          />
          <button
            type="submit"
            className="shrink-0 rounded-full bg-accent px-6 py-2.5 text-[15px] font-bold text-white"
          >
            {t.header.search}
          </button>
        </form>

        <div className="ml-auto flex shrink-0 items-center justify-end gap-4 lg:gap-[26px]">
          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <span className="h-[7px] w-[7px] rounded-full bg-accent" />
            <span className="leading-[1.25]">
              <span className="block text-[12px] text-muted-table">{t.header.deliverTo}</span>
              <span className="block text-[15px] font-bold text-ink-dark">{t.header.country}</span>
            </span>
          </div>

          <LanguageSwitcher />

          {dropshipPanel ? (
            <a
              href={dropshipPanel}
              aria-label={t.header.dropshipPanel}
              className="flex shrink-0 items-center gap-1.5 text-[15.5px] font-semibold text-primary"
            >
              <Store className="h-[18px] w-[18px]" strokeWidth={2} />
              <span className="hidden lg:inline">{t.header.dropshipPanel}</span>
            </a>
          ) : null}

          <Link
            href={accountHref}
            className="flex shrink-0 items-center gap-1.5 text-[15.5px] font-semibold text-primary"
          >
            <User className="h-[18px] w-[18px]" strokeWidth={2} />
            <span className="hidden lg:inline">{accountLabel}</span>
          </Link>

          <Link
            href="/cart"
            className="relative flex shrink-0 items-center gap-1.5 pr-1 text-[15.5px] font-bold text-primary"
          >
            <ShoppingCart className="h-[19px] w-[19px]" strokeWidth={2} />
            <span className="hidden lg:inline">{t.header.cart}</span>
            {cartCount > 0 ? (
              <span className="absolute -right-1 -top-2 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-accent px-1 text-[11.5px] font-bold text-white">
                {cartCount}
              </span>
            ) : null}
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-1.5 bg-surface px-4 pb-2 lg:hidden">
        <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-accent" />
        <span className="text-[13px] text-muted-table">
          {t.header.deliverTo} <span className="font-bold text-ink-dark">{t.header.country}</span>
        </span>
      </div>

      <form onSubmit={handleSearch} className="bg-surface px-4 pb-3 sm:hidden">
        <div className="flex items-center gap-2 rounded-full border border-border bg-surface-alt py-1 pl-4 pr-1">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.header.searchPlaceholderShort}
            className="flex-1 bg-transparent text-[15.5px] outline-none placeholder:text-muted-table"
          />
          <button type="submit" className="rounded-full bg-accent px-4 py-2 text-[13.5px] font-bold text-white">
            {t.header.go}
          </button>
        </div>
      </form>

      {/* row 2 — terracotta category strip */}
      {!onHome && categories && categories.length > 0 ? (
        <div className={`category-shimmer relative overflow-hidden bg-accent${onStorePage ? " hidden sm:block" : ""}`}>
          <div className="flex justify-between gap-0.5 overflow-x-auto px-4 [scrollbar-width:none] sm:px-10 [&::-webkit-scrollbar]:hidden">
            {mainCategories(categories).map((c) => (
              <Link
                key={c.id}
                href={`/category/${c.slug}`}
                className="shrink-0 whitespace-nowrap border-b-[3px] border-transparent px-[15px] py-[13px] text-[14px] font-semibold text-[#F8E4DA] hover:text-white"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </header>
  );
}
