import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { answerProductQuestion, listVendorQuestions, listVendorReviews, replyToReview } from "@kmo/shared/api";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, day, S } from "@/lib/theme";
import { Box, Btn, Empty, Failed, Field, Link, Loading, Page, Stars, T } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Choices } from "@/ui/partner";

type Tab = "reviews" | "questions";

export default function SellerReviews() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const reviews = useQuery({ queryKey: ["vendor-reviews", v?.id], queryFn: () => listVendorReviews(supabase, v!.id), enabled: !!v });
  const questions = useQuery({ queryKey: ["vendor-questions", v?.id], queryFn: () => listVendorQuestions(supabase, v!.id), enabled: !!v });
  const [tab, setTab] = useState<Tab>("reviews");
  const [on, setOn] = useState<{ id: string; tab: Tab; text: string } | null>(null);
  const [reply, setReply] = useState("");
  const begin = (id: string, text: string, old: string | null) => {
    setReply(old ?? "");
    setOn({ id, tab, text });
  };
  const send = useMutation({
    mutationFn: async () => {
      if (on!.tab === "reviews") await replyToReview(supabase, on!.id, reply.trim());
      else await answerProductQuestion(supabase, on!.id, reply.trim());
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [on!.tab === "reviews" ? "vendor-reviews" : "vendor-questions"] });
      setOn(null);
      toast(t("Reply sent"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });

  const q = tab === "reviews" ? reviews : questions;
  const rows = [
    ...(tab === "reviews"
      ? (reviews.data ?? []).map((r) => ({ id: r.id, who: r.reviewer_name || r.profiles?.full_name || t("Customer"), product: r.products.name, text: r.body ?? "", answer: r.vendor_reply, at: r.created_at, stars: r.rating }))
      : (questions.data ?? []).map((r) => ({ id: r.id, who: r.profiles?.full_name || t("Customer"), product: r.products.name, text: r.question, answer: r.answer, at: r.created_at, stars: 0 }))),
  ].sort((a, b) => Number(!!a.answer) - Number(!!b.answer));
  const open = (list?: { vendor_reply?: string | null; answer?: string | null }[]) => (list ?? []).filter((x) => !x.vendor_reply && !x.answer).length;

  return (
    <Page title={t("Reviews and questions")} onRefresh={() => q.refetch()}>
      <Choices list={[{ v: "reviews", label: t("Reviews"), n: open(reviews.data) }, { v: "questions", label: t("Questions"), n: open(questions.data) }]} value={tab} onPick={setTab} />
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : rows.length ? (
        rows.map((r) => (
          <Box key={r.id} style={{ gap: 6 }}>
            <View style={[S.between, { gap: 10 }]}>
              <T w="b" style={S.flex}>{r.who}</T>
              {r.stars ? <Stars n={r.stars} /> : null}
            </View>
            <T z={13} c={C.mut}>{r.product} · {day(r.at)}</T>
            {r.text ? <T>{r.text}</T> : null}
            {r.answer ? (
              <View style={{ backgroundColor: C.tint, borderRadius: 16, padding: 12 }}>
                <T w="b" z={13} c={C.pri}>{t("Your reply")}</T>
                <T z={14}>{r.answer}</T>
              </View>
            ) : null}
            <Link label={r.answer ? t("Change reply") : t("Reply")} color={r.answer ? C.priLight : C.acc} onPress={() => begin(r.id, r.text || r.product, r.answer)} />
          </Box>
        ))
      ) : (
        <Empty title={tab === "reviews" ? t("No reviews yet") : t("No questions yet")} text={tab === "reviews" ? t("Customers can review a product after it is delivered.") : t("Questions from your product pages show here.")} />
      )}
      <Sheet open={!!on} onClose={() => setOn(null)} title={t("Reply")}>
        <T c={C.mut}>{on?.text}</T>
        <Field placeholder={t("Write your reply")} multiline value={reply} onChangeText={setReply} />
        <T z={13} c={C.mut}>{t("Everyone can read this on the product page.")}</T>
        <Btn label={t("Send reply")} busy={send.isPending} disabled={!reply.trim()} onPress={() => send.mutate()} />
      </Sheet>
    </Page>
  );
}
