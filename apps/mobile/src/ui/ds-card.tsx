import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import type { DropshipCatalogItem } from "@kmo/shared/api";
import { useLang } from "@/lib/i18n";
import { C, rs, S } from "@/lib/theme";
import { Photo, T, Tag } from "./kit";

/** A product as a dropshipper sees it: what they can earn comes first. */
export function DsCard({ p, width }: { p: DropshipCatalogItem; width?: number }) {
  const { t } = useLang();
  const router = useRouter();
  const earn = Number(p.price) - Number(p.dropship_price);
  const out = p.stock_quantity !== null && p.stock_quantity <= 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ${t("Earn {n}", { n: rs(earn) })}`} onPress={() => router.push({ pathname: "/ds/product/[id]", params: { id: p.product_id } })}
      style={({ pressed }) => [S.box, { padding: 8, gap: 8, width, flex: width ? undefined : 1, opacity: pressed ? 0.7 : 1 }]}>
      <View>
        <Photo url={p.image_url} width={400} style={{ width: "100%", aspectRatio: 1, borderRadius: 18, opacity: out ? 0.5 : 1 }} />
        {out ? <View style={{ position: "absolute", left: 8, top: 8 }}><Tag kind="danger" label={t("Out of stock")} /></View> : null}
      </View>
      <View style={{ paddingHorizontal: 4, paddingBottom: 4, gap: 2 }}>
        <T w="s" z={14} numberOfLines={2} style={{ minHeight: 40 }}>{p.name}</T>
        <T z={13} c={C.mut}>{t("Your cost {n}", { n: rs(p.dropship_price) })}</T>
        {earn > 0 ? <T w="x" z={16} c={C.ok}>{t("Earn {n}", { n: rs(earn) })}</T> : null}
      </View>
    </Pressable>
  );
}
