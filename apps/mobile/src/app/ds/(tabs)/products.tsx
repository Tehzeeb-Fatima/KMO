import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FlatList, RefreshControl, ScrollView, View } from "react-native";
import { listDropshipList, type DropshipCatalogItem, type DropshipListMode } from "@kmo/shared/api";
import { productMatchesSearch } from "@kmo/shared/lib";
import { listDropshipCatalog } from "@kmo/shared/api";
import { useLang } from "@/lib/i18n";
import { useCategories, useMainCategories } from "@/lib/shop";
import { useCollections } from "@/lib/dropship";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { DsCard } from "@/ui/ds-card";
import { Empty, Failed, Field, Header, Loading, Pill, T, useDebounced } from "@/ui/kit";

const SIZE = 40;

export default function DsProducts() {
  const { t } = useLang();
  const [text, setText] = useState("");
  const word = useDebounced(text.trim());
  const [cat, setCat] = useState<string | null>(null);
  // a ready list instead of the full catalogue: best selling, best profit, new, or a collection
  const [pick, setPick] = useState<string>("all");
  const { data: collections } = useCollections();
  const mode: DropshipListMode | null = pick === "all" ? null : pick.startsWith("c:") ? "collection" : (pick as DropshipListMode);
  const picked = useQuery({
    queryKey: ["dropship-list", pick],
    enabled: !!mode,
    staleTime: 5 * 60_000,
    queryFn: () => listDropshipList(supabase, mode!, { collection: pick.startsWith("c:") ? pick.slice(2) : undefined }),
  });
  const { main } = useMainCategories();
  const { data: all } = useCategories();
  // a main category holds its sub-categories' products too
  const ids = cat ? [cat, ...(all ?? []).filter((c) => c.parent_id === cat).map((c) => c.id)] : [];
  const inCat = useQuery({
    queryKey: ["dropship-catalog-cat", cat, word],
    enabled: !!cat,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const lists = await Promise.all(ids.map((id) => listDropshipCatalog(supabase, { search: word || undefined, category: id, limit: 500 })));
      const seen = new Set<string>();
      return lists.flat().filter((p) => (seen.has(p.product_id) ? false : (seen.add(p.product_id), true))) as DropshipCatalogItem[];
    },
  });
  const q = useInfiniteQuery({
    queryKey: ["dropship-catalog", word],
    enabled: !cat,
    queryFn: ({ pageParam }) => listDropshipCatalog(supabase, { search: word || undefined, limit: SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (page, all) => (page.length === SIZE ? all.length * SIZE : undefined),
    staleTime: 5 * 60_000,
  });
  const list = mode
    ? (picked.data ?? []).filter((p) => !word || productMatchesSearch({ name: p.name }, word))
    : cat ? inCat.data ?? [] : q.data?.pages.flat() ?? [];
  const total = mode || cat ? list.length : Number(list[0]?.total ?? 0);
  const loading = mode ? picked.isLoading : cat ? inCat.isLoading : q.isLoading;
  const failed = mode ? picked.isError : cat ? inCat.isError : q.isError;
  const retry = () => void (mode ? picked.refetch() : cat ? inCat.refetch() : q.refetch());
  const lists = [
    { v: "all", label: t("All") },
    { v: "trending", label: `🔥 ${t("Selling most")}` },
    { v: "profit", label: `💰 ${t("Best profit")}` },
    { v: "new", label: `🆕 ${t("New")}` },
    ...(collections ?? []).map((c) => ({ v: `c:${c.id}`, label: `${c.emoji ? `${c.emoji} ` : ""}${c.name}` })),
  ];
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("Products to sell")} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
        <Field placeholder={t("Search products")} value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" style={{ backgroundColor: C.white }} />
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 10 }}>
          {lists.map((x) => <Pill key={x.v} label={x.label} on={pick === x.v} onPress={() => { setPick(x.v); setCat(null); }} />)}
        </ScrollView>
      </View>
      {main.length && pick === "all" ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 10 }}>
            <Pill soft label={t("All categories")} on={!cat} onPress={() => setCat(null)} />
            {main.map((c) => <Pill soft key={c.id} label={c.name} on={cat === c.id} onPress={() => setCat(c.id)} />)}
          </ScrollView>
        </View>
      ) : null}
      <FlatList
        data={list}
        numColumns={2}
        keyExtractor={(p) => p.product_id}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ padding: 16, paddingTop: 2, gap: 10, paddingBottom: 28 }}
        onEndReached={() => { if (!mode && !cat && q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={mode ? picked.isRefetching : cat ? inCat.isRefetching : q.isRefetching && !q.isFetchingNextPage} tintColor={C.pri} onRefresh={retry} />}
        ListHeaderComponent={total ? <T z={13} c={C.mut}>{total === 1 ? t("1 product") : t("{n} products", { n: total })}</T> : undefined}
        ListEmptyComponent={loading ? <Loading /> : failed ? <Failed onRetry={retry} /> : <Empty title={t("No products found")} text={word ? t("Try another word.") : mode === "trending" ? t("Nothing sold in the last 30 days yet.") : mode === "new" ? t("No new products in the last 2 weeks.") : mode || cat ? t("Nothing to sell in this category yet.") : t("No products yet. KMO is adding them.")} />}
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
        // a single card in the last row keeps its half width
        renderItem={({ item }) => <View style={{ flex: 1, maxWidth: "48.6%" }}><DsCard p={item} /></View>}
      />
    </View>
  );
}
