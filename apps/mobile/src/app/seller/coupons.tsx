import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";
import { createCoupon, listVendorCoupons } from "@kmo/shared/api";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C, day, rs, S } from "@/lib/theme";
import { Box, Btn, Empty, Failed, Field, IconBtn, Loading, Note, Page, Pill, T, Tag } from "@/ui/kit";
import { Sheet, useToast } from "@/ui/overlay";

const ENDS: [number, string][] = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [0, "No end date"], [-1, "Other"]];

export default function SellerCoupons() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const q = useQuery({ queryKey: ["vendor-coupons", v?.id], queryFn: () => listVendorCoupons(supabase, v!.id), enabled: !!v });
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percentage" | "fixed">("percentage");
  const [amount, setAmount] = useState("");
  const [about, setAbout] = useState("");
  const [pick, setDays] = useState(30);
  const [other, setOther] = useState("");
  const days = pick === -1 ? Math.min(3650, Number(other) || 0) : pick;
  const n = Number(amount);
  const bad = kind === "percentage" && n > 100 ? t("This can't be more than 100%") : null;

  const make = useMutation({
    mutationFn: () => {
      const end = new Date();
      end.setDate(end.getDate() + days);
      end.setHours(23, 59, 59, 0);
      return createCoupon(supabase, { vendor_id: v!.id, code, description: about.trim() || null, discount_type: kind, amount: n, expires_at: days ? end.toISOString() : null });
    },
    onSuccess: () => {
      setOpen(false);
      setCode("");
      setAmount("");
      setAbout("");
      void qc.invalidateQueries({ queryKey: ["vendor-coupons"] });
      toast(t("Coupon is ready"));
    },
    onError: (e) => toast(/duplicate/i.test(e.message) ? t("This code is already used. Choose another one.") : t(friendlyError(e))),
  });

  return (
    <Page title={t("Coupons")} onRefresh={() => q.refetch()} footer={<Btn icon="plus" label={t("New coupon")} onPress={() => setOpen(true)} style={{ flex: 1 }} />}>
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : q.data?.length ? (
        q.data.map((c) => {
          const over = c.status !== "active" || (!!c.expires_at && new Date(c.expires_at).getTime() < Date.now());
          return (
            <Box key={c.id} style={[S.row, { gap: 12 }]}>
              <View style={[S.flex, { gap: 3 }]}>
                <T w="mono" z={18} c={over ? C.mut : C.pri}>{c.code}</T>
                <T w="b">{c.discount_type === "percentage" ? t("{n}% off", { n: Number(c.amount) }) : t("{n} off", { n: rs(c.amount) })}</T>
                {c.description ? <T z={13} c={C.mut}>{c.description}</T> : null}
                <T z={13} c={C.mut}>{c.expires_at ? t("Until {d}", { d: day(c.expires_at) }) : t("No end date")}</T>
              </View>
              {over ? <Tag kind="neutral" label={t("Ended")} /> : <IconBtn icon="copy" label={t("Copy code")} onPress={() => void Clipboard.setStringAsync(c.code).then(() => toast(t("Copied")))} />}
            </Box>
          );
        })
      ) : (
        <Empty title={t("No coupons yet")} text={t("Make a code, share it with your customers, and they get a discount at checkout.")} />
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("New coupon")}>
        <Field label={t("Code")} placeholder="EID20" autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={(x) => setCode(x.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20))} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pill soft label={t("Percent %")} on={kind === "percentage"} onPress={() => setKind("percentage")} />
          <Pill soft label={t("Rupees")} on={kind === "fixed"} onPress={() => setKind("fixed")} />
        </View>
        <Field label={kind === "percentage" ? t("How many percent off?") : t("How many rupees off?")} keyboardType="numeric" value={amount} onChangeText={(x) => setAmount(x.replace(/[^0-9.]/g, ""))} error={bad} />
        <T w="s" z={14}>{t("Works for")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{ENDS.map(([d, l]) => <Pill key={d} soft label={t(l)} on={pick === d} onPress={() => setDays(d)} />)}</View>
        {pick === -1 ? <Field label={t("How many days?")} placeholder="45" keyboardType="number-pad" value={other} onChangeText={(x) => setOther(x.replace(/\D/g, ""))} hint={days ? t("Until {d}", { d: day(new Date(Date.now() + days * 86_400_000).toISOString()) }) : undefined} /> : null}
        <Field label={t("Note (optional)")} value={about} onChangeText={setAbout} />
        <Note kind="soft">{t("The discount comes out of your money, not KMO's.")}</Note>
        <Btn label={t("Make coupon")} busy={make.isPending} disabled={code.length < 3 || !(n > 0) || !!bad || (pick === -1 && !days)} onPress={() => make.mutate()} />
      </Sheet>
    </Page>
  );
}
