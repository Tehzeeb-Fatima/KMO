"use client";

import { cachedCategories, cachedSettings, cachedShopCategories } from "@/lib/cached-public";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  listProductsBySlugs,
  getPlatformSettings,
  listShopCategories,
  listCategories,
  listShopVendors,
  listActiveTestimonials,
  promotionProductFilter,
  type PromotionWithLinks,
  toPricingPromotions,
  type BannerRow,
} from "@kmo/shared/api";
import { CATEGORY_ICONS, cardPricing, cdnImage, diversify, familyKey, homeSlotCategory, listingCards, mainCategories, mixShops, uniqueByName, type CategoryIconKey, type HomeSlot } from "@kmo/shared/lib";
import { Countdown, ProductCardImage } from "@kmo/shared/ui";
import { supabase } from "@/lib/supabase";
import { AddToCartButton } from "@/components/product-card-actions";
import { useLanguage } from "@/lib/i18n/language-context";
import { DEFAULT_VENDOR_BANNER } from "@/lib/vendor-banner";
import { cachedProducts } from "@/lib/cached-products";

const EN = {
  browse: "Browse categories",
  prev: "Previous categories",
  next: "Next categories",
  dontMiss: "Don't Miss This",
  weekly: "Changes weekly",
  shopNow: "Shop now",
  options: "Choose options",
  discounted: "Discounted items",
  allDiscounted: "View all discounted items",
  vendors: "Featured vendors",
  allVendors: "View all vendors",
  visit: "Visit",
  viewAll: "View all",
  endsIn: "Ends in",
  clayTag: "NATURAL CLAY COOKWARE",
  clayTitle: "Mitti ke bartan, asli swad ke liye.",
  clayText: "Handi, karahi, cooking pots, cookware sets and drinkware — made from natural clay.",
  clayCard: "Mitti Bartan",
  clayCta: "Shop Mitti Bartan",
  bagsTag: "SHOP",
  bagsName: "Shoes & Bags",
  bagsTitle: "Step out in style.",
  bagsText: "Comfortable shoes and bags for every day and every occasion.",
  bagsCta: "Shop Shoes & Bags",
  courierTag: "OUR DELIVERY PARTNER",
  courierName: "Courier Fast Service",
  courierTitle: "Delivered across Pakistan.",
  courierText: "Fast, reliable delivery to your door, with Cash on Delivery.",
  courierCta: "Know More",
  courierCod: "Cash on Delivery",
  courierAll: "All over Pakistan",
};

const UR: typeof EN = {
  browse: "کیٹیگریز دیکھیں",
  prev: "پچھلی کیٹیگریز",
  next: "اگلی کیٹیگریز",
  dontMiss: "یہ مت چھوڑیں",
  weekly: "ہر ہفتے بدلتا ہے",
  shopNow: "خریداری کریں",
  options: "آپشن منتخب کریں",
  discounted: "رعایتی اشیاء",
  allDiscounted: "تمام رعایتی اشیاء دیکھیں",
  vendors: "نمایاں وینڈرز",
  allVendors: "تمام وینڈرز دیکھیں",
  visit: "دیکھیں",
  viewAll: "سب دیکھیں",
  endsIn: "ختم ہونے میں",
  clayTag: "قدرتی مٹی کے برتن",
  clayTitle: "مٹی کے برتن، اصلی سواد کے لیے۔",
  clayText: "ہانڈی، کڑاہی، پکانے کے برتن، سیٹ اور گلاس — قدرتی مٹی سے بنے۔",
  clayCard: "مٹی برتن",
  clayCta: "مٹی کے برتن خریدیں",
  bagsTag: "خریدیں",
  bagsName: "جوتے اور بیگز",
  bagsTitle: "انداز کے ساتھ نکلیں۔",
  bagsText: "ہر دن اور ہر موقع کے لیے آرام دہ جوتے اور بیگز۔",
  bagsCta: "جوتے اور بیگز خریدیں",
  courierTag: "ہمارا ڈیلیوری پارٹنر",
  courierName: "Courier Fast Service",
  courierTitle: "پورے پاکستان میں ڈیلیوری۔",
  courierText: "آپ کے دروازے تک تیز اور قابلِ بھروسہ ڈیلیوری، کیش آن ڈیلیوری کے ساتھ۔",
  courierCta: "مزید جانیں",
  courierCod: "کیش آن ڈیلیوری",
  courierAll: "پورے پاکستان میں",
};

function useCopy() {
  const { locale } = useLanguage();
  return locale === "ur" ? UR : EN;
}

const SECTION = "px-4 pt-9 sm:px-10 sm:pt-14";
const HEADING = "text-[21px] font-bold tracking-[-0.02em] text-ink sm:text-[22px]";
const Arrow = () => (
  <span aria-hidden="true" className="inline-block rtl:rotate-180">
    →
  </span>
);

