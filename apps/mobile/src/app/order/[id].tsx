import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { createReturnRequest, getOrderById, RETURN_STATUS_LABEL } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { ORDER_STATUS_FLOW, ORDER_STATUS_META } from "@kmo/shared/lib/order-status";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, dayTime, rs, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Btn, Empty, Failed, Field, Line, Link, Loading, Note, Page, T, Tag } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { ReviewSheet } from "@/ui/reviews";

const STEP_TEXT: Record<string, string> = {
  pending: "Order received",
  confirmed: "Confirmed by the store",
  processing: "Being prepared",
  ready_to_ship: "Packed",
  shipped: "Handed to the courier",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
};

export default function Order() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLang();
  const q = useQuery({ queryKey: ["order", id], queryFn: () => getOrderById(supabase, id) });
  const o = q.data;
  const [back, setBack] = useState<{ id: string; name: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [review, setReview] = useState<{ id: string; name: string } | null>(null);

  if (!o) {
    return (
      <Page title={t("Order")}>
        {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Empty title={t("Order not found")} action={t("See my orders")} onPress={() => router.replace("/orders")} />}
      </Page>
    );
  }
  const step = ORDER_STATUS_FLOW.indexOf(o.status);
  const ended = o.status === "cancelled" || o.status === "returned";
  const meta = ORDER_STATUS_META[o.status];
  const minus = (n: number) => `- ${rs(n)}`;

  return (
    <Page title={o.order_number} onRefresh={() => q.refetch()}>
      <Box style={{ gap: 6 }}>
        <View style={[S.between, { gap: 10 }]}>
          <T w="b" z={18} style={S.flex}>{o.vendors?.store_name}</T>
          <Tag label={t(meta.label)} kind={meta.variant} />
        </View>
        <T z={13} c={C.mut}>{t("Placed")} {dayTime(o.created_at)}</T>
      </Box>

      {ended ? null : (
        <Box title={t("Delivery status")}>
          {ORDER_STATUS_FLOW.map((s, i) => {
            const did = i <= step;
            const last = i === ORDER_STATUS_FLOW.length - 1;
            return (
              <View key={s} accessible accessibilityLabel={`${t(STEP_TEXT[s])}${i === step ? `, ${t("now")}` : did ? `, ${t("done")}` : ""}`} style={{ flexDirection: "row", gap: 13 }}>
                <View style={{ alignItems: "center" }}>
                  <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: did ? C.pri : C.white, borderWidth: 2, borderColor: did ? C.pri : "#cfc3d9", alignItems: "center", justifyContent: "center" }}>
                    {did ? <Icon n="check" s={15} c={C.white} w={2.6} /> : null}
                  </View>
                  {last ? null : <View style={{ width: 2, height: 18, backgroundColor: i < step ? C.pri : "#cfc3d9" }} />}
                </View>
                <T w={i === step ? "b" : "r"} c={did ? C.ink : C.mut} style={{ marginTop: 2 }}>{t(STEP_TEXT[s])}</T>
              </View>
            );
          })}
        </Box>
      )}

      <Box title={t("Items")}>
        {o.order_items.map((i, n) => {
          const asked = o.returns?.find((r) => r.order_item_id === i.id);
          return (
            <View key={i.id} style={{ borderTopWidth: n ? 1 : 0, borderTopColor: C.line, paddingVertical: 10, gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={S.flex}>
                  <T w="s">{i.product_name}</T>
                  <T z={13} c={C.mut}>{[i.variant_label, `× ${i.quantity}`].filter(Boolean).join(", ")}</T>
                </View>
                <T w="b">{rs(i.unit_price * i.quantity)}</T>
              </View>
              {asked ? (
                <Tag label={t(RETURN_STATUS_LABEL[asked.status])} kind="warning" />
              ) : o.status === "delivered" ? (
                <View style={{ flexDirection: "row", gap: 20 }}>
                  {i.product_id ? <Link label={t("Write a review")} onPress={() => setReview({ id: i.product_id!, name: i.product_name })} /> : null}
                  <Link label={t("Exchange or return")} color={C.acc} onPress={() => setBack({ id: i.id, name: i.product_name })} />
                </View>
              ) : null}
            </View>
          );
        })}
      </Box>

      <Box title={t("Payment")}>
        <Line k={t("Subtotal")} v={rs(o.subtotal)} />
        <Line k={o.delivery_method === "founder" ? t("Hand delivered by the founder") : t("Delivery")} v={Number(o.delivery_fee) > 0 ? rs(o.delivery_fee) : t("Free")} />
        {Number(o.promotion_discount_amount) > 0 ? <Line k={t("Offer")} v={minus(o.promotion_discount_amount)} color={C.ok} /> : null}
        {Number(o.discount_amount) > 0 ? <Line k={t("Coupon")} v={minus(o.discount_amount)} color={C.ok} /> : null}
        {Number(o.loyalty_discount_amount) > 0 ? <Line k={t("Points")} v={minus(o.loyalty_discount_amount)} color={C.ok} /> : null}
        {Number(o.wallet_amount_used) > 0 ? <Line k={t("KMO wallet")} v={minus(o.wallet_amount_used)} color={C.ok} /> : null}
        <Line strong k={o.payment_method === "cod" && !ended && o.status !== "delivered" ? t("To pay the rider") : t("Total")} v={rs(o.total)} />
      </Box>

      {o.ship_name ? (
        <Box title={t("Deliver to")}>
          <T w="b">{o.ship_name}</T>
          <T c={C.mut}>{[o.ship_address_line, o.ship_area, o.ship_city].filter(Boolean).join(", ")}</T>
          <T c={C.mut}>{o.ship_phone}</T>
        </Box>
      ) : null}

      {canCancel(o) ? (
        <View style={{ gap: 4 }}>
          <Btn kind="danger" label={t("Cancel order")} onPress={() => setCancelling(true)} />
          <T z={13} c={C.mut} center>{t("You can cancel until the store confirms your order.")}</T>
        </View>
      ) : null}
      <Btn kind="soft" icon="chat" label={t("Need help? Chat with KMO")} onPress={() => router.push({ pathname: "/messages", params: { about: o.order_number } })} style={{ backgroundColor: C.white }} />

      {cancelling ? <CancelSheet id={o.id} refund={Number(o.wallet_amount_used) > 0 || Number(o.loyalty_discount_amount) > 0} onClose={() => setCancelling(false)} /> : null}
      {review ? <ReviewSheet open productId={review.id} name={review.name} onClose={() => setReview(null)} /> : null}
      {back ? <ReturnSheet orderId={o.id} item={back} onClose={() => setBack(null)} /> : null}
    </Page>
  );
}

