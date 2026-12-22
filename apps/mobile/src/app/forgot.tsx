import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { SITE } from "@/lib/catalog";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Box, Btn, Field, Note, Page, T } from "@/ui/kit";

export default function Forgot() {
  const p = useLocalSearchParams<{ email?: string }>();
  const { t } = useLang();
  const [email, setEmail] = useState(p.email ?? "");
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${SITE}/reset-password` });
      if (error) throw error;
    },
  });
  return (
    <Page>
      <T w="x" z={29} accessibilityRole="header">{t("Forgot password?")}</T>
      <T c={C.mut}>{t("We'll email you a link to set a new password.")}</T>
      <Box style={{ gap: 14, marginTop: 8 }}>
        <Field label={t("Email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} />
        {send.isSuccess ? <Note kind="ok">{t("Email sent. Open the link, set a new password, then log in here. Check Spam too.")}</Note> : null}
        {send.isError ? <Note kind="bad">{t(friendlyError(send.error))}</Note> : null}
        <Btn label={send.isSuccess ? t("Send again") : t("Send link")} busy={send.isPending} disabled={!email.trim()} onPress={() => send.mutate()} />
      </Box>
    </Page>
  );
}
