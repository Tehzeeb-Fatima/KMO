import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLang } from "@/lib/i18n";
import { C } from "@/lib/theme";
import { Fade } from "@/ui/fade";
import { Btn, Pill, T } from "@/ui/kit";

export default function Welcome() {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { t, locale, setLocale } = useLang();
  const leave = (login: boolean) => {
    void AsyncStorage.setItem("kmo_welcomed", "1").catch(() => {});
    if (login) router.replace("/login");
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.priDark }}>
      <StatusBar style="light" />
      <Image source={require("../../assets/dawat.webp")} contentFit="cover" contentPosition={{ top: "20%", left: "50%" }} style={{ position: "absolute", top: 0, left: 0, right: 0, height: "72%" }} />
      <Fade color={C.priDark} from={0} to={0.42} style={{ left: 0, right: 0, bottom: 0, height: "66%" }} />
      <View style={{ flex: 1, justifyContent: "flex-end", paddingHorizontal: 20, paddingBottom: bottom + 20, gap: 11 }}>
        <Image source={require("../../assets/logo.png")} contentFit="contain" accessibilityLabel="Karachi Mart Online" style={{ width: 68, height: 68 }} />
        <T w="x" z={32} c={C.white} accessibilityRole="header" style={{ letterSpacing: -0.9 }}>{t("Karachi's shops, delivered to your door")}</T>
        <T c="#e6daf0">{t("Clothes, home, beauty, food and handmade gifts from local sellers. Cash on delivery.")}</T>
        <View style={{ flexDirection: "row", gap: 8, marginVertical: 4 }}>
          <Pill label="English" on={locale === "en"} dark onPress={() => setLocale("en")} />
          <Pill label="اردو" on={locale === "ur"} dark onPress={() => setLocale("ur")} />
        </View>
        <Btn label={t("Log in or sign up")} onPress={() => leave(true)} />
        <Btn kind="glass" label={t("Look around first")} onPress={() => leave(false)} />
      </View>
    </View>
  );
}
