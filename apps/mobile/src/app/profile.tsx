import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@kmo/shared/auth";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { Box, Btn, Field, Note, Page } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";

export default function Profile() {
  const { t } = useLang();
  return (
    <NeedLogin title={t("My profile")} text={t("See your orders, points and saved addresses.")}>
      <Form />
    </NeedLogin>
  );
}

function Form() {
  const { t } = useLang();
  const { user, profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone.trim() }).eq("id", user!.id);
      if (error) throw error;
      await refreshProfile();
    },
  });
  const change = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password: pass });
      if (error) throw error;
      setPass("");
      setAgain("");
    },
  });
  const differ = !!again && pass !== again;
  return (
    <Page title={t("My profile")}>
      <Box style={{ gap: 14 }}>
        <Field label={t("Full name")} value={name} onChangeText={setName} autoComplete="name" />
        <Field label={t("Phone number")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
        <Field label={t("Email")} value={user?.email ?? ""} editable={false} hint={t("To change your email, chat with KMO.")} style={{ opacity: 0.6 }} />
        {save.isSuccess ? <Note kind="ok">{t("Saved")}</Note> : null}
        {save.isError ? <Note kind="bad">{t(friendlyError(save.error))}</Note> : null}
        <Btn label={t("Save")} busy={save.isPending} disabled={!name.trim()} onPress={() => save.mutate()} />
      </Box>
      <Box title={t("Change password")} style={{ gap: 14 }}>
        <Field label={t("New password")} value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoComplete="new-password" hint={t("At least 8 characters")} />
        <Field label={t("Password again")} value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoComplete="new-password" error={differ ? t("The two passwords don't match") : null} />
        {change.isSuccess ? <Note kind="ok">{t("Password changed")}</Note> : null}
        {change.isError ? <Note kind="bad">{t(friendlyError(change.error))}</Note> : null}
        <Btn kind="line" label={t("Change password")} busy={change.isPending} disabled={pass.length < 8 || pass !== again} onPress={() => change.mutate()} />
      </Box>
    </Page>
  );
}
