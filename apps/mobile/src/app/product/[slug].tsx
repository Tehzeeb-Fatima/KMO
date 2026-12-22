import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Share, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getProductBySlug } from "@kmo/shared/api";
import { KARACHI_FREE_DELIVERY_MIN } from "@kmo/shared/lib/delivery";
import { uniqueByName } from "@kmo/shared/lib/product-dedupe";
import { cdnMedia } from "@kmo/shared/lib/product-image";
import { cardStats } from "@kmo/shared/lib/product-stats";
import { bestPromotionForProduct } from "@kmo/shared/lib/promotion-pricing";
import { findVariant, isColourOption, optionGroups, photoOptionName, variantOptions } from "@kmo/shared/lib/variant-options";
import { products, SITE } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useAddToCart, useCartCount, useCategories, usePricing } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { track } from "@/lib/track";
import { Icon, type IconName } from "@/ui/icon";
import { Btn, Empty, Failed, Footer, Header, IconBtn, Link, Loading, Photo, Pill, Qty, Section, Stars, T, tap } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { ColourDots, Grid, Heart } from "@/ui/product-card";
import { Reviews } from "@/ui/reviews";
import { WavePhoto } from "@/ui/wave";

export default function ProductPage() {
  const { slug, colour } = useLocalSearchParams<{ slug: string; colour?: string }>();
  const router = useRouter();
  const { t, locale } = useLang();
  const { top } = useSafeAreaInsets();
  const { width: screen } = useWindowDimensions();
  const width = Math.min(screen, 600);
  const toast = useToast();
  const count = useCartCount();
  const pricing = usePricing();
  const add = useAddToCart();
  const { data: cats } = useCategories();
  const scroll = useRef<ScrollViewInstance>(null);

  const q = useQuery({ queryKey: ["product", slug], queryFn: () => getProductBySlug(supabase, slug), staleTime: 5 * 60_000 });
  const p = q.data;
  const groups = useMemo(() => (p ? optionGroups(p.product_variants) : []), [p]);
  const photoOption = photoOptionName(groups);

  const [picked, setPicked] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const [at, setAt] = useState(0);
  const [added, setAdded] = useState(false);
  const [more, setMore] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [need, setNeed] = useState<string | null>(null);

  // opened on a colour (a card or a shared link)
  useEffect(() => {
    if (!colour || !photoOption) return;
    const v = groups.find(([n]) => n === photoOption)?.[1].find((x) => x.toLowerCase() === colour.toLowerCase());
    if (v) setPicked((o) => (o[photoOption] ? o : { ...o, [photoOption]: v }));
  }, [colour, groups, photoOption]);
  useEffect(() => {
    if (p?.id) void track("product_view", p.id);
  }, [p?.id]);

  const look = photoOption ? (picked[photoOption] ?? null) : null;

  const vendorMore = useQuery({
    queryKey: ["more-from-vendor", p?.vendor_id],
    queryFn: () => products({ vendorId: p!.vendor_id, limit: 8 }),
    enabled: !!p?.vendors,
  });
  const parent = cats?.find((c) => c.id === p?.category_id)?.parent_id;
  const similar = useQuery({
    queryKey: ["similar", p?.category_id, parent],
    queryFn: async () => {
      const [a, b] = await Promise.all([
        products({ categoryId: p!.category_id!, limit: 40 }),
        parent ? products({ categoryId: parent, limit: 60 }) : [],
      ]);
      return uniqueByName([...new Map([...a, ...b].map((x) => [x.id, x])).values()]);
    },
    enabled: !!p?.category_id && !!cats,
  });

  if (!p) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Header />
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <Failed onRetry={() => void q.refetch()} />
        ) : (
          <Empty title={t("Product not found")} text={t("It may have been removed by the store.")} action={t("Back to shopping")} onPress={() => router.replace("/")} />
        )}
      </View>
    );
  }

  // Until a colour is picked every photo shows; after that, that colour's own.
  const all = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order);
  const ids = look && photoOption ? p.product_variants.filter((v) => variantOptions(v)[photoOption] === look).map((v) => v.id) : [];
  const own = all.filter((i) => i.variant_id && ids.includes(i.variant_id));
  const shared = all.filter((i) => !i.variant_id);
  const photos = own.length ? own : look && shared.length ? shared : all;
  const now = Math.min(at, photos.length - 1);
  const photo = photos[now];

  const variant = p.product_variants.length ? findVariant(p.product_variants, picked) : null;
  const missing = groups.find(([n]) => !picked[n])?.[0] ?? null;
  const stock = variant ? variant.stock_quantity : p.stock_quantity;
  const noSuchMix = groups.length > 0 && !missing && !variant;
  const out = (stock !== null && stock <= 0) || noSuchMix;
  const list = Number(variant?.price_override ?? p.price);
  const promo = bestPromotionForProduct({ id: p.id, vendorId: p.vendor_id, categoryId: p.category_id }, list, pricing);
  const price = promo.promotion ? promo.discountedPrice : list;
  const was = promo.promotion ? list : p.compare_at_price && Number(p.compare_at_price) > list ? Number(p.compare_at_price) : null;
  const off = was ? Math.round((1 - price / was) * 100) : 0;
  const stats = cardStats(p);
  const text = ((locale === "ur" && p.description_ur) || p.description || "").trim();
  const height = Math.round(width * 1.08) + top;

  const pick = (name: string, value: string) => {
    tap();
    setNeed(null);
    if (name === photoOption) setAt(0);
    setPicked((o) => ({ ...o, [name]: value }));
  };
  const put = (then: () => void) => {
    if (missing) {
      setNeed(missing);
      toast(t("Choose {name} first", { name: t(missing) }));
      scroll.current?.scrollTo({ y: height - top - 60, animated: true });
      return;
    }
    add.mutate({ productId: p.id, variantId: variant?.id ?? null, qty }, { onSuccess: then });
  };
  const share = () => {
    const url = `${SITE}/product/${p.slug}${look ? `?colour=${encodeURIComponent(look)}` : ""}`;
    const message = `${p.name} - Karachi Mart Online`;
    void Share.share(Platform.OS === "ios" ? { message, url } : { message: `${message}\n${url}` }).catch(() => {});
  };

  const fromStore = (vendorMore.data ?? []).filter((x) => x.id !== p.id).slice(0, 4);
  const shown = new Set([p.id, ...fromStore.map((x) => x.id)]);
  const others = (similar.data ?? []).filter((x) => !shown.has(x.id));
  const also = [...others.filter((x) => x.vendor_id !== p.vendor_id), ...others.filter((x) => x.vendor_id === p.vendor_id)].slice(0, 6);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        ref={scroll}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const s = e.nativeEvent.contentOffset.y > height - top - 90;
          if (s !== scrolled) setScrolled(s);
        }}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <View>
          <WavePhoto url={photo?.url} alt={look ? `${p.name}, ${look}` : p.name} style={{ width: "100%", height }} />
          {photos.length > 1 ? (
            <>
              {/* tap the left or right side for the previous or next photo */}
              <Pressable accessibilityRole="button" accessibilityLabel={t("Previous photo")} onPress={() => setAt((now - 1 + photos.length) % photos.length)} style={{ position: "absolute", left: 0, top: top + 60, bottom: 40, width: "35%" }} />
              <Pressable accessibilityRole="button" accessibilityLabel={t("Next photo")} onPress={() => setAt((now + 1) % photos.length)} style={{ position: "absolute", right: 0, top: top + 60, bottom: 40, width: "35%" }} />
              <View pointerEvents="none" style={{ position: "absolute", right: 16, bottom: 40, backgroundColor: "#00000088", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 }}>
                <T w="s" z={12.5} c={C.white}>{now + 1} / {photos.length}</T>
              </View>
            </>
          ) : null}
          {off ? (
            <View pointerEvents="none" style={{ position: "absolute", left: 16, bottom: 40, backgroundColor: C.acc, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5 }}>
              <T w="b" z={14} c={C.white}>{promo.promotion?.badge_text || `-${off}%`}</T>
            </View>
          ) : null}
        </View>

        <View style={{ marginTop: -26, backgroundColor: C.white, borderRadius: 26, padding: 16, paddingTop: 20 }}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
            <View style={S.flex}>
              <T w="mono" z={12} c={C.mut}>{p.vendors?.store_name}</T>
              <T w="x" z={23} accessibilityRole="header" style={{ marginTop: 3 }}>{p.name}</T>
              {p.brand ? <T z={14} c={C.mut} style={{ marginTop: 2 }}>{t("Brand")}: {p.brand}</T> : null}
            </View>
            <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 23 }}>
              <IconBtn icon="share" label={t("Share")} size={20} onPress={share} />
            </View>
          </View>
          <View style={[S.row, { flexWrap: "wrap", columnGap: 10, rowGap: 6, marginTop: 12 }]}>
            <T w="x" z={25} c={C.pri}>{rs(price)}</T>
            {was ? <T c={C.mut} style={{ textDecorationLine: "line-through" }}>{rs(was)}</T> : null}
            <View style={{ backgroundColor: C.tint, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
              <T w="mono" z={12} c={C.pri}>{t("COD available")}</T>
            </View>
          </View>
          <View style={[S.row, { columnGap: 12, rowGap: 4, marginTop: 9, flexWrap: "wrap" }]}>
            <View style={[S.row, { gap: 5 }]}>
              <Icon n={out ? "x" : "check"} s={17} c={out ? C.bad : C.ok} />
              <T w="s" z={14} c={out ? C.bad : C.ok}>
                {noSuchMix ? t("Not made in this choice") : out ? t("Out of stock") : stock !== null && stock <= 5 ? t("Only {n} left", { n: stock }) : t("In stock")}
              </T>
            </View>
            {stats.rating ? (
              <View style={[S.row, { gap: 5 }]}>
                <Stars n={stats.rating} s={14} />
                <T z={14} c={C.mut}>{stats.rating.toFixed(1)} ({stats.ratingCount})</T>
              </View>
            ) : null}
            {stats.soldBadge ? <T z={14} c={C.mut}>{stats.soldBadge} {t("sold")}</T> : null}
          </View>

          {groups.map(([name, values]) => (
            <View key={name} style={{ borderTopWidth: 1, borderTopColor: C.line, marginTop: 15, paddingTop: 14, gap: 8 }}>
              <T>{t(name)}: <T w="b" c={need === name ? C.bad : C.ink}>{picked[name] ?? t("Choose one")}</T></T>
              {isColourOption(name) ? (
                <ColourDots p={p} names={values} value={picked[name] ?? null} onPick={(v) => pick(name, v)} />
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {values.map((v) => <Pill key={v} soft label={v} on={picked[name] === v} onPress={() => pick(name, v)} />)}
                </View>
              )}
            </View>
          ))}

          {photos.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14, marginHorizontal: -16 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingVertical: 2 }}>
              {photos.map((i, n) => (
                <Pressable key={i.id} accessibilityRole="button" accessibilityLabel={t("Photo {n}", { n: n + 1 })} accessibilityState={{ selected: n === now }} onPress={() => setAt(n)} style={{ borderWidth: 2, borderColor: n === now ? C.pri : "transparent", borderRadius: 17, padding: 2 }}>
                  <Photo url={i.url} width={160} style={{ width: 58, height: 58, borderRadius: 13 }} />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <View style={[S.between, { borderTopWidth: 1, borderTopColor: C.line, marginTop: 12, paddingTop: 14 }]}>
            <T>{t("How many")}</T>
            <Qty n={qty} set={setQty} max={stock} />
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, gap: 10, marginTop: 10 }}>
          <View style={[S.box, { gap: 15 }]}>
            <Info icon="truck" title={t("3 to 5 working days")} text={t("Free delivery in Karachi over {min}. Other charges show at checkout.", { min: rs(KARACHI_FREE_DELIVERY_MIN) })} />
            <Info icon="cash" title={t("Cash on delivery")} text={t("Pay the rider, not in advance")} />
            <Info icon="swap" title={t("Exchange for delivery damage")} text={t("Only if it arrives broken or damaged")} />
          </View>

          {p.vendors ? (
            <View style={[S.box, S.row, { gap: 12 }]}>
              <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: C.pri, alignItems: "center", justifyContent: "center" }}>
                <T w="x" z={19} c={C.white}>{p.vendors.store_name[0]}</T>
              </View>
              <View style={S.flex}>
                <T z={13} c={C.mut}>{t("Sold by")}</T>
                <T w="b" numberOfLines={1}>{p.vendors.store_name}</T>
              </View>
              <Link label={t("Visit store")} onPress={() => router.push({ pathname: "/store/[slug]", params: { slug: p.vendors!.slug } })} />
            </View>
          ) : null}

          {text ? (
            <View style={S.box}>
              <T w="b" z={18} accessibilityRole="header" style={{ marginBottom: 6 }}>{t("About this product")}</T>
              <T numberOfLines={more ? undefined : 6} style={{ writingDirection: "auto" }}>{text}</T>
              {text.length > 220 || text.split("\n").length > 6 ? <Link label={more ? t("Show less") : t("Read more")} onPress={() => setMore(!more)} /> : null}
            </View>
          ) : null}

          {p.video_url ? <Video url={cdnMedia(p.video_url)} width={width - 32} /> : null}
          <Reviews productId={p.id} />
        </View>

        {fromStore.length ? (
          <>
            <Section title={t("More from this store")} />
            <View style={{ paddingHorizontal: 16 }}><Grid items={fromStore.map((x) => ({ p: x }))} /></View>
          </>
        ) : null}
        {also.length ? (
          <>
            <Section title={t("You may also like")} />
            <View style={{ paddingHorizontal: 16 }}><Grid items={also.map((x) => ({ p: x }))} /></View>
          </>
        ) : null}
      </ScrollView>

      <View pointerEvents="box-none" style={[S.row, { position: "absolute", top: 0, left: 0, right: 0, paddingTop: top + 8, paddingBottom: 8, paddingHorizontal: 16, gap: 8, backgroundColor: scrolled ? C.white : "transparent", borderBottomWidth: 1, borderBottomColor: scrolled ? C.line : "transparent" }]}>
        <IconBtn icon="back" label={t("Back")} solid onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        <View pointerEvents="none" style={S.flex}>{scrolled ? <T w="b" z={16} numberOfLines={1} center>{p.name}</T> : null}</View>
        <Heart id={p.id} name={p.name} big />
        <IconBtn icon="cart" label={t("Cart")} solid badge={count} onPress={() => router.navigate("/cart")} />
      </View>

      <Footer>
        <Btn kind="line" icon="cart" label={t("Add to cart")} busy={add.isPending} disabled={out} onPress={() => put(() => setAdded(true))} style={{ flex: 1, paddingHorizontal: 10 }} />
        <Btn label={out ? t("Out of stock") : t("Buy now")} disabled={out || add.isPending} onPress={() => put(() => router.push("/checkout"))} style={{ flex: 1, paddingHorizontal: 10 }} />
      </Footer>

      <Sheet open={added} onClose={() => setAdded(false)}>
        <View style={[S.row, { gap: 10 }]}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.ok, alignItems: "center", justifyContent: "center" }}>
            <Icon n="check" s={20} c={C.white} />
          </View>
          <T w="x" z={20}>{t("Added to cart")}</T>
        </View>
        <View style={[S.row, { gap: 13 }]}>
          <Photo url={photo?.url} width={200} style={{ width: 78, height: 78, borderRadius: 16 }} />
          <View style={S.flex}>
            <T w="b" numberOfLines={2}>{p.name}</T>
            <T z={13} c={C.mut}>{[...Object.values(picked), `× ${qty}`].join(", ")}</T>
            <T w="x" c={C.pri}>{rs(price * qty)}</T>
          </View>
        </View>
        <Btn
          label={t("View cart")}
          onPress={() => {
            setAdded(false);
            router.navigate("/cart");
          }}
        />
        <Btn kind="soft" label={t("Keep shopping")} onPress={() => setAdded(false)} />
      </Sheet>
    </View>
  );
}

function Info({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 13 }}>
      <Icon n={icon} c={C.acc} />
      <View style={S.flex}>
        <T w="b">{title}</T>
        <T z={13} c={C.mut}>{text}</T>
      </View>
    </View>
  );
}

/** The video loads only when asked for, to save the shopper's data. */
function Video({ url, width }: { url: string; width: number }) {
  const { t } = useLang();
  const [on, setOn] = useState(false);
  if (!on) return <Btn kind="soft" icon="play" label={t("Watch the video")} onPress={() => setOn(true)} style={{ backgroundColor: C.white }} />;
  return <Player url={url} width={width} />;
}

function Player({ url, width }: { url: string; width: number }) {
  const player = useVideoPlayer(url, (v) => {
    v.play();
  });
  return (
    <View style={{ borderRadius: 24, overflow: "hidden", backgroundColor: "#000" }}>
      <VideoView player={player} nativeControls contentFit="contain" style={{ width, height: width }} />
    </View>
  );
}
