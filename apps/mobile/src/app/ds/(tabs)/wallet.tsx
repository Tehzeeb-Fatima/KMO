import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { listDropshipLedger } from "@kmo/shared/api";
import { useMe, useWallet } from "@/lib/dropship";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, day, rs, S } from "@/lib/theme";
import { Box, Failed, Loading, MenuRow, T } from "@/ui/kit";
import { Hero, Stat } from "@/ui/partner";

const METHOD: Record<string, string> = { jazzcash: "JazzCash", easypaisa: "Easypaisa", bank: "Bank account" };

export default function DsWallet() {
  const { t } = useLang();
  const router = useRouter();
  const { data: me } = useMe();
  const w = useWallet();
  const rows = useQuery({ queryKey: ["my-dropship-ledger", me?.id], queryFn: () => listDropshipLedger(supabase, me!.id), enabled: !!me });
  const b = Number(w.data?.balance ?? 0);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} refreshControl={<RefreshControl refreshing={w.isRefetching} tintColor={C.white} onRefresh={() => { void w.refetch(); void rows.refetch(); }} />}>
        <Hero>
          <T z={14} c="#e6daf0">{t("In your wallet")}</T>
          <T w="x" z={38} c={C.white} numberOfLines={1} adjustsFontSizeToFit>{w.data ? rs(b) : "…"}</T>
          <T z={14} c="#e6daf0">{!w.data ? " " : b > 0 ? t("KMO sends it on {d}", { d: day(w.data.next_payout) }) : b < 0 ? t("This comes out of your next profits") : t("Profit is added after delivery")}</T>
        </Hero>
        <View style={{ paddingHorizontal: 16, gap: 10, marginTop: -30 }}>
          {w.isError ? <Box><Failed onRetry={() => void w.refetch()} /></Box> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat label={t("On the way")} value={w.data ? rs(w.data.on_the_way) : "…"} text={t("Cash on delivery orders")} />
            <Stat label={t("Paid to you")} value={w.data ? rs(w.data.paid_out) : "…"} text={t("All time")} color={C.ok} />
          </View>
          <Box style={{ paddingVertical: 6 }}>
            <MenuRow first icon="wallet" label={t("Your payment account")} sub={me?.payout_method ? `${t(METHOD[me.payout_method])} · ${me.payout_account_number ?? ""}` : t("Not added yet")} onPress={() => router.push("/ds/payout")} />
          </Box>
          <Box title={t("History")}>
            {rows.isLoading ? <Loading /> : rows.isError ? <Failed onRetry={() => void rows.refetch()} /> : rows.data?.length ? rows.data.map((r, i) => (
              <View key={r.id} style={[S.row, { gap: 12, paddingVertical: 11 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <View style={S.flex}>
                  <T w="s" z={14}>{r.note}</T>
                  <T z={13} c={C.mut}>{day(r.created_at)}</T>
                </View>
                <T w="b" c={Number(r.amount) > 0 ? C.ok : C.bad}>{Number(r.amount) > 0 ? "+" : "- "}{rs(Math.abs(Number(r.amount)))}</T>
              </View>
            )) : <T c={C.mut}>{t("Nothing yet.")}</T>}
          </Box>
          {w.data ? (
            <Box title={t("Good to know")} style={{ gap: 6 }}>
              <T z={14} c={C.mut}>{t("Cash on delivery: your profit is added after the parcel is delivered.")}</T>
              <T z={14} c={C.mut}>{t("Advance: your customer already paid you, so nothing is added here.")}</T>
              <T z={14} c={C.mut}>{Number(w.data.return_fee) > 0 ? t("Returned parcel: you pay the delivery and {n} return charge.", { n: rs(w.data.return_fee) }) : t("Returned parcel: you pay the delivery charge.")}</T>
              {Number(w.data.monthly_fee) > 0 && w.data.fee_starts ? <T z={14} c={C.mut}>{t("Monthly fee: {n}, from {d}.", { n: rs(w.data.monthly_fee), d: day(w.data.fee_starts) })}</T> : null}
            </Box>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
