"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  listPublishedProducts,
  listProductsBySlugs,
  getPlatformSettings,
  listShopCategories,
  listShopVendors,
  toPricingPromotions,
  type BannerRow,
} from "@kmo/shared/api";
import { CATEGORY_ICONS, cardPricing, cdnImage, listingCards, mainCategories, uniqueByName, type CategoryIconKey } from "@kmo/shared/lib";
import { ProductCardImage } from "@kmo/shared/ui";
import { supabase } from "@/lib/supabase";
import { AddToCartButton } from "@/components/product-card-actions";
import { useLanguage } from "@/lib/i18n/language-context";
import { DEFAULT_VENDOR_BANNER } from "@/lib/vendor-banner";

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
  const { data: shop } = useQuery({ queryKey: ["shop-categories"], queryFn: () => listShopCategories(supabase) });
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

type Product = Awaited<ReturnType<typeof listPublishedProducts>>[number];
type Pricing = ReturnType<typeof toPricingPromotions>;

function HomeCard({
  product: p,
  pricing,
  colour,
  className = "",
}: {
  product: Product;
  pricing: Pricing;
  colour?: string | null;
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
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-white ${className}`}>
      <Link href={card.href} className="block">
        <span className="relative block h-[130px] overflow-hidden bg-surface-alt sm:h-[150px] lg:h-[170px]">
          {card.imageUrl ? <ProductCardImage src={cdnImage(card.imageUrl, 500)} original={card.imageUrl} alt={card.name} /> : null}
        </span>
        <span className="block px-3 pt-2.5">
          <span className="block truncate text-[14px] text-ink-dark [unicode-bidi:plaintext]">{card.name}</span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[15px] font-bold text-ink-dark">Rs. {cp.price.toLocaleString()}</span>
            {cp.compareAtPrice && cp.compareAtPrice > cp.price ? (
              <s className="text-[12.5px] text-muted">Rs. {cp.compareAtPrice.toLocaleString()}</s>
            ) : null}
          </span>
        </span>
      </Link>
      <div className="mt-auto px-3 pb-2.5 pt-1">
        {needsChoice && !outOfStock ? (
          <Link href={card.href} className="inline-block min-h-8 text-[13px] font-bold leading-8 text-primary">
            {c.options}
          </Link>
        ) : (
          <AddToCartButton text productId={p.id} variantId={variant?.id ?? null} outOfStock={outOfStock} name={card.name} price={cp.price} />
        )}
      </div>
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
      uniqueByName(await listPublishedProducts(supabase, { sort: "newest", limit: 200 })).filter(
        (p) => p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0),
      ),
  });
  // links picked in Admin > Banners come first; without any, a weekly mix
  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: () => getPlatformSettings(supabase),
  });
  const picks = (settings?.home_deal_links ?? []).flatMap(parseProductLink);
  const slugs = [...new Set(picks.map((x) => x.slug))];
  const { data: chosen, isLoading: chosenLoading } = useQuery({
    queryKey: ["home-picked", slugs.join(",")],
    queryFn: () => listProductsBySlugs(supabase, slugs),
    enabled: slugs.length > 0,
  });
  const picked = picks.flatMap(({ slug, colour }) => {
    const product = chosen?.find((p) => p.slug === slug);
    return product ? [{ product, colour }] : [];
  });
  if (settingsLoading || chosenLoading) return null;
  const items: { product: Product; colour: string | null }[] = picked.length
    ? picked.slice(0, 6)
    : weeklyPick(data ?? [], 6).map((product) => ({ product, colour: null }));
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

export function DiscountedItems({ pricing }: { pricing: Pricing }) {
  const c = useCopy();
  const { data } = useQuery({
    queryKey: ["home-discounted"],
    queryFn: async () =>
      uniqueByName(await listPublishedProducts(supabase, { onSale: true, sort: "newest", limit: 80 })).filter(
        (p) => p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0),
      ),
  });
  const products = weeklyPick(data ?? [], 8);
  // few discounting vendors: fill the grid with their other discounted items
  const rest = (data ?? []).filter((p) => !products.includes(p)).slice(0, 8 - products.length);
  const shown = [...products, ...rest];
  if (!shown.length) return null;
  return (
    <section className={SECTION}>
      <h2 className={`${HEADING} mb-4 sm:mb-5`}>{c.discounted}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {shown.map((p, i) => (
          <HomeCard key={p.id} product={p} pricing={pricing} className={i > 3 ? "max-sm:hidden" : ""} />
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

export function PromoBoxes() {
  const c = useCopy();
  const tag = "flex items-start gap-2 font-mono text-[11px] uppercase leading-4 tracking-[0.14em]";
  const pill = "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[14.5px] font-extrabold";
  return (
    <section className={`${SECTION} grid gap-3.5 lg:grid-cols-[2fr_1fr_1fr] lg:gap-4`}>
      <div className="relative flex min-h-[440px] flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#4A2266_0%,#7A2C6E_100%)] p-6 text-white lg:min-h-[380px] lg:p-9">
        <div className="max-w-[300px]">
          <p className="font-mono text-[11px] tracking-[0.16em] text-[#FFD9C7]">{c.clayTag}</p>
          <h2 className="mt-3.5 text-[30px] font-extrabold leading-[1.18] tracking-[-0.02em] lg:text-[34px]">{c.clayTitle}</h2>
          <p className="mt-3.5 max-w-[280px] text-[14px] leading-[21px] text-[#F1E6F6]">{c.clayText}</p>
        </div>
        <div className="w-[150px] self-center rounded-[10px] bg-white px-1.5 pt-1.5 shadow-[0_10px_22px_rgba(20,5,40,0.35)] [transform:rotate(5deg)] lg:absolute lg:bottom-9 lg:end-10 lg:w-[170px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/home/mitti.jpg" alt="" className="h-[130px] w-full rounded object-cover lg:h-[170px]" />
          <p className="flex h-12 items-center justify-center text-[14px] font-bold text-primary">{c.clayCard}</p>
        </div>
        <Link href="/store/hamari-mitti-pakistan-28fdff8b" className={`${pill} bg-white text-primary lg:self-start`}>
          {c.clayCta} <Arrow />
        </Link>
      </div>
      <div className="relative flex min-h-[300px] flex-col justify-between overflow-hidden rounded-2xl border border-border bg-white bg-cover bg-center p-6 lg:min-h-[380px]" style={{ backgroundImage: "linear-gradient(180deg,#fff 0%,rgba(255,255,255,.96) 38%,rgba(255,255,255,.5) 72%,rgba(255,255,255,.12) 100%), url(/home/shoes-bags.jpg)" }}>
        <div>
          <p className={`${tag} text-[#B4472A]`}>
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#B4472A]" />
            <span>
              {c.bagsTag}
              <br />
              <b>{c.bagsName}</b>
            </span>
          </p>
          <h3 className="mt-3.5 text-[22px] font-extrabold leading-[1.2] text-[#2A1838]">{c.bagsTitle}</h3>
          <p className="mt-2.5 text-[14px] leading-[21px] text-[#5E5368]">{c.bagsText}</p>
        </div>
        <Link href="/search?q=bag" className={`${pill} self-start bg-primary text-white`}>
          {c.bagsCta} <Arrow />
        </Link>
      </div>
      <div className="relative flex min-h-[300px] flex-col justify-between overflow-hidden rounded-2xl bg-[linear-gradient(150deg,#0A3A8C_0%,#1F6FD6_100%)] p-6 text-white lg:min-h-[380px]">
        <span className="absolute -right-[70px] -top-[70px] h-[220px] w-[220px] rounded-full bg-white/10" />
        <span className="absolute -left-[60px] bottom-[90px] h-40 w-40 rounded-full bg-white/[0.07]" />
        <div className="relative">
          <p className={`${tag} text-[#CFE2FF]`}>
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#CFE2FF]" />
            <span>
              {c.courierTag}
              <br />
              <b>{c.courierName}</b>
            </span>
          </p>
          <h3 className="mt-3.5 text-[22px] font-extrabold leading-[1.2]">{c.courierTitle}</h3>
          <p className="mt-2.5 text-[14px] leading-[21px] text-[#E3EEFF]">{c.courierText}</p>
        </div>
        <Link href="/shipping-policy" className={`${pill} relative self-start bg-white text-[#0A3A8C]`}>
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {featuredFirst(vendors).slice(0, 9).map((v) => (
          <Link key={v.id} href={`/store/${v.slug}`} className="min-w-0 overflow-hidden rounded-xl border border-border bg-white transition-shadow hover:shadow-[0_14px_28px_-12px_rgba(74,34,102,0.45)]">
            <span className="block h-[90px] bg-surface-alt bg-cover bg-center sm:h-[110px]" style={{ backgroundImage: `url(${cdnImage(v.cover_url, 800) ?? DEFAULT_VENDOR_BANNER})` }} />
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
        ))}
      </div>
      <div className="mt-6 flex justify-center sm:mt-9">
        <Link href="/vendors" className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-accent text-[16px] font-extrabold text-white shadow-[0_8px_20px_rgba(196,85,47,0.32)] sm:w-[480px] sm:text-[17px]">
          {c.allVendors} <Arrow />
        </Link>
      </div>
    </section>
  );
}
