import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { getMyLoyalty } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { setArea, useArea } from "@/lib/area";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Box, Btn, Header, IconBtn, MenuRow, Pill, T } from "@/ui/kit";
import { Sheet } from "@/ui/overlay";
import { Join } from "@/ui/join";
import { useSignedIn } from "@/ui/need-login";

export default function Account() {
  const router = useRouter();
  const { t, locale, setLocale } = useLang();
  const { user, profile, signOut } = useAuth();
  const qc = useQueryClient();
  const real = useSignedIn();
  const here = useArea();
  const [leaving, setLeaving] = useState(false);
  const { data: loyalty } = useQuery({ queryKey: ["my-loyalty", user?.id], queryFn: () => getMyLoyalty(supabase), enabled: real });
  const name = profile?.full_name?.trim() || user?.email || "";

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={false} title={t("Account")} right={<IconBtn icon="bell" label={t("Notifications")} solid onPress={() => router.push("/notifications")} />} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 6, paddingBottom: 28, gap: 10 }}>
        {real ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Edit profile")} onPress={() => router.push("/profile")} style={[S.row, S.box, { gap: 14, backgroundColor: C.pri }]}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#ffffff24", alignItems: "center", justifyContent: "center" }}>
              <T w="x" z={23} c={C.white}>{(name[0] ?? "K").toUpperCase()}</T>
            </View>
            <View style={S.flex}>
              <T w="b" z={19} c={C.white} numberOfLines={1}>{name}</T>
              <T z={13} c="#e6daf0" numberOfLines={1}>{user?.email}</T>
            </View>
            <T w="b" z={14} c={C.white}>{t("Edit")}</T>
          </Pressable>
        ) : (
          <Box style={{ gap: 10 }}>
            <T w="x" z={21}>{t("Welcome to KMO")}</T>
            <T c={C.mut}>{t("Log in to see your orders, points and saved addresses.")}</T>
            <Btn label={t("Log in")} onPress={() => router.push("/login")} />
            <Btn kind="line" label={t("Create account")} onPress={() => router.push("/signup")} />
          </Box>
        )}

        {real && loyalty ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            {[[t("Points"), loyalty.balance.toLocaleString("en-PK")], [t("KMO wallet"), rs(loyalty.wallet_balance)]].map(([k, v]) => (
              <Pressable key={k} accessibilityRole="button" onPress={() => router.push("/points")} style={[S.box, S.flex]}>
                <T z={13} c={C.mut}>{k}</T>
                <T w="x" z={20} c={C.pri}>{v}</T>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Box style={{ paddingVertical: 6 }}>
          {real ? (
            <>
              <MenuRow first icon="box" label={t("My orders")} onPress={() => router.navigate("/orders")} />
              <MenuRow icon="pin" label={t("My addresses")} onPress={() => router.push("/addresses")} />
              <MenuRow icon="gift" label={t("Points and wallet")} onPress={() => router.push("/points")} />
              <MenuRow icon="store" label={t("Stores I follow")} onPress={() => router.push("/following")} />
            </>
          ) : (
            <MenuRow first icon="truck" label={t("Track an order")} onPress={() => router.push("/track")} />
          )}
          <MenuRow icon="heart" label={t("Saved items")} onPress={() => router.push("/saved")} />
          <MenuRow icon="chat" label={t("Chat with KMO")} onPress={() => router.push("/messages")} />
          <MenuRow icon="help" label={t("Help and policies")} onPress={() => router.push("/help")} />
        </Box>

        {here?.ds ? <Btn kind="line" icon="share" label={t("Go to my dropship account")} onPress={() => { setArea("ds"); router.replace("/ds"); }} /> : <Join member={!!real} />}

        <Box style={{ gap: 10 }}>
          <View style={[S.row, { gap: 13 }]}>
            <T w="s" style={S.flex}>{t("Language")}</T>
            <Pill soft label="English" on={locale === "en"} onPress={() => setLocale("en")} />
            <Pill soft label="اردو" on={locale === "ur"} onPress={() => setLocale("ur")} />
          </View>
        </Box>
        {real ? <Btn kind="soft" icon="out" label={t("Log out")} onPress={() => setLeaving(true)} style={{ backgroundColor: C.white }} /> : null}
      </ScrollView>
      <Sheet open={leaving} onClose={() => setLeaving(false)} title={t("Log out?")}>
        <T c={C.mut}>{t("Your cart and orders stay in your account.")}</T>
        <Btn kind="danger" label={t("Log out")} onPress={() => { setLeaving(false); void signOut().then(() => { qc.clear(); setArea("shop", false); }); }} />
        <Btn kind="soft" label={t("Stay logged in")} onPress={() => setLeaving(false)} />
      </Sheet>
    </View>
  );
}
