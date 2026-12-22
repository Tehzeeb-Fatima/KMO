import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { followVendor, getVendorBySlug, isFollowingVendor, unfollowVendor } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { WEEK_DAYS } from "@kmo/shared/types";
import { productPage, SITE } from "@/lib/catalog";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useCartCount } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, S } from "@/lib/theme";
import { Btn, Empty, Failed, Header, IconBtn, Line, Loading, Note, Photo, Pill, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { byColour, GridSkeleton, ProductCard, useCardWidth } from "@/ui/product-card";

export default function Store() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const count = useCartCount();
  const w = useCardWidth();
  const { bottom } = useSafeAreaInsets();
  const [tab, setTab] = useState<"products" | "about" | "policies">("products");
  const real = !!user && !user.is_anonymous;

  const v = useQuery({ queryKey: ["vendor", slug], queryFn: () => getVendorBySlug(supabase, slug), staleTime: 10 * 60_000 });
  const vendor = v.data;
  const following = useQuery({
    queryKey: ["following", vendor?.id, user?.id],
    queryFn: () => isFollowingVendor(supabase, user!.id, vendor!.id),
    enabled: !!vendor && real,
  });
  const follow = useMutation({
    mutationFn: () => (following.data ? unfollowVendor(supabase, user!.id, vendor!.id) : followVendor(supabase, user!.id, vendor!.id)),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["following"] }), qc.invalidateQueries({ queryKey: ["followed"] })]),
    onError: (e) => toast(friendlyError(e)),
  });
  const q = useInfiniteQuery({
    queryKey: ["vendor-products", vendor?.id],
    queryFn: ({ pageParam }) => productPage({ vendorId: vendor!.id }, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.products.length && all.length * 24 < last.total ? all.length * 24 : undefined),
    enabled: !!vendor,
  });
  const list = [...new Map((q.data?.pages ?? []).flatMap((p) => p.products).map((p) => [p.id, p])).values()];
  const total = q.data?.pages.at(-1)?.total;

  const head = <Header title={vendor?.store_name} right={<IconBtn icon="cart" label={t("Cart")} solid badge={count} onPress={() => router.navigate("/cart")} />} />;
  if (!vendor) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {head}
        {v.isLoading ? (
          <Loading />
        ) : v.isError ? (
          <Failed onRetry={() => void v.refetch()} />
        ) : (
          <Empty title={t("Store not found")} action={t("See all stores")} onPress={() => router.replace("/vendors")} />
        )}
      </View>
    );
  }

  const today = WEEK_DAYS[(new Date().getDay() + 6) % 7].key;
  const hours = vendor.business_hours?.[today];
  const cover = vendor.cover_url ? (vendor.cover_url.startsWith("/") ? SITE + vendor.cover_url : vendor.cover_url) : null;

  const top = (
    <View style={{ gap: 10, paddingBottom: 2 }}>
      <View style={{ backgroundColor: C.white, borderRadius: 24, overflow: "hidden" }}>
        {cover ? <Photo url={cover} width={1000} style={{ height: 112 }} /> : <View style={{ height: 76, backgroundColor: C.pri }} />}
        <View style={{ padding: 16, paddingTop: 0, gap: 10 }}>
          <View style={[S.row, { gap: 12, marginTop: -26, alignItems: "flex-end" }]}>
            {vendor.logo_url ? (
              <View style={{ borderWidth: 3, borderColor: C.white, borderRadius: 22, backgroundColor: C.white }}>
                <Photo url={vendor.logo_url} width={200} style={{ width: 66, height: 66, borderRadius: 18 }} />
              </View>
            ) : (
              <View style={{ width: 72, height: 72, borderRadius: 22, borderWidth: 3, borderColor: C.white, backgroundColor: C.priLight, alignItems: "center", justifyContent: "center" }}>
                <T w="x" z={26} c={C.white}>{vendor.store_name[0]}</T>
              </View>
            )}
            <View style={S.flex} />
            <Btn
              kind={following.data ? "soft" : "main"}
              label={following.data ? t("Following") : t("Follow")}
              icon={following.data ? "check" : "plus"}
              busy={follow.isPending}
              onPress={() => (real ? follow.mutate() : router.push("/login"))}
              style={{ minHeight: 44 }}
            />
          </View>
          <View>
            <T w="x" z={22} accessibilityRole="header">{vendor.store_name}</T>
            <T z={14} c={C.mut}>
              {[total !== undefined ? t("{n} products", { n: total }) : null, vendor.area, hours ? `${t("Today")}: ${hours}` : null].filter(Boolean).join(" · ")}
            </T>
          </View>
          {vendor.description ? <T z={14} c={C.mut} numberOfLines={2}>{vendor.description.trim().split("\n")[0]}</T> : null}
        </View>
      </View>
      {vendor.is_on_vacation ? <Note>{vendor.vacation_message || t("This store is on a break. Orders may take longer.")}</Note> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Pill label={t("Products")} on={tab === "products"} onPress={() => setTab("products")} />
        <Pill label={t("About")} on={tab === "about"} onPress={() => setTab("about")} />
        <Pill label={t("Policies")} on={tab === "policies"} onPress={() => setTab("policies")} />
      </ScrollView>
      {tab === "about" ? (
        <>
          <View style={S.box}><T>{vendor.description?.trim() || t("This store has not added a description yet.")}</T></View>
          {WEEK_DAYS.some((d) => vendor.business_hours?.[d.key]) ? (
            <View style={S.box}>
              <T w="b" z={18} style={{ marginBottom: 6 }}>{t("Opening hours")}</T>
              {WEEK_DAYS.map((d) => <Line key={d.key} k={t(d.label)} v={vendor.business_hours?.[d.key] || "-"} />)}
            </View>
          ) : null}
        </>
      ) : null}
      {tab === "policies" ? (
        <View style={[S.box, { gap: 12 }]}>
          <View>
            <T w="b">{t("Shipping")}</T>
            <T c={C.mut}>{vendor.policies?.shipping || t("KMO's standard delivery applies.")}</T>
          </View>
          <View>
            <T w="b">{t("Returns and exchange")}</T>
            <T c={C.mut}>{vendor.policies?.refunds || t("Exchange if the item arrives broken or damaged.")}</T>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {head}
      <FlatList
        data={tab === "products" ? byColour(list) : []}
        numColumns={2}
        keyExtractor={(x) => x.p.id + (x.colour ?? "")}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: bottom + 24 }}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (tab === "products" && q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
        }}
        renderItem={({ item }) => <ProductCard p={item.p} colour={item.colour} width={w} />}
        ListHeaderComponent={top}
        ListEmptyComponent={
          tab !== "products" ? undefined : q.isError ? <Failed onRetry={() => void q.refetch()} /> : q.isLoading ? <GridSkeleton /> : <Empty title={t("No products listed yet")} />
        }
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
      />
    </View>
  );
}
