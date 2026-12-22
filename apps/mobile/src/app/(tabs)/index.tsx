import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image, type ImageContentPosition } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { countUnreadNotifications, listShopVendors } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { uniqueByName } from "@kmo/shared/lib/product-dedupe";
import { products } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useMainCategories, usePricing } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, S } from "@/lib/theme";
import { CatPhoto } from "@/ui/cat-photo";
import { Fade } from "@/ui/fade";
import { Icon } from "@/ui/icon";
import { Btn, Failed, IconBtn, Section, T } from "@/ui/kit";
import { AppSlider, DontMiss, HomeBanners, HomeCategory, HomePromotion, Testimonials } from "@/ui/home-parts";
import { featuredFirst, StoreCard } from "@/ui/store-row";
import { Grid, GridSkeleton, priceOf, ProductCard } from "@/ui/product-card";

/** The website keeps these two fixed as well; everything else comes from admin. */
const SLIDES: { img: number; title: string; text: string; cat: string; at: ImageContentPosition }[] = [
  { img: require("../../../assets/mitti.webp"), title: "Mitti ke bartan, asli swad ke liye", text: "Clay cookware for your kitchen", cat: "home-living", at: { left: "50%", top: "60%" } },
  { img: require("../../../assets/shoes.webp"), title: "Step out in style", text: "Heels, slippers and bags", cat: "womens-fashion", at: { left: "50%", top: "78%" } },
];

