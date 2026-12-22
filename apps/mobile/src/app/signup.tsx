import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Platform, View } from "react-native";
import { WebView } from "react-native-webview";
import { signUpWithCaptcha } from "@kmo/shared/api";
import { SITE } from "@/lib/catalog";
import { findArea, HOME } from "@/lib/area";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Box, Btn, Field, Note, Page, Pill, T } from "@/ui/kit";

const KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY;

// The same "are you human" check as the website. It only runs on the site's
// own address, so the small page is given that address.
const CHECK = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;display:flex;justify-content:center}</style><div id="c"></div><script>
const say=(m)=>window.ReactNativeWebView.postMessage(m);
function ready(){turnstile.render("#c",{sitekey:"${KEY}",theme:"light",callback:(t)=>say("ok:"+t),"expired-callback":()=>say("gone"),"error-callback":()=>say("gone")})}
</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=ready" async></script>`;

const SAY = {
  shop: ["Create account", "Track your orders and check out faster.", "Create account"],
  seller: ["Join as a vendor", "Open your store on KMO and sell your own products, from home or a shop. The KMO team checks every application.", "Send vendor application"],
  ds: ["Join as a dropshipper", "Sell KMO products on WhatsApp, Facebook or Instagram at your own price. You need no stock: KMO delivers and you keep the profit.", "Send dropshipper application"],
} as const;
const KINDS = [["shop", "Customer"], ["seller", "Vendor"], ["ds", "Dropshipper"]] as const;

export default function Signup() {
  const router = useRouter();
  const { as, ref } = useLocalSearchParams<{ as?: string; ref?: string }>();
  const kind = as === "seller" || as === "ds" ? as : "shop";
  const { t } = useLang();
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "", again: "", shop: "", place: "", ref: typeof ref === "string" ? ref : "" });
  const [token, setToken] = useState("");
  const [round, setRound] = useState(0);
  const [tried, setTried] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  const go = useMutation({
    mutationFn: async () => {
      const r = await signUpWithCaptcha(supabase, {
        email: f.email.trim(),
        password: f.password,
        captchaToken: token,
        redirectTo: `${SITE}/`,
        data: {
          full_name: f.name.trim(),
          phone: f.phone.trim(),
          ...(kind === "seller"
            ? { role: "vendor", pending_vendor: true, store_name: f.shop.trim(), area: f.place.trim() }
            : kind === "ds"
              ? { city: f.place.trim(), business_name: f.shop.trim(), signup_as: "dropshipper", ...(f.ref.trim() ? { ref: f.ref.trim().toUpperCase() } : {}) }
              : { role: "customer" }),
        },
      });
      const s = r?.session as { access_token: string; refresh_token: string } | null | undefined;
      if (s) {
        await supabase.auth.setSession(s);
        const { data } = await supabase.auth.getUser();
        if (data.user) return HOME[await findArea(data.user.id, kind === "seller" ? "vendor" : "customer")];
      }
      return null;
    },
    onSuccess: (inside) => {
      if (!inside) return;
      void qc.invalidateQueries();
      if (router.canDismiss()) router.dismissAll();
      router.replace(inside);
    },
    // a check can be used once only
    onError: () => {
      setToken("");
      setRound((n) => n + 1);
    },
  });

  const need = (v: string) => (tried && !v.trim() ? t("Please fill this in") : null);
  const short = f.password.length < 8;
  const differ = f.password !== f.again;
  const submit = () => {
    setTried(true);
    if (f.name.trim() && f.email.trim() && f.phone.trim() && (kind === "shop" || f.place.trim()) && (kind !== "seller" || f.shop.trim()) && !short && !differ && token) go.mutate();
  };

  if (go.data === null) {
    return (
      <Page>
        <T w="x" z={29}>{t("Check your email")}</T>
        <T c={C.mut}>{t("We sent a link to {email}. Open it to finish your account, then log in here.", { email: f.email.trim() })}</T>
        {kind !== "shop" ? <Note kind="soft">{t("After that the KMO team checks your application. You can log in here any time to see its status.")}</Note> : null}
        <Btn label={t("Log in")} onPress={() => router.replace({ pathname: "/login", params: { email: f.email.trim() } })} style={{ marginTop: 12 }} />
      </Page>
    );
  }
  return (
    <Page>
      <T w="x" z={29} accessibilityRole="header">{t(SAY[kind][0])}</T>
      <T c={C.mut}>{t(SAY[kind][1])}</T>
      <T w="b" style={{ marginTop: 6 }}>{t("I want to join as")}</T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {KINDS.map(([k, label]) => <Pill key={k} label={t(label)} on={k === kind} onPress={() => { setTried(false); router.setParams({ as: k }); }} />)}
      </View>
      <Box style={{ gap: 14, marginTop: 8 }}>
        <Field label={t("Full name")} value={f.name} onChangeText={set("name")} autoComplete="name" error={need(f.name)} />
        {kind !== "shop" ? <Field label={kind === "seller" ? t("Store name") : t("Page or shop name (optional)")} value={f.shop} onChangeText={set("shop")} error={kind === "seller" ? need(f.shop) : null} /> : null}
        {kind !== "shop" ? <Field label={kind === "seller" ? t("Store location") : t("City")} value={f.place} onChangeText={set("place")} placeholder={kind === "seller" ? "Tariq Road, Karachi" : "Karachi"} error={need(f.place)} /> : null}
        {kind === "ds" ? <Field label={t("Invite code (optional)")} value={f.ref} onChangeText={set("ref")} autoCapitalize="characters" autoCorrect={false} placeholder="AB12CD" /> : null}
        <Field label={t("Email")} value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} error={need(f.email)} />
        <Field label={t("Phone number")} value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" placeholder="03XX XXXXXXX" error={need(f.phone)} />
        <Field label={t("Password")} value={f.password} onChangeText={set("password")} secureTextEntry autoCapitalize="none" autoComplete="new-password" hint={t("At least 8 characters")} error={tried && short ? t("At least 8 characters") : null} />
        <Field label={t("Password again")} value={f.again} onChangeText={set("again")} secureTextEntry autoCapitalize="none" autoComplete="new-password" error={tried && differ ? t("The two passwords don't match") : null} />
        {Platform.OS === "web" ? (
          <Btn kind="soft" label={t("Create account on the website")} onPress={() => void WebBrowser.openBrowserAsync(kind === "shop" ? `${SITE}/signup` : SITE)} />
        ) : (
          <View style={{ height: 70 }}>
            <WebView
              key={round}
              source={{ html: CHECK, baseUrl: SITE }}
              originWhitelist={["*"]}
              scrollEnabled={false}
              style={{ backgroundColor: "transparent" }}
              onMessage={(e) => setToken(e.nativeEvent.data.startsWith("ok:") ? e.nativeEvent.data.slice(3) : "")}
            />
          </View>
        )}
        {tried && !token && !go.isError ? <Note>{t("Please wait for the security check above to finish.")}</Note> : null}
        {go.isError ? <Note kind="bad">{t(friendlyError(go.error))}</Note> : null}
        <Btn label={t(SAY[kind][2])} busy={go.isPending} onPress={submit} />
      </Box>
      <Btn kind="soft" label={t("I already have an account")} onPress={() => router.replace("/login")} style={{ backgroundColor: C.white }} />
    </Page>
  );
}
