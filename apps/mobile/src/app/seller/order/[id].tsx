import { useMutation, useQuery } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { courierStatusLabel, getReturnPhotoUrls, notifyAdmins, requestCourierBooking, RETURN_STATUS_LABEL, syncCourierStatuses, updateOrderStatus, type VendorOrderRow } from "@kmo/shared/api";
import { ORDER_STATUS_FLOW, ORDER_STATUS_META } from "@kmo/shared/lib/order-status";
import type { OrderStatus } from "@kmo/shared/types";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { bucketOf, buyer, canBook, isKmo, orderTag, useItemPhotos, useRefreshOrders, useVendorOrders } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, dayTime, rs, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Btn, Empty, Failed, Line, Loading, Note, Page, Photo, T, Tag } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Option } from "@/ui/partner";

const HEAD: Record<string, string> = { new: "New order", pack: "Pack this order", packed: "Ready for the courier", way: "On its way", done: "Delivered", off: "Closed" };
const DO: Record<string, string> = { confirmed: "Confirmed", processing: "Being prepared", ready_to_ship: "Packed, ready to ship", shipped: "Handed to the courier", out_for_delivery: "Out for delivery", delivered: "Delivered" };
const STEPS: [string, number][] = [["New", 0], ["Packed", 3], ["Courier", 4], ["Delivered", 6]];

