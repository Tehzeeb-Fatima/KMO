import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { setMyShipAsDefault } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { setArea } from "@/lib/area";
import { useMe, useRates } from "@/lib/dropship";
import { useLang } from "@/lib/i18n";
import { C, rs, S } from "@/lib/theme";
import { Box, Line, MenuRow, Page, T } from "@/ui/kit";
import { LanguageRow, LogoutBtn, Option } from "@/ui/partner";
import { supabase } from "@/lib/supabase";

export default function DsAccount() {
  const { t } = useLang();
  const router = useRouter();
  const { user } = useAuth();
  const { data: me } = useMe();
  const { data: rates } = useRates();
  const qc = useQueryClient();
  const storeName = me?.store_name || me?.business_name || null;
  const shipAs = useMutation({
    mutationFn: (v: "kmo" | "store") => setMyShipAsDefault(supabase, me!.id, v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-dropshipper"] }),
  });
  return (
    <Page title={t("Account")}>
      <Box style={[S.row, { gap: 14 }]}>
        <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: C.pri, alignItems: "center", justifyContent: "center" }}><T w="x" z={24} c={C.white}>{(me?.full_name.trim()[0] ?? "K").toUpperCase()}</T></View>
        <View style={S.flex}>
          <T w="x" z={20} numberOfLines={1}>{me?.business_name || me?.full_name}</T>
          <T z={13} c={C.mut} numberOfLines={1}>{user?.email}</T>
        </View>
      </Box>
      <Box style={{ paddingVertical: 6 }}>
        <MenuRow first icon="store" label={t("My store")} sub={me?.store_on && me.store_slug ? t("Your link is on") : t("Your own page with your prices")} onPress={() => router.push("/ds/store")} />
        <MenuRow icon="star" label={t("Rewards")} sub={t("Your level and the weekly top sellers")} onPress={() => router.push("/ds/rewards")} />
        <MenuRow icon="pct" label={t("KMO charges")} sub={t("Commission and delivery by city and weight")} onPress={() => router.push("/ds/charges")} />
        <MenuRow icon="star" label={t("Invite and earn")} sub={t("Bring a friend, get a bonus on their sales")} onPress={() => router.push("/ds/invite")} />
        <MenuRow icon="user" label={t("My details")} sub={t("Name, phone and city")} onPress={() => router.push("/ds/details")} />
        <MenuRow icon="wallet" label={t("Payment account")} sub={t("Where KMO sends your profit")} onPress={() => router.push("/ds/payout")} />
        <MenuRow icon="chat" label={t("Message KMO")} onPress={() => router.push("/messages")} />
        <MenuRow icon="help" label={t("Help")} onPress={() => router.push("/help")} />
      </Box>
      <Box title={t("Name on your parcels")}>
        <T z={13} c={C.mut}>{t("Your usual choice. You can change it on each order.")}</T>
        <Option first on={me?.ship_as_default !== "store"} label="Karachi Mart Online" onPress={() => shipAs.mutate("kmo")} />
        <Option on={me?.ship_as_default === "store"} label={storeName || t("Your store name")} text={storeName ? t("Your customer sees your name, not KMO") : t("Add your store name in My store first")} onPress={() => (storeName ? shipAs.mutate("store") : router.push("/ds/store"))} />
      </Box>
      {rates ? (
        <Box title={t("KMO charges")}>
          <Line k={t("Delivery, each order")} v={rates.deliveryFee > 0 ? rs(rates.deliveryFee) : t("Free")} />
          <Line k={t("Commission on your sale")} v={`${rates.commissionRate}%`} />
        </Box>
      ) : null}
      <Box style={{ paddingVertical: 6 }}>
        <MenuRow first icon="cart" label={t("Shop on KMO")} sub={t("Buy for yourself with this account")} onPress={() => { setArea("shop", true); router.dismissAll(); router.replace("/"); }} />
      </Box>
      <LanguageRow />
      <LogoutBtn />
    </Page>
  );
}
