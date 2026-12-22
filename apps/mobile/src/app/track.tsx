import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ORDER_STATUS_META } from "@kmo/shared/lib/order-status";
import type { OrderStatus } from "@kmo/shared/types";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, dayTime, rs, S } from "@/lib/theme";
import { Box, Btn, Field, Line, Note, Page, T, Tag } from "@/ui/kit";

interface Tracked { order_number: string; status: OrderStatus; total: number; payment_method: string; created_at: string }

export default function Track() {
  const p = useLocalSearchParams<{ number?: string; email?: string }>();
  const { t } = useLang();
  const [number, setNumber] = useState(p.number ?? "");
  const [email, setEmail] = useState(p.email ?? "");
  const find = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("track_order", { p_order_number: number.trim(), p_email: email.trim() });
      if (error) throw error;
      return (data as unknown as Tracked[] | null)?.[0] ?? null;
    },
  });
  const o = find.data;
  return (
    <Page title={t("Track an order")}>
      <Box style={{ gap: 12 }}>
        <T c={C.mut}>{t("Enter your order number and the email you used at checkout.")}</T>
        <Field label={t("Order number")} value={number} onChangeText={setNumber} placeholder="KMO-2026-000123" autoCapitalize="characters" autoCorrect={false} />
        <Field label={t("Email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoCorrect={false} />
        <Btn label={t("Track order")} busy={find.isPending} disabled={!number.trim() || !email.trim()} onPress={() => find.mutate()} />
      </Box>
      {find.isError ? <Note kind="bad">{t("Couldn't load this")}. {t("Please check your internet and try again.")}</Note> : null}
      {find.isSuccess && !o ? <Note>{t("No order found for this number and email. Please check both.")}</Note> : null}
      {o ? (
        <Box>
          <View style={[S.between, { marginBottom: 8, gap: 10 }]}>
            <T w="b" z={17} style={S.flex}>{o.order_number}</T>
            <Tag label={t(ORDER_STATUS_META[o.status].label)} kind={ORDER_STATUS_META[o.status].variant} />
          </View>
          <Line k={t("Placed")} v={dayTime(o.created_at)} />
          <Line k={t("Total")} v={rs(o.total)} />
        </Box>
      ) : null}
    </Page>
  );
}
