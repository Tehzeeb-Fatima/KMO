import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { useLeaderboard, useLevel } from "@/lib/dropship";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Box, Empty, Line, Loading, Note, Page, T } from "@/ui/kit";
import { Choices } from "@/ui/partner";

const MEDAL = ["🥇", "🥈", "🥉"];

/** Levels (Bronze, Silver, Gold) and the weekly leaderboard. */
export default function DsRewards() {
  const { t } = useLang();
  const level = useLevel();
  const [week, setWeek] = useState<"0" | "1">("0");
  const board = useLeaderboard(Number(week));
  const prize = useQuery({
    queryKey: ["dropship-weekly-prize"],
    queryFn: async () => {
      const { data } = await supabase.from("platform_settings").select("dropship_weekly_prize" as "*").eq("id", true).maybeSingle();
      return ((data ?? {}) as { dropship_weekly_prize?: string | null }).dropship_weekly_prize?.trim() || null;
    },
    staleTime: 30 * 60_000,
  });
  const L = level.data;
  const sales = Number(L?.sales ?? 0);
  const next = L?.next;
  const pct = next ? Math.min(100, Math.round((sales / Math.max(1, Number(next.min_sales))) * 100)) : 100;

  return (
    <Page title={t("Rewards")} onRefresh={() => Promise.all([level.refetch(), board.refetch()])}>
      {level.isLoading ? <Loading /> : L?.enabled ? (
        <Box style={{ gap: 10 }}>
          <T z={13} c={C.mut}>{t("Your level")}</T>
          <T w="x" z={28}>{L.level?.name ?? "—"}</T>
          <T z={14} c={C.mut}>{t("Delivered sales in the last 30 days: {n}", { n: rs(sales) })}</T>
          {next ? (
            <>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: C.bg, overflow: "hidden" }}>
                <View style={{ width: `${pct}%`, height: 10, backgroundColor: C.pri }} />
              </View>
              <T z={14}>{t("Sell {n} more to reach {l}", { n: rs(Math.max(0, Number(next.min_sales) - sales)), l: next.name })}</T>
            </>
          ) : <T z={14} c={C.ok}>{t("You are at the top level.")}</T>}
          <View style={{ marginTop: 6 }}>
            {(L.tiers ?? []).map((x) => (
              <Line
                key={x.name}
                k={`${x.name} · ${rs(x.min_sales)}+`}
                v={[x.commission_rate != null ? t("{n}% commission", { n: x.commission_rate }) : null, x.free_delivery ? t("Free delivery") : null].filter(Boolean).join(", ") || "—"}
                strong={x.name === L.level?.name}
              />
            ))}
          </View>
        </Box>
      ) : (
        <Note kind="soft">{t("Levels will start soon. Keep selling: delivered sales count.")}</Note>
      )}

      <Box title={t("Top sellers")} style={{ gap: 10 }}>
        <Choices list={[{ v: "0", label: t("This week") }, { v: "1", label: t("Last week") }]} value={week} onPick={setWeek} />
        {prize.data ? <Note kind="ok">{t("This week's prize: {p}", { p: prize.data })}</Note> : null}
        {board.isLoading ? <Loading /> : !board.data?.length ? (
          <Empty title={t("No sales yet this week")} text={t("Orders KMO accepts count. Be the first!")} />
        ) : (
          board.data.map((r, i) => (
            <View key={`${r.rank}-${r.name}`} style={[S.row, { gap: 12, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: C.line, backgroundColor: r.is_me ? C.tint : undefined, borderRadius: r.is_me ? 12 : 0, paddingHorizontal: r.is_me ? 8 : 0 }]}>
              <T w="x" z={18} style={{ width: 34, textAlign: "center" }}>{MEDAL[r.rank - 1] ?? `${r.rank}`}</T>
              <View style={S.flex}>
                <T w={r.is_me ? "b" : "s"} numberOfLines={1}>{r.is_me ? `${r.name} (${t("you")})` : r.name}</T>
                <T z={13} c={C.mut}>{t(r.order_count === 1 ? "1 order" : "{n} orders", { n: r.order_count })}</T>
              </View>
              <T w="b">{rs(r.sales)}</T>
            </View>
          ))
        )}
      </Box>
    </Page>
  );
}
