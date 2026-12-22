import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { promotionProductFilter } from "@kmo/shared/api";
import { productPage, promotions } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useCartCount, useCategories } from "@/lib/shop";
import { C, S } from "@/lib/theme";
import { Btn, Empty, Failed, Field, Header, IconBtn, Loading, Pill, T } from "@/ui/kit";
import { Sheet } from "@/ui/overlay";
import { GridSkeleton, ProductCard, useCardWidth } from "@/ui/product-card";

type Sort = "newest" | "price_asc" | "price_desc";
const SORTS: [Sort, string][] = [
  ["newest", "Newest"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
];

export default function List() {
  const params = useLocalSearchParams<{ cat?: string; sale?: string; promo?: string }>();
  const router = useRouter();
  const { t } = useLang();
  const { bottom } = useSafeAreaInsets();
  const count = useCartCount();
  const w = useCardWidth();
  const { data: cats, isLoading: catsLoading } = useCategories();
  const { data: promos, isLoading: promosLoading } = useQuery({ queryKey: ["promotions"], queryFn: promotions });

  const [slug, setSlug] = useState(params.cat ?? "");
  const [sale, setSale] = useState(params.sale === "1");
  const [sort, setSort] = useState<Sort>("newest");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ sale, sort, min, max });

  const promo = params.promo ? promos?.find((p) => p.id === params.promo) : undefined;
  const cat = cats?.find((c) => c.slug === slug);
  const mainId = cat ? (cat.parent_id ?? cat.id) : "";
  const main = cats?.find((c) => c.id === mainId);
  const subs = (cats ?? [])
    .filter((c) => (mainId ? c.parent_id === mainId : !c.parent_id))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const waiting = (!!slug && catsLoading) || (!!params.promo && promosLoading);

  const q = useInfiniteQuery({
    queryKey: ["list", cat?.id, sale, sort, min, max, promo?.id],
    queryFn: ({ pageParam }) =>
      productPage(
        {
          ...(promo ? promotionProductFilter(promo) : { categoryId: cat?.id }),
          onSale: sale,
          sort,
          minPrice: min ? Number(min) : undefined,
          maxPrice: max ? Number(max) : undefined,
        },
        pageParam,
      ),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.products.length && all.length * 24 < last.total ? all.length * 24 : undefined),
    enabled: !waiting,
  });
  const items = [...new Map((q.data?.pages ?? []).flatMap((p) => p.products).map((p) => [p.id, p])).values()];
  const total = q.data?.pages.at(-1)?.total ?? 0;
  const filters = Number(sale && params.sale !== "1") + Number(sort !== "newest") + Number(!!min || !!max);
  const title = promo?.title ?? (main ? t(main.name) : sale ? t("On sale") : t("All products"));
  const clear = () => {
    setSale(params.sale === "1");
    setSort("newest");
    setMin("");
    setMax("");
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header title={title} right={<IconBtn icon="cart" label={t("Cart")} solid badge={count} onPress={() => router.navigate("/cart")} />} />
      <FlatList
        data={items}
        numColumns={2}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: bottom + 24 }}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
        }}
        renderItem={({ item }) => <ProductCard p={item} width={w} />}
        ListHeaderComponent={
          <View style={{ gap: 8, paddingBottom: 2 }}>
            <View style={S.between}>
              <T c={C.mut}>{q.data ? t("{n} items", { n: total }) : " "}</T>
              <Btn
                kind="soft"
                icon="tune"
                label={filters ? `${t("Filter and sort")} (${filters})` : t("Filter and sort")}
                onPress={() => {
                  setDraft({ sale, sort, min, max });
                  setOpen(true);
                }}
                style={{ minHeight: 44, backgroundColor: C.white, paddingHorizontal: 15 }}
              />
            </View>
            {!promo && subs.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 4 }}>
                <Pill label={t("All")} on={cat?.id === main?.id} onPress={() => setSlug(main?.slug ?? "")} />
                {subs.map((c) => <Pill key={c.id} label={t(c.name)} on={c.slug === slug} onPress={() => setSlug(c.slug)} />)}
              </ScrollView>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          q.isError ? (
            <Failed onRetry={() => void q.refetch()} />
          ) : q.isLoading || waiting ? (
            <GridSkeleton n={6} />
          ) : (
            <Empty title={t("Nothing here yet")} text={filters ? t("Try clearing a filter.") : t("New products are added every day.")} action={filters ? t("Clear filters") : undefined} onPress={clear} />
          )
        }
        ListFooterComponent={q.isFetchingNextPage ? <Loading /> : undefined}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Filter and sort")}>
        <T w="s" z={14} c={C.mut}>{t("Sort by")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {SORTS.map(([k, l]) => <Pill key={k} soft label={t(l)} on={draft.sort === k} onPress={() => setDraft({ ...draft, sort: k })} />)}
        </View>
        <T w="s" z={14} c={C.mut}>{t("Price")}</T>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={S.flex}>
            <Field placeholder={t("From Rs.")} inputMode="numeric" value={draft.min} onChangeText={(v) => setDraft({ ...draft, min: v.replace(/\D/g, "") })} />
          </View>
          <View style={S.flex}>
            <Field placeholder={t("To Rs.")} inputMode="numeric" value={draft.max} onChangeText={(v) => setDraft({ ...draft, max: v.replace(/\D/g, "") })} />
          </View>
        </View>
        <T w="s" z={14} c={C.mut}>{t("Show only")}</T>
        <View style={{ flexDirection: "row" }}>
          <Pill soft label={t("On sale")} on={draft.sale} onPress={() => setDraft({ ...draft, sale: !draft.sale })} />
        </View>
        <Btn
          label={t("Show items")}
          onPress={() => {
            setSale(draft.sale);
            setSort(draft.sort);
            setMin(draft.min);
            setMax(draft.max);
            setOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}
