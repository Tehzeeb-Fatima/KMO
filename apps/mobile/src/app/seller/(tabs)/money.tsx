import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { commissionStatus, createPayout, getVendorDueAmount, listVendorPayouts, membershipStatus, notifyAdmins } from "@kmo/shared/api";
import { SITE } from "@/lib/catalog";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { bucketOf, useLiveSettings, useVendor, useVendorOrders } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, day, rs, S } from "@/lib/theme";
import { Box, Btn, Failed, Field, Line, Link, Loading, T, Tag } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";
import { Hero, Stat } from "@/ui/partner";

export default function SellerMoney() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const { data: settings } = useLiveSettings();
  const due = useQuery({ queryKey: ["vendor-due", v?.id], queryFn: () => getVendorDueAmount(supabase, v!.id), enabled: !!v });
  const payouts = useQuery({ queryKey: ["vendor-payouts", v?.id], queryFn: () => listVendorPayouts(supabase, v!.id), enabled: !!v });
  const orders = useVendorOrders();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");

  const list = payouts.data ?? [];
  const paid = list.filter((p) => p.status === "paid").reduce((n, p) => n + Number(p.amount), 0);
  // money already asked for can't be asked for twice
  const asked = list.filter((p) => p.status === "pending").reduce((n, p) => n + Number(p.amount), 0);
  const free = Math.max(0, Math.round(((due.data ?? 0) - asked) * 100) / 100);
  const way = (orders.data ?? []).filter((o) => bucketOf(o) === "way" || bucketOf(o) === "packed").reduce((n, o) => n + Number(o.net_amount), 0);
  const com = v && settings ? commissionStatus(v.membership_started_at, settings.commission_free_months, v.commission_rate, settings.default_commission_rate) : null;
  const member = v && settings ? membershipStatus(v.membership_started_at, settings.vendor_free_trial_months) : null;
  const n = Number(amount);
  const bad = amount && !(n > 0) ? t("Enter an amount") : n > free ? t("You can ask for up to {n}", { n: rs(free) }) : null;

  const ask = useMutation({
    mutationFn: async () => {
      await createPayout(supabase, { vendor_id: v!.id, amount: n });
      await notifyAdmins(supabase, { type: "payout_request", title: `Payout request: Rs. ${n.toLocaleString()}`, body: `${v!.store_name} requested a withdrawal.`, link: "/payouts" }).catch(() => {});
    },
    onSuccess: async () => {
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["vendor-payouts"] });
      toast(t("Request sent to KMO"));
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const reload = () => Promise.all([due.refetch(), payouts.refetch(), orders.refetch()]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={due.isRefetching} tintColor={C.white} onRefresh={() => void reload()} />}>
        <Hero>
          <T z={14} c="#e6daf0">{t("You can withdraw")}</T>
          <T w="x" z={38} c={C.white} numberOfLines={1} adjustsFontSizeToFit>{due.data == null || !payouts.data ? "…" : rs(free)}</T>
          {asked > 0 ? <T z={14} c="#e6daf0">{t("{n} already asked for, KMO is sending it", { n: rs(asked) })}</T> : null}
          <Btn label={t("Withdraw")} icon="wallet" disabled={free <= 0 || !payouts.data} onPress={() => { setAmount(String(free)); setOpen(true); }} style={{ marginTop: 14 }} />
        </Hero>
        <View style={{ paddingHorizontal: 16, gap: 10, marginTop: -30 }}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat label={t("On the way")} value={rs(way)} text={t("Added after delivery")} />
            <Stat label={t("Paid to you")} value={rs(paid)} text={t("All time")} color={C.ok} />
          </View>
          {due.isError || payouts.isError ? <Failed onRetry={() => void reload()} /> : null}
          {com ? (
            <Box title={t("KMO charges")}>
              <Line k={t("Commission now")} v={`${com.currentRate}%`} />
              {com.inFreePeriod ? <T z={13} c={C.mut}>{t("No commission until {d}. After that {n}% of each sale.", { d: day(com.startsAt.toISOString()), n: com.rateAfter })}</T> : null}
              {member && settings && Number(settings.vendor_membership_fee) > 0 ? (
                <>
                  <Line k={t("Monthly fee")} v={member.inFreeTrial ? t("Free now") : rs(settings.vendor_membership_fee)} />
                  {member.inFreeTrial ? <T z={13} c={C.mut}>{t("{n} a month from {d}", { n: rs(settings.vendor_membership_fee), d: day(member.trialEndsAt.toISOString()) })}</T> : null}
                </>
              ) : null}
              <Link label={t("Read the store agreement")} onPress={() => void WebBrowser.openBrowserAsync(`${SITE}/vendor-agreement`)} />
            </Box>
          ) : null}
          <Box title={t("Payments")}>
            {payouts.isLoading ? <Loading /> : list.length ? (
              list.map((p, i) => (
                <View key={p.id} style={[S.row, { gap: 12, paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                  <View style={S.flex}>
                    <T w="b">{rs(p.amount)}</T>
                    <T z={13} c={C.mut}>{[day(p.payout_date ?? p.created_at), p.transaction_reference].filter(Boolean).join(" · ")}</T>
                  </View>
                  <Tag label={t(p.status === "paid" ? "Sent" : p.status === "pending" ? "Waiting" : "Not sent")} kind={p.status === "paid" ? "success" : p.status === "pending" ? "warning" : "danger"} />
                </View>
              ))
            ) : (
              <T c={C.mut}>{t("No payments yet. After an order is delivered, its money shows here.")}</T>
            )}
          </Box>
        </View>
      </ScrollView>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Withdraw")}>
        <Field label={t("How much? (Rs.)")} value={amount} onChangeText={(x) => setAmount(x.replace(/[^0-9.]/g, ""))} keyboardType="numeric" error={bad} />
        <T z={13} c={C.mut}>{t("KMO sends the money to your account and shows the reference here.")}</T>
        <Btn label={t("Ask KMO for {n}", { n: rs(n || 0) })} busy={ask.isPending} disabled={!(n > 0) || !!bad} onPress={() => ask.mutate()} />
      </Sheet>
    </View>
  );
}
