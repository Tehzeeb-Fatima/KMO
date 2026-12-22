import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { updateMyDropshipper, type PayoutMethod } from "@kmo/shared/api";
import { useMe } from "@/lib/dropship";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Box, Btn, Field, Page, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";
import { Option } from "@/ui/partner";

const WAYS: [PayoutMethod, string][] = [["jazzcash", "JazzCash"], ["easypaisa", "Easypaisa"], ["bank", "Bank account"]];

export default function DsPayout() {
  const { t } = useLang();
  const toast = useToast();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe().data!;
  const [way, setWay] = useState<PayoutMethod>(me.payout_method ?? "jazzcash");
  const [title, setTitle] = useState(me.payout_account_title ?? me.full_name);
  const [number, setNumber] = useState(me.payout_account_number ?? "");
  const [bank, setBank] = useState(me.bank_name ?? "");
  const save = useMutation({
    mutationFn: () => updateMyDropshipper(supabase, me.id, { payout_method: way, payout_account_title: title.trim(), payout_account_number: number.trim(), bank_name: way === "bank" ? bank.trim() : null }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-dropshipper"] });
      toast(t("Saved"));
      router.back();
    },
    onError: (e) => toast(t(friendlyError(e))),
  });
  const ready = title.trim() && number.trim() && (way !== "bank" || bank.trim());
  return (
    <Page title={t("Payment account")} footer={<Btn icon="check" label={t("Save")} busy={save.isPending} disabled={!ready} onPress={() => save.mutate()} style={{ flex: 1 }} />}>
      <T c={C.mut}>{t("KMO sends your profit here. Please check the number carefully.")}</T>
      <Box>{WAYS.map(([v, l], i) => <Option key={v} first={!i} on={way === v} label={t(l)} onPress={() => { if (v !== way) { setWay(v); setNumber(v === me.payout_method ? (me.payout_account_number ?? "") : ""); } }} />)}</Box>
      <Box style={{ gap: 14 }}>
        {way === "bank" ? <Field label={t("Bank name")} placeholder="Meezan Bank" value={bank} onChangeText={setBank} /> : null}
        <Field label={t("Name on the account")} value={title} onChangeText={setTitle} />
        <Field label={way === "bank" ? t("Account number or IBAN") : t("Mobile account number")} placeholder={way === "bank" ? "PK00 MEZN 0000 0000 0000 0000" : "03XX XXXXXXX"} keyboardType={way === "bank" ? "default" : "phone-pad"} autoCapitalize="characters" value={number} onChangeText={setNumber} />
      </Box>
    </Page>
  );
}
