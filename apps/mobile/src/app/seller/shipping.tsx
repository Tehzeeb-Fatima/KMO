import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import {
  connectVendorToCourier, deleteVendorDeliveryRate, getVendorCourierStatus, listCourierRateSlabs, listCouriers, listDefaultDeliveryRates, listDeliveryFeeCaps, listVendorDeliveryRates, setVendorDeliveryRate, updateMyVendor,
} from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { DELIVERY_CITY_OPTIONS, OTHER_CITY } from "@kmo/shared/lib/pakistan-cities";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useLiveSettings, useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { CityField } from "@/ui/address-form";
import { Box, Btn, Field, IconBtn, Line, Loading, Note, Page, T } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Option } from "@/ui/partner";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export default function SellerShipping() {
  const { t } = useLang();
  return (
    <Page title={t("Delivery and courier")}>
      <Connect />
      <Charges />
      <Courier />
    </Page>
  );
}

/** Shown only when KMO has made a courier account for this store. */
function Connect() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const { data } = useQuery({ queryKey: ["vendor-courier", v?.id], queryFn: () => getVendorCourierStatus(supabase, v!.id), enabled: !!v });
  const [pass, setPass] = useState("");
  const link = useMutation({
    mutationFn: () => connectVendorToCourier(supabase, pass),
    onSuccess: () => {
      setPass("");
      void qc.invalidateQueries({ queryKey: ["vendor-courier"] });
      toast(t("Courier account connected"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  if (data?.connected) return <Note kind="ok">{t("Your courier account is connected.")}</Note>;
  if (!data?.popupReady) return null;
  return (
    <Box title={t("Connect your courier account")} style={{ gap: 12 }}>
      <T c={C.mut}>{t("Write the courier password that KMO gave you.")}</T>
      <Field label={t("Courier password")} secureTextEntry autoCapitalize="none" value={pass} onChangeText={setPass} />
      <Btn label={t("Connect")} busy={link.isPending} disabled={!pass} onPress={() => link.mutate()} />
    </Box>
  );
}

/** What customers pay for delivery, city by city. */
function Charges() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const { data: settings } = useLiveSettings();
  const { data: rates, isLoading } = useQuery({ queryKey: ["vendor-delivery-rates", v?.id], queryFn: () => listVendorDeliveryRates(supabase, v!.id), enabled: !!v });
  const { data: caps } = useQuery({ queryKey: ["delivery-caps", v?.id], queryFn: () => listDeliveryFeeCaps(supabase, v!.id), enabled: !!v });
  const { data: usual } = useQuery({ queryKey: ["default-delivery-rates"], queryFn: () => listDefaultDeliveryRates(supabase) });
  const allowed = !!settings?.dc_reminder_enabled;
  const [open, setOpen] = useState(false);
  const [city, setCity] = useState("");
  const [fee, setFee] = useState("");
  const [over, setOver] = useState("");
  const label = (c: string) => (c === OTHER_CITY ? t("All other cities") : c);

  // the most exact limit wins: this store's city, this store's other cities, then KMO's
  const cap = [v?.id ?? "", null].flatMap((who) => [city, OTHER_CITY].map((c) => caps?.find((x) => x.vendor_id === who && same(x.city, c)))).find(Boolean);
  const bad = cap && fee && Number(fee) > Number(cap.max_fee) ? t("KMO's limit for this city is {n}", { n: rs(cap.max_fee) }) : null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["vendor-delivery-rates"] });
  const save = useMutation({
    mutationFn: () => setVendorDeliveryRate(supabase, { vendor_id: v!.id, city, fee: Number(fee), free_delivery_threshold: over ? Number(over) : null }),
    onSuccess: () => {
      setOpen(false);
      void refresh();
      toast(t("Saved"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const drop = useMutation({
    mutationFn: (id: string) => deleteVendorDeliveryRate(supabase, id),
    onSuccess: () => {
      void refresh();
      toast(t("Removed"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const edit = (c = "", f = "", o = "") => {
    setCity(c);
    setFee(f);
    setOver(o);
    setOpen(true);
  };
  const text = (r: { fee: number; free_delivery_threshold: number | null }) =>
    `${Number(r.fee) > 0 ? rs(r.fee) : t("Free")}${r.free_delivery_threshold ? `, ${t("free over {n}", { n: rs(r.free_delivery_threshold) })}` : ""}`;

  return (
    <Box title={t("What customers pay for delivery")} style={{ gap: 6 }}>
      {isLoading ? <Loading /> : allowed ? (
        <>
          {rates?.map((r) => (
            <View key={r.id} style={[S.row, { borderBottomWidth: 1, borderBottomColor: C.line, minHeight: 56 }]}>
              <View style={S.flex}>
                <T w="b">{label(r.city)}</T>
                <T z={13} c={C.mut}>{text(r)}</T>
              </View>
              <IconBtn icon="edit" size={19} label={`${t("Edit")} ${r.city}`} onPress={() => edit(r.city, String(r.fee), r.free_delivery_threshold ? String(r.free_delivery_threshold) : "")} />
              <IconBtn icon="trash" size={19} color={C.bad} label={`${t("Remove")} ${r.city}`} onPress={() => { if (!drop.isPending) drop.mutate(r.id); }} />
            </View>
          ))}
          <T z={13} c={C.mut}>{t("Cities you don't add use KMO's charge below.")}</T>
          <Btn kind="soft" icon="plus" label={t("Add a city")} onPress={() => edit()} />
        </>
      ) : (
        <Note kind="soft">{t("KMO sets the delivery charge for now. You can set your own when KMO turns this on.")}</Note>
      )}
      <T w="b" z={14} style={{ marginTop: 8 }}>{t("KMO's charge")}</T>
      {usual?.length ? usual.map((r) => <Line key={r.city} k={label(r.city)} v={text(r)} />) : <T z={13} c={C.mut}>{t("Delivery is free everywhere.")}</T>}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Delivery charge")}>
        <CityField value={city} onChange={setCity} cities={DELIVERY_CITY_OPTIONS} />
        {city === OTHER_CITY ? <T z={13} c={C.mut}>{t("This covers every city you have not added.")}</T> : null}
        <Field label={t("Charge (Rs.)")} placeholder="200" keyboardType="numeric" value={fee} onChangeText={(x) => setFee(x.replace(/[^0-9.]/g, ""))} error={bad} hint={t("Write 0 for free delivery.")} />
        <Field label={t("Free when the order is over (optional)")} placeholder="3000" keyboardType="numeric" value={over} onChangeText={(x) => setOver(x.replace(/[^0-9.]/g, ""))} />
        <Btn label={t("Save")} busy={save.isPending} disabled={!city || !fee || !!bad} onPress={() => save.mutate()} />
      </Sheet>
    </Box>
  );
}

function Courier() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: v } = useVendor();
  const { data: list } = useQuery({ queryKey: ["couriers"], queryFn: () => listCouriers(supabase, true), staleTime: 60 * 60_000 });
  const id = v?.preferred_courier_id;
  const { data: slabs } = useQuery({
    queryKey: ["courier-slabs", id, v?.id],
    queryFn: async () => {
      const own = await listCourierRateSlabs(supabase, id!, v!.id);
      return own.length ? own : listCourierRateSlabs(supabase, id!, null);
    },
    enabled: !!id && !!v,
    staleTime: 30 * 60_000,
  });
  const pick = useMutation({
    mutationFn: (c: string) => updateMyVendor(supabase, v!.id, { preferred_courier_id: c }),
    onSuccess: (row) => {
      qc.setQueryData(["my-vendor", user?.id], row);
      toast(t("Saved"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  return (
    <>
      <Box title={t("Your courier")}>
        {list?.length ? list.map((c, i) => <Option key={c.id} first={!i} on={c.id === id} label={c.name} onPress={() => { if (c.id !== id && !pick.isPending) pick.mutate(c.id); }} />) : <T c={C.mut}>{t("No couriers yet.")}</T>}
      </Box>
      {id && slabs ? (
        <Box title={t("What the courier charges you")}>
          {slabs.length ? (
            <>
              {slabs.map((s) => (
                <Line key={s.id} k={`${label(s.city, t)}, ${s.max_weight_kg != null ? t("{a} to {b} kg", { a: s.min_weight_kg, b: s.max_weight_kg }) : t("over {a} kg", { a: s.min_weight_kg })}`} v={`${rs(s.fee)}${s.additional_per_kg != null ? ` + ${rs(s.additional_per_kg)}/kg` : ""}`} />
              ))}
              <T z={13} c={C.mut} style={{ marginTop: 6 }}>{t("Tax {a}% on the product price, fuel {b}% on the delivery charge.", { a: slabs[0].tax_percent, b: slabs[0].fuel_charge_percent })}</T>
            </>
          ) : <T c={C.mut}>{t("No rates yet. Ask KMO.")}</T>}
        </Box>
      ) : null}
    </>
  );
}
const label = (c: string, t: (s: string) => string) => (c === OTHER_CITY ? t("All other cities") : c);
