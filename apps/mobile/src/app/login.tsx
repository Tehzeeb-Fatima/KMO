import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useState } from "react";
import { mergeCartLines, readCartLines } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { findArea, HOME } from "@/lib/area";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Join } from "@/ui/join";
import { Box, Btn, Field, Link, Note, Page, T } from "@/ui/kit";

export default function Login() {
  const { next, existing, email: given } = useLocalSearchParams<{ next?: string; existing?: string; email?: string }>();
  const router = useRouter();
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [email, setEmail] = useState(given ?? "");
  const [password, setPassword] = useState("");

  const go = useMutation({
    mutationFn: async () => {
      // what a guest put in the cart comes along
      const lines = user?.is_anonymous ? await readCartLines(supabase) : [];
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      const { data: who } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
      if (who && who.role !== "customer" && who.role !== "vendor") {
        await supabase.auth.signOut();
        throw new Error(t("The KMO team logs in on the website, not in this app."));
      }
      const area = await findArea(data.user.id, who?.role);
      if (lines.length && area !== "seller") await mergeCartLines(supabase, data.user.id, lines);
      return area;
    },
    onSuccess: (area) => {
      void qc.invalidateQueries();
      if (area !== "shop") {
        if (router.canDismiss()) router.dismissAll();
        router.replace(HOME[area]);
        return;
      }
      if (next === "/checkout") router.replace("/checkout");
      else if (router.canGoBack()) router.back();
      else router.replace((next ?? "/") as Href);
    },
  });

  return (
    <Page>
      <T w="x" z={29} accessibilityRole="header">{t("Log in")}</T>
      {existing ? <Note kind="soft">{t("This email already has an account. Log in to finish your order. Your cart and address are saved.")}</Note> : <T c={C.mut}>{t("Shoppers, stores and dropshippers all log in here.")}</T>}
      <Box style={{ gap: 14, marginTop: 8 }}>
        <Field label={t("Email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="username" autoCorrect={false} />
        <Field label={t("Password")} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" onSubmitEditing={() => email.trim() && password && go.mutate()} returnKeyType="go" />
        {go.isError ? <Note kind="bad">{t(friendlyError(go.error))}</Note> : null}
        <Btn label={t("Log in")} busy={go.isPending} disabled={!email.trim() || !password} onPress={() => go.mutate()} />
        <Link label={t("Forgot password?")} onPress={() => router.push({ pathname: "/forgot", params: { email: email.trim() } })} />
      </Box>
      <T center c={C.mut} style={{ marginTop: 12 }}>{t("New to KMO?")}</T>
      <Btn kind="line" label={t("Create account")} onPress={() => router.push("/signup")} />
      <Join />
    </Page>
  );
}