export function BrowseCategories() {
  const c = useCopy();
  const { data: shop } = useQuery({ queryKey: ["shop-categories"], queryFn: () => cachedShopCategories() });
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ page: 0, pages: 1 });

  // Grocery stays hidden while it has no products; once it does, it leads the row in green.
  const main = mainCategories(shop ?? []);
  const list = [...main].sort((a, b) => Number(b.slug === "grocery") - Number(a.slug === "grocery"));

  function measure() {
    const el = ref.current;
    if (!el || !el.clientWidth) return;
    const pages = Math.max(1, Math.ceil((el.scrollWidth - 4) / el.clientWidth));
    const max = el.scrollWidth - el.clientWidth;
    const page = max > 0 ? Math.round((Math.abs(el.scrollLeft) / max) * (pages - 1)) : 0;
    setView({ page, pages });
  }
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [list.length]);

  // slides by itself, one tile at a time; waits while the shopper is using the row
  const paused = useRef(false);
  useEffect(() => {
    if (view.pages < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      const el = ref.current;
      if (!el || paused.current || document.hidden) return;
      const rtl = document.documentElement.dir === "rtl" ? -1 : 1;
      const atEnd = Math.abs(el.scrollLeft) >= el.scrollWidth - el.clientWidth - 4;
      const step = ((el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 120) + 12;
      if (atEnd) el.scrollTo({ left: 0, behavior: "smooth" });
      else el.scrollBy({ left: rtl * step, behavior: "smooth" });
    }, 2500);
    return () => clearInterval(timer);
  }, [view.pages]);

  function move(direction: 1 | -1) {
    const el = ref.current;
    if (!el) return;
    const rtl = document.documentElement.dir === "rtl" ? -1 : 1;
    el.scrollBy({ left: direction * rtl * el.clientWidth * 0.85, behavior: "smooth" });
  }

  if (!list.length) return null;
  const arrow = "flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-primary bg-white text-primary disabled:border-border disabled:text-muted-table";

  return (
    <section className="px-4 pt-6 sm:px-10 sm:pt-12">
      <div className="mb-4 flex items-center justify-between gap-4 sm:mb-5">
        <h2 className={HEADING}>{c.browse}</h2>
        <div className="hidden gap-2.5 sm:flex">
          <button type="button" aria-label={c.prev} disabled={view.page === 0} onClick={() => move(-1)} className={arrow}>
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
          </button>
          <button type="button" aria-label={c.next} disabled={view.page >= view.pages - 1} onClick={() => move(1)} className={arrow}>
            <ChevronRight className="h-5 w-5 rtl:rotate-180" />
          </button>
        </div>
      </div>
      <div
        ref={ref}
        onScroll={measure}
        onPointerEnter={() => (paused.current = true)}
        onPointerLeave={() => (paused.current = false)}
        onTouchStart={() => (paused.current = true)}
        onTouchEnd={() => setTimeout(() => (paused.current = false), 4000)}
        onTouchCancel={() => (paused.current = false)}
        onFocus={() => (paused.current = true)}
        onBlur={() => (paused.current = false)}
        className="-me-4 flex snap-x gap-2.5 overflow-x-auto pe-4 [scrollbar-width:none] sm:-me-10 sm:gap-4 sm:pe-10 [&::-webkit-scrollbar]:hidden">
        {list.map((cat) => (
          <Link key={cat.id} href={`/category/${cat.slug}`} className="w-24 shrink-0 snap-start text-center sm:w-40">
            <span
              className="flex h-20 items-center justify-center rounded-2xl bg-contain bg-center bg-no-repeat sm:h-[110px]"
              style={{ backgroundColor: cat.slug === "grocery" ? "#17692F" : "#5B2A86" }}
            >
              {cat.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cdnImage(cat.image_url, 300)} alt="" className="h-[78%] w-[78%] object-contain" />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="h-9 w-9 text-white sm:h-12 sm:w-12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  dangerouslySetInnerHTML={{
                    __html: CATEGORY_ICONS[(cat.icon as CategoryIconKey) in CATEGORY_ICONS ? (cat.icon as CategoryIconKey) : "tag"].paths,
                  }}
                />
              )}
            </span>
            <span className="mt-2.5 block truncate text-[12px] font-semibold text-ink-dark sm:text-[14px]">{cat.name}</span>
          </Link>
        ))}
      </div>
      {view.pages > 1 ? (
        <div className="mt-4 flex justify-center gap-1.5" aria-hidden="true">
          {Array.from({ length: view.pages }, (_, i) => (
            <span key={i} className={`h-2 rounded-full ${i === view.page ? "w-6 bg-primary" : "w-2 bg-[#D8CFE0]"}`} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

type Product = Awaited<ReturnType<typeof cachedProducts>>[number];
type Pricing = ReturnType<typeof toPricingPromotions>;

function HomeCard({
  product: p,
  pricing,
  colour,
  short = false,
  wide,
  className = "",
}: {
  product: Product;
  pricing: Pricing;
  colour?: string | null;
  /** Don't Miss This: fixed height, photo filling the card, details and a button over it */
  short?: boolean;
  /** Promotion with one or two products: photo on one side, details on the other. "sm" keeps the normal card on phones. */
  wide?: "always" | "sm";
  className?: string;
}) {
  const c = useCopy();
  const card = listingCards(p, colour)[0];
  // only this colour's variants when one was picked
  const matching = card.colour
    ? p.product_variants.filter((v) => v.option_value === card.colour || v.option_value.split(" / ").includes(card.colour!))
    : p.product_variants;
  const pool = matching.length ? matching : p.product_variants;
  // colours, designs or sizes to pick from: the shopper chooses on the product page
  const needsChoice = p.product_variants.length > 1;
  const cp = cardPricing(
    { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: p.price, compareAtPrice: p.compare_at_price },
    pricing,
  );
  const inStock = (q: number | null) => q === null || q > 0;
  const variant = pool.find((v) => inStock(v.stock_quantity));
  const outOfStock = p.product_variants.length ? !variant : !inStock(p.stock_quantity);
  const price = variant?.price_override ?? p.price;
  const prices = (
    <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
      <span className="text-[15px] font-bold text-ink-dark">Rs. {cp.price.toLocaleString()}</span>
      {cp.compareAtPrice && cp.compareAtPrice > cp.price ? (
        <s className="text-[12.5px] text-muted">Rs. {cp.compareAtPrice.toLocaleString()}</s>
      ) : null}
    </span>
  );
  const action = (
    <>
        {needsChoice && !outOfStock ? (
          <Link href={card.href} className="inline-block min-h-8 text-[13px] font-bold leading-8 text-primary">
            {c.options}
          </Link>
        ) : (
          <AddToCartButton text productId={p.id} variantId={variant?.id ?? null} outOfStock={outOfStock} name={card.name} price={cp.price} />
        )}
    </>
  );
  if (short) {
    const button =
      "inline-flex h-[30px] items-center gap-1 whitespace-nowrap rounded-full bg-white px-3 text-[13px] font-extrabold text-primary hover:bg-primary-tint disabled:opacity-60";
    return (
      <div className={`relative h-[260px] min-w-0 overflow-hidden rounded-xl border border-border bg-surface-alt lg:h-[275px] ${className}`}>
        <Link href={card.href} aria-label={card.name} className="absolute inset-0">
          {card.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cdnImage(card.imageUrl, 400)}
              alt={card.name}
              onError={(e) => {
                if (e.currentTarget.src !== card.imageUrl) e.currentTarget.src = card.imageUrl!;
              }}
              className="h-full w-full object-cover object-[50%_20%]"
            />
          ) : null}
        </Link>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-[linear-gradient(180deg,rgba(30,10,45,0)_0%,rgba(30,10,45,0.88)_55%)] px-2.5 pb-2.5 pt-9 text-white">
          <span className="truncate text-[13.5px] [unicode-bidi:plaintext]">{card.name}</span>
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[15px] font-bold">Rs. {cp.price.toLocaleString()}</span>
            {cp.compareAtPrice && cp.compareAtPrice > cp.price ? (
              <s className="text-[12px] text-white/75">Rs. {cp.compareAtPrice.toLocaleString()}</s>
            ) : null}
          </span>
          <div className="pointer-events-auto mt-1">
            {needsChoice && !outOfStock ? (
              <Link href={card.href} className={button}>
                {c.options} <Arrow />
              </Link>
            ) : (
              <AddToCartButton className={button} productId={p.id} variantId={variant?.id ?? null} outOfStock={outOfStock} name={card.name} price={cp.price} />
            )}
          </div>
        </div>
      </div>
    );
  }
  if (wide) {
    const always = wide === "always";
    const button =
      "inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-6 text-[15px] font-bold text-white disabled:opacity-60 max-sm:h-10 max-sm:px-4 max-sm:text-[13.5px]";
    return (
      <div className={`flex min-w-0 overflow-hidden rounded-xl border border-border bg-white ${always ? "" : "max-sm:flex-col"} ${className}`}>
        <Link
          href={card.href}
          aria-label={card.name}
          className={`relative block shrink-0 bg-white ${always ? "h-[190px] w-[42%] sm:h-[320px]" : "aspect-square w-full sm:aspect-auto sm:h-[280px] sm:w-1/2"}`}
        >
          {card.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cdnImage(card.imageUrl, 800)}
              alt={card.name}
              loading="lazy"
              onError={(e) => {
                if (e.currentTarget.src !== card.imageUrl) e.currentTarget.src = card.imageUrl!;
              }}
              className="absolute inset-0 h-full w-full object-contain p-2 sm:p-4"
            />
          ) : null}
        </Link>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 p-3 sm:gap-3 sm:p-6">
          <Link
            href={card.href}
            className={`line-clamp-3 font-bold leading-[1.3] text-ink [unicode-bidi:plaintext] ${always ? "text-[16px] sm:text-[24px] lg:text-[28px]" : "text-[14px] sm:text-[18px]"}`}
          >
            {card.name}
          </Link>
          <span className="flex flex-wrap items-baseline gap-x-2.5">
            <span className={`font-extrabold text-primary ${always ? "text-[20px] sm:text-[28px]" : "text-[16px] sm:text-[22px]"}`}>Rs. {cp.price.toLocaleString()}</span>
            {cp.compareAtPrice && cp.compareAtPrice > cp.price ? (
              <s className="text-[14px] text-muted">Rs. {cp.compareAtPrice.toLocaleString()}</s>
            ) : null}
          </span>
          <span>
            {needsChoice && !outOfStock ? (
              <Link href={card.href} className={button}>
                {c.options}
              </Link>
            ) : (
              <AddToCartButton className={button} productId={p.id} variantId={variant?.id ?? null} outOfStock={outOfStock} name={card.name} price={cp.price} />
            )}
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-white ${className}`}>
      <Link href={card.href} className="block">
        <span className="relative block aspect-square overflow-hidden bg-surface-alt">
          {card.imageUrl ? <ProductCardImage src={cdnImage(card.imageUrl, 400)} original={card.imageUrl} alt={card.name} /> : null}
        </span>
        <span className="block px-3 pt-2.5">
          <span className="block truncate text-[14px] text-ink-dark [unicode-bidi:plaintext]">{card.name}</span>
          {prices}
        </span>
      </Link>
      <div className="mt-auto px-3 pb-2.5 pt-1">{action}</div>
    </div>
  );
}

/** A different mix each week (from Monday), the same for every visitor. */
function weeklyPick(products: Product[], count: number): Product[] {
  const week = Math.floor((Date.now() / 86_400_000 + 3) / 7);
  const rank = (id: string) => {
    let h = week;
    for (const ch of id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    return Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  };
  const seen = new Set<string>();
  return [...products]
    .sort((a, b) => rank(a.id) - rank(b.id))
    .filter((p) => !seen.has(p.vendor_id) && !!seen.add(p.vendor_id))
    .slice(0, count);
}

function parseProductLink(link: string): { slug: string; colour: string | null }[] {
  try {
    const url = new URL(link.trim(), "https://karachimartonline.com");
    const slug = url.pathname.match(/^\/product\/([^/]+)/)?.[1];
    return slug ? [{ slug: decodeURIComponent(slug), colour: url.searchParams.get("colour") }] : [];
  } catch {
    return [];
  }
}

export function DontMissThis({ banner, pricing }: { banner: BannerRow | undefined; pricing: Pricing }) {
  const c = useCopy();
  const { locale } = useLanguage();
  const { data } = useQuery({
    queryKey: ["home-weekly"],
    queryFn: async () =>
      uniqueByName(await cachedProducts({ sort: "newest", limit: 200 })).filter(
        (p) => p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0),
      ),
  });
  // links picked in Admin > Banners come first; without any, a weekly mix
  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: () => cachedSettings(),
  });
  const picks = (settings?.home_deal_links ?? []).flatMap(parseProductLink);
  const slugs = [...new Set(picks.map((x) => x.slug))];
  const { data: chosen, isLoading: chosenLoading } = useQuery({
    queryKey: ["home-picked", slugs.join(",")],
    queryFn: () => listProductsBySlugs(supabase, slugs),
    enabled: slugs.length > 0,
  });
  const openShops = useOpenShops();
  const picked = picks.flatMap(({ slug, colour }) => {
    const product = chosen?.find((p) => p.slug === slug && openShops?.has(p.vendor_id));
    return product ? [{ product, colour }] : [];
  });
  if (settingsLoading || chosenLoading || !openShops) return null;
  const items: { product: Product; colour: string | null }[] = picked.length
    ? picked.slice(0, 6)
    : weeklyPick((data ?? []).filter((p) => openShops.has(p.vendor_id)), 6).map((product) => ({ product, colour: null }));
  if (!items.length) return null;
  const urdu = locale === "ur";
  const wide = banner ? (urdu && banner.image_url_ur) || banner.image_url : null;
  const ownPhone = banner ? (urdu && banner.image_url_mobile_ur) || banner.image_url_mobile : null;
  const phone = ownPhone || wide;
  const href = banner?.link_url || "/search";
  const cta = "flex h-[46px] items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-bold text-white";

  const art = (src: string | null, shape: string) => (
    <Link href={href} aria-label={banner?.title ?? c.dontMiss} className={`relative block overflow-hidden rounded-xl bg-primary-tint-2 ${shape}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cdnImage(src, 1100)} alt={banner?.title ?? ""} className="absolute inset-0 h-full w-full object-cover object-left-top" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center p-4 text-center text-[24px] font-extrabold text-primary">{c.dontMiss}</span>
      )}
    </Link>
  );

  return (
    <section className={SECTION}>
      <h2 className={HEADING}>{c.dontMiss}</h2>
      <p className="mb-4 mt-1 text-[15px] text-muted sm:mb-5">{c.weekly}</p>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-stretch">
        <div className="lg:hidden">{/* without a phone version the tall artwork is shown whole */}
          {art(phone, phone && !ownPhone ? "aspect-[4/5]" : "aspect-[3/2]")}</div>
        <div className="hidden flex-col justify-between gap-4 rounded-2xl border border-border-primary bg-primary-tint-2 p-4 lg:flex">
          {art(wide, "min-h-[410px] flex-1")}
          <Link href={href} className={cta}>
            {c.shopNow} <Arrow />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
          {items.map(({ product, colour }, i) => (
            <HomeCard
              short
              key={`${product.id}-${colour ?? ""}`}
              product={product}
              colour={colour}
              pricing={pricing}
              className={!picked.length && i > 3 ? "max-lg:hidden" : ""}
            />
          ))}
        </div>
        <Link href={href} className={`${cta} lg:hidden`}>
          {c.shopNow} <Arrow />
        </Link>
      </div>
    </section>
  );
}

