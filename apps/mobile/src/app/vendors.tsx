import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listShopVendors } from "@kmo/shared/api";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Empty, Failed, Field, Loading, Page, useDebounced } from "@/ui/kit";
import { StoreCard } from "@/ui/store-row";

export default function Vendors() {
  const { t } = useLang();
  const [text, setText] = useState("");
  const term = useDebounced(text.trim());
  const q = useQuery({ queryKey: ["vendors", term], queryFn: () => listShopVendors(supabase, term ? { search: term } : undefined), staleTime: 10 * 60_000 });
  return (
    <Page title={t("Stores on KMO")}>
      <Field placeholder={t("Search stores")} value={text} onChangeText={setText} autoCorrect={false} style={{ backgroundColor: C.white }} />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <Failed onRetry={() => void q.refetch()} />
      ) : !q.data?.length ? (
        <Empty title={t("No store found")} />
      ) : (
        q.data.map((v) => <StoreCard key={v.id} v={v} />)
      )}
    </Page>
  );
}
