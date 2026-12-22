import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { File as PhoneFile, Paths } from "expo-file-system";
import { useState } from "react";
import { Platform } from "react-native";
import { buildProductTemplateCsv, bulkCreateProductsFromCsv, listVendorCategories } from "@kmo/shared/api";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useAllCategories, useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Box, Btn, Note, Page, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";

/** Many products from one spreadsheet (CSV), the same file as on the website. */
export default function SellerUpload() {
  const { t } = useLang();
  const toast = useToast();
  const qc = useQueryClient();
  const { data: v } = useVendor();
  const all = useAllCategories().data;
  const { data: mine } = useQuery({ queryKey: ["vendor-categories", v?.id], queryFn: () => listVendorCategories(supabase, v!.id), enabled: !!v, staleTime: 60 * 60_000 });
  const [picked, setPicked] = useState<{ name: string; text: string } | null>(null);

  const sample = useMutation({
    mutationFn: async () => {
      const own = new Set((mine ?? []).map((c) => c.id));
      const list = own.size ? [...mine!, ...(all ?? []).filter((c) => c.parent_id && own.has(c.parent_id))] : (all ?? []);
      const f = new PhoneFile(Paths.cache, "kmo-products-template.csv");
      f.create({ overwrite: true });
      f.write(buildProductTemplateCsv(list));
      const Sharing = await import("expo-sharing");
      await Sharing.shareAsync(f.uri, { mimeType: "text/csv", dialogTitle: t("Sample file") });
    },
    onError: () => toast(t("Couldn't open the file. Please try again.")),
  });
  const pick = useMutation({
    mutationFn: async () => {
      // phones give CSV files several different types, so every file can be picked
      const r = await PhoneFile.pickFileAsync();
      if (r.canceled) return null;
      return { name: r.result.name, text: await r.result.text() };
    },
    onSuccess: (f) => {
      if (!f) return;
      // an Excel or photo file is not text
      if (/\.(xlsx?|pdf|jpe?g|png|docx?)$/i.test(f.name) || f.text.includes("\u0000")) return toast(t("Choose a CSV file. In Excel or Google Sheets, save or download it as CSV."));
      send.reset();
      setPicked(f);
    },
    onError: () => toast(t("Couldn't open the file. Please try again.")),
  });
  const send = useMutation({
    mutationFn: () => bulkCreateProductsFromCsv(supabase, v!.id, picked!.text.replace(/^\ufeff/, "")),
    onSuccess: () => setPicked(null),
    onSettled: () => qc.invalidateQueries({ queryKey: ["my-products"] }),
  });
  const r = send.data;
  const phone = Platform.OS !== "web";

  return (
    <Page title={t("Upload many products")}>
      <Box title={t("1. Get the sample file")} style={{ gap: 12 }}>
        <T c={C.mut}>{t("Open it in Google Sheets or Excel, write one product in each row, and save it as CSV.")}</T>
        <Btn kind="soft" icon="save" label={t("Sample file")} busy={sample.isPending} disabled={!phone || !all || !mine} onPress={() => sample.mutate()} />
      </Box>
      <Box title={t("2. Choose your file")} style={{ gap: 12 }}>
        {picked ? <T w="b">{picked.name}</T> : <T c={C.mut}>{t("New products go to KMO for checking. A product without a photo link is saved as hidden until you add a photo.")}</T>}
        <Btn kind={picked ? "soft" : "main"} icon="plus" label={picked ? t("Choose another file") : t("Choose file")} busy={pick.isPending} disabled={!phone || send.isPending} onPress={() => pick.mutate()} />
        {picked ? <Btn icon="upload" label={t("Upload products")} busy={send.isPending} disabled={!v} onPress={() => send.mutate()} /> : null}
        {send.isPending ? <T z={13} c={C.mut}>{t("Please keep the app open until it finishes.")}</T> : null}
      </Box>
      {send.isError ? <Note kind="bad">{t(friendlyError(send.error))}</Note> : null}
      {r ? (
        <Box title={t("Result")} style={{ gap: 6 }}>
          <T w="b" c={C.ok}>{t("{a} products added, {b} prices updated", { a: r.created, b: r.updated })}</T>
          {r.errors.length ? <T w="b" c={C.bad}>{t("{n} rows were skipped", { n: r.errors.length })}</T> : null}
          {r.errors.slice(0, 30).map((e, i) => <T key={i} z={13} c={C.mut}>{e.row > 0 ? `${t("Row {n}", { n: e.row })}: ` : ""}{e.message}</T>)}
        </Box>
      ) : null}
      <Note kind="soft">{t("To change prices, use the same product name or SKU. Only the price and stock change; photos and details stay the same.")}</Note>
    </Page>
  );
}