/** Ids of the shops open to shoppers. Signed-in admins can read suspended
 *  shops' products too, so the homepage filters on this itself. */
function useOpenShops() {
  const { data } = useQuery({ queryKey: ["featured-vendors"], queryFn: () => listShopVendors(supabase) });
  return data ? new Set(data.map((v) => v.id)) : null;
}

/** A random order that takes one product from each main category in turn. */
function mixByCategory(products: Product[], topOf: (id: string | null) => string, seed: number): Product[] {
  const rank = (id: string) => {
    let h = seed;
    for (const ch of id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    return Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  };
  const groups = new Map<string, Product[]>();
  for (const p of [...products].sort((a, b) => rank(a.id) - rank(b.id))) {
    const key = topOf(p.category_id);
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const queues = [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, list]) => list);
  const mixed: Product[] = [];
  for (let i = 0; mixed.length < products.length; i++) for (const q of queues) if (q[i]) mixed.push(q[i]);
  return mixed;
}

const DISCOUNTED_SHOWN = 24;

export function DiscountedItems({ pricing }: { pricing: Pricing }) {
  const c = useCopy();
  const openShops = useOpenShops();
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const { data: categories } = useQuery({ queryKey: ["all-categories"], queryFn: () => cachedCategories() });
  const { data } = useQuery({
    queryKey: ["home-discounted"],
    queryFn: async () =>
      uniqueByName(await cachedProducts({ onSale: true, sort: "newest", limit: 500 })).filter(
        (p) => p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0),
      ),
  });
  if (!data || !openShops || !categories) return null;
  const parents = new Map(categories.map((x) => [x.id, x.parent_id]));
  const topOf = (id: string | null) => (id ? (parents.get(id) ?? id) : "none");
  const shown = diversify(
    mixByCategory(data.filter((p) => openShops.has(p.vendor_id)), topOf, seed),
    familyKey,
  ).slice(0, DISCOUNTED_SHOWN);
  if (!shown.length) return null;
  return (
    <section className={SECTION}>
      <h2 className={`${HEADING} mb-4 sm:mb-5`}>{c.discounted}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {shown.map((p, i) => (
          <HomeCard key={p.id} product={p} pricing={pricing} className={i > 7 ? "max-sm:hidden" : ""} />
        ))}
      </div>
      <div className="mt-4 flex justify-center sm:mt-5">
        <Link href="/search?sale=1" className="flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-accent text-[15px] font-bold text-white sm:w-[420px]">
          {c.allDiscounted} <Arrow />
        </Link>
      </div>
    </section>
  );
}

