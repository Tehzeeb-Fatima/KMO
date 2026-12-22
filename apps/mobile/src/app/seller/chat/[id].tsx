import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { getOrCreateAdminVendorConversation, getVendorAdminConversation } from "@kmo/shared/api";
import { useLang } from "@/lib/i18n";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { Chat } from "@/ui/chat";

/** A chat with one customer, or with the KMO team when the id is "kmo". */
export default function SellerChat() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { t } = useLang();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const kmo = id === "kmo";
  const q = useQuery({ queryKey: ["vendor-kmo-chat", v?.id], queryFn: () => getVendorAdminConversation(supabase, v!.id), enabled: !!v && kmo });
  return (
    <Chat
      id={kmo ? q.data?.id : id}
      title={kmo ? t("KMO team") : name || t("Customer")}
      wait={kmo && q.isPending}
      start={async () => (kmo ? (await getOrCreateAdminVendorConversation(supabase, v!.id)).id : id)}
      onStart={() => Promise.all([qc.invalidateQueries({ queryKey: ["vendor-kmo-chat"] }), qc.invalidateQueries({ queryKey: ["vendor-chats"] })])}
      empty={kmo ? t("Ask the KMO team anything about your store.") : t("No messages yet")}
    />
  );
}
