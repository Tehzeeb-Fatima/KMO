import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router/stack";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { applyAsDropshipper } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { setArea } from "@/lib/area";
import { useMe } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { CityField } from "@/ui/address-form";
import { Box, Btn, Failed, Field, Loading, Page, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { Blocked, LoggedOut } from "@/ui/partner";

/** The dropshipper's side: only an approved dropshipper gets past here. */
export default function DsLayout() {
  const { user, profile, loading } = useAuth();
  const { t } = useLang();
  const me = useMe();
  const router = useRouter();
  const goShop = () => { setArea("shop", true); router.replace("/"); };
  if (!loading && (!user || user.is_anonymous)) return <LoggedOut />;
  if (me.isError) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: C.bg }}><Failed onRetry={() => void me.refetch()} /></View>;
  if (loading || me.isPending || (!me.data && !profile)) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: C.bg }}><Loading /></View>;
  const d = me.data;
  if (!d) return <Apply />;
  const shop = <Btn label={t("Shop on KMO")} onPress={goShop} />;
  if (d.status === "pending") return <Blocked title={t("Your account is being checked")} text={t("The KMO team is looking at your application. We will tell you when it is approved.")}>{shop}</Blocked>;
  if (d.status === "rejected") return <Blocked title={t("Your application was not approved")} text={d.admin_note || t("Contact KMO to know more.")}>{shop}</Blocked>;
  if (d.status === "suspended") return <Blocked title={t("Your dropship account is stopped")} text={d.admin_note || t("Contact KMO if you think this is a mistake.")}>{shop}</Blocked>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />;
}

/** Someone with a KMO shopping account who wants to start dropshipping. */
function Apply() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const router = useRouter();
  const { user, profile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [city, setCity] = useState("");
  const [shop, setShop] = useState("");
  const send = useMutation({
    mutationFn: () =>
      applyAsDropshipper(supabase, user!.id, {
        full_name: name.trim(), phone: phone.trim(), city, business_name: shop.trim() || null,
        cnic: null, payout_method: null, payout_account_title: null, payout_account_number: null, bank_name: null,
      }),
    onSuccess: () => {
      setArea("ds", true);
      return qc.invalidateQueries({ queryKey: ["my-dropshipper"] });
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const ready = name.trim() && phone.trim() && city;
  return (
    <Page title={t("Join as a dropshipper")}>
      <T c={C.mut}>{t("Choose a KMO product, sell it at your own price, and KMO delivers it. The difference is yours.")}</T>
      <Box style={{ gap: 14 }}>
        <Field label={t("Full name")} value={name} onChangeText={setName} autoComplete="name" />
        <Field label={t("Phone number")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="03XX XXXXXXX" />
        <CityField value={city} onChange={setCity} />
        <Field label={t("Page or shop name (optional)")} value={shop} onChangeText={setShop} />
        <Btn label={t("Send to KMO")} busy={send.isPending} disabled={!ready} onPress={() => send.mutate()} />
        <Btn kind="soft" label={t("Back to shopping")} onPress={() => { setArea("shop", false); router.replace("/"); }} />
      </Box>
    </Page>
  );
}