/** Products a home section can show: in stock, with a photo, from an open shop. */
function useSectionProducts(key: string, filter: Parameters<typeof cachedProducts>[0], enabled: boolean) {
  const openShops = useOpenShops();
  const { data } = useQuery({
    queryKey: ["home-section", key],
    queryFn: async () =>
      uniqueByName(await cachedProducts({ ...filter, sort: "newest", limit: 60, diverse: true })).filter(
        (p) => p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0),
      ),
    enabled,
  });
  return data && openShops ? diversify(mixShops(data.filter((p) => openShops.has(p.vendor_id))), familyKey) : [];
}

const SECTION_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6";

/** A promotion's products always fill the row: one takes the full width, two take half each, and so on. */
const PROMO_GRID: Record<number, string> = {
  1: "grid gap-3",
  2: "grid grid-cols-2 gap-3",
  3: "grid grid-cols-2 gap-3 sm:grid-cols-3",
  4: "grid grid-cols-2 gap-3 lg:grid-cols-4",
  5: "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5",
};

/** A category admin placed here in Admin > Categories; nothing when the place is off. */
export function HomeCategory({ slot, pricing }: { slot: HomeSlot; pricing: Pricing }) {
  const c = useCopy();
  const { data: shop } = useQuery({ queryKey: ["shop-categories"], queryFn: () => cachedShopCategories() });
  const category = homeSlotCategory(shop ?? [], slot);
  const shown = useSectionProducts(`category-${category?.id}`, { categoryId: category?.id }, !!category).slice(0, 12);
  if (!category || !shown.length) return null;
  return (
    <section className={`${SECTION} ${slot === 30 ? "pb-10 sm:pb-14" : ""}`}>
      <h2 className={`${HEADING} mb-4 sm:mb-5`}>{category.name}</h2>
      <div className={SECTION_GRID}>
        {shown.map((p, i) => (
          <HomeCard key={p.id} product={p} pricing={pricing} className={i > 5 ? "max-sm:hidden" : ""} />
        ))}
      </div>
      <div className="mt-4 flex justify-center sm:mt-5">
        <Link href={`/category/${category.slug}`} className="flex h-[46px] w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-bold text-white sm:w-[420px]">
          {c.viewAll} <Arrow />
        </Link>
      </div>
    </section>
  );
}

