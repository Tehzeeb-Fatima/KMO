import { useQuery } from "@tanstack/react-query";
import { useIsFocused, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, View, useWindowDimensions, type DimensionValue, type ViewStyle } from "react-native";
import { listActiveBanners, listActiveTestimonials, listProductsBySlugs, listShopVendors, promotionProductFilter, type BannerRow } from "@kmo/shared/api";
import { homeSlotCategory, mixShops, type HomeSlot } from "@kmo/shared/lib/home-slots";
import { parseProductLink } from "@kmo/shared/lib/product-link";
import { uniqueByName } from "@kmo/shared/lib/product-dedupe";
import { cdnMedia, mainImageUrl } from "@kmo/shared/lib/product-image";
import { colourCards } from "@kmo/shared/lib/variant-options";
import { products, promotions, SITE, type Product } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useCategories, useOpenLink, usePricing, useSettings } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Btn, Photo, Section, T } from "./kit";
import { Fade } from "./fade";
import { ColourDots, Grid, priceOf } from "./product-card";
import { WavePhoto } from "./wave";

/* The parts of the home page that admin controls, from the same places as the website. */

const isVideo = (url: string) => /\.(mp4|webm)(\?|$)/i.test(url);
const full = (url: string) => (url.startsWith("/") ? SITE + url : url);
const useBanners = () => useQuery({ queryKey: ["home", "banners"], queryFn: () => listActiveBanners(supabase), staleTime: 5 * 60_000 });

/** The phone picture of a banner, in the shopper's language, with the link spots drawn for it. */
function pick(b: BannerRow, ur: boolean) {
  const phone = (ur && b.image_url_mobile_ur) || b.image_url_mobile;
  const media = full(phone || (ur && b.image_url_ur) || b.image_url);
  return { phone: !!phone, media };
}

/** "21.5%" stays, "96px" becomes 96: the website saves these as CSS. */
function spot(area: unknown): ViewStyle | null {
  if (!area || typeof area !== "object") return null;
  const out: Record<string, DimensionValue> = {};
  for (const [k, v] of Object.entries(area as Record<string, unknown>)) {
    if (!["left", "right", "top", "bottom", "width", "height", "minWidth", "minHeight"].includes(k)) continue;
    const s = String(v);
    const n = parseFloat(s);
    if (Number.isFinite(n)) out[k] = s.endsWith("%") ? `${n}%` : n;
  }
  return { position: "absolute", ...out };
}

function SlideVideo({ url, on }: { url: string; on: boolean }) {
  const player = useVideoPlayer(cdnMedia(url), (p) => {
    p.loop = true;
    p.muted = true;
  });
  useEffect(() => {
    if (on) player.play();
    else player.pause();
  }, [on, player]);
  return <VideoView player={player} nativeControls={false} contentFit="cover" style={{ width: "100%", height: "100%" }} />;
}

type Extra = { url: string; label?: string; area?: unknown; area_mobile?: unknown };

/** The top slider: Admin > Banners. */
export function HomeBanners() {
  const { t, locale } = useLang();
  const open = useOpenLink();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const { data, isLoading } = useBanners();
  const list = useRef<FlatList<BannerRow>>(null);
  const [at, setAt] = useState(0);
  const touched = useRef(0);
  const slides = (data ?? []).filter((b) => (b.placement ?? "hero") === "hero");
  const count = slides.length;
  const w = Math.min(width, 600) - 32;
  const step = w + 10;
  const tall = slides.some((b) => pick(b, locale === "ur").phone);
  const h = tall ? w * 1.25 : (w * 3) / 8;

  // moves on by itself, and waits after the shopper has touched it
  useEffect(() => {
    if (count < 2 || !focused) return;
    const id = setInterval(() => {
      if (Date.now() - touched.current < 8000) return;
      const next = (at + 1) % count;
      list.current?.scrollToOffset({ offset: next * step, animated: true });
      setAt(next);
    }, 8000);
    return () => clearInterval(id);
  }, [at, count, focused, step]);

  if (isLoading) return <View style={{ margin: 16, marginBottom: 0, height: w * 1.25, borderRadius: 24, backgroundColor: C.priDark }} />;
  if (!count) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <FlatList
        ref={list}
        horizontal
        data={slides}
        extraData={[at, focused, locale]}
        keyExtractor={(b) => b.id}
        getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
        snapToInterval={step}
        disableIntervalMomentum
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => { touched.current = Date.now(); }}
        onScroll={(e) => {
          if (Date.now() - touched.current < 4000) setAt(Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / step))));
        }}
        scrollEventThrottle={64}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        renderItem={({ item: b, index }) => {
          const m = pick(b, locale === "ur");
          const extra = Array.isArray(b.extra_links) ? (b.extra_links as unknown as Extra[]).filter((l) => l && typeof l.url === "string") : [];
          const label = b.title ?? t("Offers");
          return (
            <View style={{ width: w, height: h, borderRadius: 24, overflow: "hidden", backgroundColor: C.priDark }}>
              {isVideo(m.media) ? (
                <SlideVideo url={m.media} on={focused && index === at} />
              ) : (
                <Photo url={m.media} width={1000} alt={label} fit={m.phone === tall ? "cover" : "contain"} style={{ width: "100%", height: "100%", backgroundColor: C.priDark }} />
              )}
              {b.link_url ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => open(b.link_url)} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
              {extra.map((l, i) => {
                const box = spot(m.phone ? l.area_mobile : l.area);
                return box ? <Pressable key={i} accessibilityRole="button" accessibilityLabel={l.label ?? label} onPress={() => open(l.url)} style={box} /> : null;
              })}
            </View>
          );
        }}
      />
      {count > 1 ? (
        <View style={[S.row, { justifyContent: "center", gap: 5, marginTop: 10 }]}>
          {slides.map((b, i) => <View key={b.id} style={{ width: i === at ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? C.pri : "#cfc3d9" }} />)}
        </View>
      ) : null}
    </View>
  );
}

