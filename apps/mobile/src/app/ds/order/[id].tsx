import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";
import { cancelDropshipOrder, courierStatusLabel, getDropshipOrderProgress, setDropshipShipAs, TRACK_BASE_URL } from "@kmo/shared/api";
import { canCancelDs, DS_STATUS, senderLabel, toPay, useDsOrders, useMe } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useItemPhotos } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, dayTime, rs, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Btn, Empty, Failed, Line, Loading, Note, Page, Photo, T, Tag } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Option } from "@/ui/partner";

const FLOW = ["pending", "confirmed", "processing", "ready_to_ship", "shipped", "out_for_delivery", "delivered"];

export default function DsOrderPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLang();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useDsOrders();
  const o = q.data?.find((x) => x.id === id);
  const photo = useItemPhotos(o ? [{ order_items: o.dropship_order_items }] : []);
  const way = useQuery({ queryKey: ["my-dropship-progress", id], queryFn: () => getDropshipOrderProgress(supabase, id), enabled: o?.status === "approved" });
  const [ask, setAsk] = useState(false);
  const me = useMe().data;
  const storeName = me?.store_name || me?.business_name || null;
  const rename = useMutation({
    mutationFn: (v: "kmo" | "store") => setDropshipShipAs(supabase, id, v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-dropship-orders"] }),
    onError: (e) => toast(t(friendlyError(e))),
  });
  const cancel = useMutation({
    mutationFn: () => cancelDropshipOrder(supabase, id),
    onSuccess: async () => {
      setAsk(false);
      await qc.invalidateQueries({ queryKey: ["my-dropship-orders"] });
      toast(t("Order cancelled"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });

  if (!o)
    return (
      <Page title={t("Order")}>
        {q.isPending || q.isFetching ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={t("Order not found")} action={t("Orders")} onPress={() => router.replace("/ds/orders")} />}
      </Page>
    );

  // one order can travel as more than one parcel
  const parcels = way.data ?? [];
  const live = parcels.filter((p) => p.status !== "cancelled" && p.status !== "returned");
  const at = live.length ? Math.min(...live.map((p) => FLOW.indexOf(p.status))) : -1;
  const back = parcels.length > 0 && !live.length;
  const steps: [string, boolean][] = [
    ["Sent to KMO", true],
    ["Accepted by KMO", o.status === "approved"],
    ["Packed", at >= 3],
    ["With the courier", at >= 4],
    ["Delivered", at >= 6],
  ];
  const tag = DS_STATUS[o.status];
  const copy = (x: string) => void Clipboard.setStringAsync(x).then(() => toast(t("Copied")));

  return (
    <Page title={o.order_number} onRefresh={() => Promise.all([q.refetch(), way.refetch()])}>
      <Box style={{ gap: 4 }}>
        <T z={13} c={C.mut}>{dayTime(o.created_at)}</T>
        <T w="x" z={24} accessibilityRole="header">{back ? t(parcels.some((p) => p.status === "returned") ? "Returned" : "Cancelled") : at >= 6 ? t("Delivered") : t(tag.label)}</T>
        {o.status === "approved" || canCancelDs(o) ? (
          back ? null : (
            <View style={{ gap: 2, marginTop: 10 }}>
              {steps.map(([label, on], i) => (
                <View key={label} style={[S.row, { gap: 12, minHeight: 38 }]}>
                  <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: on ? C.pri : C.bg, alignItems: "center", justifyContent: "center" }}>{on ? <Icon n="check" s={15} c={C.white} w={2.6} /> : <T z={12} c={C.mut}>{i + 1}</T>}</View>
                  <T w={on ? "b" : "r"} c={on ? C.ink : C.mut}>{t(label)}</T>
                </View>
              ))}
            </View>
          )
        ) : null}
      </Box>
      {o.status === "awaiting_payment" ? (
        <Box title={t("Send {n} to KMO", { n: rs(toPay(o)) })} style={{ gap: 10 }}>
          <T c={C.mut}>{t("Pay KMO, then send us a message with order number {n}. The order moves when we get the payment.", { n: o.order_number })}</T>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Btn kind="soft" icon="copy" label={t("Copy number")} onPress={() => copy(o.order_number)} style={{ flex: 1, paddingHorizontal: 10 }} />
            <Btn icon="chat" label={t("Message")} onPress={() => router.push("/messages")} style={{ flex: 1, paddingHorizontal: 10 }} />
          </View>
        </Box>
      ) : null}
      {o.status === "rejected" ? <Note kind="bad">{o.admin_note || t("KMO could not accept this order. Message us to know more.")}</Note> : null}
      {parcels.map((p, i) => (p.courier_tracking_id || p.courier_live_status) ? (
        <Box key={i} title={parcels.length > 1 ? t("Parcel {n}", { n: i + 1 }) : t("Courier")} style={{ gap: 8 }}>
          {p.courier_live_status ? <Tag label={t(courierStatusLabel(p.courier_live_status) || "On the way")} /> : null}
          {p.courier_tracking_id ? <><Line k={t("Tracking number")} v={p.courier_tracking_id} /><Btn kind="soft" icon="copy" label={t("Copy for your customer")} onPress={() => copy(p.courier_tracking_id!)} /></> : null}
        </Box>
      ) : null)}
      {o.track_code && o.status !== "rejected" && o.status !== "cancelled" ? (
        <Box title={t("Tracking for your customer")} style={{ gap: 10 }}>
          <T z={13} c={C.mut}>{t("Your customer can see where the parcel is. It shows no KMO prices.")}</T>
          <T selectable z={14} c={C.pri}>{TRACK_BASE_URL + o.track_code}</T>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn kind="soft" icon="copy" label={t("Copy")} onPress={() => copy(TRACK_BASE_URL + o.track_code)} style={{ flex: 1, paddingHorizontal: 10 }} />
            <Btn
              icon="chat"
              label={t("Send to customer")}
              onPress={() => {
                const phone = o.customer_phone.replace(/\D/g, "").replace(/^0/, "92");
                const msg = `${t("Track your order {n} here:", { n: o.order_number })}\n${TRACK_BASE_URL}${o.track_code}`;
                void Linking.openURL(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`);
              }}
              style={{ flex: 1.4, paddingHorizontal: 10 }}
            />
          </View>
        </Box>
      ) : null}
      <Box title={t("Name on the parcel")} style={{ gap: 4 }}>
        {canCancelDs(o) ? (
          <>
            <Option first on={o.ship_as !== "store"} label="Karachi Mart Online" onPress={() => o.ship_as === "store" && rename.mutate("kmo")} />
            <Option on={o.ship_as === "store"} label={storeName || t("Your store name")} text={storeName ? undefined : t("Add your store name in My store first")} onPress={() => (storeName ? o.ship_as !== "store" && rename.mutate("store") : router.push("/ds/store"))} />
          </>
        ) : (
          <T w="b">{o.ship_as === "store" ? o.sender_name || storeName : senderLabel("kmo", null)}</T>
        )}
        {o.source === "store" ? <T z={13} c={C.mut}>{t("This order came from your store page.")}</T> : null}
      </Box>
      <Box title={t("Products")}>
        {o.dropship_order_items.map((i, n) => (
          <View key={i.id} style={[S.row, { gap: 12, paddingVertical: 9 }, n > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Photo url={photo(i)} width={160} style={{ width: 62, height: 62, borderRadius: 16 }} />
            <View style={S.flex}>
              <T w="s">{i.product_name}</T>
              {i.variant_label ? <T w="b" z={14} c={C.pri}>{i.variant_label}</T> : null}
              <T z={13} c={C.mut}>{t("Sold for {a}, cost {b}", { a: rs(i.sell_price), b: rs(i.dropship_price) })}</T>
            </View>
            <T w="x" z={18}>× {i.quantity}</T>
          </View>
        ))}
      </Box>
      <Box title={t("Your customer")} style={{ gap: 3 }}>
        <T w="b">{o.customer_name}</T>
        <T c={C.mut} selectable>{o.customer_phone}</T>
        <T c={C.mut} selectable>{[o.address_line, o.area, o.city].filter(Boolean).join(", ")}</T>
        {o.notes ? <T z={13} c={C.mut}>{o.notes}</T> : null}
      </Box>
      <Box title={t("Your money")}>
        <Line k={t("Your sale")} v={rs(o.sale_amount)} />
        {Number(o.customer_delivery) > 0 ? <Line k={t("Delivery from customer")} v={rs(o.customer_delivery)} /> : null}
        <Line k={t("Your cost")} v={`- ${rs(o.cost_amount)}`} />
        <Line k={t("KMO delivery")} v={Number(o.delivery_fee) > 0 ? `- ${rs(o.delivery_fee)}` : t("Free")} />
        {Number(o.commission_amount) > 0 ? <Line k={t("KMO commission ({n}%)", { n: Number(o.commission_rate) })} v={`- ${rs(o.commission_amount)}`} /> : null}
        <Line strong k={t("You earn")} v={rs(o.profit)} color={Number(o.profit) >= 0 ? C.ok : C.bad} />
        <T z={13} c={C.mut} style={{ marginTop: 6 }}>{o.payment_method === "cod" ? t("The courier collects {n}. Your profit is added after delivery.", { n: rs(o.cod_amount) }) : t("Your customer paid you in advance.")}</T>
      </Box>
      {canCancelDs(o) ? <Btn kind="danger" label={t("Cancel order")} onPress={() => setAsk(true)} /> : null}
      <Sheet open={ask} onClose={() => setAsk(false)} title={t("Cancel this order?")}>
        <T c={C.mut}>{t("You can cancel until KMO accepts it. If you already sent money, message KMO.")}</T>
        <Btn kind="danger" label={t("Yes, cancel order")} busy={cancel.isPending} onPress={() => cancel.mutate()} />
        <Btn kind="soft" label={t("Go back")} onPress={() => setAsk(false)} />
      </Sheet>
    </Page>
  );
}
