import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Share, View } from "react-native";
import { claimReferral, getMyLoyalty, getMyReferralCode, listMyLoyaltyLedger, listMyPointsConversions, listMyWalletLedger, requestPointsConversion } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { normalizeSpendTiers } from "@kmo/shared/lib/loyalty-tiers";
import { SITE } from "@/lib/catalog";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useSettings } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, day, rs, S } from "@/lib/theme";
import { Box, Btn, Failed, Field, Loading, Note, Page, T, Tag } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";

const KIND: Record<string, string> = {
  earn: "Earned",
  redeem: "Used at checkout",
  reverse_earn: "Taken back",
  refund_redeem: "Returned to you",
  adjust: "Changed by KMO",
  expire: "Expired",
  bonus: "Repeat order bonus",
  reverse_bonus: "Bonus taken back",
  referral: "Friend reward",
  milestone: "Shopping reward",
  reverse_milestone: "Shopping reward taken back",
  convert: "Changed to cash",
  refund_convert: "Request not approved, returned",
};
const n0 = (n: number) => Number(n).toLocaleString("en-PK");

export default function Points() {
  const { t } = useLang();
  return (
    <NeedLogin title={t("Points and wallet")} text={t("Earn points when you shop and turn them into cash for your next order.")}>
      <Body />
    </NeedLogin>
  );
}

function Body() {
  const { t } = useLang();
  const { user } = useAuth();
  const id = user?.id;
  const q = useQuery({ queryKey: ["my-loyalty", id], queryFn: () => getMyLoyalty(supabase) });
  const ledger = useQuery({ queryKey: ["points-ledger", id], queryFn: () => listMyLoyaltyLedger(supabase) });
  const wallet = useQuery({ queryKey: ["wallet-ledger", id], queryFn: () => listMyWalletLedger(supabase) });
  const { data: settings } = useSettings();
  const l = q.data;
  if (!l) return <Page title={t("Points and wallet")}>{q.isError ? <Failed onRetry={() => void q.refetch()} /> : <Loading />}</Page>;

  const tiers = normalizeSpendTiers(settings?.loyalty_spend_tiers);
  const refer = l.enabled && (l.referrer_points > 0 || l.referee_points > 0);
  return (
    <Page title={t("Points and wallet")} onRefresh={() => Promise.all([q.refetch(), ledger.refetch(), wallet.refetch()])}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={[S.box, S.flex, { backgroundColor: C.pri }]}>
          <T z={13} c="#e6daf0">{t("Points")}</T>
          <T w="x" z={28} c={C.white}>{n0(l.balance)}</T>
          <T z={13} c="#e6daf0">{t("Worth {n}", { n: rs(Math.floor(l.balance * l.point_value)) })}</T>
        </View>
        <View style={[S.box, S.flex, { backgroundColor: C.accTint }]}>
          <T z={13} c={C.acc}>{t("KMO wallet")}</T>
          <T w="x" z={24}>{rs(l.wallet_balance)}</T>
          <T z={13} c={C.mut}>{t("Use it at checkout")}</T>
        </View>
      </View>
      {l.enabled ? null : <Note>{t("The points programme is paused right now. Your balance is safe.")}</Note>}
      {l.expiring_soon > 0 ? <Note>{t("{n} points expire in the next 30 days", { n: n0(l.expiring_soon) })}</Note> : null}
      {l.rule ? <Box title={t("Offer running now")}><T>{t("Earn {p} points for every {s} you spend", { p: l.rule.points, s: rs(l.rule.spend_pkr) })}</T>{l.rule.ends_at ? <T z={13} c={C.mut}>{t("Until {d}", { d: day(l.rule.ends_at) })}</T> : null}</Box> : null}
      {l.enabled && l.repeat_every > 0 && l.repeat_bonus_points > 0 ? (
        <Box title={t("Repeat order bonus")}>
          <T>{t("{p} bonus points on every {n} delivered orders", { p: l.repeat_bonus_points, n: l.repeat_every })}</T>
          <T z={13} c={C.mut}>{t("{n} more to go", { n: l.repeat_every - (l.delivered_orders % l.repeat_every) })}</T>
        </Box>
      ) : null}
      {l.enabled && tiers.length ? (
        <Box title={t("Shopping rewards")}>
          <T z={13} c={C.mut}>{t("Delivered shopping so far: {n}", { n: rs(Math.floor(l.lifetime_spend)) })}</T>
          {tiers.map((x) => {
            const done = l.milestones_reached.includes(x.spend_pkr) || l.lifetime_spend >= x.spend_pkr;
            return (
              <View key={x.spend_pkr} style={[S.between, { gap: 10, paddingVertical: 9 }]}>
                <T style={S.flex}>{t("Shop {s}, get {p} points", { s: rs(x.spend_pkr), p: n0(x.points) })}</T>
                <Tag label={done ? t("Done") : t("{n} left", { n: rs(Math.ceil(x.spend_pkr - l.lifetime_spend)) })} kind={done ? "success" : "neutral"} />
              </View>
            );
          })}
        </Box>
      ) : null}
      {l.enabled ? <Convert l={l} /> : null}
      {refer ? <Refer you={l.referrer_points} friend={l.referee_points} claim={l.can_claim_referral} /> : null}
      <Box title={t("Points history")}>
        {ledger.data?.length ? ledger.data.slice(0, 50).map((r) => <Row key={r.id} title={t(KIND[r.kind] ?? r.kind)} sub={[day(r.created_at), r.note].filter(Boolean).join(" · ")} n={r.points} text={n0(r.points)} />) : <T c={C.mut}>{t("No points yet. You get them when an order is delivered.")}</T>}
      </Box>
      {wallet.data?.length ? (
        <Box title={t("Wallet history")}>
          {wallet.data.map((r) => <Row key={r.id} title={Number(r.amount) < 0 ? t("Used at checkout") : t("Added to wallet")} sub={day(r.created_at)} n={Number(r.amount)} text={rs(Number(r.amount))} />)}
        </Box>
      ) : null}
    </Page>
  );
}

