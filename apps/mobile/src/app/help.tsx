import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { submitContactMessage } from "@kmo/shared/api";
import { SITE } from "@/lib/catalog";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { Box, Btn, Field, MenuRow, Note, Page } from "@/ui/kit";
import { useWhatsApp } from "./messages";

const PAGES = [
  ["Common questions", "faqs"],
  ["Shipping policy", "shipping-policy"],
  ["Exchange policy", "exchange-policy"],
  ["Privacy policy", "privacy"],
  ["Terms", "terms"],
  ["About KMO", "about"],
] as const;

export default function Help() {
  const router = useRouter();
  const { t } = useLang();
  const whatsapp = useWhatsApp();
  const [f, setF] = useState({ fullName: "", phone: "", message: "" });
  const send = useMutation({ mutationFn: () => submitContactMessage(supabase, f) });
  return (
    <Page title={t("Help and policies")}>
      <Box style={{ paddingVertical: 6 }}>
        <MenuRow first icon="chat" label={t("Chat with KMO")} onPress={() => router.push("/messages")} />
        {whatsapp ? <MenuRow icon="chat" label={t("Open WhatsApp")} onPress={whatsapp} /> : null}
        <MenuRow icon="truck" label={t("Track an order")} onPress={() => router.push("/track")} />
      </Box>
      <Box style={{ paddingVertical: 6 }}>
        {PAGES.map(([label, path], i) => <MenuRow key={path} first={!i} icon="help" label={t(label)} onPress={() => void WebBrowser.openBrowserAsync(`${SITE}/${path}`)} />)}
      </Box>
      <Box title={t("Send us a message")} style={{ gap: 12 }}>
        {send.isSuccess ? <Note kind="ok">{t("Thank you. We got your message and will reply soon.")}</Note> : (
          <>
            <Field label={t("Full name")} value={f.fullName} onChangeText={(v) => setF({ ...f, fullName: v })} autoComplete="name" />
            <Field label={t("Phone number")} value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" autoComplete="tel" />
            <Field label={t("How can we help?")} value={f.message} onChangeText={(v) => setF({ ...f, message: v })} multiline />
            {send.isError ? <Note kind="bad">{t(friendlyError(send.error))}</Note> : null}
            <Btn label={t("Send")} busy={send.isPending} disabled={!f.fullName.trim() || !f.phone.trim() || !f.message.trim()} onPress={() => send.mutate()} />
          </>
        )}
      </Box>
    </Page>
  );
}