/** A different mix each week, one product a store, the same one the website shows. */
function weeklyPick(list: Product[], n: number): Product[] {
  const week = Math.floor((Date.now() / 86_400_000 + 3) / 7);
  const rank = (id: string) => {
    let h = week;
    for (const ch of id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    return Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  };
  const seen = new Set<string>();
  return [...list].sort((a, b) => rank(a.id) - rank(b.id)).filter((p) => !seen.has(p.vendor_id) && !!seen.add(p.vendor_id)).slice(0, n);
}

/** "Don't Miss This": the products and the picture chosen in Admin > Banners. */
export function DontMiss() {
  const { t, locale } = useLang();
  const open = useOpenLink();
  const { width } = useWindowDimensions();
  const { data: banners } = useBanners();
  const { data: settings, isLoading } = useSettings();
  const shops = useQuery({ queryKey: ["vendors", ""], queryFn: () => listShopVendors(supabase), staleTime: 10 * 60_000 });
  const links = (settings?.home_deal_links ?? []).flatMap((l) => parseProductLink(l) ?? []);
  const slugs = [...new Set(links.map((x) => x.slug))];
  const chosen = useQuery({ queryKey: ["home", "picked", slugs.join()], queryFn: () => listProductsBySlugs(supabase, slugs), enabled: slugs.length > 0, staleTime: 5 * 60_000 });
  const isOpen = new Set((shops.data ?? []).map((v) => v.id));
  const picked = links
    .flatMap(({ slug, colour }) => {
      const p = chosen.data?.find((x) => x.slug === slug && isOpen.has(x.vendor_id));
      return p ? [{ p, colour }] : [];
    })
    .filter((x, i, a) => a.findIndex((y) => y.p.id === x.p.id && y.colour === x.colour) === i)
    .slice(0, 6);
  const settled = !!settings && !isLoading && !!shops.data && (!slugs.length || !chosen.isLoading);
  // without products chosen by admin, this week's mix
  const mix = useQuery({ queryKey: ["home", "weekly"], queryFn: () => products({ sort: "newest", limit: 200 }), enabled: settled && !picked.length, staleTime: 10 * 60_000 });
  if (!settled) return null;
  const items = picked.length
    ? picked
    : weeklyPick(uniqueByName(mix.data ?? []).filter((p) => isOpen.has(p.vendor_id) && p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0)), 4).map((p) => ({ p, colour: null }));
  if (!items.length) return null;

  const b = (banners ?? []).find((x) => x.placement === "deal");
  const m = b ? pick(b, locale === "ur") : null;
  const go = () => { if (!open(b?.link_url)) open("/search"); };
  const w = Math.min(width, 600) - 32;
  return (
    <>
      <Section title={t("Don't miss this")} action={t("See all")} onPress={go} />
      <View style={{ paddingHorizontal: 16, gap: 10 }}>
        {m && !isVideo(m.media) ? (
          <Pressable accessibilityRole="button" accessibilityLabel={b?.title ?? t("Don't miss this")} onPress={go}>
            <Photo url={m.media} width={1000} position="left top" style={{ width: w, height: m.phone ? (w * 2) / 3 : w * 1.25, borderRadius: 24 }} />
          </Pressable>
        ) : null}
        <Grid items={items} />
        <Btn label={t("Shop now")} onPress={go} style={{ marginTop: 4 }} />
      </View>
    </>
  );
}

