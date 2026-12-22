import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, View, processColor, useWindowDimensions } from "react-native";
import { mainImageUrl } from "@kmo/shared/lib/product-image";
import { cardStats } from "@kmo/shared/lib/product-stats";
import { cardPricing, type PromotionForPricing } from "@kmo/shared/lib/promotion-pricing";
import { colourCards, colourImageUrl, isColourOption, knownSwatch, optionGroups } from "@kmo/shared/lib/variant-options";
import type { Product } from "@/lib/catalog";
import { useLang } from "@/lib/i18n";
import { useAddToCart, usePricing, useSaleTag, useSaved } from "@/lib/shop";
import { C, rs, S } from "@/lib/theme";
import { Icon } from "./icon";
import { Photo, T, tap } from "./kit";
import { useToast } from "./overlay";

const inStock = (q: number | null) => q === null || q > 0;

export function priceOf(p: Product, pricing: PromotionForPricing[]) {
  const cp = cardPricing(
    { id: p.id, vendorId: p.vendor_id, categoryId: p.category_id, price: Number(p.price), compareAtPrice: p.compare_at_price === null ? null : Number(p.compare_at_price) },
    pricing,
  );
  const was = cp.compareAtPrice && cp.compareAtPrice > cp.price ? cp.compareAtPrice : null;
  return { price: cp.price, was, off: was ? Math.round((1 - cp.price / was) * 100) : 0 };
}

/** A round colour dot: the real colour when its name is known, otherwise a
 *  small piece of that colour's own photo. */
export function Swatch({ name, p, size = 13, ring }: { name: string; p: Pick<Product, "product_images" | "product_variants">; size?: number; ring?: boolean }) {
  const css = name.trim().toLowerCase().replace(/[\s-]+/g, "");
  const listed = knownSwatch(name);
  const solid = listed && !listed.includes("gradient") ? listed : !listed && Platform.OS !== "web" && processColor(css) != null ? css : null;
  const photo = solid ? undefined : colourImageUrl(p.product_variants, p.product_images, name);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        backgroundColor: solid ?? "#d9d4d0",
        borderWidth: ring ? 2 : 1,
        borderColor: ring ? C.white : "#0000001f",
      }}
    >
      {photo ? <Photo url={photo} width={160} style={{ width: "100%", height: "100%" }} /> : null}
    </View>
  );
}