export default function Home() {
  const router = useRouter();
  const { t } = useLang();
  const { top } = useSafeAreaInsets();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    setBusy(true);
    void Promise.all(["home", "platform-settings", "promotions", "shop-categories", "vendors"].map((k) => qc.invalidateQueries({ queryKey: [k] }))).finally(() => setBusy(false));
  };

  const newest = useQuery({ queryKey: ["home", "newest"], queryFn: () => products({ limit: 60 }) });
  const sale = useQuery({ queryKey: ["home", "sale"], queryFn: () => products({ onSale: true, limit: 40 }) });
  const pricing = usePricing();
  const fresh = uniqueByName(newest.data ?? []);
  const deals = uniqueByName(sale.data ?? [])
    .sort((a, b) => priceOf(b, pricing).off - priceOf(a, pricing).off)
    .slice(0, 12);
  // one store should not fill the whole page
  const perStore = new Map<string, number>();
  const picks = fresh
    .filter((p) => {
      const n = perStore.get(p.vendor_id) ?? 0;
      perStore.set(p.vendor_id, n + 1);
      return n < 3;
    })
    .slice(0, 20);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar top={top} />
      <ScrollView
        stickyHeaderIndices={[0]}
        contentContainerStyle={{ paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} tintColor={C.pri} />}
      >
        <View style={{ backgroundColor: C.white, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 }}>
          <Pressable
            accessibilityRole="search"
            accessibilityLabel={t("Search products")}
            onPress={() => router.push("/search")}
            style={[S.row, { gap: 10, height: 50, borderRadius: 25, backgroundColor: "#fbf7f5", borderWidth: 1, borderColor: "#eadfe0", paddingLeft: 16, paddingRight: 4 }]}
          >
            <Icon n="search" s={20} c={C.mut} />
            <T c={C.mut} style={S.flex} numberOfLines={1}>{t("Search products")}</T>
            <View style={{ height: 40, borderRadius: 20, backgroundColor: C.acc, paddingHorizontal: 17, justifyContent: "center" }}>
              <T w="b" z={14} c={C.white}>{t("Go")}</T>
            </View>
          </Pressable>
        </View>

        <HomeBanners />
        <Categories />
        <HomePromotion />
        <DontMiss />

        {newest.isError && !newest.data ? <Failed onRetry={refresh} /> : null}

        {deals.length ? (
          <>
            <Section title={t("Discounted items")} action={t("See all")} onPress={() => router.push({ pathname: "/list", params: { sale: "1" } })} />
            <FlatList
              horizontal
              data={deals}
              keyExtractor={(p) => p.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
              renderItem={({ item }) => <ProductCard p={item} width={160} />}
            />
          </>
        ) : null}

        <HomeCategory slot={10} />
        <Slides />
        <HomeCategory slot={20} />
        <Stores />
        <HomeCategory slot={30} />
        <AppSlider />
        <Testimonials />

        {!newest.isError ? (
          <>
            <Section title={t("New in store")} action={t("See all")} onPress={() => router.push("/list")} />
            <View style={{ paddingHorizontal: 16 }}>
              {newest.isLoading ? <GridSkeleton n={6} /> : <Grid items={picks.map((p) => ({ p }))} />}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function TopBar({ top }: { top: number }) {
  const router = useRouter();
  const { t } = useLang();
  const { user } = useAuth();
  const { data: unread } = useQuery({
    queryKey: ["notifications", "unread", user?.id],
    queryFn: () => countUnreadNotifications(supabase),
    enabled: !!user && !user.is_anonymous,
  });
  return (
    <View style={[S.row, { backgroundColor: C.white, paddingTop: top + 8, paddingHorizontal: 16, paddingBottom: 2, gap: 4 }]}>
      <Image source={require("../../../assets/logo.png")} contentFit="contain" accessibilityLabel="Karachi Mart Online" style={{ width: 44, height: 44 }} />
      <View style={[S.flex, { paddingLeft: 8 }]}>
        <T w="x" z={16} numberOfLines={1}>Karachi Mart Online</T>
        <T z={13} c={C.mut} numberOfLines={1}>{t("Cash on delivery across Pakistan")}</T>
      </View>
      <IconBtn icon="heart" label={t("Saved items")} onPress={() => router.push("/saved")} />
      <IconBtn icon="bell" label={t("Notifications")} badge={unread || undefined} onPress={() => router.push("/notifications")} />
    </View>
  );
}

function Slides() {
  const router = useRouter();
  const { t } = useLang();
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(0);
  const w = Math.min(width, 600) - 52;
  return (
    <View style={{ marginTop: 26 }}>
      <FlatList
        horizontal
        data={SLIDES}
        keyExtractor={(s) => s.title}
        snapToInterval={w + 10}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onScroll={(e) => setAt(Math.min(SLIDES.length - 1, Math.round(e.nativeEvent.contentOffset.x / (w + 10))))}
        scrollEventThrottle={64}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        renderItem={({ item: s }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(s.title)}
            onPress={() => router.push({ pathname: "/list", params: { cat: s.cat } })}
            style={{ width: w, height: 206, borderRadius: 24, overflow: "hidden", backgroundColor: C.priDark }}
          >
            <Image source={s.img} contentFit="cover" contentPosition={s.at} style={{ width: "100%", height: "100%" }} />
            <Fade color={C.priDark} from={0.22} strength={0.92} style={{ top: 0, left: 0, right: 0, bottom: 0 }} />
            <View style={{ position: "absolute", left: 18, right: 18, bottom: 18, alignItems: "flex-start" }}>
              <T w="x" z={23} c={C.white} style={{ maxWidth: 270 }}>{t(s.title)}</T>
              <T z={14} c={C.white} style={{ marginTop: 3 }}>{t(s.text)}</T>
              <View style={{ backgroundColor: C.white, borderRadius: 18, paddingHorizontal: 15, paddingVertical: 7, marginTop: 11 }}>
                <T w="b" z={14} c={C.pri}>{t("Shop now")}</T>
              </View>
            </View>
          </Pressable>
        )}
      />
      <View style={[S.row, { justifyContent: "center", gap: 5, marginTop: 10 }]}>
        {SLIDES.map((s, i) => (
          <View key={s.title} style={{ width: i === at ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: i === at ? C.pri : "#cfc3d9" }} />
        ))}
      </View>
    </View>
  );
}

function Categories() {
  const router = useRouter();
  const { t } = useLang();
  const { main, isLoading } = useMainCategories();
  if (!main.length) return isLoading ? <View style={{ height: 190 }} /> : null;
  return (
    <>
      <Section title={t("Browse categories")} action={t("See all")} onPress={() => router.navigate("/categories")} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
        {main.map((c) => (
          <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={t(c.name)} onPress={() => router.push({ pathname: "/list", params: { cat: c.slug } })} style={{ width: 78, alignItems: "center", gap: 8 }}>
            <View style={{ width: 76, height: 76, borderRadius: 38, overflow: "hidden", backgroundColor: "#e9e2ee" }}>
              <CatPhoto slug={c.slug} imageUrl={c.image_url} />
            </View>
            <T w="s" z={13} center numberOfLines={2}>{t(c.name)}</T>
          </Pressable>
        ))}
      </ScrollView>
    </>
  );
}

function Stores() {
  const router = useRouter();
  const { t } = useLang();
  const { width } = useWindowDimensions();
  const q = useQuery({ queryKey: ["vendors", ""], queryFn: () => listShopVendors(supabase), staleTime: 10 * 60_000 });
  if (q.isError && !q.data) return <Failed onRetry={() => void q.refetch()} />;
  if (!q.data?.length) return null;
  const all = () => router.push("/vendors");
  return (
    <>
      <Section title={t("Stores on KMO")} action={t("See all")} onPress={all} />
      <FlatList
        horizontal
        data={featuredFirst(q.data).slice(0, 12)}
        keyExtractor={(v) => v.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
        renderItem={({ item }) => <StoreCard v={item} width={Math.min(width, 600) * 0.74} />}
      />
      <Btn kind="line" label={t("See all stores")} onPress={all} style={{ marginHorizontal: 16, marginTop: 14 }} />
    </>
  );
}