/** The first live promotion from Admin > Promotions; nothing when there is none. */
export function HomePromotion({ promotions, pricing }: { promotions: PromotionWithLinks[]; pricing: Pricing }) {
  const c = useCopy();
  const [ended, setEnded] = useState<string | null>(null);
  const promo = promotions.find((p) => p.id !== ended && new Date(p.ends_at).getTime() > Date.now());
  const shown = useSectionProducts(`promotion-${promo?.id}`, promo ? promotionProductFilter(promo) : {}, !!promo).slice(0, 6);
  if (!promo) return null;
  const href = `/search?promo=${promo.id}`;
  return (
    <section className={SECTION}>
      <Link
        href={href}
        // the text stays on the left in Urdu too, clear of the subject of the photo
        dir={promo.image_url ? "ltr" : undefined}
        className="relative mb-4 flex min-h-[200px] flex-col justify-between gap-4 overflow-hidden rounded-xl bg-primary bg-cover bg-center p-5 text-white sm:mb-5 sm:min-h-[240px] sm:p-8 lg:aspect-[5/1]"
        style={
          promo.image_url
            ? {
                // dark only behind the text, so the photo beside it stays bright
                backgroundImage: `linear-gradient(to right, rgba(28,10,42,0.9) 0%, rgba(28,10,42,0.6) 45%, rgba(28,10,42,0) 72%), url(${cdnImage(promo.image_url, 1400)})`,
              }
            : undefined
        }
      >
        <div className={promo.image_url ? "max-w-[56%] sm:max-w-[48%]" : "max-w-[620px]"}>
          <span className="inline-block rounded-full bg-accent px-3 py-1 text-[13px] font-extrabold">
            {promo.badge_text ||
              (promo.discount_type === "percentage"
                ? `${Number(promo.discount_value)}% OFF`
                : `Rs. ${Number(promo.discount_value).toLocaleString()}`)}
          </span>
          <h2 className="mt-2.5 text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] [unicode-bidi:plaintext] sm:text-[34px]">{promo.title}</h2>
          {promo.subtitle ? <span className="mt-1.5 block text-[15px] leading-[1.5] text-white/85 [unicode-bidi:plaintext]">{promo.subtitle}</span> : null}
        </div>
        <span className="flex flex-wrap items-end justify-between gap-3">
          <span>
            <span className="mb-1 block text-[13px] text-white/75">{c.endsIn}</span>
            <Countdown endsAt={promo.ends_at} onExpire={() => setEnded(promo.id)} />
          </span>
          <span className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-primary">
            {c.shopNow} <Arrow />
          </span>
        </span>
      </Link>
      {shown.length ? (
        <div className={PROMO_GRID[shown.length] ?? SECTION_GRID}>
          {shown.map((p) => (
            <HomeCard
              key={p.id}
              product={p}
              pricing={pricing}
              wide={shown.length === 1 ? "always" : shown.length === 2 ? "sm" : undefined}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function PromoBoxes() {
  const c = useCopy();
  const box = "relative overflow-hidden rounded-[28px]";
  const tag = "flex items-start gap-2.5 text-[12px] font-bold uppercase leading-[1.5] tracking-[0.14em]";
  const dot = "mt-[5px] h-2 w-2 shrink-0 rounded-full bg-[#F7941D]";
  const pill = "inline-flex min-h-[52px] items-center gap-2.5 self-start whitespace-nowrap rounded-full px-5 text-[15px] font-bold min-[1420px]:px-[26px] min-[1420px]:text-[16px]";
  const title = "text-[34px] font-extrabold leading-[1.1] tracking-[-0.02em]";
  return (
    <section className={`${SECTION} grid gap-4 lg:grid-cols-2 lg:gap-5 xl:grid-cols-[2fr_1fr_1fr]`}>
      <div className={`${box} flex flex-col gap-4 bg-[linear-gradient(135deg,#4A2266_0%,#7B3FB5_100%)] px-6 pb-9 pt-7 text-white lg:col-span-2 lg:min-h-[480px] lg:p-12 xl:col-span-1 xl:p-9 min-[1420px]:p-12`}>
        <span className="absolute -bottom-[60px] -end-20 h-[280px] w-[280px] rounded-full bg-[#F7941D] lg:-bottom-[90px] lg:-end-[70px] lg:h-[340px] lg:w-[340px]" />
        <span className="absolute end-[250px] top-9 hidden h-[90px] w-[90px] rounded-full bg-white/15 lg:block" />
        <div className="relative flex flex-1 flex-col gap-4 lg:max-w-[52%] xl:max-w-[calc(100%-230px)] min-[1420px]:max-w-[54%]">
          <p className={`${tag} text-[#FFD9A8]`}>
            <span className={dot} />
            {c.clayTag}
          </p>
          <h2 className="text-[34px] font-extrabold leading-[1.1] tracking-[-0.02em] lg:text-[46px] xl:text-[34px] min-[1420px]:text-[46px]">{c.clayTitle}</h2>
          <p className="max-w-[340px] text-[16px] leading-[1.55] text-[#EBDDF7] xl:text-[17px]">{c.clayText}</p>
          <Link href="/store/hamari-mitti-pakistan-28fdff8b" className={`${pill} bg-white text-primary lg:mt-auto`}>
            {c.clayCta} <Arrow />
          </Link>
        </div>
        <div className="relative mt-3 w-[250px] self-center rounded-[14px] bg-white p-2.5 pb-11 shadow-[0_24px_48px_rgba(20,5,40,0.35)] [transform:rotate(-3deg)] lg:absolute lg:end-14 lg:top-1/2 lg:mt-0 lg:w-[300px] lg:-translate-y-1/2 lg:p-3 lg:pb-[52px] lg:[transform:rotate(4deg)] xl:end-5 xl:w-[210px] min-[1420px]:end-12 min-[1420px]:w-[290px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/home/mitti.jpg" alt="" loading="lazy" className="h-[230px] w-full rounded-md object-cover lg:h-[340px] xl:h-[260px] min-[1420px]:h-[340px]" />
          <p className="absolute inset-x-0 bottom-3 text-center text-[17px] font-bold text-primary lg:bottom-[15px] lg:text-[19px]">{c.clayCard}</p>
        </div>
      </div>

      <div className={`${box} flex min-h-[460px] flex-col gap-3 bg-[#F8DCC6] px-6 py-7 lg:min-h-[480px] lg:p-6 xl:p-8`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/home/shoes-bags.jpg" alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[50%_80%]" />
        <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(253,236,222,.97)_0%,rgba(253,236,222,.9)_30%,rgba(253,236,222,0)_62%)]" />
        <p className={`relative ${tag} text-[#B24F0A]`}>
          <span className={dot} />
          <span>
            {c.bagsTag}
            <br />
            {c.bagsName}
          </span>
        </p>
        <h3 className={`relative ${title} text-primary`}>{c.bagsTitle}</h3>
        <p className="relative text-[16px] leading-[1.5] text-[#5a3d52]">{c.bagsText}</p>
        <Link href="/category/womens-fashion-women-s-footwear" className={`relative mt-auto ${pill} bg-primary text-white shadow-[0_10px_24px_rgba(74,34,102,0.35)]`}>
          {c.bagsCta} <Arrow />
        </Link>
      </div>

      <div className={`${box} flex min-h-[560px] flex-col gap-3 bg-[#0B3D91] px-6 py-7 text-white lg:min-h-[480px] lg:p-6 xl:p-8`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/home/courier.jpg" alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[50%_70%]" />
        <span className="absolute inset-0 bg-[linear-gradient(180deg,#0B3D91_0%,rgba(11,61,145,.94)_36%,rgba(18,86,190,.35)_72%,rgba(18,86,190,.1)_100%)]" />
        <div className="relative mb-1.5 flex items-center">
          {[
            ["/home/kmo-logo.png", "Karachi Mart Online"],
            ["/home/cfs-logo.png", "Courier Fast Service"],
          ].map(([src, alt], i) => (
            <span key={src} className="contents">
              {i ? (
                <span className="relative z-10 -mx-2 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-[#F7941D] text-[20px] font-extrabold text-[#1F1F1F] ring-4 ring-white/35">×</span>
              ) : null}
              <span className="flex h-[68px] w-[100px] min-w-0 items-center justify-center rounded-2xl bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={alt} loading="lazy" className="max-h-full max-w-full object-contain" />
              </span>
            </span>
          ))}
        </div>
        <p className={`relative ${tag} text-[#BFD8FF]`}>
          <span className={dot} />
          <span>
            {c.courierTag}
            <br />
            {c.courierName}
          </span>
        </p>
        <h3 className={`relative ${title}`}>{c.courierTitle}</h3>
        <p className="relative text-[16px] leading-[1.5] text-[#E3EEFF]">{c.courierText}</p>
        <div className="relative flex flex-wrap gap-2 text-[13px] font-bold">
          <span className="rounded-full bg-[#F7941D] px-3.5 py-2 text-[#1F1F1F]">{c.courierCod}</span>
          <span className="rounded-full bg-white/20 px-3.5 py-2">{c.courierAll}</span>
        </div>
        <Link href="/shipping-policy" className={`relative mt-auto ${pill} bg-white text-[#0B3D91]`}>
          {c.courierCta} <Arrow />
        </Link>
      </div>
    </section>
  );
}

/** The shops chosen for the homepage, in this order; any that is unavailable is
 *  replaced by the next newest shop. */
const FEATURED = [
  "smart gadgets world",
  "bloomingcrafter",
  "zoro by h&a",
  "hamari mitti",
  "accessories next",
  "hs supply",
  "zayam store",
  "stop & shop",
  "mitti mart",
];

function featuredFirst<T extends { store_name: string }>(vendors: T[]): T[] {
  const rank = (v: T) => {
    const i = FEATURED.findIndex((name) => v.store_name.trim().toLowerCase().startsWith(name));
    return i === -1 ? FEATURED.length : i;
  };
  return [...vendors].sort((a, b) => rank(a) - rank(b));
}

export function FeaturedVendors() {
  const c = useCopy();
  const { t } = useLanguage();
  const { data: vendors } = useQuery({ queryKey: ["featured-vendors"], queryFn: () => listShopVendors(supabase) });
  if (!vendors?.length) return null;
  return (
    <section id="featured-vendors" className={`${SECTION} pb-10 sm:pb-14`}>
      <h2 className={`${HEADING} mb-4 sm:mb-5`}>{c.vendors}</h2>
      {/* banners are wide strips (mostly 5:1), so cards are one per row on phones; 6 there, 12 on bigger screens */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {featuredFirst(vendors).slice(0, 12).map((v, i) => {
          const cover = cdnImage(v.cover_url, 800) ?? DEFAULT_VENDOR_BANNER;
          return (
          <Link key={v.id} href={`/store/${v.slug}`} className={`min-w-0 overflow-hidden rounded-xl border border-border bg-white transition-shadow hover:shadow-[0_14px_28px_-12px_rgba(74,34,102,0.45)] ${i >= 6 ? "max-sm:hidden" : ""}`}>
            {/* the whole banner, never cropped; a blurred copy fills any space around it */}
            <span className="relative block aspect-[4/1] overflow-hidden bg-surface-alt">
              <span aria-hidden="true" className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-lg" style={{ backgroundImage: `url(${cover})` }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cover} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain" />
            </span>
            <span className="block px-3 py-3.5 sm:px-4">
              <span className="block truncate font-bold text-ink-dark">{v.store_name}</span>
              <span className="mt-3 flex items-center justify-between gap-2 text-[14px]">
                <span className="truncate text-muted">{v.area || t.header.city}</span>
                <b className="shrink-0 text-primary">
                  {c.visit} <Arrow />
                </b>
              </span>
            </span>
          </Link>
          );
        })}
      </div>
      <div className="mt-6 flex justify-center sm:mt-9">
        <Link href="/vendors" className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-accent text-[16px] font-extrabold text-white shadow-[0_8px_20px_rgba(196,85,47,0.32)] sm:w-[480px] sm:text-[17px]">
          {c.allVendors} <Arrow />
        </Link>
      </div>
    </section>
  );
}

/** Shown once an admin switches testimonials on and adds at least one. */
export function Testimonials() {
  const { t } = useLanguage();
  const { data: settings } = useQuery({ queryKey: ["platform-settings"], queryFn: () => cachedSettings() });
  const enabled = settings?.show_testimonials === true;
  const { data } = useQuery({ queryKey: ["active-testimonials"], queryFn: () => listActiveTestimonials(supabase), enabled });
  if (!enabled || !data?.length) return null;
  return (
    <section className="bg-accent-tint px-4 py-10 sm:px-10">
      <h2 className={HEADING}>{t.home.whatKarachiSaying}</h2>
      <p className="mb-5 mt-1 text-[15px] text-muted">{t.home.realFeedback}</p>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((item) => (
          <figure key={item.id} className="m-0 flex flex-col gap-3.5 rounded-xl border border-[#F2DDD3] bg-surface p-6">
            <span aria-hidden="true" className="font-serif text-[28px] font-extrabold leading-none text-accent">
              &ldquo;
            </span>
            <blockquote className="m-0 flex-1 text-[15.5px] leading-[1.65] text-ink-dark [unicode-bidi:plaintext]">{item.quote}</blockquote>
            <figcaption className="flex items-center gap-2.5 border-t border-[#F2DDD3] pt-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-white">{item.name.charAt(0)}</span>
              <span>
                <span className="block text-[15.5px] font-bold text-ink-dark">{item.name}</span>
                {item.area ? <span className="block text-[13px] text-danger">{item.area}</span> : null}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
