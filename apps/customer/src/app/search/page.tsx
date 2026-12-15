"use client";

import { cachedPromotions, cachedShopCategories } from "@/lib/cached-public";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  listActivePromotions,
  listShopCategories,
  promotionProductFilter,
  toPricingPromotions,
} from "@kmo/shared/api";
import { cardPricing, cardStats, colourInSearch, listingCards, mainCategories } from "@kmo/shared/lib";
import { ProductCard, useSaleTag } from "@kmo/shared/ui";
import { supabase } from "@/lib/supabase";
import { trackEvent } from "@/lib/meta-pixel";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationTree } from "@/lib/i18n/translations";
import { PageLoader } from "@/components/page-loader";
import { cachedProductPage } from "@/lib/cached-products";

type Sort = "newest" | "price_asc" | "price_desc";

function sortOptions(t: TranslationTree): { value: Sort; label: string }[] {
  return [
    { value: "newest", label: t.search.sortNewest },
    { value: "price_asc", label: t.search.sortPriceAsc },
    { value: "price_desc", label: t.search.sortPriceDesc },
  ];
}

export default function SearchPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <SearchPageContent />
    </Suspense>
  );
}

function SearchPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, locale } = useLanguage();
  const SORT_OPTIONS = sortOptions(t);

  const q = searchParams.get("q") ?? "";
  const category = searchParams.get("category") ?? "";
  const promo = searchParams.get("promo") ?? "";
  const minPrice = searchParams.get("min") ?? "";
  const maxPrice = searchParams.get("max") ?? "";
  const sort = (searchParams.get("sort") as Sort) ?? "newest";
  const onSale = searchParams.get("sale") === "1";
  const saleTag = useSaleTag();

  // Meta Pixel: one Search event per search term
  useEffect(() => {
    if (q.trim()) trackEvent("Search", { search_string: q.trim() });
  }, [q]);

  const [filtersOpen, setFiltersOpen] = useState(false);
  // Sub-category lists the shopper opened or closed by hand; otherwise the
  // group of the category being browsed is open.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    router.push(`/search?${params.toString()}`);
  }

  // Storefront list: empty categories are hidden until they get products.
  const { data: categories } = useQuery({
    queryKey: ["shop-categories"],
    queryFn: () => cachedShopCategories(),
  });

  // The main category being browsed (directly or via one of its
  // sub-categories) and its sub-categories, for the sub-category chips.
  const selectedCategory = categories?.find((c) => c.id === category);
  const activeMainId = selectedCategory ? (selectedCategory.parent_id ?? selectedCategory.id) : "";
  const activeMain = categories?.find((c) => c.id === activeMainId);
  const activeSubs = (categories ?? [])
    .filter((c) => activeMainId && c.parent_id === activeMainId)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));

  const subsByParent = new Map<string, NonNullable<typeof categories>>();
  for (const c of categories ?? []) {
    if (!c.parent_id) continue;
    const list = subsByParent.get(c.parent_id) ?? [];
    list.push(c);
    subsByParent.set(c.parent_id, list);
  }
  for (const list of subsByParent.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }

  function pickCategory(id: string | null) {
    // browsing a category starts fresh: a leftover search word would hide products
    updateParams({ category: id, promo: null, q: null });
    setFiltersOpen(false);
  }

  const { data: activePromotions } = useQuery({
    queryKey: ["active-promotions-search"],
    queryFn: () => cachedPromotions(100),
  });
  const pricingPromotions = toPricingPromotions(activePromotions ?? []);
  const activePromo = promo ? activePromotions?.find((p) => p.id === promo) : undefined;
  const promoFilter = activePromo ? promotionProductFilter(activePromo) : {};

  // 24 products at a time; "Load more" asks for the next 24.
  const { data: pages, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["search", q, category, promo, minPrice, maxPrice, sort, onSale],
    queryFn: ({ pageParam }) =>
      cachedProductPage(
        {
          onSale,
          search: q || undefined,
          ...(activePromo ? promoFilter : { categoryId: category || undefined }),
          minPrice: minPrice ? Number(minPrice) : undefined,
          maxPrice: maxPrice ? Number(maxPrice) : undefined,
          sort,
        },
        pageParam,
      ),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.products.length && all.length * 24 < last.total ? all.length * 24 : undefined),
    enabled: !promo || !!activePromotions,
  });
  // a product added between two pages can push one into both
  const products = pages && [...new Map(pages.pages.flatMap((page) => page.products).map((p) => [p.id, p])).values()];
  const total = pages?.pages[pages.pages.length - 1]?.total ?? 0;

  const filterPanel = (
    <div className="flex flex-col gap-6">
      {activePromotions && activePromotions.length > 0 ? (
        <div>
          <p className="mb-3 text-[15px] font-bold text-ink">{t.home.limitedTimeDeals}</p>
          <div className="flex flex-col gap-1">
            {activePromotions.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => updateParams({ promo: p.id, category: null })}
                className="rounded-md px-2.5 py-1.5 text-left text-[15px]"
                style={
                  promo === p.id
                    ? { background: "var(--color-accent-tint)", color: "var(--color-accent)", fontWeight: 700 }
                    : { color: "var(--color-ink-secondary)" }
                }
              >
                {p.title}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-3 text-[15px] font-bold text-ink">{t.search.category}</p>
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <button
            type="button"
            onClick={() => pickCategory(null)}
            className="flex w-full items-center px-3.5 py-3 text-left text-[15.5px] transition-colors hover:bg-surface-alt"
            style={
              !category && !promo
                ? { background: "var(--color-primary-tint)", color: "var(--color-primary)", fontWeight: 700 }
                : { color: "var(--color-ink-secondary)", fontWeight: 600 }
            }
          >
            {t.search.allCategories}
          </button>
          {mainCategories(categories ?? []).map((c) => {
            const subs = subsByParent.get(c.id) ?? [];
            const open = subs.length > 0 && (openGroups[c.id] ?? activeMainId === c.id);
            const isSelected = category === c.id;
            const inGroup = activeMainId === c.id;
            return (
              <div key={c.id} className="border-t border-border">
                <div
                  className="flex items-center transition-colors hover:bg-surface-alt"
                  style={isSelected ? { background: "var(--color-primary-tint)" } : undefined}
                >
                  <button
                    type="button"
                    onClick={() => pickCategory(c.id)}
                    className="min-w-0 flex-1 truncate px-3.5 py-3 text-left text-[15.5px]"
                    style={
                      isSelected || inGroup
                        ? { color: "var(--color-primary)", fontWeight: 700 }
                        : { color: "var(--color-ink-secondary)", fontWeight: 600 }
                    }
                  >
                    {c.name}
                  </button>
                  {subs.length > 0 ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={`${open ? "Hide" : "Show"} ${c.name} sub-categories`}
                      onClick={() => setOpenGroups((prev) => ({ ...prev, [c.id]: !open }))}
                      className="mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-table transition-colors hover:bg-white hover:text-primary"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                        strokeWidth={2.2}
                      />
                    </button>
                  ) : null}
                </div>
                {open ? (
                  <div className="flex flex-col gap-0.5 bg-surface-alt px-2 py-2">
                    {subs.map((sub) => {
                      const subSelected = category === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => pickCategory(sub.id)}
                          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[15px] transition-colors hover:bg-white"
                          style={
                            subSelected
                              ? { background: "var(--color-primary)", color: "#fff", fontWeight: 700 }
                              : { color: "var(--color-ink-secondary)" }
                          }
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ background: subSelected ? "#fff" : "var(--color-muted-table)" }}
                          />
                          <span className="min-w-0">{sub.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1358px] px-4 py-6 sm:px-6 lg:px-10">
      {/* The header search does the searching; this row only opens filters on mobile. */}
      <div className="mb-5 flex justify-end lg:hidden">
        <button
          type="button"
          onClick={() => setFiltersOpen(true)}
          className="rounded-full border border-border bg-white px-4 py-2 text-[15px] font-bold text-primary lg:hidden"
        >
          {t.search.filters}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden lg:block">{filterPanel}</aside>

        <div className="min-w-0">
          {onSale && !activePromo ? (
            <div
              className="mb-5 flex items-center justify-between gap-3 rounded-2xl px-5 py-4 text-white sm:px-7 sm:py-5"
              style={{ background: "linear-gradient(100deg, #3a1d5a 0%, #6b2a8a 60%, #c2552d 100%)" }}
            >
              <div className="min-w-0">
                <h1 className="text-[26px] font-extrabold leading-tight tracking-normal sm:text-[32px]">
                  <bdi>{saleTag ?? "Sale"}</bdi>
                </h1>
                <p className="mt-0.5 text-[14px] text-white/85 sm:text-[15px]">
                  {locale === "ur" ? "منتخب پراڈکٹس پر خاص قیمتیں" : "Special prices on selected products"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => updateParams({ sale: null })}
                className="shrink-0 rounded-full bg-white/15 px-3.5 py-1.5 text-[13.5px] font-semibold text-white hover:bg-white/25"
              >
                {locale === "ur" ? "سب پراڈکٹس" : "All products"}
              </button>
            </div>
          ) : null}
          {activePromo ? (
            <div className="mb-4">
              <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
                {activePromo.title}
              </h2>
              {activePromo.subtitle ? (
                <p className="text-[15.5px] text-muted">{activePromo.subtitle}</p>
              ) : null}
            </div>
          ) : null}
          {!activePromo && activeMain ? (
            <div className="mb-4">
              <h2 className="mb-2.5 text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
                {activeMain.name}
              </h2>
              {activeSubs.length > 0 ? (
                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
                  {[{ id: activeMain.id, name: t.search.allInCategory }, ...activeSubs].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => updateParams({ category: c.id, promo: null, q: null })}
                      className="shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[14px] font-semibold"
                      style={
                        category === c.id
                          ? { background: "var(--color-accent)", color: "#fff" }
                          : { background: "#fff", border: "1px solid var(--color-border)", color: "var(--color-ink-secondary)" }
                      }
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] text-muted">
              {isLoading ? (
                <span className="inline-block h-4 w-24 animate-pulse rounded bg-surface-alt align-middle" />
              ) : (
                `${total} ${t.search.results}`
              )}
              {q ? ` ${t.search.resultsFor} "${q}"` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5" aria-label={t.search.priceRange}>
                <span className="text-[14px] font-bold text-ink">{t.search.priceRange}</span>
                <input
                  key={`min-${minPrice}`}
                  type="number"
                  placeholder={t.search.min}
                  defaultValue={minPrice}
                  onBlur={(e) => updateParams({ min: e.target.value || null })}
                  onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                  className="w-[84px] rounded-full border border-border bg-white px-3 py-1.5 text-[14px] outline-none focus:border-primary-light"
                />
                <span className="text-muted">–</span>
                <input
                  key={`max-${maxPrice}`}
                  type="number"
                  placeholder={t.search.max}
                  defaultValue={maxPrice}
                  onBlur={(e) => updateParams({ max: e.target.value || null })}
                  onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                  className="w-[84px] rounded-full border border-border bg-white px-3 py-1.5 text-[14px] outline-none focus:border-primary-light"
                />
              </div>
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateParams({ sort: opt.value === "newest" ? null : opt.value })}
                  className="rounded-full px-3.5 py-1.5 text-[14px] font-bold"
                  style={
                    sort === opt.value
                      ? { background: "var(--color-primary)", color: "#fff" }
                      : { background: "#fff", border: "1px solid var(--color-border)", color: "var(--color-ink)" }
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {isLoading
              ? Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-64 animate-pulse rounded-lg bg-surface-alt" />
                ))
              : products?.flatMap((p) => {
                  // "white slipper": show just the white one; otherwise every colour is its own card.
                  const named = q ? colourInSearch(p.product_variants, q) : null;
                  return listingCards(p, named).map((c) => ({ p, c }));
                }).map(({ p, c }) => {
                  const cp = cardPricing(
                    { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: p.price, compareAtPrice: p.compare_at_price },
                    pricingPromotions,
                  );
                  return (
                    <ProductCard
                      key={`${p.id}-${c.colour ?? ""}`}
                      href={c.href}
                      LinkComponent={Link}
                      imageUrl={c.imageUrl}
                      vendorName={p.vendors?.store_name}
                      name={c.name}
                      price={cp.price}
                      compareAtPrice={cp.compareAtPrice}
                      {...cardStats(p)}
                      promoLabel={cp.badgeText}
                    />
                  );
                })}
            {!isLoading && products?.length === 0 ? (
              <div className="col-span-full rounded-lg border border-dashed border-border p-10 text-center text-[15.5px] text-muted">
                {t.search.noResults}
              </div>
            ) : null}
          </div>
          {hasNextPage ? (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="rounded-full bg-primary px-8 py-2.5 text-[15px] font-bold text-white disabled:opacity-60"
              >
                {isFetchingNextPage
                  ? locale === "ur" ? "لوڈ ہو رہا ہے…" : "Loading…"
                  : locale === "ur" ? "مزید دیکھیں" : "Load more"}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {filtersOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="flex-1 bg-black/30"
            onClick={() => setFiltersOpen(false)}
          />
          <div className="flex w-[85%] max-w-[320px] flex-col gap-6 overflow-y-auto bg-surface p-6">
            <div className="flex items-center justify-between">
              <p className="text-[17px] font-bold text-ink">{t.search.filters}</p>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="text-[15.5px] font-bold text-primary"
              >
                {t.search.done}
              </button>
            </div>
            {filterPanel}
          </div>
        </div>
      ) : null}
    </div>
  );
}
