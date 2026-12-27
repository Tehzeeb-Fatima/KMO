"use client";

import { cachedPromotions } from "@/lib/cached-public";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listActiveBanners, listActivePromotions, toPricingPromotions, type BannerRow } from "@kmo/shared/api";
import { cdnImage } from "@kmo/shared/lib";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n/language-context";
import { BrowseCategories, DiscountedItems, DontMissThis, FeaturedVendors, HomeCategory, HomePromotion, PromoBoxes, Testimonials } from "@/components/home/home-sections";

export function HomeContent() {
  const { t } = useLanguage();
  const { data: banners } = useQuery({ queryKey: ["active-banners"], queryFn: () => listActiveBanners(supabase) });
  const { data: promotions } = useQuery({
    queryKey: ["active-promotions-pricing"],
    queryFn: () => cachedPromotions(100),
  });
  const pricing = toPricingPromotions(promotions ?? []);

  return (
    <main className="flex flex-1 flex-col bg-white">
      <h1 className="sr-only">{t.home.heroLiveTitle}</h1>
      <VerifyEmailBanner />
      <HomeBanner banners={banners?.filter((b) => (b.placement ?? "hero") === "hero")} />
      <BrowseCategories />
      <HomePromotion promotions={promotions ?? []} pricing={pricing} />
      <DontMissThis banner={banners?.find((b) => b.placement === "deal")} pricing={pricing} />
      <DiscountedItems pricing={pricing} />
      <HomeCategory slot={10} pricing={pricing} />
      <PromoBoxes />
      <HomeCategory slot={20} pricing={pricing} />
      <FeaturedVendors />
      <HomeCategory slot={30} pricing={pricing} />
      <Testimonials />
    </main>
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
                  <>
                    {/* a phone picture that is not 4:5 is shown whole, over a blurred copy that fills the rest */}
                    {phoneMedia ? (
                      <div
                        className="absolute -inset-6 bg-cover bg-center blur-xl"
                        style={{ backgroundImage: `url(${cdnImage(media, 1600)})` }}
                      />
                    ) : null}
                    <div
                      className={`absolute inset-0 bg-center ${phoneMedia ? "bg-contain bg-no-repeat" : "bg-cover"}`}
                      style={{ backgroundImage: `url(${cdnImage(media, 1600)})` }}
                    />
                  </>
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
