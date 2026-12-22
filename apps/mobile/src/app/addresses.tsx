import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { createAddress, deleteAddress, listAddresses, updateAddress } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import type { AddressDraft } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { C, S } from "@/lib/theme";
import { AddressFields, addressMissing, EMPTY_ADDRESS } from "@/ui/address-form";
import { Box, Btn, Empty, Failed, Link, Loading, Note, Page, T, Tag } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";
import { Sheet, useToast } from "@/ui/overlay";

export default function Addresses() {
  const { t } = useLang();
  return (
    <NeedLogin title={t("My addresses")} text={t("Save your addresses for a faster checkout.")}>
      <List />
    </NeedLogin>
  );
}

function List() {
  const { t } = useLang();
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["addresses", user?.id], queryFn: () => listAddresses(supabase) });
  const [form, setForm] = useState<{ id: string | null; v: AddressDraft } | null>(null);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const again = () => qc.invalidateQueries({ queryKey: ["addresses"] });

  const save = useMutation({
    mutationFn: async ({ id, v }: { id: string | null; v: AddressDraft }) => {
      const row = { full_name: v.fullName.trim(), phone: v.phone.trim(), address_line: v.addressLine.trim(), area: v.area.trim(), city: v.city };
      if (id) await updateAddress(supabase, id, row);
      else await createAddress(supabase, { customer_id: user!.id, ...row });
    },
    onSuccess: () => { setForm(null); return again(); },
  });
  const main = useMutation({
    mutationFn: async (id: string) => {
      for (const a of (q.data ?? []).filter((x) => x.is_default && x.id !== id)) await updateAddress(supabase, a.id, { is_default: false });
      await updateAddress(supabase, id, { is_default: true });
    },
    onSettled: again,
    onError: (e) => toast(friendlyError(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteAddress(supabase, id),
    onSettled: () => { setRemoving(null); return again(); },
    onError: (e) => toast(friendlyError(e)),
  });
  const edit = (id: string | null, v: AddressDraft) => { save.reset(); setTried(false); setForm({ id, v }); };

  return (
    <Page
      title={t("My addresses")}
      footer={<Btn icon="plus" label={t("Add a new address")} onPress={() => edit(null, { ...EMPTY_ADDRESS, fullName: profile?.full_name ?? "", phone: profile?.phone ?? "" })} style={{ flex: 1 }} />}
    >
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : !q.data?.length ? <Empty title={t("No saved address yet")} /> : (
        q.data.map((a) => (
          <Box key={a.id}>
            <View style={[S.between, { gap: 10 }]}>
              <T w="b" style={S.flex}>{a.full_name}</T>
              {a.is_default ? <Tag label={t("Main address")} /> : null}
            </View>
            <T c={C.mut}>{[a.address_line, a.area, a.city].filter(Boolean).join(", ")}</T>
            <T c={C.mut}>{a.phone}</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 22 }}>
              <Link label={t("Edit")} onPress={() => edit(a.id, { fullName: a.full_name, phone: a.phone, addressLine: a.address_line, area: a.area ?? "", city: a.city ?? "" })} />
              {a.is_default ? null : <Link label={t("Make main")} onPress={() => main.mutate(a.id)} />}
              <Link label={t("Delete")} color={C.bad} onPress={() => setRemoving(a.id)} />
            </View>
          </Box>
        ))
      )}
      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.id ? t("Edit address") : t("Add a new address")}>
        {form ? <AddressFields value={form.v} onChange={(v) => setForm({ ...form, v })} showErrors={tried} /> : null}
        {save.isError ? <Note kind="bad">{t(friendlyError(save.error))}</Note> : null}
        <Btn label={t("Save address")} busy={save.isPending} onPress={() => { setTried(true); if (form && !addressMissing(form.v)) save.mutate(form); }} />
      </Sheet>
      <Sheet open={!!removing} onClose={() => setRemoving(null)} title={t("Delete this address?")}>
        <Btn kind="danger" label={t("Delete")} busy={remove.isPending} onPress={() => removing && remove.mutate(removing)} />
        <Btn kind="soft" label={t("Keep it")} onPress={() => setRemoving(null)} />
      </Sheet>
    </Page>
  );
}
