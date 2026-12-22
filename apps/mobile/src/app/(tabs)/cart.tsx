import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { removeCartItem, updateCartItemQuantity, type CartItemWithProduct } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { KARACHI_FREE_DELIVERY_MIN } from "@kmo/shared/lib/delivery";
import { mainImageUrl } from "@kmo/shared/lib/product-image";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { linePrice, useCart, useCartPhotos, usePricing } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { orderTotals } from "@/lib/totals";
import { Box, Btn, Empty, Failed, Footer, Header, IconBtn, Line, Loading, Photo, Qty, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";

export const lineStock = (i: CartItemWithProduct) => (i.product_variants ? i.product_variants.stock_quantity : i.products.stock_quantity);

export default function Cart() {
  const router = useRouter();
  const { t } = useLang();
  const { user, loading } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const cart = useCart();
  const pricing = usePricing();
  const key = ["cart", user?.id];
  const items = cart.data ?? [];
  const photos = useCartPhotos(items);

  // the number changes at once; a failure puts it back
  const change = useMutation({
    mutationFn: ({ id, n }: { id: string; n: number }) => (n > 0 ? updateCartItemQuantity(supabase, id, n) : removeCartItem(supabase, id)),
    onMutate: async ({ id, n }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<CartItemWithProduct[]>(key);
      qc.setQueryData<CartItemWithProduct[]>(key, (o) => (o ?? []).flatMap((i) => (i.id !== id ? [i] : n > 0 ? [{ ...i, quantity: n }] : [])));
      return { before };
    },
    onError: (e, _, c) => {
      qc.setQueryData(key, c?.before);
      toast(friendlyError(e));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["cart"] }),
  });

  if (!items.length) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Header back={false} title={t("Cart")} />
        {loading || cart.isLoading ? (
          <Loading />
        ) : cart.isError ? (
          <Failed onRetry={() => void cart.refetch()} />
        ) : (
          <Empty title={t("Your cart is empty")} text={t("Add something you like and it will wait for you here.")} action={t("Start shopping")} onPress={() => router.navigate("/")} />
        )}
      </View>
    );
  }

  const sums = orderTotals({ items, promotions: pricing });
  const short = KARACHI_FREE_DELIVERY_MIN - sums.subtotal;
  const problem = items.some((i) => { const s = lineStock(i); return s !== null && i.quantity > s; });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={`${t("Cart")} (${items.reduce((n, i) => n + i.quantity, 0)})`} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 6, gap: 10 }}>
        <Box style={{ gap: 9, paddingVertical: 13 }}>
          <T w="s" z={14} c={short > 0 ? C.ink : C.ok}>
            {short > 0 ? t("Add {n} more for free delivery in Karachi", { n: rs(short) }) : t("Free delivery in Karachi on this order")}
          </T>
          <View style={{ height: 7, borderRadius: 4, backgroundColor: C.tint2, overflow: "hidden" }}>
            <View style={{ height: 7, borderRadius: 4, width: `${Math.min(100, (sums.subtotal / KARACHI_FREE_DELIVERY_MIN) * 100)}%`, backgroundColor: short > 0 ? C.acc : C.ok }} />
          </View>
        </Box>
        {sums.stores.map((s) => (
          <Box key={s.id} style={{ gap: 14 }}>
            <T w="mono" z={13} c={C.mut}>{s.name}</T>
            {items.filter((i) => i.products.vendor_id === s.id).map((i) => {
              const stock = lineStock(i);
              return (
                <View key={i.id} style={{ flexDirection: "row", gap: 12 }}>
                  <Photo url={(i.variant_id && photos?.[i.variant_id]) || mainImageUrl(i.products.product_images)} width={200} style={{ width: 84, height: 92, borderRadius: 16 }} />
                  <View style={[S.flex, { gap: 3 }]}>
                    <View style={{ flexDirection: "row", gap: 4 }}>
                      <T w="s" numberOfLines={2} style={S.flex}>{i.products.name}</T>
                      <View style={{ marginTop: -10, marginRight: -10 }}>
                        <IconBtn icon="trash" label={`${t("Remove")} ${i.products.name}`} size={19} color={C.mut} onPress={() => change.mutate({ id: i.id, n: 0 })} />
                      </View>
                    </View>
                    {i.product_variants ? <T z={13} c={C.mut}>{i.product_variants.option_value}</T> : null}
                    {stock !== null && i.quantity > stock ? (
                      <T w="s" z={13} c={C.bad}>{stock > 0 ? t("Only {n} left", { n: stock }) : t("Out of stock")}</T>
                    ) : null}
                    <View style={[S.between, { flexWrap: "wrap", gap: 6 }]}>
                      <Qty n={i.quantity} max={stock} label={i.products.name} set={(n) => change.mutate({ id: i.id, n })} />
                      <T w="b" c={C.pri}>{rs(linePrice(i) * i.quantity)}</T>
                    </View>
                  </View>
                </View>
              );
            })}
          </Box>
        ))}
        <Box>
          <Line k={t("Subtotal")} v={rs(sums.subtotal)} />
          {sums.promotion ? <Line k={t("Offer")} v={`- ${rs(sums.promotion)}`} color={C.ok} /> : null}
          <Line k={t("Delivery")} v={t("At checkout")} color={C.mut} />
          <Line strong k={t("Total")} v={rs(sums.total)} />
        </Box>
      </ScrollView>
      <Footer tabs>
        <Btn label={t("Checkout")} right={rs(sums.total)} disabled={problem} onPress={() => router.push("/checkout")} style={{ flex: 1 }} />
      </Footer>
    </View>
  );
}
