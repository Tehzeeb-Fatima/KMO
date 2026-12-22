import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "@/lib/i18n";
import { C, rs } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Btn, Line, Note, T } from "@/ui/kit";

export default function Done() {
  const { numbers = "", total = "0", email } = useLocalSearchParams<{ numbers?: string; total?: string; email?: string }>();
  const router = useRouter();
  const { t } = useLang();
  const { top, bottom } = useSafeAreaInsets();
  const list = numbers.split(",").filter(Boolean);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 16, paddingTop: top + 40, paddingBottom: bottom + 16, gap: 12 }}>
      <View style={{ alignItems: "center", gap: 10, marginBottom: 12 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: C.ok, alignItems: "center", justifyContent: "center" }}>
          <Icon n="check" s={46} c={C.white} w={2.4} />
        </View>
        <T w="x" z={27} center accessibilityRole="header">{t("Order placed")}</T>
        <T c={C.mut} center>{t("Keep {n} ready in cash for the rider.", { n: rs(Number(total)) })}</T>
      </View>
      <Box>
        {list.map((n, i) => <Line key={n} k={list.length > 1 ? `${t("Order")} ${i + 1}` : t("Order number")} v={n} />)}
        <Line strong k={t("To pay")} v={rs(Number(total))} />
      </Box>
      {email ? <Note kind="soft">{t("We've emailed a link to {email}. Open it to set your password and track your order.", { email })}</Note> : null}
      <View style={{ flex: 1 }} />
      <Btn label={email ? t("Track order") : t("See my orders")} onPress={() => (email ? router.replace({ pathname: "/track", params: { number: list[0], email } }) : router.replace("/orders"))} />
      <Btn kind="soft" label={t("Keep shopping")} onPress={() => router.replace("/")} style={{ backgroundColor: C.white }} />
    </View>
  );
}
