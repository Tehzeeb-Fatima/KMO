import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { dropshipOrderMoney, getMyDeliveryQuote, placeDropshipOrder, setDropshipShipAs } from "@kmo/shared/api";
import { clearDraft, dropDraft, editDraft, useDraft } from "@/lib/draft-order";
import { useMe, useRates } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { AddressFields, addressMissing, EMPTY_ADDRESS } from "@/ui/address-form";
import { Box, Btn, Empty, Failed, Field, IconBtn, Line, Link, Loading, Note, Page, Photo, Qty, T } from "@/ui/kit";
import { FreeDelivery } from "@/ui/ds-delivery";
import { useToast } from "@/ui/overlay";
import { Option } from "@/ui/partner";

const numeric = (x: string) => x.replace(/[^0-9.]/g, "");

export default function DsNewOrder() {
  const { t } = useLang();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const lines = useDraft();
  const rates = useRates();
  const [who, setWho] = useState(EMPTY_ADDRESS);
  const [notes, setNotes] = useState("");
  const [way, setWay] = useState<"cod" | "advance">("cod");
  const [ship, setShip] = useState("");
  const [tried, setTried] = useState(false);
  const me = useMe().data;
  const storeName = me?.store_name || me?.business_name || null;
  const [shipAs, setShipAs] = useState<"kmo" | "store" | null>(null);
  const sender = shipAs ?? me?.ship_as_default ?? "kmo";

  const charge = way === "cod" ? Number(ship) || 0 : 0;
  // KMO's delivery for this city and these items' weight (the same rules the order uses).
  const quoteItems = lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity }));
  const quote = useQuery({
    queryKey: ["my-delivery-quote", who.city.trim().toLowerCase(), quoteItems],
    queryFn: () => getMyDeliveryQuote(supabase, who.city.trim(), quoteItems),
    enabled: !!me && lines.length > 0 && who.city.trim().length > 1,
    staleTime: 60_000,
  });
  const kmoRates = rates.data && quote.data != null ? { ...rates.data, deliveryFee: quote.data } : rates.data;
  const m = kmoRates ? dropshipOrderMoney(lines, charge, kmoRates, way) : null;
  const below = lines.some((l) => !(l.sell_price >= l.dropship_price));
  const send = useMutation({
    mutationFn: () =>
      placeDropshipOrder(supabase, {
        customer_name: who.fullName.trim(), customer_phone: who.phone.trim(), address_line: who.addressLine.trim(), area: who.area.trim(), city: who.city,
        notes: notes.trim(), payment_method: way, customer_delivery: charge,
        items: lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: l.quantity, sell_price: l.sell_price })),
      }),
    onSuccess: async (o) => {
      // the order starts with the account's usual name; change it if this one differs
      if (sender !== (me?.ship_as_default ?? "kmo")) await setDropshipShipAs(supabase, o.id, sender).catch(() => toast(t("Couldn't change the name on the parcel. Change it on the order.")));
      clearDraft();
      await qc.invalidateQueries({ queryKey: ["my-dropship-orders"] });
      toast(t("Order {n} sent to KMO", { n: o.order_number }));
      router.replace({ pathname: "/ds/order/[id]", params: { id: o.id } });
    },
    onError: (e) => toast(t(friendlyError(e))),
  });

  if (!lines.length && !send.isPending && !send.isSuccess)
    return <Page title={t("New order")}><Empty title={t("Choose a product first")} text={t("Open a product, set your price, and press Order for a customer.")} action={t("See products")} onPress={() => router.replace("/ds/products")} /></Page>;

  const submit = () => {
    setTried(true);
    if (addressMissing(who)) return toast(t("Please fill in your customer's details"));
    if (below) return toast(t("Your price can't be below your cost"));
    send.mutate();
  };

  return (
    <Page title={t("New order")} footer={<Btn label={t("Send order")} right={m ? `+${rs(m.profit)}` : undefined} busy={send.isPending} disabled={!m} onPress={submit} style={{ flex: 1 }} />}>
      <Box title={t("Products")}>
        {lines.map((l, i) => (
          <View key={l.key} style={[{ gap: 10, paddingVertical: 12 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
            <View style={[S.row, { gap: 12 }]}>
              <Photo url={l.image} width={160} style={{ width: 62, height: 62, borderRadius: 16 }} />
              <View style={S.flex}>
                <T w="s" numberOfLines={2}>{l.name}</T>
                {l.option ? <T z={13} w="b" c={C.pri}>{l.option}</T> : null}
                <T z={13} c={C.mut}>{t("Your cost {n}", { n: rs(l.dropship_price) })}</T>
              </View>
              <IconBtn icon="trash" size={19} color={C.bad} label={`${t("Remove")} ${l.name}`} onPress={() => dropDraft(l.key)} />
            </View>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end" }}>
              <View style={S.flex}><Field label={t("Your price (Rs.)")} keyboardType="numeric" value={l.sell_price ? String(l.sell_price) : ""} onChangeText={(x) => editDraft(l.key, { sell_price: Number(numeric(x)) || 0 })} error={l.sell_price < l.dropship_price ? t("Below your cost") : null} /></View>
              <View style={{ paddingBottom: 3 }}><Qty n={l.quantity} max={l.max} set={(n) => editDraft(l.key, { quantity: n })} label={l.name} /></View>
            </View>
          </View>
        ))}
        <Link label={t("Add another product")} onPress={() => router.navigate("/ds/products")} />
      </Box>
      <Box title={t("Your customer")} style={{ gap: 12 }}>
        <T z={13} c={C.mut}>{t("The parcel goes to this person, from KMO.")}</T>
        <AddressFields value={who} onChange={setWho} showErrors={tried} />
        <Field label={t("Note for KMO (optional)")} value={notes} onChangeText={setNotes} />
      </Box>
      <Box title={t("Name on the parcel")}>
        <Option first on={sender === "kmo"} label="Karachi Mart Online" text={t("Sent as KMO")} onPress={() => setShipAs("kmo")} />
        <Option on={sender === "store"} label={storeName || t("Your store name")} text={storeName ? t("Your customer sees your name, not KMO") : t("Add your store name in My store first")} onPress={() => (storeName ? setShipAs("store") : router.push("/ds/store"))} />
      </Box>
      <Box title={t("Payment")}>
        <Option first on={way === "cod"} label={t("Cash on delivery")} text={t("The courier takes the money from your customer")} onPress={() => setWay("cod")} />
        <Option on={way === "advance"} label={t("Your customer already paid you")} text={t("You send KMO its part first")} onPress={() => setWay("advance")} />
        {way === "cod" ? <View style={{ marginTop: 10 }}><Field label={t("Delivery you charge your customer (Rs.)")} placeholder="0" keyboardType="numeric" value={ship} onChangeText={(x) => setShip(numeric(x))} /></View> : null}
        {way === "cod" && rates.data ? <View style={{ marginTop: 10 }}><FreeDelivery free={!((kmoRates?.deliveryFee ?? 0) > 0)} charge={charge} /></View> : null}
      </Box>
      <Box title={t("Your money")}>
        {m && rates.data ? (
          <>
            <Line k={t("Your sale")} v={rs(m.sale)} />
            {charge > 0 ? <Line k={t("Delivery from customer")} v={rs(charge)} /> : null}
            <Line k={t("Your cost")} v={`- ${rs(m.cost)}`} />
            <Line k={t("KMO delivery (you pay)")} v={m.deliveryFee > 0 ? `- ${rs(m.deliveryFee)}` : t("Free")} />
            {rates.data.commissionRate > 0 ? <Line k={t("KMO commission ({n}%)", { n: rates.data.commissionRate })} v={`- ${rs(m.commission)}`} /> : null}
            <Line strong k={t("You earn")} v={rs(m.profit)} color={m.profit >= 0 ? C.ok : C.bad} />
            <View style={{ height: 8 }} />
            {m.profit < 0 ? <Note kind="bad">{t("You lose money on this order. Raise your price.")}</Note> : null}
            <T z={13} c={C.mut}>{way === "cod" ? t("The courier collects {n}. Your profit is added after delivery.", { n: rs(m.codAmount) }) : t("Send KMO {n}. The order moves when KMO gets it.", { n: rs(m.payToKmo) })}</T>
          </>
        ) : rates.isError ? <Failed onRetry={() => void rates.refetch()} /> : <Loading />}
      </Box>
    </Page>
  );
}
