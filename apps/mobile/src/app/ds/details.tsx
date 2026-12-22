import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { updateMyDropshipper } from "@kmo/shared/api";
import { useMe } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { CityField } from "@/ui/address-form";
import { Box, Btn, Field, MenuRow, Page } from "@/ui/kit";
import { useToast } from "@/ui/overlay";

export default function DsDetails() {
  const { t } = useLang();
  const toast = useToast();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe().data!; // these pages open only with a dropship account
  const [name, setName] = useState(me.full_name);
  const [phone, setPhone] = useState(me.phone);
  const [city, setCity] = useState(me.city ?? "");
  const [shop, setShop] = useState(me.business_name ?? "");
  const [cnic, setCnic] = useState(me.cnic ?? "");
  const save = useMutation({
    mutationFn: () => updateMyDropshipper(supabase, me.id, { full_name: name.trim(), phone: phone.trim(), city: city || null, business_name: shop.trim() || null, cnic: cnic.trim() || null }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-dropshipper"] });
      toast(t("Saved"));
      router.back();
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  return (
    <Page title={t("My details")} footer={<Btn icon="check" label={t("Save")} busy={save.isPending} disabled={!name.trim() || !phone.trim()} onPress={() => save.mutate()} style={{ flex: 1 }} />}>
      <Box style={{ gap: 14 }}>
        <Field label={t("Full name")} value={name} onChangeText={setName} />
        <Field label={t("Phone number")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <CityField value={city} onChange={setCity} />
        <Field label={t("Page or shop name (optional)")} value={shop} onChangeText={setShop} />
        <Field label={t("CNIC number (optional)")} placeholder="42101-1234567-1" value={cnic} onChangeText={setCnic} keyboardType="numbers-and-punctuation" />
      </Box>
      <Box style={{ paddingVertical: 6 }}><MenuRow first icon="edit" label={t("Change password")} onPress={() => router.push("/profile")} /></Box>
    </Page>
  );
}