/** The product's colours as dots to choose from. */
export function ColourDots({ p, names, value, onPick }: { p: Pick<Product, "product_images" | "product_variants">; names: string[]; value: string | null; onPick: (name: string) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginLeft: -5 }}>
      {names.map((n) => (
        <Pressable
          key={n}
          accessibilityRole="button"
          accessibilityLabel={n}
          accessibilityState={{ selected: n === value }}
          onPress={() => { tap(); onPick(n); }}
          style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <View style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: n === value ? C.pri : "transparent", alignItems: "center", justifyContent: "center" }}>
            <Swatch name={n} p={p} size={28} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

export function Heart({ id, name, style, big }: { id: string; name: string; style?: object; big?: boolean }) {
  const { has, toggle } = useSaved();
  const on = has(id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Save ${name}`}
      accessibilityState={{ selected: on }}
      disabled={toggle.isPending}
      onPress={() => toggle.mutate(id)}
      style={[{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }, style]}
    >
      <View style={{ width: big ? 44 : 34, height: big ? 44 : 34, borderRadius: 22, backgroundColor: big ? C.white : "#fffffff0", alignItems: "center", justifyContent: "center" }}>
        <Icon n="heart" s={20} c={on ? C.acc : C.pri} fill={on ? C.acc : "none"} />
      </View>
    </Pressable>
  );
}

export function ProductCard({ p, width, colour }: { p: Product; width: number; colour?: string | null }) {
  const router = useRouter();
  const pricing = usePricing();
  const add = useAddToCart();
  const toast = useToast();
  const { t } = useLang();
  const { price, was, off } = priceOf(p, pricing);
  const tag = useSaleTag();
  const groups = optionGroups(p.product_variants);
  const colours = groups.filter(([n]) => isColourOption(n)).flatMap(([, v]) => v);
  const variant = p.product_variants.find((v) => inStock(v.stock_quantity));
  const out = p.product_variants.length ? !variant : !inStock(p.stock_quantity);
  const { rating, soldBadge } = cardStats(p);
  const image = (colour && colourImageUrl(p.product_variants, p.product_images, colour)) || mainImageUrl(p.product_images);
  const open = () => router.push({ pathname: "/product/[slug]", params: { slug: p.slug, ...(colour ? { colour } : {}) } });

  const quickAdd = () => {
    // something to choose first: that happens on the product's own page
    if (p.product_variants.length > 1) return open();
    add.mutate({ productId: p.id, variantId: variant?.id ?? null, qty: 1 }, { onSuccess: () => toast(t("Added to cart")) });
  };

  return (
    <View style={{ width, backgroundColor: C.white, borderRadius: 20, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ${rs(price)}`} onPress={open} style={{ flexGrow: 1 }}>
        <Photo url={image} width={400} style={{ width, height: width }} />
        {off ? (
          <View style={{ position: "absolute", left: 9, top: 9, maxWidth: width - 58, backgroundColor: C.acc, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3 }}>
            <T w="b" z={12.5} c={C.white} numberOfLines={1}>-{off}%{tag ? ` ${tag}` : ""}</T>
          </View>
        ) : null}
        <View style={{ paddingHorizontal: 11, paddingTop: 9 }}>
          <T w="mono" z={12} c={C.mut} numberOfLines={1}>{p.vendors?.store_name ?? " "}</T>
          <T w="m" z={14} numberOfLines={2} style={{ minHeight: 40, marginVertical: 3 }}>{colour ? `${p.name} – ${colour}` : p.name}</T>
          {rating || soldBadge ? (
            <View style={[S.row, { gap: 4, marginBottom: 2 }]}>
              {rating ? <><Icon n="star" s={13} c="#d99a1c" fill="#f0b23e" /><T z={12} c={C.mut}>{rating.toFixed(1)}</T></> : null}
              {soldBadge ? <T z={12} c={C.mut}>{rating ? "· " : ""}{soldBadge} {t("sold")}</T> : null}
            </View>
          ) : null}
          <View style={[S.row, { flexWrap: "wrap", columnGap: 7, alignItems: "baseline" }]}>
            <T w="x" z={16} c={C.pri}>{rs(price)}</T>
            {was ? <T z={13} c={C.mut} style={{ textDecorationLine: "line-through" }}>{rs(was)}</T> : null}
          </View>
        </View>
      </Pressable>
      <Heart id={p.id} name={p.name} style={{ position: "absolute", right: 4, top: 4 }} />
      <View style={[S.between, { paddingLeft: 11, paddingRight: 4, paddingBottom: 4 }]}>
        {out ? (
          <T w="s" z={12.5} c={C.bad}>{t("Out of stock")}</T>
        ) : colours.length > 1 ? (
          <View style={[S.row, { gap: 4 }]} accessibilityLabel={`${colours.length} colours`}>
            {colours.slice(0, 4).map((c) => <Swatch key={c} name={c} p={p} />)}
            {colours.length > 4 ? <T z={12} c={C.mut}>+{colours.length - 4}</T> : null}
          </View>
        ) : (
          <View style={{ backgroundColor: C.tint, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}><T w="mono" z={12} c={C.pri}>COD</T></View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add ${p.name} to cart`}
          disabled={out || add.isPending}
          onPress={quickAdd}
          style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: out ? 0.3 : pressed ? 0.7 : 1 })}
        >
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.pri, alignItems: "center", justifyContent: "center" }}>
            <Icon n="plus" s={20} c={C.white} />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/** Width of one card in the two-column grid. */
export function useCardWidth() {
  const { width } = useWindowDimensions();
  return Math.floor((Math.min(width, 600) - 32 - 10) / 2);
}

export function Grid({ items }: { items: { p: Product; colour?: string | null }[] }) {
  const w = useCardWidth();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {items.map(({ p, colour }) => <ProductCard key={p.id + (colour ?? "")} p={p} colour={colour} width={w} />)}
    </View>
  );
}

/** A store shows each colour that has its own photo as its own card, as on the website. */
export function byColour(list: Product[]): { p: Product; colour: string | null }[] {
  return list.flatMap((p): { p: Product; colour: string | null }[] => {
    const cards = colourCards(p.product_variants, p.product_images);
    return cards.length ? cards.map((c) => ({ p, colour: c.colour })) : [{ p, colour: null }];
  });
}

export function GridSkeleton({ n = 4 }: { n?: number }) {
  const w = useCardWidth();
  return (
    <View accessibilityLabel="Loading" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: w, height: w + 138, borderRadius: 20, backgroundColor: C.white, overflow: "hidden" }}>
          <View style={{ height: w, backgroundColor: C.photo }} />
          <View style={{ margin: 12, height: 12, width: "80%", borderRadius: 6, backgroundColor: C.photo }} />
          <View style={{ marginHorizontal: 12, height: 14, width: "45%", borderRadius: 6, backgroundColor: C.tint2 }} />
        </View>
      ))}
    </View>
  );
}
