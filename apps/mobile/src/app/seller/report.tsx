import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { getVendorPerformance, listVendorReferrals, VENDOR_TIER_LABEL } from "@kmo/shared/api";
import { useLang } from "@/lib/i18n";
import { useItemPhotos, useLiveSettings, useVendor, useVendorOrders } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, rs, S } from "@/lib/theme";
import { Box, Failed, Line, Loading, Page, Photo, T } from "@/ui/kit";
import { Choices, Stat } from "@/ui/partner";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
type Span = "7" | "30" | "90";

export default function SellerReport() {
  const { t } = useLang();
  const { data: v } = useVendor();
  const q = useVendorOrders();
  const { data: settings } = useLiveSettings();
  const { data: perf } = useQuery({ queryKey: ["vendor-performance", v?.id], queryFn: () => getVendorPerformance(supabase, v!.id), enabled: !!v, staleTime: 30 * 60_000 });
  const { data: referred } = useQuery({ queryKey: ["vendor-referrals", v?.id], queryFn: () => listVendorReferrals(supabase, v!.id), enabled: !!v, staleTime: 60 * 60_000 });
  const [span, setSpan] = useState<Span>("30");

  // cancelled and returned orders are not sales
  const real = (q.data ?? []).filter((o) => o.status !== "cancelled" && o.status !== "returned");
  const since = Date.now() - Number(span) * 86_400_000;
  const now = real.filter((o) => new Date(o.created_at).getTime() >= since);
  const sum = now.reduce((n, o) => n + Number(o.total), 0);

  const sold = new Map<string, { name: string; product_id: string | null; n: number; money: number }>();
  for (const i of now.flatMap((o) => o.order_items)) {
    const k = i.product_id ?? i.product_name;
    const x = sold.get(k) ?? { name: i.product_name, product_id: i.product_id, n: 0, money: 0 };
    sold.set(k, { ...x, n: x.n + i.quantity, money: x.money + i.quantity * Number(i.vendor_unit_price ?? i.unit_price) });
  }
  const best = [...sold.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  const photo = useItemPhotos([{ order_items: best.map((b) => ({ product_id: b.product_id })) }]);

  const byMonth = new Map<string, { label: string; n: number; money: number }>();
  for (const o of real) {
    const d = new Date(o.created_at);
    const k = `${d.getFullYear()}-${String(d.getMonth()).padStart(2, "0")}`;
    const x = byMonth.get(k) ?? { label: `${t(MONTHS[d.getMonth()])} ${d.getFullYear()}`, n: 0, money: 0 };
    byMonth.set(k, { ...x, n: x.n + 1, money: x.money + Number(o.total) });
  }
  const months = [...byMonth.entries()].sort(([a], [b]) => b.localeCompare(a)).slice(0, 12).map(([, m]) => m);
  const top = Math.max(1, ...months.map((m) => m.money));
  const ended = perf ? perf.orders_delivered + perf.orders_cancelled + perf.orders_returned : 0;
  const tier = v?.loyalty_tier as keyof typeof VENDOR_TIER_LABEL | null | undefined;

  return (
    <Page title={t("Sales report")} onRefresh={() => q.refetch()}>
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : (
        <>
          <Choices list={[{ v: "7", label: t("7 days") }, { v: "30", label: t("30 days") }, { v: "90", label: t("90 days") }]} value={span} onPick={setSpan} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat label={t("Sales")} value={rs(sum)} />
            <Stat label={t("Orders")} value={String(now.length)} text={now.length ? t("{n} each on average", { n: rs(Math.round(sum / now.length)) }) : undefined} />
          </View>
          <Box title={t("Selling the most")}>
            {best.length ? best.map((b, i) => (
              <View key={b.product_id ?? b.name} style={[S.row, { gap: 12, paddingVertical: 8 }, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                <Photo url={photo(b)} width={120} style={{ width: 52, height: 52, borderRadius: 14 }} />
                <View style={S.flex}>
                  <T w="s" numberOfLines={2}>{b.name}</T>
                  <T z={13} c={C.mut}>{rs(b.money)}</T>
                </View>
                <T w="b">{t("{n} sold", { n: b.n })}</T>
              </View>
            )) : <T c={C.mut}>{t("No sales in this time.")}</T>}
          </Box>
          <Box title={t("Month by month")} style={{ gap: 12 }}>
            {months.length ? months.map((m) => (
              <View key={m.label} accessible accessibilityLabel={`${m.label}, ${rs(m.money)}, ${t("{n} orders", { n: m.n })}`} style={{ gap: 5 }}>
                <View style={[S.between, { gap: 10 }]}>
                  <T w="s" z={14} style={S.flex}>{m.label}</T>
                  <T z={13} c={C.mut}>{t("{n} orders", { n: m.n })}</T>
                  <T w="b" z={14}>{rs(m.money)}</T>
                </View>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: C.bg }}><View style={{ height: 8, borderRadius: 4, width: `${Math.max(2, (m.money / top) * 100)}%`, backgroundColor: C.pri }} /></View>
                <T z={12.5} c={C.mut}>{t("{n} each on average", { n: rs(Math.round(m.money / m.n)) })}</T>
              </View>
            )) : <T c={C.mut}>{t("No sales yet.")}</T>}
          </Box>
          {perf ? (
            <Box title={tier ? t("{name} vendor", { name: t(VENDOR_TIER_LABEL[tier]) }) : t("Your KMO level")}>
              {tier && settings?.vendor_tier_benefits?.[tier] ? <T c={C.mut} style={{ marginBottom: 6 }}>{settings.vendor_tier_benefits[tier]}</T> : null}
              <Line k={t("Delivered")} v={String(perf.orders_delivered)} color={C.ok} />
              <Line k={t("Cancelled")} v={String(perf.orders_cancelled)} />
              <Line k={t("Returned")} v={String(perf.orders_returned)} />
              <Line k={t("Cancelled or returned, out of finished")} v={ended ? `${Math.round(((perf.orders_cancelled + perf.orders_returned) / ended) * 100)}%` : "-"} />
              <Line k={t("Live products")} v={String(perf.active_products)} />
              <Line k={t("Stores you referred")} v={String(referred?.length ?? 0)} />
              <T z={13} c={C.mut} style={{ marginTop: 6 }}>{t("KMO looks at these to move your store up a level: Bronze, Silver, Gold. Know a good seller? Send them to KMO and tell us, it counts for your level.")}</T>
            </Box>
          ) : null}
        </>
      )}
    </Page>
  );
}
