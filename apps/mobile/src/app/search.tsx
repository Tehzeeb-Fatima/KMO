import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Platform, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colourInSearch } from "@kmo/shared/lib/variant-options";
import { productPage, products } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useCartCount } from "@/lib/shop";
import { C, F, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Empty, Failed, IconBtn, Loading, Pill, T, useDebounced } from "@/ui/kit";
import { Grid, GridSkeleton, ProductCard, useCardWidth } from "@/ui/product-card";

const POPULAR = ["Shawl", "Sofa cover", "Crochet", "Winter", "Dhanak suit", "Clay", "Shampoo", "Bag"];

export default function Search() {
  const params = useLocalSearchParams<{ q?: string }>();
  const router = useRouter();
  const { t } = useLang();
  const { top, bottom } = useSafeAreaInsets();
  const count = useCartCount();
  const w = useCardWidth();
  const [text, setText] = useState(params.q ?? "");
  const term = useDebounced(text.trim(), 450);

  const q = useInfiniteQuery({
    queryKey: ["search", term.toLowerCase()],
    queryFn: ({ pageParam }) => productPage({ search: term, sort: "newest" }, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.products.length && all.length * 24 < last.total ? all.length * 24 : undefined),
    enabled: term.length > 1,
  });
  const fresh = useQuery({ queryKey: ["home", "newest"], queryFn: () => products({ limit: 60 }) });
  const items = [...new Map((q.data?.pages ?? []).flatMap((p) => p.products).map((p) => [p.id, p])).values()];
  const total = q.data?.pages.at(-1)?.total ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[S.row, { paddingTop: top + 8, paddingHorizontal: 16, paddingBottom: 10, gap: 8 }]}>
        <IconBtn icon="back" label={t("Back")} solid onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        <View style={[S.row, S.flex, { height: 48, borderRadius: 24, backgroundColor: C.white, paddingLeft: 14, paddingRight: 4, gap: 8 }]}>
          <Icon n="search" s={19} c={C.mut} />
          <TextInput
            autoFocus={!params.q}
            value={text}
            onChangeText={setText}
            placeholder={t("Search products")}
            placeholderTextColor="#8d8396"
            accessibilityLabel={t("Search products")}
            returnKeyType="search"
            autoCorrect={false}
            style={[{ flex: 1, minWidth: 0, height: 48, fontFamily: F.m, fontSize: 16, color: C.ink }, Platform.OS === "web" && ({ outlineWidth: 0 } as object)]}
          />
          {text ? <IconBtn icon="x" label={t("Clear")} size={18} color={C.mut} onPress={() => setText("")} /> : null}
        </View>
        <IconBtn icon="cart" label={t("Cart")} solid badge={count} onPress={() => router.navigate("/cart")} />
      </View>
      {term.length > 1 ? (
        <FlatList
          data={items}
          numColumns={2}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: bottom + 24 }}
          onEndReachedThreshold={1}
          onEndReached={() => {
            if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
          }}
          renderItem={({ item }) => <ProductCard p={item} width={w} colour={colourInSearch(item.product_variants, term)} />}
          ListHeaderComponent={q.data && total ? <T c={C.mut}>{t("{n} found", { n: total })}</T> : undefined}
          ListEmptyComponent={
            q.isError ? (
              <Failed onRetry={() => void q.refetch()} />
            ) : q.isLoading ? (
              <GridSkeleton n={6} />
            ) : (
              <Empty title={t('No match for "{q}"', { q: term })} text={t("Check the spelling or try a shorter word.")} />
            )
          }
          ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom + 24 }}>
          <T w="b" z={17} style={{ marginVertical: 10 }}>{t("Popular searches")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {POPULAR.map((p) => <Pill key={p} label={p} onPress={() => setText(p)} />)}
          </View>
          <T w="b" z={17} style={{ marginTop: 22, marginBottom: 10 }}>{t("New in store")}</T>
          {fresh.isLoading ? <GridSkeleton /> : <Grid items={(fresh.data ?? []).slice(0, 6).map((p) => ({ p }))} />}
        </ScrollView>
      )}
    </View>
  );
}
