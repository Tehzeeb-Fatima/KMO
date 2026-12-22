import { usePathname, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useAuth } from "@kmo/shared/auth";
import { useLang } from "@/lib/i18n";
import { C } from "@/lib/theme";
import { Btn, Header, Loading, T } from "./kit";

/** True for someone with a real account (a guest session doesn't count). */
export function useSignedIn() {
  const { user } = useAuth();
  return !!user && !user.is_anonymous;
}

/** Shows the page to signed-in customers, and a way in to everyone else. */
export function NeedLogin({ title, text, children, back, extra }: { title: string; text: string; children: ReactNode; back?: boolean; extra?: ReactNode }) {
  const { loading } = useAuth();
  const ok = useSignedIn();
  const router = useRouter();
  const path = usePathname();
  const { t } = useLang();
  if (ok) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header title={title} back={back} />
      {loading ? (
        <Loading />
      ) : (
        <View style={{ padding: 16, paddingTop: 40, gap: 10 }}>
          <T w="x" z={23} center>{t("Log in to continue")}</T>
          <T c={C.mut} center style={{ marginBottom: 12 }}>{text}</T>
          <Btn label={t("Log in")} onPress={() => router.push({ pathname: "/login", params: { next: path } })} />
          <Btn kind="line" label={t("Create account")} onPress={() => router.push("/signup")} />
          {extra}
        </View>
      )}
    </View>
  );
}
