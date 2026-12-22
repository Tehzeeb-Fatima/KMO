import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { listMessages, sendMessage } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, dayTime, F } from "@/lib/theme";
import { Failed, Header, IconBtn, Loading, T } from "./kit";
import { useToast } from "./overlay";

/** One conversation. `start` makes it when the first message is sent. */
export function Chat({ id, title, wait, start, onStart, empty, first = "" }: { id?: string; title: string; wait?: boolean; start: () => Promise<string>; onStart: () => Promise<unknown>; empty: string; first?: string }) {
  const { t } = useLang();
  const { user } = useAuth();
  const { bottom } = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useRef<FlatList>(null);
  const [text, setText] = useState(first);
  const msgs = useQuery({ queryKey: ["messages", id], queryFn: () => listMessages(supabase, id!), enabled: !!id });

  // new replies arrive by themselves while the chat is open
  useEffect(() => {
    if (!id) return;
    const ch = supabase
      .channel(`chat-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` }, () => void qc.invalidateQueries({ queryKey: ["messages", id] }))
      .subscribe();
    return () => void supabase.removeChannel(ch);
  }, [id, qc]);

  const send = useMutation({
    mutationFn: async (body: string) => {
      const c = id ?? (await start());
      await sendMessage(supabase, c, user!.id, body);
      return c;
    },
    onMutate: () => setText(""),
    onSuccess: (c) => Promise.all([onStart(), qc.invalidateQueries({ queryKey: ["messages", c] })]),
    onError: (e, body) => { setText(body); toast(friendlyError(e)); },
  });
  const loading = !!wait || (!!id && msgs.isLoading);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }}>
      <Header title={title} />
      {loading ? <View style={{ flex: 1 }}><Loading /></View> : msgs.isError ? (
        <View style={{ flex: 1 }}><Failed onRetry={() => void msgs.refetch()} /></View>
      ) : (
        <FlatList
          ref={list}
          data={msgs.data ?? []}
          keyExtractor={(m) => m.id}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }}
          ListEmptyComponent={<T c={C.mut} center style={{ marginTop: 40 }}>{empty}</T>}
          renderItem={({ item: m }) => {
            const me = m.sender_id === user?.id;
            return (
              <View style={{ alignSelf: me ? "flex-end" : "flex-start", maxWidth: "82%", backgroundColor: me ? C.pri : C.white, borderRadius: 20, borderBottomRightRadius: me ? 6 : 20, borderBottomLeftRadius: me ? 20 : 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                <T c={me ? C.white : C.ink} selectable>{m.body}</T>
                <T z={11} c={me ? "#d9c9e6" : C.mut} style={{ marginTop: 2 }}>{dayTime(m.created_at)}</T>
              </View>
            );
          }}
        />
      )}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 12, paddingTop: 10, paddingBottom: bottom + 10 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder={t("Write a message")}
          accessibilityLabel={t("Write a message")}
          placeholderTextColor="#8d8396"
          style={[{ flex: 1, minHeight: 46, maxHeight: 120, borderRadius: 23, backgroundColor: C.bg, paddingHorizontal: 16, paddingVertical: 12, fontFamily: F.r, fontSize: 16, color: C.ink }, Platform.OS === "web" && ({ outlineWidth: 0 } as object)]}
        />
        <View style={{ backgroundColor: C.tint, borderRadius: 23, opacity: text.trim() ? 1 : 0.4 }}>
          <IconBtn icon="fwd" label={t("Send")} onPress={() => { const b = text.trim(); if (b && !send.isPending) send.mutate(b); }} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
