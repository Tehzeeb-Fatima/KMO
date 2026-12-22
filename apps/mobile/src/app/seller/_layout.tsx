import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router/stack";
import { View } from "react-native";
import { createVendor } from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { useVendor } from "@/lib/seller";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { Btn, Failed, Loading, Note } from "@/ui/kit";
import { Blocked, LoggedOut } from "@/ui/partner";

/** The store's side: only an approved store gets past here. */
export default function SellerLayout() {
  const { user, profile, loading } = useAuth();
  const { t } = useLang();
  const v = useVendor();
  if (!loading && (!user || user.is_anonymous)) return <LoggedOut />;
  const state = v.data?.verification_status;
  if (v.isError) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: C.bg }}><Failed onRetry={() => void v.refetch()} /></View>;
  if (loading || v.isPending || (!v.data && !profile)) return <View style={{ flex: 1, justifyContent: "center", backgroundColor: C.bg }}><Loading /></View>;
  if (profile?.pending_vendor || state === "pending") return <Blocked title={t("Your store is being checked")} text={t("The KMO team is looking at your application. We will email you when it is approved.")} />;
  if (state === "suspended") return <Blocked title={t("Your store is stopped")} text={t("Contact KMO if you think this is a mistake.")} />;
  if (state === "rejected") return <Blocked title={t("Your store was not approved")} text={t("Contact KMO to know more.")} />;
  if (!v.data) return <Blocked title={t("No store on this account")} text={profile?.role === "vendor" ? t("Set it up now, then add your logo and products.") : t("Contact KMO to set up your store.")}>{profile?.role === "vendor" ? <SetUp /> : null}</Blocked>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />;
}

/** An approved vendor whose store was never made: the website makes it on the settings page. */
function SetUp() {
  const { t } = useLang();
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const make = useMutation({
    mutationFn: () => {
      const name = (user?.user_metadata?.store_name as string | undefined) || `${profile?.full_name ?? "My"}'s Store`;
      const slug = `${name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "store"}-${Math.random().toString(36).slice(2, 6)}`;
      return createVendor(supabase, { owner_id: user!.id, store_name: name, slug });
    },
    onSuccess: (row) => qc.setQueryData(["my-vendor", user?.id], row),
  });
  return (
    <>
      {make.isError ? <Note kind="bad">{t(friendlyError(make.error))}</Note> : null}
      <Btn icon="store" label={t("Set up my store")} busy={make.isPending} onPress={() => make.mutate()} />
    </>
  );
}
