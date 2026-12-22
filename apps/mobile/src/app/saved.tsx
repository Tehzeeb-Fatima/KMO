import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { useAuth } from "@kmo/shared/auth";
import { mainImageUrl } from "@kmo/shared/lib/product-image";
import { cardPricing } from "@kmo/shared/lib/promotion-pricing";
import { useLang } from "@/lib/i18n";
import { usePricing, useSaved } from "@/lib/shop";
import { C, rs } from "@/lib/theme";
import { Empty, Failed, Loading, Page, Photo, T } from "@/ui/kit";
import { Heart, useCardWidth } from "@/ui/product-card";

export default function Saved() {
  const router = useRouter();
  const { t } = useLang();
  const { loading } = useAuth();
  const { list } = useSaved();
  const pricing = usePricing();
  const w = useCardWidth();
  const items = (list.data ?? []).filter((i) => i.products);
  return (
    <Page title={t("Saved items")}>
      {loading || list.isLoading ? (
        <Loading />
      ) : list.isError ? (
        <Failed onRetry={() => void list.refetch()} />
      ) : !items.length ? (
        <Empty title={t("Nothing saved yet")} text={t("Tap the heart on a product to keep it here.")} action={t("Start shopping")} onPress={() => router.replace("/")} />
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {items.map(({ id, products: p }) => {
            const c = cardPricing({ id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: Number(p.price), compareAtPrice: p.compare_at_price === null ? null : Number(p.compare_at_price) }, pricing);
            return (
              <View key={id} style={{ width: w, backgroundColor: C.white, borderRadius: 20, overflow: "hidden" }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ${rs(c.price)}`} onPress={() => router.push({ pathname: "/product/[slug]", params: { slug: p.slug } })}>
                  <Photo url={mainImageUrl(p.product_images)} width={400} style={{ width: w, height: w }} />
                  <View style={{ padding: 11 }}>
                    <T w="mono" z={12} c={C.mut} numberOfLines={1}>{p.vendors?.store_name ?? " "}</T>
                    <T w="m" z={14} numberOfLines={2} style={{ minHeight: 40, marginVertical: 3 }}>{p.name}</T>
                    <T w="x" z={16} c={C.pri}>{rs(c.price)}</T>
                  </View>
                </Pressable>
                <Heart id={p.id} name={p.name} style={{ position: "absolute", right: 4, top: 4 }} />
              </View>
            );
          })}
        </View>
      )}
    </Page>
  );
}
