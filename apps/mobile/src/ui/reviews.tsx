import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { createReview, listProductReviews } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, S } from "@/lib/theme";
import { Btn, Field, Link, Note, Stars, T } from "./kit";
import { Sheet } from "./overlay";

/** Writing a review: shown on a product and on a delivered order. Admin checks it before it appears. */
export function ReviewSheet({ productId, open, onClose, name }: { productId: string; open: boolean; onClose: () => void; name?: string }) {
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const send = useMutation({
    mutationFn: () => createReview(supabase, { product_id: productId, customer_id: user!.id, rating, body: body.trim() }),
    onSuccess: () => {
      setBody("");
      return qc.invalidateQueries({ queryKey: ["reviews", productId] });
    },
  });
  const close = () => {
    onClose();
    send.reset();
  };
  return (
    <Sheet open={open} onClose={close} title={t("Write a review")}>
      {name ? <T c={C.mut}>{name}</T> : null}
      {send.isSuccess ? (
        <>
          <Note kind="ok">{t("Thank you. Your review will show after KMO checks it.")}</Note>
          <Btn label={t("Done")} onPress={close} />
        </>
      ) : (
        <>
          <Stars n={rating} s={30} set={setRating} />
          <Field label={t("Your review")} multiline value={body} onChangeText={setBody} placeholder={t("How is the product?")} />
          {send.isError ? <Note kind="bad">{friendlyError(send.error)}</Note> : null}
          <Btn label={t("Send review")} busy={send.isPending} disabled={!body.trim()} onPress={() => send.mutate()} />
        </>
      )}
    </Sheet>
  );
}

export function Reviews({ productId }: { productId: string }) {
  const { t } = useLang();
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const { data } = useQuery({ queryKey: ["reviews", productId], queryFn: () => listProductReviews(supabase, productId) });
  const list = data ?? [];
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
  const real = !!user && !user.is_anonymous;
  return (
    <View style={S.box}>
      <View style={S.between}>
        <T w="b" z={18} accessibilityRole="header">{t("Reviews")}{list.length ? ` (${list.length})` : ""}</T>
        <Link label={t("Write a review")} onPress={() => (real ? setOpen(true) : router.push("/login"))} />
      </View>
      {list.length ? (
        <View style={[S.row, { gap: 8 }]}>
          <T w="x" z={22}>{avg.toFixed(1)}</T>
          <Stars n={avg} s={17} />
        </View>
      ) : (
        <T c={C.mut}>{t("No reviews yet. Be the first to tell others.")}</T>
      )}
      {(all ? list : list.slice(0, 3)).map((r) => (
        <View key={r.id} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12, marginTop: 12, gap: 3 }}>
          <View style={S.between}>
            <T w="b" numberOfLines={1} style={S.flex}>{r.reviewer_name ?? r.profiles?.full_name ?? t("Customer")}</T>
            <Stars n={r.rating} s={13} />
          </View>
          {r.body ? <T>{r.body}</T> : null}
          {r.vendor_reply ? (
            <View style={{ backgroundColor: C.tint, borderRadius: 14, padding: 11, marginTop: 4 }}>
              <T z={14} c={C.pri}><T w="b" z={14} c={C.pri}>{t("Store's reply")}: </T>{r.vendor_reply}</T>
            </View>
          ) : null}
        </View>
      ))}
      {list.length > 3 && !all ? <Link label={t("See all reviews")} onPress={() => setAll(true)} /> : null}
      <ReviewSheet productId={productId} open={open} onClose={() => setOpen(false)} />
    </View>
  );
}
