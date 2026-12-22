import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { getVendorAdminConversation, listVendorConversations } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, day, S } from "@/lib/theme";
import { Icon } from "@/ui/icon";
import { Box, Empty, Failed, Loading, Page, T } from "@/ui/kit";

export default function SellerMessages() {
  const { t } = useLang();
  const router = useRouter();
  const { user } = useAuth();
  const { data: v } = useVendor();
  const q = useQuery({ queryKey: ["vendor-chats", v?.id], queryFn: () => listVendorConversations(supabase, v!.id), enabled: !!v });
  const kmo = useQuery({ queryKey: ["vendor-kmo-chat", v?.id], queryFn: () => getVendorAdminConversation(supabase, v!.id), enabled: !!v });
  const row = (id: string, name: string, last?: { body: string; created_at: string; sender_id: string }, pri?: boolean) => {
    const wait = !!last && last.sender_id !== user?.id;
    return (
      <Pressable key={id} accessibilityRole="button" accessibilityLabel={name} onPress={() => router.push({ pathname: "/seller/chat/[id]", params: { id, name } })} style={({ pressed }) => [S.box, S.row, { gap: 12, padding: 13, opacity: pressed ? 0.6 : 1 }]}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: pri ? C.pri : C.tint2, alignItems: "center", justifyContent: "center" }}>
          {pri ? <Icon n="help" s={22} c={C.white} /> : <T w="x" z={19} c={C.pri}>{(name.trim()[0] ?? "C").toUpperCase()}</T>}
        </View>
        <View style={S.flex}>
          <T w="b" numberOfLines={1}>{name}</T>
          <T z={13.5} w={wait ? "s" : "r"} c={wait ? C.ink : C.mut} numberOfLines={1}>{last?.body ?? t("Start the chat")}</T>
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          {last ? <T z={12} c={C.mut}>{day(last.created_at).replace(/ \d{4}$/, "")}</T> : null}
          {wait ? <View accessibilityLabel={t("Waiting for your reply")} style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: C.acc }} /> : null}
        </View>
      </Pressable>
    );
  };
  return (
    <Page title={t("Messages")} onRefresh={() => Promise.all([q.refetch(), kmo.refetch()])}>
      {row("kmo", t("KMO team"), kmo.data?.messages.at(-1), true)}
      <T w="b" z={18} accessibilityRole="header" style={{ marginTop: 12 }}>{t("Customers")}</T>
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : q.data?.length ? (
        q.data.map((c) => row(c.id, c.profiles?.full_name || t("Customer"), c.messages.at(-1)))
      ) : (
        <Box><Empty title={t("No messages yet")} text={t("When a customer writes to your store, it shows here.")} /></Box>
      )}
    </Page>
  );
}