const canCancel = (o: { status: string; courier_tracking_id?: string | null; courier_booking_status?: string | null }) =>
  o.status === "pending" && !o.courier_tracking_id && !["pending_review", "booked"].includes(o.courier_booking_status ?? "");

function CancelSheet({ id, refund, onClose }: { id: string; refund: boolean; onClose: () => void }) {
  const { t } = useLang();
  const qc = useQueryClient();
  const toast = useToast();
  const refresh = () => Promise.all([["order", id], ["my-orders"], ["my-loyalty"]].map((queryKey) => qc.invalidateQueries({ queryKey })));
  const go = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("customer_cancel_order" as never, { p_order: id } as never);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await refresh();
      toast(t("Order cancelled"));
      onClose();
    },
    // the store may have confirmed it a moment ago
    onError: () => void refresh(),
  });
  return (
    <Sheet open onClose={onClose} title={t("Cancel this order?")}>
      <T c={C.mut}>{t("The store will be told not to pack it.")}{refund ? ` ${t("The points and wallet money you used come back to you.")}` : ""}</T>
      {go.isError ? <Note kind="bad">{t(friendlyError(go.error))}</Note> : null}
      <Btn kind="danger" label={t("Yes, cancel order")} busy={go.isPending} onPress={() => go.mutate()} />
      <Btn kind="soft" label={t("Keep my order")} onPress={onClose} />
    </Sheet>
  );
}

function ReturnSheet({ orderId, item, onClose }: { orderId: string; item: { id: string; name: string }; onClose: () => void }) {
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [blocked, setBlocked] = useState(false);

  // Camera only, as on the website: the photo must show the item as it is now.
  const shoot = async () => {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    setBlocked(!p.granted);
    if (!p.granted) return;
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5 });
    if (!r.canceled && r.assets[0]) setPhotos((l) => [...l, r.assets[0].uri]);
  };
  const send = useMutation({
    mutationFn: async () => {
      // the phone's own blobs don't upload; the raw bytes do
      const files = await Promise.all(photos.map(async (u) => (await fetch(u)).arrayBuffer()));
      return createReturnRequest(supabase, { orderId, orderItemId: item.id, customerId: user!.id, reason: reason.trim(), photos: files as unknown as Blob[] });
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["order", orderId] }), qc.invalidateQueries({ queryKey: ["my-orders"] })]),
  });

  return (
    <Sheet open onClose={onClose} title={t("Exchange or return")}>
      <T c={C.mut}>{item.name}</T>
      {send.isSuccess ? (
        <>
          <Note kind="ok">{t("Request sent. KMO will check it and contact you.")}</Note>
          <Btn label={t("Done")} onPress={onClose} />
        </>
      ) : (
        <>
          <Field label={t("What is wrong?")} multiline value={reason} onChangeText={setReason} placeholder={t("For example: it arrived broken")} />
          <View style={{ gap: 6 }}>
            <T w="s" z={14}>{t("Photos of the item (1 to 4)")}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {photos.map((u, i) => (
                <View key={u}>
                  <Image source={u} contentFit="cover" style={{ width: 76, height: 76, borderRadius: 16 }} />
                  <Pressable accessibilityRole="button" accessibilityLabel={t("Remove photo {n}", { n: i + 1 })} hitSlop={10} onPress={() => setPhotos((l) => l.filter((x) => x !== u))} style={{ position: "absolute", right: -6, top: -6, width: 26, height: 26, borderRadius: 13, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}>
                    <Icon n="x" s={14} c={C.white} w={2.4} />
                  </Pressable>
                </View>
              ))}
              {photos.length < 4 ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t("Take photo")} onPress={() => void shoot()} style={{ width: 76, height: 76, borderRadius: 16, borderWidth: 1.5, borderStyle: "dashed", borderColor: C.pri, alignItems: "center", justifyContent: "center", gap: 2 }}>
                  <Icon n="camera" />
                  <T w="s" z={12} c={C.pri}>{t("Take photo")}</T>
                </Pressable>
              ) : null}
            </View>
          </View>
          {blocked ? <Note>{t("Please allow the camera for KMO in your phone's settings.")}</Note> : null}
          {send.isError ? <Note kind="bad">{t(friendlyError(send.error))}</Note> : null}
          <Btn label={t("Send request")} busy={send.isPending} disabled={!reason.trim() || !photos.length} onPress={() => send.mutate()} />
        </>
      )}
    </Sheet>
  );
}
