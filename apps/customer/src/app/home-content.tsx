"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  listActivePromotions,
  listShopCategories,
  listPublishedProducts,
  listTopCategories,
  getPlatformSettings,
  listActiveBanners,
  listActiveTestimonials,
  type BannerRow,
  listShopVendors,
  listRecentReviews,
  getSiteRatingSummary,
  submitContactMessage,
  promotionProductFilter,
  toPricingPromotions,
  type TopCategory,
} from "@kmo/shared/api";
import { CATEGORY_ICONS, cardPricing, cardStats, cdnImage, listingCards, mainCategories, type CategoryIconKey, mainImageUrl, uniqueByName } from "@kmo/shared/lib";
import { Countdown, ProductCard } from "@kmo/shared/ui";
import { supabase } from "@/lib/supabase";
import { HorizontalSlider } from "@/components/horizontal-slider";
import { AddToCartButton, WishlistHeart } from "@/components/product-card-actions";
import { useLanguage } from "@/lib/i18n/language-context";
import { DEFAULT_VENDOR_BANNER } from "@/lib/vendor-banner";

const VENDOR_URL = process.env.NEXT_PUBLIC_VENDOR_URL ?? "https://vendor.karachimartonline.com";

export function HomeContent() {
  const { t } = useLanguage();
  const { data: categories } = useQuery({
    queryKey: ["shop-categories"],
    queryFn: () => listShopCategories(supabase),
  });
  const { data: products } = useQuery({
    queryKey: ["featured-products"],
    // fetch extra: the same item from two vendors shows once, then trim to 8
    queryFn: async () => uniqueByName(await listPublishedProducts(supabase, { sort: "newest", limit: 32 })).slice(0, 8),
  });
  const { data: vendors } = useQuery({
    queryKey: ["featured-vendors"],
    queryFn: () => listShopVendors(supabase),
  });
  const { data: ratingSummary } = useQuery({
    queryKey: ["site-rating-summary"],
    queryFn: () => getSiteRatingSummary(supabase),
  });
  const { data: recentReviews } = useQuery({
    queryKey: ["recent-reviews"],
    queryFn: () => listRecentReviews(supabase, 3),
  });
  const { data: promotions } = useQuery({
    queryKey: ["active-promotions"],
    queryFn: () => listActivePromotions(supabase, 6),
  });
  const { data: banners } = useQuery({
    queryKey: ["active-banners"],
    queryFn: () => listActiveBanners(supabase),
  });
  const { data: allActivePromotions } = useQuery({
    queryKey: ["active-promotions-pricing"],
    queryFn: () => listActivePromotions(supabase, 100),
  });
  const pricingPromotions = toPricingPromotions(allActivePromotions ?? []);

  const { data: platformSettings } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: () => getPlatformSettings(supabase),
  });

  const heroPhotos = [
    { src: "/hero/fashion.jpg", label: t.home.heroTagFashion },
    { src: "/hero/jewellery.jpg", label: t.home.heroTagJewellery },
    { src: "/hero/home.jpg", label: t.home.heroTagHome },
  ];

  const sectionCategories: TopCategory[] = (categories ?? [])
    .filter((c) => c.show_on_homepage)
    .sort((a, b) => a.homepage_order - b.homepage_order)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      image_url: c.image_url,
      sold_count: 0,
      product_count: 0,
    }));

  return (
    <main className="flex flex-1 flex-col bg-white">
      <VerifyEmailBanner />
      <HomeBanner banners={banners?.filter((b) => (b.placement ?? "hero") !== "middle")} />

      {platformSettings?.show_hero_boxes !== false ? (
      <section className="grid gap-4 px-4 pt-7 sm:px-10 lg:grid-cols-[2.2fr_1fr_1fr]">
        <div
          className="relative flex flex-col justify-center gap-4 overflow-hidden rounded-xl p-7 text-white transition-all duration-300 [transform-style:preserve-3d] hover:[transform:perspective(900px)_rotateX(4deg)_rotateY(-4deg)_translateY(-6px)] hover:shadow-[0_24px_40px_-18px_rgba(74,34,102,0.6)] sm:p-[34px_30px]"
          style={{ background: "linear-gradient(135deg,#4a2266 0%,#7a2f6c 100%)" }}
        >
          <p className="font-mono text-[12px] tracking-[0.18em] text-[#F3D2C2]">
            {t.home.heroLiveBadge}
          </p>
          {/* full width so the title sits on two lines */}
          <h1 className="max-w-[640px] text-[32px] font-extrabold leading-[1.15] tracking-[-0.038em] text-white [text-wrap:balance] sm:text-[40px] lg:text-[36px] xl:text-[40px]">
            {t.home.heroLiveTitle}
          </h1>
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <p className="max-w-[420px] text-[16.5px] leading-[1.6] text-white/85">
                {t.home.heroLiveDesc}
              </p>
              <div className="mt-1 flex items-end justify-between gap-3">
                <Link
                  href="/search"
                  className="w-fit shrink-0 rounded-full bg-white px-7 py-3.5 text-[15.5px] font-bold text-primary"
                >
                  {t.home.heroLiveCta}
                </Link>
                {/* phones: a small fan of photos next to the button keeps the box short */}
                <HeroPhotoFan
                  className="h-[78px] w-[128px] sm:hidden"
                  photos={heroPhotos}
                  showLabels={false}
                />
              </div>
            </div>
            <HeroPhotoFan className="hidden h-[160px] w-full max-w-[380px] justify-self-center sm:block" photos={heroPhotos} showLabels />
          </div>
        </div>

        <div
          className="flex min-h-[260px] flex-col justify-between gap-4 rounded-xl border border-[#e4d9ee] bg-white bg-cover bg-center p-[26px] transition-all duration-300 [transform-style:preserve-3d] hover:[transform:perspective(900px)_rotateX(4deg)_rotateY(-4deg)_translateY(-6px)] hover:shadow-[0_24px_40px_-18px_rgba(74,34,102,0.5)] sm:min-h-[300px]"
          style={{
            backgroundImage:
              "linear-gradient(165deg, rgba(255,255,255,0.97) 0%, rgba(255,255,255,0.93) 45%, rgba(246,240,251,0.4) 75%, rgba(74,34,102,0.12) 100%), url(/hero/welcome.jpg)",
          }}
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2">
              <span className="mt-[5px] h-2 w-2 shrink-0 rounded-full bg-accent" />
              <BrandBadge text={t.home.heroWelcomeBadge} className="font-mono text-[11.5px] leading-[1.6] tracking-[0.16em] text-accent" />
            </div>
            <h2 className="text-2xl font-extrabold leading-[1.15] tracking-[-0.03em] text-ink-dark">
              {t.home.heroWelcomeTitle}
            </h2>
            <p className="text-[15px] leading-[1.55] text-muted">
              {t.home.heroWelcomeDesc}
            </p>
          </div>
          <Link
            href="/search"
            className="w-fit rounded-full bg-primary px-5 py-2.5 text-[15px] font-bold text-white"
          >
            {t.home.heroWelcomeCta}
          </Link>
        </div>
        {/* panel C — sell on KMO */}
        <div
          className="flex min-h-[260px] flex-col justify-between gap-4 rounded-xl border-[1.5px] border-primary bg-white bg-cover bg-center p-[26px] transition-all duration-300 [transform-style:preserve-3d] hover:[transform:perspective(900px)_rotateX(4deg)_rotateY(-4deg)_translateY(-6px)] hover:shadow-[0_24px_40px_-18px_rgba(74,34,102,0.6)] sm:min-h-[300px]"
          style={{
            backgroundImage:
              "linear-gradient(165deg, rgba(255,255,255,0.97) 0%, rgba(255,255,255,0.93) 45%, rgba(253,241,235,0.4) 75%, rgba(196,85,47,0.14) 100%), url(/hero/sell.jpg)",
          }}
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2">
              <span className="mt-[5px] h-2 w-2 shrink-0 rounded-full bg-primary" />
              <BrandBadge text={t.home.heroSellBadge} className="font-mono text-[11.5px] leading-[1.6] tracking-[0.16em] text-primary" />
            </div>
            <h2 className="text-2xl font-extrabold leading-[1.15] tracking-[-0.03em] text-ink-dark">
              {t.home.heroSellTitle}
            </h2>
            <p className="text-[15px] leading-[1.55] text-muted">
              {t.home.heroSellDesc}
            </p>
          </div>
          <a
            href={`${VENDOR_URL}/signup`}
            className="w-fit rounded-full bg-accent px-5 py-2.5 text-[15px] font-bold text-white"
          >
            {t.home.heroSellCta}
          </a>
        </div>
</section>
      ) : (
        /* the boxes hold the page heading; search engines still need one */
        <h1 className="sr-only">{t.home.heroLiveTitle}</h1>
      )}

      {/* browse categories */}
      {categories && categories.length > 0 ? (
        <section className="px-4 pt-8 sm:px-10">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
              {t.home.browseCategories}
            </h2>
            <Link href="/search" className="text-[15px] font-bold text-accent">
              {t.home.allCategories}
            </Link>
          </div>
          <HorizontalSlider spread itemClassName="w-[76px] sm:w-[88px] lg:w-auto lg:min-w-[88px] lg:max-w-[176px] lg:flex-1">
            {mainCategories(categories).map((c) => (
              <Link key={c.id} href={`/category/${c.slug}`} className="group flex flex-col items-center gap-2 text-center">
                <div
                  className={`flex aspect-square w-full items-center justify-center rounded-[16px] border border-border-primary bg-white bg-cover bg-center lg:rounded-[22px] shadow-[0_10px_22px_-12px_rgba(74,34,102,0.45)] transition-all duration-500 [transform-style:preserve-3d] group-hover:[transform:perspective(700px)_rotateX(10deg)_rotateY(-8deg)_translateY(-8px)] group-hover:shadow-[0_26px_34px_-16px_rgba(74,34,102,0.55)]`}
                  // 3D illustrations: centred with room around them, on the brand purple.
                  style={
                    c.image_url
                      ? {
                          backgroundImage: `url(${cdnImage(c.image_url, 300)}), radial-gradient(circle at 50% 40%, #8a4bbf 0%, #6b2fa0 45%, #4a2266 100%)`,
                          backgroundSize: "62%, cover",
                          backgroundRepeat: "no-repeat",
                          backgroundPosition: "center",
                        }
                      : undefined
                  }
                >
                  {!c.image_url ? (
                    <span className="flex aspect-square w-[58%] items-center justify-center rounded-full bg-gradient-to-br from-[#6b2fa0] to-[#4a2266] text-white shadow-[0_6px_14px_-6px_rgba(74,34,102,0.6)] transition-transform duration-500 group-hover:rotate-[-8deg] group-hover:scale-110">
                      <svg
                        viewBox="0 0 24 24"
                        className="h-[46%] w-[46%]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.8}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        dangerouslySetInnerHTML={{
                          __html: CATEGORY_ICONS[(c.icon as CategoryIconKey) in CATEGORY_ICONS ? (c.icon as CategoryIconKey) : "tag"].paths,
                        }}
                      />
                    </span>
                  ) : null}
                </div>
                <span className="line-clamp-2 text-[12px] font-bold leading-[1.3] text-ink-dark sm:text-[13px] lg:text-[14px]">{c.name}</span>
              </Link>
            ))}
          </HorizontalSlider>
        </section>
      ) : null}

      {/* limited-time promotions, admin-managed */}
      <PromotionsSection promotions={promotions} pricingPromotions={pricingPromotions} />

      {/* the three busiest categories, ranked by units sold */}
      <MiddleBanners banners={banners?.filter((b) => b.placement === "middle")} />

      {sectionCategories.map((category) => (
        <TopCategorySection key={category.id} category={category} pricingPromotions={pricingPromotions} />
      ))}

      {/* featured vendors — 3 col */}
      <section id="featured-vendors" className="px-4 pt-8 sm:px-10">
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
              {t.home.featuredVendors}
            </h2>
            <p className="text-[15.5px] text-muted">{t.home.featuredVendorsSub}</p>
          </div>
          <Link href="/vendors" className="shrink-0 text-[15px] font-bold text-accent">
            {t.home.seeAllVendors}
          </Link>
        </div>
        {!vendors || vendors.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-10 text-center text-[15.5px] text-muted">
            {t.home.noVendorsYet}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {vendors.slice(0, 9).map((v) => (
              <Link
                key={v.id}
                href={`/store/${v.slug}`}
                className="overflow-hidden rounded-lg border border-border bg-surface transition-shadow duration-300 hover:shadow-[0_14px_28px_-12px_rgba(74,34,102,0.45)]"
              >
                <div
                  className="h-[76px] bg-surface-alt bg-cover bg-center"
                  style={{ backgroundImage: `url(${cdnImage(v.cover_url, 800) ?? DEFAULT_VENDOR_BANNER})` }}
                />
                <div className="-mt-[34px] flex flex-col gap-2.5 p-4">
                  <span
                    className="flex h-[50px] w-[50px] items-center justify-center rounded-[10px] bg-primary text-[15.5px] font-bold text-white ring-[3px] ring-white bg-cover bg-center"
                    style={
                      v.logo_url
                        ? { backgroundImage: `url(${cdnImage(v.logo_url, 160)})` }
                        : undefined
                    }
                  >
                    {!v.logo_url && v.store_name.charAt(0)}
                  </span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[17px] font-bold tracking-[-0.015em] text-ink-dark">
                      {v.store_name}
                    </span>
                    <span className="rounded bg-danger-tint px-[5px] py-[3px] font-mono text-[10.5px] tracking-[0.05em] text-danger">
                      {t.home.verified}
                    </span>
                  </div>
                  {v.description ? (
                    <p className="line-clamp-2 text-[15px] leading-[1.55] text-muted [unicode-bidi:plaintext]">
                      {v.description}
                    </p>
                  ) : null}
                  <div className="flex items-center justify-between gap-2 border-t border-[#F1EAE6] pt-[11px] text-[14px]">
                    <span className="text-muted">{v.area || t.header.city}</span>
                    <span className="shrink-0 whitespace-nowrap font-bold text-primary">{t.home.visit}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* featured products — 4 col */}
      <FeaturedProducts products={products} pricingPromotions={pricingPromotions} />

      {/* ratings & reviews summary */}
      {ratingSummary && ratingSummary.count > 0 ? (
        <section className="px-4 pt-8 sm:px-10">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
              {t.home.ratingsReviews}
            </h2>
            <Link href="/search" className="text-[15px] font-bold text-accent">
              {t.home.seeAllReviews}
            </Link>
          </div>
          <div className="grid gap-[26px] lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="rounded-[10px] border border-border bg-surface p-6">
              <p className="text-[42px] font-extrabold tracking-[-0.04em] text-primary">
                {ratingSummary.average.toFixed(1)}
              </p>
              <p className="tracking-[0.1em] text-accent">{"★".repeat(Math.round(ratingSummary.average))}</p>
              <p className="mt-1 text-[14px] text-muted">
                {ratingSummary.count.toLocaleString()} {t.home.ratingsAcrossVendors}
              </p>
              <div className="mt-4 flex flex-col gap-1.5">
                {ratingSummary.bars.map((b) => (
                  <div key={b.stars} className="flex items-center gap-2 text-[13.5px]">
                    <span className="w-8 shrink-0 text-muted">{b.stars}★</span>
                    <div className="h-1.5 flex-1 rounded-full bg-surface-alt">
                      <div
                        className="h-1.5 rounded-full bg-accent"
                        style={{ width: `${b.pct}%` }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right text-muted">{b.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-3">
              {(recentReviews ?? []).map((r) => (
                <div key={r.id} className="rounded-[10px] border border-border bg-surface p-[18px_20px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[13.5px] font-bold text-white">
                        {(r.reviewer_name ?? r.profiles?.full_name ?? "C").charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-[15px] font-bold text-ink-dark">
                          {r.reviewer_name ?? r.profiles?.full_name ?? "Customer"}
                        </p>
                        <p className="text-[12.5px] text-muted-table">{r.products?.name}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-accent">{"★".repeat(r.rating)}</span>
                  </div>
                  {r.body ? (
                    <p className="mt-2.5 text-[14px] leading-[1.6] text-ink-dark">{r.body}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* testimonials */}
      <Testimonials enabled={platformSettings?.show_testimonials === true} />

      {(() => {
        const bottom = categories?.find((c) => c.id === platformSettings?.bottom_category_id);
        if (!bottom) return null;
        return (
          <TopCategorySection
            category={{
              id: bottom.id,
              name: bottom.name,
              slug: bottom.slug,
              image_url: bottom.image_url,
              sold_count: 0,
              product_count: 0,
            }}
            pricingPromotions={pricingPromotions}
          />
        );
      })()}

      {/* contact form */}
      <ContactSection />
    </main>
  );
}

/** Plays by itself with nothing to click: on a loop, or once if `onEnded` moves the slider on. React leaves `muted` out of
 *  server-rendered HTML, which makes browsers block autoplay, so it is set here
 *  and playback resumes whenever the browser pauses it. */
/** Sale / attraction banners in the middle of the homepage, full width, shown at the file's own shape. */
function MiddleBanners({ banners }: { banners: BannerRow[] | undefined }) {
  const { locale } = useLanguage();
  const phone = usePhone();
  if (!banners || banners.length === 0) return null;
  const urdu = locale === "ur";
  return (
    <div className="flex flex-col gap-4 pt-8">
      {banners.map((b) => {
        const media =
          (phone ? (urdu && b.image_url_mobile_ur) || b.image_url_mobile : null) ||
          (urdu && b.image_url_ur) ||
          b.image_url;
        const label = b.title ?? "Banner";
        const body = isVideo(media) ? (
          <video
            key={media}
            src={cdnImage(media)}
            autoPlay
            muted
            loop
            playsInline
            className="pointer-events-none block h-auto w-full"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cdnImage(media, 1600)} alt={label} loading="lazy" className="block h-auto w-full" />
        );
        if (!b.link_url) return <section key={b.id}>{body}</section>;
        // with a link area set, only that spot (the banner's button) is clickable, not the whole picture
        const area = ((phone ? (urdu && b.image_url_mobile_ur ? b.link_area_mobile_ur : b.link_area_mobile) : (urdu && b.link_area_ur) || b.link_area) ??
          null) as CSSProperties | null;
        const linkClass = area ? "absolute rounded-full" : "absolute inset-0 block";
        return (
          <section key={b.id} className="relative">
            {body}
            {b.link_url.startsWith("/") ? (
              <Link href={b.link_url} aria-label={label} className={linkClass} style={area ?? undefined} />
            ) : (
              <a href={b.link_url} aria-label={label} className={linkClass} style={area ?? undefined} />
            )}
          </section>
        );
      })}
    </div>
  );
}

function HeroVideo({ src, onEnded }: { src: string; onEnded?: (e: React.SyntheticEvent<HTMLVideoElement>) => void }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    const resume = () => {
      if (video.paused && !video.ended && !document.hidden) void video.play().catch(() => {});
    };
    resume();
    video.addEventListener("pause", resume);
    video.addEventListener("canplay", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      video.removeEventListener("pause", resume);
      video.removeEventListener("canplay", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      autoPlay
      loop={!onEnded}
      onEnded={onEnded}
      muted
      playsInline
      preload="auto"
      disablePictureInPicture
      className="pointer-events-none block h-full w-full"
    />
  );
}

const BANNER_BG = "#3a1d5a";
/** How long an image slide stays up in the top slider. */
const IMAGE_SLIDE_MS = 8000;
/** A video slide shorter than this plays again before the slider moves on. */
const MIN_VIDEO_SLIDE_MS = 10000;
const isVideo = (url: string) => /\.(mp4|webm)(\?|$)/i.test(url);

/** Phone-width screens (below Tailwind's sm), kept in sync on resize. */
function usePhone() {
  const query = "(max-width: 639px)";
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return phone;
}

type ExtraLink = { url: string; label?: string; area?: Record<string, string> | null; area_mobile?: Record<string, string> | null };
/** More clickable spots on a banner, beside its main link (for example two buttons). */
function extraLinks(b: BannerRow): ExtraLink[] {
  return Array.isArray(b.extra_links) ? (b.extra_links as unknown as ExtraLink[]).filter((l) => l && typeof l.url === "string") : [];
}

function HomeBanner({ banners }: { banners: BannerRow[] | undefined }) {
  const { locale } = useLanguage();
  const slides = banners ?? [];
  const count = slides.length;
  const [index, setIndex] = useState(0);
  // The slide that was showing before this one, kept mounted while it fades out.
  const [prev, setPrev] = useState(0);
  const urdu = locale === "ur";
  const phone = usePhone();
  const active = count ? index % count : 0;

  // The file shown for a slide on this screen, plus the link spot that matches it.
  const pick = (b: BannerRow) => {
    const phoneMedia = phone ? (urdu && b.image_url_mobile_ur) || b.image_url_mobile : null;
    const media = phoneMedia || (urdu && b.image_url_ur) || b.image_url;
    const linkArea = (
      phoneMedia
        ? (urdu && b.image_url_mobile_ur ? b.link_area_mobile_ur : b.link_area_mobile)
        : (urdu && b.link_area_ur) || b.link_area
    ) as CSSProperties | null;
    return { phoneMedia, media, linkArea, video: isVideo(media) };
  };
  const currentPick = count ? pick(slides[active]) : undefined;
  const video = currentPick?.video ?? false;

  useEffect(() => {
    const id = setTimeout(() => setPrev(active), 900);
    return () => clearTimeout(id);
  }, [active]);

  // When this slide came on screen: a short video plays again until the slide
  // has had its time, so shoppers can actually read it.
  const slideStart = useRef(Date.now());
  useEffect(() => {
    slideStart.current = Date.now();
  }, [active]);

  useEffect(() => {
    // A video moves the slider on when it finishes.
    if (count < 2 || video) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % count), IMAGE_SLIDE_MS);
    return () => clearInterval(id);
  }, [count, video]);

  const nextAfterVideo = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (Date.now() - slideStart.current < MIN_VIDEO_SLIDE_MS) {
      const v = e.currentTarget;
      v.currentTime = 0;
      void v.play().catch(() => {});
      return;
    }
    setIndex((n) => (n + 1) % count);
  };

  // Holds the banner's space while it loads, so the page doesn't jump.
  if (!banners) {
    return <div className="aspect-[4/5] w-full sm:aspect-[8/3]" style={{ backgroundColor: BANNER_BG }} />;
  }
  if (!currentPick) return null;

  return (
    <section style={{ backgroundColor: BANNER_BG }}>
      {/* sized to the artwork so a link stays on top of its button at any width */}
      <div
        className={`relative mx-auto w-full overflow-hidden transition-[aspect-ratio] duration-700 ease-in-out sm:aspect-[8/3] ${currentPick.phoneMedia ? "aspect-[4/5]" : "aspect-[20/9]"}`}
      >
        {slides.map((b, i) => {
          const { phoneMedia, media, linkArea, video: isVid } = pick(b);
          const isActive = i === active;
          const leaving = i === prev % count && !isActive;
          // Images stay mounted so the next one is ready; a video only plays while it is on screen or fading out.
          if (isVid && !isActive && !leaving) return null;
          const linkClass = linkArea ? "absolute rounded-full" : "absolute inset-0 block";
          const label = b.title ?? "Banner";
          return (
            <div
              key={b.id}
              aria-hidden={!isActive}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${isActive ? "z-10 opacity-100" : "pointer-events-none opacity-0"}`}
            >
              {/* without a phone version, a video on phones is zoomed to fill the height, cropping its right-hand decoration */}
              <div className={isVid && !phoneMedia ? "absolute inset-y-0 left-[-2.4%] w-[120%] sm:left-0 sm:w-full" : "absolute inset-0"}>
                {isVid ? (
                  <HeroVideo
                    key={media}
                    src={cdnImage(media)}
                    onEnded={count > 1 && isActive ? nextAfterVideo : undefined}
                  />
                ) : (
                  <div
                    className="absolute inset-0 bg-cover bg-center"
                    style={{ backgroundImage: `url(${cdnImage(media, 1600)})` }}
                  />
                )}
                {b.link_url && isActive ? (
                  b.link_url.startsWith("/") ? (
                    <Link href={b.link_url} aria-label={label} className={linkClass} style={linkArea ?? undefined} />
                  ) : (
                    <a href={b.link_url} aria-label={label} className={linkClass} style={linkArea ?? undefined} />
                  )
                ) : null}
                {isActive
                  ? extraLinks(b).map((l, k) => {
                      const area = (phoneMedia ? l.area_mobile : l.area) ?? null;
                      const cls = "absolute rounded-full";
                      const style = (area ?? undefined) as CSSProperties | undefined;
                      return l.url.startsWith("/") ? (
                        <Link key={k} href={l.url} aria-label={l.label ?? label} className={cls} style={style} />
                      ) : (
                        <a key={k} href={l.url} aria-label={l.label ?? label} className={cls} style={style} />
                      );
                    })
                  : null}
              </div>
            </div>
          );
        })}

        {count > 1 ? (
          <>
            <button
              type="button"
              aria-label="Previous banner"
              onClick={() => setIndex((i) => (i - 1 + count) % count)}
              className="absolute left-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-lg font-bold text-primary"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next banner"
              onClick={() => setIndex((i) => (i + 1) % count)}
              className="absolute right-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-lg font-bold text-primary"
            >
              ›
            </button>
            <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-2">
              {slides.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Banner ${i + 1}`}
                  onClick={() => setIndex(i)}
                  className={`h-2 rounded-full transition-all ${i === active ? "w-6 bg-white" : "w-2 bg-white/50"}`}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

function PromotionsSection({
  promotions,
  pricingPromotions,
}: {
  promotions: Awaited<ReturnType<typeof listActivePromotions>> | undefined;
  pricingPromotions: ReturnType<typeof toPricingPromotions>;
}) {
  const { t } = useLanguage();
  // A deal whose timer runs out while the page is open drops out immediately.
  const [expired, setExpired] = useState<Record<string, true>>({});
  const live = (promotions ?? []).filter((p) => !expired[p.id]);

  if (live.length === 0) return null;

  return (
    <section className="px-4 pt-8 sm:px-10">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
            {t.home.limitedTimeDeals}
          </h2>
          <p className="text-[15.5px] text-muted">{t.home.grabDeals}</p>
        </div>
        <Link href="/search" className="shrink-0 text-[15px] font-bold text-accent">
          {t.home.shopAll}
        </Link>
      </div>

      <div className="flex flex-col gap-5">
        {live.map((promo) => (
          <PromotionBlock
            key={promo.id}
            promo={promo}
            pricingPromotions={pricingPromotions}
            onExpire={() => setExpired((prev) => ({ ...prev, [promo.id]: true }))}
          />
        ))}
      </div>
    </section>
  );
}

function PromotionBlock({
  promo,
  pricingPromotions,
  onExpire,
}: {
  promo: Awaited<ReturnType<typeof listActivePromotions>>[number];
  pricingPromotions: ReturnType<typeof toPricingPromotions>;
  onExpire: () => void;
}) {
  const { t } = useLanguage();
  const sliderRef = useRef<HTMLDivElement>(null);
  const { data: products } = useQuery({
    queryKey: ["promotion-block-products", promo.id],
    queryFn: async () => uniqueByName(await listPublishedProducts(supabase, { ...promotionProductFilter(promo), limit: 36 })).slice(0, 24),
  });
  const useSlider = (products?.length ?? 0) > 6;

  function scrollBy(direction: 1 | -1) {
    sliderRef.current?.scrollBy({
      left: direction * (sliderRef.current.clientWidth * 0.8),
      behavior: "smooth",
    });
  }

  return (
    <div
      className="overflow-hidden rounded-xl border border-border-primary bg-surface-lavender"
      style={
        promo.image_url
          ? {
              backgroundImage: `linear-gradient(to right, rgba(74,34,102,0.95) 0%, rgba(74,34,102,0.8) 60%, rgba(74,34,102,0.55) 100%), url(${cdnImage(promo.image_url, 1200)})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4 bg-primary px-5 py-4 sm:px-6">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-accent px-2.5 py-1 text-[12.5px] font-extrabold text-white">
              {promo.badge_text ||
                (promo.discount_type === "percentage"
                  ? `${Number(promo.discount_value)}${t.home.percentOff}`
                  : `Rs. ${Number(promo.discount_value).toLocaleString()}`)}
            </span>
          </div>
          <h3 className="text-[19px] font-extrabold leading-[1.2] tracking-[-0.02em] text-white sm:text-[21px]">
            {promo.title}
          </h3>
          {promo.subtitle ? (
            <p className="line-clamp-1 text-[15px] text-white/80">{promo.subtitle}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/60">
              {t.home.endsIn}
            </span>
            <Countdown endsAt={promo.ends_at} onExpire={onExpire} />
          </div>
          <Link
            href={`/search?promo=${promo.id}`}
            className="shrink-0 rounded-[7px] bg-white px-4 py-2 text-[14px] font-bold text-primary"
          >
            {t.home.shopNow}
          </Link>
        </div>
      </div>

      {products && products.length > 0 ? (
        useSlider ? (
          <div className="relative px-3 py-4 sm:px-5">
            <div
              ref={sliderRef}
              className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth sm:gap-4"
            >
              {products.flatMap((p) =>
                listingCards(p).map((c) => (
                  <div key={`${p.id}-${c.colour ?? ""}`} className="w-[46%] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-5rem)/6)]">
                    <PromoProductCard product={p} pricingPromotions={pricingPromotions} card={c} />
                  </div>
                )),
              )}
            </div>
            <button
              type="button"
              aria-label="Previous"
              onClick={() => scrollBy(-1)}
              className="absolute left-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-lg font-bold text-primary shadow-sm"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next"
              onClick={() => scrollBy(1)}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-lg font-bold text-primary shadow-sm"
            >
              ›
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 px-3 py-4 sm:grid-cols-3 sm:px-5 lg:grid-cols-6">
            {products.flatMap((p) =>
              listingCards(p).map((c) => (
                <PromoProductCard key={`${p.id}-${c.colour ?? ""}`} product={p} pricingPromotions={pricingPromotions} card={c} />
              )),
            )}
          </div>
        )
      ) : null}
    </div>
  );
}

function PromoProductCard({
  product: p,
  pricingPromotions,
  card,
}: {
  product: Awaited<ReturnType<typeof listPublishedProducts>>[number];
  pricingPromotions: ReturnType<typeof toPricingPromotions>;
  card?: { href: string; imageUrl: string | undefined; name: string };
}) {
  const cp = cardPricing(
    { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: p.price, compareAtPrice: p.compare_at_price },
    pricingPromotions,
  );
  return (
    <ProductCard
      href={card?.href ?? `/product/${p.slug}`}
      LinkComponent={Link}
      imageUrl={card ? card.imageUrl : mainImageUrl(p.product_images)}
      vendorName={p.vendors?.store_name}
      name={card?.name ?? p.name}
      price={cp.price}
      compareAtPrice={cp.compareAtPrice}
      {...cardStats(p)}
      promoLabel={cp.badgeText}
      topRight={<WishlistHeart productId={p.id} />}
      footer={<AddToCartButton productId={p.id} {...defaultCartVariant(p)} name={p.name} price={cp.price} />}
    />
  );
}

/** The variant a card adds to the cart: the first one in stock, or the base product. */
function defaultCartVariant(p: {
  stock_quantity: number | null;
  product_variants: { id: string; stock_quantity: number | null }[];
}): { variantId: string | null; outOfStock: boolean } {
  // null stock = not tracked, always available
  const available = (q: number | null) => q === null || q > 0;
  if (p.product_variants.length > 0) {
    const inStock = p.product_variants.find((v) => available(v.stock_quantity));
    return { variantId: inStock?.id ?? null, outOfStock: !inStock };
  }
  return { variantId: null, outOfStock: !available(p.stock_quantity) };
}

function TopCategorySection({
  category,
  pricingPromotions,
}: {
  category: TopCategory;
  pricingPromotions: ReturnType<typeof toPricingPromotions>;
}) {
  const { t } = useLanguage();
  const { data: products } = useQuery({
    queryKey: ["top-category-products", category.id],
    queryFn: async () => uniqueByName(await listPublishedProducts(supabase, { categoryId: category.id, limit: 36 })).slice(0, 12),
  });

  if (!products || products.length === 0) return null;

  return (
    <section className="px-4 pt-8 sm:px-10">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
            {t.home.topIn} <bdi>{category.name}</bdi>
          </h2>
          <p className="text-[15.5px] text-muted">
            {category.sold_count > 0
              ? `${category.sold_count.toLocaleString()} ${t.home.soldByShoppers}`
              : t.home.popularWithShoppers}
          </p>
        </div>
        <Link
          href={`/category/${category.slug}`}
          className="shrink-0 text-[15px] font-bold text-accent"
        >
          {t.home.seeAll}
        </Link>
      </div>
      <HorizontalSlider>
        {products.flatMap((p) =>
          listingCards(p).map((c) => (
            <PromoProductCard key={`${p.id}-${c.colour ?? ""}`} product={p} pricingPromotions={pricingPromotions} card={c} />
          )),
        )}
      </HorizontalSlider>
    </section>
  );
}

function FeaturedProducts({
  products,
  pricingPromotions,
}: {
  products: Awaited<ReturnType<typeof listPublishedProducts>> | undefined;
  pricingPromotions: ReturnType<typeof toPricingPromotions>;
}) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<"popular" | "new" | "cod">("popular");

  const filterOptions = [
    { key: "popular", label: t.home.popular },
    { key: "new", label: t.home.newIn },
    { key: "cod", label: t.home.codOnly },
  ] as const;

  return (
    <section className="px-4 pt-8 sm:px-10">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
          {t.home.featuredProducts}
        </h2>
        <div className="flex gap-2">
          {filterOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setFilter(opt.key)}
              className="rounded-full px-[15px] py-2 text-[14px] font-semibold"
              style={
                filter === opt.key
                  ? { background: "var(--color-accent)", color: "#fff" }
                  : { background: "#fff", border: "1px solid var(--color-border)", color: "var(--color-primary)" }
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      {!products || products.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-[15.5px] text-muted">
          {t.home.noProductsYet}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {products.flatMap((p) => listingCards(p).map((c) => ({ p, c }))).map(({ p, c }) => {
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
                topRight={<WishlistHeart productId={p.id} />}
                footer={<AddToCartButton productId={p.id} {...defaultCartVariant(p)} name={p.name} price={cp.price} />}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

function Testimonials({ enabled }: { enabled: boolean }) {
  const { t } = useLanguage();
  const { data: testimonials } = useQuery({
    queryKey: ["active-testimonials"],
    queryFn: () => listActiveTestimonials(supabase),
    enabled,
  });

  // Hidden until an admin switches the section on and adds at least one.
  if (!enabled || !testimonials || testimonials.length === 0) return null;

  return (
    <section className="mt-8 bg-accent-tint px-4 pb-9 pt-9 sm:px-10">
      <div className="mb-6">
        <h2 className="text-xl font-bold tracking-[-0.025em] text-ink sm:text-[21px]">
          {t.home.whatKarachiSaying}
        </h2>
        <p className="text-[15.5px] text-muted">{t.home.realFeedback}</p>
      </div>
      <div className="grid gap-[18px] sm:grid-cols-3">
        {testimonials.map((t) => (
          <div
            key={t.id}
            className="flex flex-col gap-3.5 rounded-xl border border-[#F2DDD3] bg-surface p-6"
          >
            <span className="font-serif text-[28px] font-extrabold leading-none text-accent">
              &ldquo;
            </span>
            <p className="text-[15.5px] leading-[1.65] text-ink-dark">{t.quote}</p>
            <div className="flex items-center gap-2.5 border-t border-[#F2DDD3] pt-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-[15.5px] font-bold text-white">
                {t.name.charAt(0)}
              </span>
              <div>
                <p className="text-[15.5px] font-bold text-ink-dark">{t.name}</p>
                {t.area ? <p className="text-[13px] text-danger">{t.area}</p> : null}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ContactSection() {
  const { t } = useLanguage();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [message, setMessage] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      submitContactMessage(supabase, {
        fullName,
        phone,
        message: businessName ? `[Business: ${businessName}] ${message}` : message,
      }),
  });

  return (
    <section id="contact-us" className="px-4 py-11 sm:px-10">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <div className="flex flex-col gap-3.5 pt-2">
          <p className="font-mono text-[12px] tracking-[0.16em] text-accent">{t.contact.getInTouch}</p>
          <h2 className="text-[26px] font-extrabold leading-[1.2] tracking-[-0.03em] text-ink">
            {t.contact.haveQuestion}
          </h2>
          <p className="max-w-[340px] text-[15.5px] leading-[1.65] text-muted">
            {t.contact.description}
          </p>
          <div className="mt-2 flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-accent" />
              <a
                href="mailto:contact@karachimartonline.com"
                className="text-[15.5px] text-ink-dark hover:text-primary hover:underline"
              >
                contact@karachimartonline.com
              </a>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="h-[7px] w-[7px] shrink-0 rounded-full bg-accent" />
              <a
                href="tel:+923712104790"
                className="text-[15.5px] text-ink-dark hover:text-primary hover:underline"
              >
                <span dir="ltr">+92 371 2104790</span>
              </a>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
          className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-7"
        >
          {mutation.isSuccess ? (
            <p className="text-[14px] font-bold text-success">{t.contact.thanksMessage}</p>
          ) : (
            <>
              <Field label={t.contact.fullName}>
                <input
                  required
                  placeholder={t.contact.fullName}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                />
              </Field>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field label={t.contact.phoneNumber}>
                  <input
                    required
                    type="tel"
                    placeholder={t.contact.phoneNumber}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                  />
                </Field>
                <Field label={t.contact.businessName} optional optionalLabel={t.contact.optional}>
                  <input
                    placeholder={t.contact.yourShopName}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                  />
                </Field>
              </div>
              <Field label={t.contact.message}>
                <textarea
                  required
                  rows={4}
                  placeholder={t.contact.messagePlaceholder}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="resize-y rounded-lg border border-border px-[13px] py-[11px] font-sans text-[15.5px] outline-none focus:border-primary-light"
                />
              </Field>
              <button
                type="submit"
                disabled={mutation.isPending}
                className="w-fit rounded-[9px] bg-accent px-[30px] py-[13px] text-[15.5px] font-bold text-white disabled:opacity-60"
              >
                {mutation.isPending ? t.contact.sending : t.contact.sendMessage}
              </button>
            </>
          )}
        </form>
      </div>
    </section>
  );
}

function Field({
  label,
  optional,
  optionalLabel,
  children,
}: {
  label: string;
  optional?: boolean;
  optionalLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[7px]">
      <span className="text-[14px] font-bold text-ink-dark">
        {label}
        {optional ? (
          <span className="font-medium text-muted-table"> {optionalLabel}</span>
        ) : (
          <span className="text-danger" aria-hidden="true">
            {" "}*
          </span>
        )}
      </span>
      {children}
    </div>
  );
}

/** Shown on the homepage right after signup, until the customer verifies their email. */
function VerifyEmailBanner() {
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    try {
      setEmail(sessionStorage.getItem("kmo_verify_email"));
    } catch {
      setEmail(null);
    }
  }, []);

  if (!email) return null;

  return (
    <div className="flex items-start justify-between gap-4 bg-primary-tint px-4 py-3 text-[15.5px] text-ink-dark sm:px-10">
      <p>
        Account created. We sent a verification link to <span className="font-semibold">{email}</span>. Please open it to
        activate your account and sign in.
      </p>
      <button
        type="button"
        onClick={() => {
          try {
            sessionStorage.removeItem("kmo_verify_email");
          } catch {
            // ignore
          }
          setEmail(null);
        }}
        className="shrink-0 font-bold text-primary"
      >
        Dismiss
      </button>
    </div>
  );
}

/** Three tilted polaroid-style photos fanned left to right, for the hero box. */
function HeroPhotoFan({
  photos,
  showLabels,
  className,
}: {
  photos: { src: string; label: string }[];
  showLabels: boolean;
  className?: string;
}) {
  const placement = [
    "left-0 top-[8%] -rotate-[8deg]",
    "left-[28%] top-0 z-[2] rotate-[2deg]",
    "left-[56%] top-[6%] z-[3] rotate-[6deg]",
  ];
  return (
    <div className={`relative ${className ?? ""}`} aria-hidden="true">
      {photos.map((pic, i) => (
        // Sized from the box's height, not its width, so the cards always fit
        // inside the hero at any zoom level or screen width.
        <div
          key={pic.src}
          className={`absolute h-[88%] rounded-md bg-white shadow-[0_18px_30px_-14px_rgba(0,0,0,0.55)] transition-transform duration-300 hover:z-10 hover:scale-105 ${
            showLabels ? "p-1.5 pb-6" : "p-1 pb-2"
          } ${placement[i]}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cdnImage(pic.src, 400)} alt="" className="aspect-[4/5] h-full w-auto max-w-none rounded-[3px] object-cover" loading="eager" />
          {showLabels ? (
            <span className="absolute inset-x-0 bottom-1 truncate px-1 text-center text-[12.5px] font-bold text-primary">
              {pic.label}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

const BRAND_NAMES = ["Karachi Mart Online", "کراچی مارٹ آن لائن"];

/** Badge text with the store name on its own line: "WELCOME TO" / "Karachi Mart Online". */
function BrandBadge({ text, className }: { text: string; className?: string }) {
  const brand = BRAND_NAMES.find((b) => text.includes(b));
  if (!brand) return <span className={className}>{text}</span>;
  const [before, after] = text.split(brand);
  return (
    <span className={className}>
      {before.trim() ? <span className="block">{before.trim()}</span> : null}
      <span className="block font-bold">{brand}</span>
      {after.trim() ? <span className="block">{after.trim()}</span> : null}
    </span>
  );
}
