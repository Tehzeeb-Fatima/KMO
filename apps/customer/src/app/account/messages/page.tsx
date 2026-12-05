"use client";

import { Suspense, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Headset } from "lucide-react";
import {
  getCustomerAdminConversation,
  getOrCreateAdminCustomerConversation,
  listMessages,
  sendMessage,
} from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { RequireAuth } from "@/components/require-auth";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/language-context";
import { PageLoader, ListSkeleton } from "@/components/page-loader";

export default function MessagesPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <RequireAuth allowedRoles={["customer"]}>
        <MessagesContent />
      </RequireAuth>
    </Suspense>
  );
}

function MessagesContent() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);

  const { data: adminConv, isLoading } = useQuery({
    queryKey: ["customer-admin-conversation", user?.id],
    queryFn: () => getCustomerAdminConversation(supabase, user!.id),
    enabled: !!user,
  });

  const startAdminChat = useMutation({
    mutationFn: () => getOrCreateAdminCustomerConversation(supabase, user!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["customer-admin-conversation", user?.id] });
      setMobileThreadOpen(true);
    },
  });

  function openAdminChat() {
    if (adminConv) setMobileThreadOpen(true);
    else startAdminChat.mutate();
  }

  return (
    <div className="mx-auto w-full max-w-[900px] px-4 py-8 sm:px-6">
      <h1 className="mb-5 text-xl font-extrabold tracking-[-0.03em] text-ink sm:text-2xl">
        {t.account.messagesTitle}
      </h1>

      {isLoading ? (
        <ListSkeleton rows={4} rowClassName="h-16" />
      ) : (
        <div className="grid h-[560px] grid-cols-1 overflow-hidden rounded-xl border border-border bg-surface sm:grid-cols-[240px_minmax(0,1fr)]">
          <div
            className={cn(
              "overflow-y-auto border-border sm:block sm:border-r",
              mobileThreadOpen ? "hidden" : "block",
            )}
          >
            <button
              type="button"
              onClick={openAdminChat}
              className="flex w-full items-center gap-2.5 border-b border-[#F5F0EE] p-3.5 text-left"
              style={{ background: adminConv ? "var(--color-primary-tint)" : "transparent" }}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-white">
                <Headset className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-ink-dark">KMO Support</span>
                <p className="line-clamp-1 text-[13.5px] text-muted">
                  {adminConv?.messages.at(-1)?.body ?? "Message the KMO team"}
                </p>
              </div>
            </button>
          </div>
          {adminConv ? (
            <div className={cn("flex-col sm:flex", mobileThreadOpen ? "flex" : "hidden")}>
              <Thread conversationId={adminConv.id} title="KMO Support" onBack={() => setMobileThreadOpen(false)} />
            </div>
          ) : (
            <div className="hidden items-center justify-center p-8 text-center text-[15.5px] text-muted sm:flex">
              Message KMO Support.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Thread({
  conversationId,
  title,
  onBack,
}: {
  conversationId: string;
  title?: string | null;
  onBack: () => void;
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");

  const { data: messages } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => listMessages(supabase, conversationId),
  });

  const sendMutation = useMutation({
    mutationFn: () => sendMessage(supabase, conversationId, user!.id, draft),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
      queryClient.invalidateQueries({ queryKey: ["customer-conversations"] });
      queryClient.invalidateQueries({ queryKey: ["customer-admin-conversation"] });
      setDraft("");
    },
  });

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-border p-3 sm:hidden">
        <button
          type="button"
          onClick={onBack}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full hover:bg-surface-alt"
        >
          <ChevronLeft className="h-[18px] w-[18px] text-ink-dark" />
        </button>
        <span className="truncate text-[15px] font-bold text-ink-dark">{title}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="flex flex-col gap-2">
          {messages?.map((m) => {
            const outgoing = m.sender_id === user?.id;
            return (
              <div
                key={m.id}
                className="max-w-[85%] rounded-lg px-3.5 py-2.5 text-[15px] sm:max-w-[70%]"
                style={{
                  alignSelf: outgoing ? "flex-end" : "flex-start",
                  background: outgoing ? "var(--color-primary)" : "var(--color-primary-tint)",
                  color: outgoing ? "#fff" : "var(--color-ink-dark)",
                }}
              >
                {m.body}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex gap-2 border-t border-border p-3">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft.trim()) sendMutation.mutate();
          }}
          placeholder={t.account.writeMessagePlaceholder}
          className="min-w-0 flex-1 rounded-full border border-border px-4 py-2.5 text-[15px] outline-none focus:border-primary-light"
        />
        <button
          type="button"
          disabled={!draft.trim() || sendMutation.isPending}
          onClick={() => sendMutation.mutate()}
          className="shrink-0 rounded-full bg-primary px-5 py-2.5 text-[13.5px] font-bold text-white disabled:opacity-60"
        >
          {t.account.send}
        </button>
      </div>
    </div>
  );
}
