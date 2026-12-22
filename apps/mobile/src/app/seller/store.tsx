import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { updateMyVendor, uploadVendorMedia } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { WEEK_DAYS } from "@kmo/shared/types";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { pickPhotos } from "@/lib/media";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Btn, Field, Page, Photo, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";

export default function SellerStore() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { user } = useAuth();
  const v = useVendor().data!; // the store section opens only with a store
  const [name, setName] = useState(v.store_name);
  const [address, setAddress] = useState(v.address ?? "");
  const [about, setAbout] = useState(v.description ?? "");
  const [policies, setPolicies] = useState(v.policies ?? {});
  const [hours, setHours] = useState(v.business_hours ?? {});
  const put = (row: typeof v) => {
    qc.setQueryData(["my-vendor", user?.id], row);
  };
  const save = useMutation({
    mutationFn: () => updateMyVendor(supabase, v.id, { store_name: name.trim(), address, description: about, policies, business_hours: hours }),
    onSuccess: (row) => {
      put(row);
      toast(t("Saved"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const photo = useMutation({
    mutationFn: async (kind: "logo" | "cover") => {
      const [p] = await pickPhotos(false);
      if (!p) return null;
      const url = await uploadVendorMedia(supabase, v.id, kind, p.file);
      return updateMyVendor(supabase, v.id, kind === "logo" ? { logo_url: url } : { cover_url: url });
    },
    onSuccess: (row) => {
      if (!row) return;
      put(row);
      toast(t("Photo saved"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  // one tap fills every day like Monday
  const copyDay = () => setHours(Object.fromEntries(WEEK_DAYS.map((d) => [d.key, hours.mon ?? ""])));

  return (
    <Page title={t("Store settings")} footer={<Btn icon="check" label={t("Save")} busy={save.isPending} disabled={!name.trim()} onPress={() => save.mutate()} style={{ flex: 1 }} />}>
      <Box style={{ padding: 0, overflow: "hidden" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Change banner")} disabled={photo.isPending} onPress={() => photo.mutate("cover")}>
          <Photo url={v.cover_url} width={800} style={{ height: 130 }} />
          <Cam />
        </Pressable>
        <View style={[S.row, { gap: 14, padding: 16, marginTop: -44 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Change logo")} disabled={photo.isPending} onPress={() => photo.mutate("logo")}>
            <Photo url={v.logo_url} width={240} style={{ width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: C.white }} />
            <Cam />
          </Pressable>
          <T z={13} c={C.mut} style={[S.flex, { marginTop: 40 }]}>{photo.isPending ? t("Saving the photo…") : t("Tap the banner or logo to change it.")}</T>
        </View>
      </Box>
      <Box style={{ gap: 14 }}>
        <Field label={t("Store name")} value={name} onChangeText={setName} />
        <Field label={t("Address")} value={address} onChangeText={setAddress} />
        <Field label={t("About your store")} multiline value={about} onChangeText={setAbout} />
      </Box>
      <Box title={t("Timings")} style={{ gap: 10 }}>
        {WEEK_DAYS.map((d) => (
          <View key={d.key} style={[S.row, { gap: 10 }]}>
            <T w="s" z={14} style={{ width: 96 }}>{t(d.label)}</T>
            <View style={S.flex}><Field accessibilityLabel={t(d.label)} placeholder={d.key === "mon" ? "11:00 AM – 9:00 PM" : t("Closed")} value={hours[d.key] ?? ""} onChangeText={(x) => setHours({ ...hours, [d.key]: x })} /></View>
          </View>
        ))}
        {hours.mon ? <Btn kind="soft" label={t("Same as Monday every day")} onPress={copyDay} /> : null}
      </Box>
      <Box title={t("Policies")} style={{ gap: 14 }}>
        <Field label={t("Delivery policy")} multiline value={policies.shipping ?? ""} onChangeText={(x) => setPolicies({ ...policies, shipping: x })} />
        <Field label={t("Return policy")} multiline value={policies.refunds ?? ""} onChangeText={(x) => setPolicies({ ...policies, refunds: x })} />
      </Box>
    </Page>
  );
}

const Cam = () => (
  <View style={{ position: "absolute", right: 4, bottom: 4, width: 32, height: 32, borderRadius: 16, backgroundColor: C.white, alignItems: "center", justifyContent: "center" }}><Icon n="camera" s={17} /></View>
);