/** In stock, with a photo, from an open shop. */
function useSectionProducts(key: string, filter: Parameters<typeof products>[0], enabled: boolean): Product[] {
  const shops = useQuery({ queryKey: ["vendors", ""], queryFn: () => listShopVendors(supabase), staleTime: 10 * 60_000 });
  const { data } = useQuery({ queryKey: ["home", "section", key], queryFn: () => products({ ...filter, sort: "newest", limit: 60 }), enabled, staleTime: 5 * 60_000 });
  if (!data || !shops.data) return [];
  const isOpen = new Set(shops.data.map((v) => v.id));
  return mixShops(uniqueByName(data).filter((p) => isOpen.has(p.vendor_id) && p.product_images.length && (p.stock_quantity === null || p.stock_quantity > 0)));
}

/** A category admin placed here in Admin > Categories; nothing when the place is off. */
export function HomeCategory({ slot }: { slot: HomeSlot }) {
  const { t } = useLang();
  const router = useRouter();
  const category = homeSlotCategory(useCategories().data ?? [], slot);
  const items = useSectionProducts(`category-${category?.id}`, { categoryId: category?.id }, !!category).slice(0, 6);
  if (!category || !items.length) return null;
  const go = () => router.push({ pathname: "/list", params: { cat: category.slug } });
  return (
    <>
      <Section title={t(category.name)} action={t("See all")} onPress={go} />
      <View style={{ paddingHorizontal: 16 }}><Grid items={items.map((p) => ({ p }))} /></View>
    </>
  );
}

function TimeLeft({ endsAt, onEnd }: { endsAt: string; onEnd: () => void }) {
  const { t } = useLang();
  const [now, setNow] = useState(Date.now());
  const left = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
  const over = left === 0;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (over) onEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  const two = (n: number) => String(n).padStart(2, "0");
  const days = Math.floor(left / 86400);
  const clock = `${two(Math.floor((left % 86400) / 3600))}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`;
  return (
    <View>
      <T z={13} c="#e6daf0">{t("Ends in")}</T>
      <T w="x" z={20} c={C.white}>{days ? `${days}d ` : ""}{clock}</T>
    </View>
  );
}

