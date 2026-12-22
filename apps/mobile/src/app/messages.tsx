import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { getCustomerAdminConversation, getOrCreateAdminCustomerConversation } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { useSettings } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Chat } from "@/ui/chat";
import { Btn, Failed, Page } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";

export function useWhatsApp() {
  const { data } = useSettings();
  const n = data?.whatsapp_number?.replace(/\D/g, "");
  return n ? () => void Linking.openURL(`https://wa.me/${n}`).catch(() => {}) : null;
}

export default function Messages() {
  const { t } = useLang();
  const whatsapp = useWhatsApp();
  return (
    <NeedLogin title={t("Chat with KMO")} text={t("Log in to chat here, or message us on WhatsApp.")} extra={whatsapp ? <Btn kind="soft" icon="chat" label={t("Open WhatsApp")} onPress={whatsapp} style={{ backgroundColor: C.white }} /> : null}>
      <Thread />
    </NeedLogin>
  );
}

function Thread() {
  const { about } = useLocalSearchParams<{ about?: string }>();
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const conv = useQuery({ queryKey: ["kmo-chat", user?.id], queryFn: () => getCustomerAdminConversation(supabase, user!.id) });
  if (conv.isError) return <Page title={t("Chat with KMO")}><Failed onRetry={() => void conv.refetch()} /></Page>;
  return (
    <Chat
      id={conv.data?.id}
      title={t("Chat with KMO")}
      wait={conv.isLoading}
      start={async () => (await getOrCreateAdminCustomerConversation(supabase, user!.id)).id}
      onStart={() => qc.invalidateQueries({ queryKey: ["kmo-chat"] })}
      empty={t("Ask us about an order, a product or a return. Our team replies here.")}
      first={about ? `${t("Order")} ${about}: ` : ""}
    />
  );
}
