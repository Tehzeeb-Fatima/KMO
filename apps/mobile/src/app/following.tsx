import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { listFollowedVendors } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { Empty, Failed, Loading, Page } from "@/ui/kit";
import { NeedLogin } from "@/ui/need-login";
import { StoreRow } from "@/ui/store-row";

export default function Following() {
  const { t } = useLang();
  return (
    <NeedLogin title={t("Stores I follow")} text={t("Follow a store to find it quickly.")}>
      <List />
    </NeedLogin>
  );
}

function List() {
  const { t } = useLang();
  const router = useRouter();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["followed", user?.id], queryFn: () => listFollowedVendors(supabase, user!.id) });
  return (
    <Page title={t("Stores I follow")}>
      {q.isLoading ? <Loading /> : q.isError ? <Failed onRetry={() => void q.refetch()} /> : !q.data?.length ? (
        <Empty title={t("You don't follow a store yet")} action={t("See all stores")} onPress={() => router.push("/vendors")} />
      ) : q.data.map((v) => <StoreRow key={v.id} v={v} />)}
    </Page>
  );
}