/** The first live promotion from Admin > Promotions; nothing when there is none. */
export function HomePromotion() {
  const { t } = useLang();
  const router = useRouter();
  const [ended, setEnded] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ["promotions"], queryFn: promotions });
  const promo = data?.find((p) => p.id !== ended && new Date(p.ends_at).getTime() > Date.now());
  const items = useSectionProducts(`promotion-${promo?.id}`, promo ? promotionProductFilter(promo) : {}, !!promo).slice(0, 6);
  if (!promo) return null;
  const go = () => router.push({ pathname: "/list", params: { promo: promo.id } });
  const fill = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;
  return (
    <View style={{ paddingHorizontal: 16, marginTop: 26, gap: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={promo.title} onPress={go} style={{ minHeight: 220, borderRadius: 24, overflow: "hidden", backgroundColor: C.pri, justifyContent: "flex-end", padding: 18, gap: 14 }}>
        {promo.image_url ? (
          <>
            <Photo url={full(promo.image_url)} width={1000} style={fill} />
            <Fade color={C.priDark} from={0} strength={0.94} style={fill} />
          </>
        ) : null}
        <View style={{ alignItems: "flex-start", gap: 6 }}>
          <View style={{ backgroundColor: C.acc, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4 }}>
            <T w="b" z={13} c={C.white}>{promo.badge_text || (promo.discount_type === "percentage" ? t("{n}% off", { n: Number(promo.discount_value) }) : rs(promo.discount_value))}</T>
          </View>
          <T w="x" z={24} c={C.white}>{promo.title}</T>
          {promo.subtitle ? <T c="#e6daf0">{promo.subtitle}</T> : null}
        </View>
        <View style={S.between}>
          <TimeLeft key={promo.id} endsAt={promo.ends_at} onEnd={() => setEnded(promo.id)} />
          <View style={{ backgroundColor: C.white, borderRadius: 20, paddingHorizontal: 17, paddingVertical: 9 }}>
            <T w="b" z={14} c={C.pri}>{t("Shop now")}</T>
          </View>
        </View>
      </Pressable>
      {items.length ? <Grid items={items.map((p) => ({ p }))} /> : null}
    </View>
  );
}

function SlideCard({ p, colour, width, wide }: { p: Product; colour: string | null; width: number; wide: boolean }) {
  const { t } = useLang();
  const router = useRouter();
  const pricing = usePricing();
  // the colour admin chose comes first, so it is always among the ones shown
  const isChosen = (x: { colour: string }) => x.colour.toLowerCase() === colour?.toLowerCase();
  const cards = [...colourCards(p.product_variants, p.product_images)].sort((a, b) => Number(isChosen(b)) - Number(isChosen(a))).slice(0, 7);
  const [picked, setPicked] = useState(colour);
  const c = cards.find((x) => x.colour.toLowerCase() === picked?.toLowerCase()) ?? cards[0];
  const open = () => router.push({ pathname: "/product/[slug]", params: { slug: p.slug, ...(c ? { colour: c.colour } : {}) } });
  return (
    <View style={{ width, backgroundColor: C.white, borderRadius: 26, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={p.name} onPress={open}>
        <WavePhoto url={c?.imageUrl ?? mainImageUrl(p.product_images)} alt={c ? `${p.name}, ${c.colour}` : p.name} style={{ width, height: width * (wide ? 0.95 : 1) }} />
      </Pressable>
      <View style={{ padding: 16, gap: 10, flexGrow: 1 }}>
        <View style={{ flexGrow: 1 }}>
          <T w="x" z={20} numberOfLines={2}>{p.name}</T>
          {c ? <T c={C.mut} style={{ marginTop: 2 }}>{t("Tap a colour.")} <T w="b">{c.colour}</T></T> : null}
          {c ? <View style={{ marginTop: 8 }}><ColourDots p={p} names={cards.map((x) => x.colour)} value={c.colour} onPick={setPicked} /></View> : null}
        </View>
        <Btn label={t("See this product")} right={rs(priceOf(p, pricing).price)} onPress={open} />
      </View>
    </View>
  );
}

/** Big product cards to swipe through: Admin > Banners > Mobile app slider. */
export function AppSlider() {
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(0);
  const links = (useSettings().data?.app_slider_links ?? []).flatMap((l) => parseProductLink(l) ?? []);
  const slugs = [...new Set(links.map((x) => x.slug))];
  const { data } = useQuery({ queryKey: ["home", "slider", slugs.join()], queryFn: () => listProductsBySlugs(supabase, slugs), enabled: slugs.length > 0, staleTime: 5 * 60_000, placeholderData: (old) => old });
  const items = links.flatMap(({ slug, colour }) => {
    const p = data?.find((x) => x.slug === slug);
    return p ? [{ p, colour }] : [];
  });
  if (!items.length) return null;
  const many = items.length > 1;
  const w = Math.min(width, 600) - (many ? 56 : 32);
  return (
    <View style={{ marginTop: 26 }}>
      <ScrollView
        horizontal
        snapToInterval={w + 10}
        disableIntervalMomentum
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        scrollEnabled={many}
        onScroll={(e) => setAt(Math.max(0, Math.min(items.length - 1, Math.round(e.nativeEvent.contentOffset.x / (w + 10)))))}
        scrollEventThrottle={64}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
      >
        {items.map(({ p, colour }) => <SlideCard key={p.id + (colour ?? "")} p={p} colour={colour} width={w} wide={!many} />)}
      </ScrollView>
      {many ? (
        <View style={[S.row, { justifyContent: "center", gap: 5, marginTop: 10 }]}>
          {items.map(({ p }, i) => <View key={p.id} style={{ width: i === at ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? C.pri : "#cfc3d9" }} />)}
        </View>
      ) : null}
    </View>
  );
}

/** Admin > Testimonials, when they are switched on in Settings. */
export function Testimonials() {
  const { t } = useLang();
  const { width } = useWindowDimensions();
  const on = useSettings().data?.show_testimonials === true;
  const { data } = useQuery({ queryKey: ["home", "testimonials"], queryFn: () => listActiveTestimonials(supabase), enabled: on, staleTime: 10 * 60_000 });
  if (!on || !data?.length) return null;
  const w = Math.min(width, 600) - (data.length > 1 ? 64 : 32);
  return (
    <>
      <Section title={t("What customers say")} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={w + 10} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
        {data.map((x) => (
          <View key={x.id} style={{ width: w, backgroundColor: C.white, borderRadius: 22, padding: 18, gap: 12 }}>
            <T style={S.flex}>{x.quote}</T>
            <View>
              <T w="b">{x.name}</T>
              {x.area ? <T z={13} c={C.mut}>{x.area}</T> : null}
            </View>
          </View>
        ))}
      </ScrollView>
    </>
  );
}