export default function SellerOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLang();
  const router = useRouter();
  const toast = useToast();
  const refresh = useRefreshOrders();
  const q = useVendorOrders();
  const o = q.data?.find((x) => x.id === id);
  const photo = useItemPhotos(o ? [o] : []);
  const [sheet, setSheet] = useState<"status" | "cancel" | null>(null);

  const move = useMutation({
    mutationFn: async (status: OrderStatus) => {
      await updateOrderStatus(supabase, id, status);
      await notifyAdmins(supabase, {
        type: "order_status",
        title: `Order #${o!.order_number} → ${ORDER_STATUS_META[status].label}`,
        body: `${o!.vendors?.store_name ?? "A vendor"} updated an order for ${o!.profiles?.full_name ?? "a customer"}.`,
        link: "/orders",
      }).catch(() => {}); // the order itself has changed; a missed bell must not look like a failure
    },
    onSuccess: async (_, s) => {
      setSheet(null);
      await refresh();
      toast(t(ORDER_STATUS_META[s].label));
    },
    onError: (e) => {
      void refresh();
      toast(t(friendlyError(e)));
    },
  });
  const book = useMutation({
    mutationFn: () => requestCourierBooking(supabase, [id]),
    onSuccess: async () => {
      await refresh();
      toast(t("Sent to KMO for booking"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const track = useMutation({
    mutationFn: async () => {
      const r = (await syncCourierStatuses(supabase, [id])).results[0];
      if (!r?.ok) throw new Error(r?.error ?? "Could not get the status");
    },
    onSuccess: () => refresh(),
    onError: (e) => toast(t(friendlyError(e))),
  });

  if (!o)
    return (
      <Page title={t("Order")}>
        {q.isPending ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={t("Order not found")} action={t("Orders")} onPress={() => router.replace("/seller/orders")} />}
      </Page>
    );

  const b = bucketOf(o);
  const tag = orderTag(o);
  const step = ORDER_STATUS_FLOW.indexOf(o.status);
  const open = b !== "done" && b !== "off";
  const address = [o.ship_address_line, o.ship_area, o.ship_city].filter(Boolean).join(", ");
  const copy = (text: string, done: string) => void Clipboard.setStringAsync(text).then(() => toast(t(done)));
  const off = Number(o.subtotal) + Number(o.delivery_fee) - Number(o.total);
  const busy = move.isPending;

  // one clear next step; everything else is under "Change status"
  const next =
    b === "new" ? <Btn icon="check" label={t("Confirm order")} busy={busy} onPress={() => move.mutate("confirmed")} style={{ flex: 1 }} />
    : b === "pack" ? <Btn icon="box" label={t("Mark as packed")} busy={busy} onPress={() => move.mutate("ready_to_ship")} style={{ flex: 1 }} />
    : canBook(o) ? <Btn icon="truck" label={t("Book courier")} busy={book.isPending} onPress={() => book.mutate()} style={{ flex: 1 }} />
    : open ? <Btn label={t("Change status")} onPress={() => setSheet("status")} style={{ flex: 1 }} />
    : null;

  return (
    <Page title={o.order_number} footer={next} onRefresh={() => q.refetch()}>
      <Box style={{ backgroundColor: C.pri, gap: 4 }}>
        <T z={13} c="#e6daf0">{dayTime(o.created_at)}</T>
        <T w="x" z={24} c={C.white} accessibilityRole="header">{b === "off" ? t(ORDER_STATUS_META[o.status].label) : t(HEAD[b])}</T>
        {b === "off" ? null : (
          <View style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
            {STEPS.map(([l, n]) => (
              <View key={l} style={{ flex: 1, gap: 5 }}>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: step >= n ? "#ff9a76" : "#ffffff33" }} />
                <T z={11.5} c={step >= n ? C.white : "#d9c9e6"} maxFontSizeMultiplier={1.1}>{t(l)}</T>
              </View>
            ))}
          </View>
        )}
      </Box>

      {o.returns?.map((r) => <ReturnBox key={r.id} r={r} o={o} />)}
      {isKmo(o) ? <Note>{t("This is a KMO order. The label shows KMO. Please don't put your store name or bill in the parcel.")}</Note> : null}

      <Box title={t("Put in the parcel")}>
        {o.order_items.map((i, n) => (
          <View key={i.id} style={[S.row, { gap: 12, paddingVertical: 9 }, n > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <Photo url={photo(i)} width={160} style={{ width: 62, height: 62, borderRadius: 16 }} />
            <View style={S.flex}>
              <T w="s">{i.product_name}</T>
              {i.variant_label ? <T w="b" z={14} c={C.pri}>{i.variant_label}</T> : null}
              <T z={13} c={C.mut}>{rs(i.vendor_unit_price ?? i.unit_price)}</T>
            </View>
            <T w="x" z={20}>× {i.quantity}</T>
          </View>
        ))}
      </Box>

      <Box title={t("Deliver to")} style={{ gap: 4 }}>
        {address ? (
          <>
            <T w="b">{t(buyer(o))}</T>
            <T c={C.mut} selectable>{address}</T>
            <T c={C.mut} selectable>{o.ship_phone}</T>
            {(o as { ship_from_name?: string | null }).ship_from_name ? (
              <T z={14} c={C.pri}>{t("Sender name on the parcel: {n}", { n: (o as { ship_from_name?: string | null }).ship_from_name ?? "" })}</T>
            ) : null}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
              {o.ship_phone ? <Btn kind="soft" icon="phone" label={t("Call")} onPress={() => void Linking.openURL(`tel:${o.ship_phone}`).catch(() => {})} style={{ flex: 1, minHeight: 48 }} /> : null}
              <Btn kind="soft" icon="copy" label={t("Copy")} onPress={() => copy([o.ship_name, o.ship_phone, address].filter(Boolean).join("\n"), "Address copied")} style={{ flex: 1, minHeight: 48 }} />
            </View>
          </>
        ) : (
          <T c={C.mut}>{t("No address on this order. Ask KMO.")}</T>
        )}
      </Box>

      {o.courier_booking_status === "not_requested" && (b === "new" || b === "done" || b === "off") ? null : (
        <Box title={t("Courier")} style={{ gap: 8 }}>
          <Tag
            label={t(
              o.courier_booking_status === "booked" ? courierStatusLabel(o.courier_live_status) || "Courier booked"
              : o.courier_booking_status === "pending_review" ? "KMO is booking"
              : o.courier_booking_status === "rejected" ? "Booking rejected"
              : "Not booked yet",
            )}
            kind={o.courier_booking_status === "rejected" ? "danger" : "info"}
          />
          {o.courier_tracking_id ? (
            <>
              <Line k={t("Tracking number")} v={o.courier_tracking_id} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Btn kind="soft" icon="copy" label={t("Copy")} onPress={() => copy(o.courier_tracking_id!, "Copied")} style={{ flex: 1, minHeight: 48 }} />
                <Btn kind="soft" icon="truck" label={t("Check status")} busy={track.isPending} onPress={() => track.mutate()} style={{ flex: 1, minHeight: 48 }} />
              </View>
            </>
          ) : null}
          {o.courier_booking_status === "rejected" && o.courier_rejection_note ? <Note kind="bad">{o.courier_rejection_note}</Note> : null}
          {o.courier_booking_status === "pending_review" ? <T z={13} c={C.mut}>{t("KMO checks your request and books the parcel. The tracking number shows here.")}</T> : null}
          {canBook(o) && b !== "packed" ? <Btn kind="line" icon="truck" label={t("Book courier")} busy={book.isPending} onPress={() => book.mutate()} /> : null}
        </Box>
      )}

      <Box title={t("Payment")}>
        <Line k={t("Products")} v={rs(o.subtotal)} />
        <Line k={t("Delivery")} v={Number(o.delivery_fee) > 0 ? rs(o.delivery_fee) : t("Free")} />
        {off > 0 ? <Line k={t("Discounts")} v={`- ${rs(off)}`} color={C.ok} /> : null}
        <Line strong k={o.payment_method === "cod" ? t("Collect from customer") : t("Total")} v={rs(o.total)} />
        {o.status === "cancelled" ? null : (
          <>
            <View style={{ height: 8 }} />
            <Line k={t("KMO commission")} v={`- ${rs(o.commission_amount)}`} />
            <Line k={t("You receive")} v={rs(o.net_amount)} color={C.ok} />
            {Number(o.promotion_discount_amount) > 0 ? (
              <T z={13} c={C.mut}>
                {Number(o.promotion_vendor_funded_amount) > 0
                  ? t("An offer gave {a} off. You cover {b} of it.", { a: rs(o.promotion_discount_amount), b: rs(o.promotion_vendor_funded_amount) })
                  : t("An offer gave {a} off. KMO covers all of it.", { a: rs(o.promotion_discount_amount) })}
              </T>
            ) : null}
            <T z={13} c={C.mut}>{t("Added to your money after the parcel is delivered.")}</T>
          </>
        )}
      </Box>

      {open ? (
        <>
          <Btn kind="soft" label={t("Change status")} onPress={() => setSheet("status")} style={{ backgroundColor: C.white }} />
          <Btn kind="danger" label={t("Cancel order")} onPress={() => setSheet("cancel")} />
        </>
      ) : (
        <View style={{ alignItems: "center" }}><Tag label={t(tag.label)} kind={tag.kind} /></View>
      )}

      <Sheet open={sheet === "status"} onClose={() => setSheet(null)} title={t("Change status")}>
        <View>
          {ORDER_STATUS_FLOW.slice(Math.max(1, step + 1)).map((s, i) => (
            <Option key={s} first={!i} on={false} label={t(DO[s])} onPress={() => { if (!busy) move.mutate(s); }} />
          ))}
        </View>
        <T z={13} c={C.mut}>{t("The customer sees the new status. Choose the one that is true now.")}</T>
      </Sheet>
      <Sheet open={sheet === "cancel"} onClose={() => setSheet(null)} title={t("Cancel this order?")}>
        <T c={C.mut}>{t("The customer will see it as cancelled. Cancelled orders count against your level.")}</T>
        <Btn kind="danger" label={t("Yes, cancel order")} busy={busy} onPress={() => move.mutate("cancelled")} />
        <Btn kind="soft" label={t("Go back")} onPress={() => setSheet(null)} />
      </Sheet>
    </Page>
  );
}

function ReturnBox({ r, o }: { r: NonNullable<VendorOrderRow["returns"]>[number]; o: VendorOrderRow }) {
  const { t } = useLang();
  const item = o.order_items.find((i) => i.id === r.order_item_id);
  const photos = r.photos ?? [];
  const { data, isError } = useQuery({ queryKey: ["return-photos", photos.join()], queryFn: () => getReturnPhotoUrls(supabase, photos), enabled: photos.length > 0, staleTime: 50 * 60_000 });
  return (
    <Box title={t("Exchange or return")} style={{ gap: 8 }}>
      <Tag label={t(RETURN_STATUS_LABEL[r.status])} kind="warning" />
      {item ? <T w="b">{[item.product_name, item.variant_label].filter(Boolean).join(", ")}</T> : null}
      <T>{r.reason}</T>
      {data?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {data.map((u, i) => (
            <Pressable key={u} accessibilityRole="button" accessibilityLabel={t("Open photo {n}", { n: i + 1 })} onPress={() => void Linking.openURL(u)}>
              <Photo url={u} width={400} style={{ width: 110, height: 110, borderRadius: 18 }} />
            </Pressable>
          ))}
        </ScrollView>
      ) : photos.length && isError ? (
        <T z={13} c={C.mut}>{t("Couldn't load the photos.")}</T>
      ) : null}
      <View style={[S.row, { gap: 8 }]}>
        <Icon n="help" s={18} c={C.mut} />
        <T z={13} c={C.mut} style={S.flex}>{t("KMO decides on this request and will contact you.")}</T>
      </View>
    </Box>
  );
}