function Row({ title, sub, n, text }: { title: string; sub: string; n: number; text: string }) {
  return (
    <View style={[S.between, { gap: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: C.line }]}>
      <View style={S.flex}>
        <T w="s">{title}</T>
        <T z={13} c={C.mut}>{sub}</T>
      </View>
      <T w="b" c={n > 0 ? C.ok : C.bad}>{n > 0 ? "+" : ""}{text}</T>
    </View>
  );
}

function Convert({ l }: { l: Awaited<ReturnType<typeof getMyLoyalty>> }) {
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [v, setV] = useState("");
  const n = Number(v) || 0;
  const { data: asked } = useQuery({ queryKey: ["conversions", user?.id], queryFn: () => listMyPointsConversions(supabase) });
  const send = useMutation({
    mutationFn: () => requestPointsConversion(supabase, n),
    onSuccess: () => {
      setV("");
      return Promise.all(["my-loyalty", "points-ledger", "conversions"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    },
  });
  return (
    <Box title={t("Turn points into cash")} style={{ gap: 10 }}>
      <T z={14} c={C.mut}>{t("1 point = {v}. At least {m} points. KMO checks each request, then the cash comes to your wallet.", { v: rs(l.point_value), m: l.min_redeem_points })}</T>
      {l.pending_conversion ? (
        <Note>{t("Waiting for approval: {p} points for {v}", { p: n0(l.pending_conversion.points), v: rs(l.pending_conversion.amount_pkr) })}</Note>
      ) : l.balance < l.min_redeem_points ? null : (
        <>
          <Field label={t("How many points?")} value={v} onChangeText={(s) => setV(s.replace(/\D/g, ""))} inputMode="numeric" placeholder={String(l.balance)} hint={n ? t("You will get {n}", { n: rs(n * l.point_value) }) : undefined} />
          <Btn label={t("Send request")} busy={send.isPending} disabled={n < l.min_redeem_points || n > l.balance || l.point_value <= 0} onPress={() => send.mutate()} />
        </>
      )}
      {send.isError ? <Note kind="bad">{t(friendlyError(send.error))}</Note> : null}
      {asked?.map((r) => (
        <View key={r.id} style={[S.between, { gap: 10 }]}>
          <T z={13} c={C.mut} style={S.flex}>{day(r.created_at)} · {n0(r.points)} = {rs(Number(r.amount_pkr))}{r.status === "rejected" && r.review_note ? ` · ${r.review_note}` : ""}</T>
          <Tag label={t(r.status === "approved" ? "Approved" : r.status === "rejected" ? "Not approved" : "Waiting")} kind={r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : "warning"} />
        </View>
      ))}
    </Box>
  );
}

function Refer({ you, friend, claim }: { you: number; friend: number; claim: boolean }) {
  const { t } = useLang();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: code } = useQuery({ queryKey: ["referral-code", user?.id], queryFn: () => getMyReferralCode(supabase), staleTime: Infinity });
  const [v, setV] = useState("");
  const use = useMutation({ mutationFn: () => claimReferral(supabase, v.trim().toUpperCase()), onSuccess: () => qc.invalidateQueries({ queryKey: ["my-loyalty"] }) });
  return (
    <Box title={t("Invite a friend")} style={{ gap: 10 }}>
      <T z={14} c={C.mut}>{t("When their first order is delivered, they get {f} points and you get {y}.", { f: friend, y: you })}</T>
      {code ? (
        <View style={[S.between, { gap: 12 }]}>
          <T w="x" z={22} c={C.pri} selectable style={{ letterSpacing: 2 }}>{code}</T>
          <Btn kind="soft" icon="share" label={t("Share")} onPress={() => void Share.share({ message: `Karachi Mart Online: ${SITE}/?ref=${code}` }).catch(() => {})} style={{ minHeight: 46 }} />
        </View>
      ) : null}
      {use.isSuccess ? <Note kind="ok">{t("Done. You get your points after your first delivery.")}</Note> : claim ? (
        <>
          <Field label={t("Have a friend's code?")} value={v} onChangeText={setV} autoCapitalize="characters" autoCorrect={false} error={use.isError ? t(friendlyError(use.error)) : null} />
          <Btn kind="line" label={t("Apply")} busy={use.isPending} disabled={v.trim().length < 6} onPress={() => use.mutate()} />
        </>
      ) : null}
    </Box>
  );
}
