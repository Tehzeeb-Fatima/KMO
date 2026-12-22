import * as Clipboard from "expo-clipboard";
import { useQuery } from "@tanstack/react-query";
import { Linking, View } from "react-native";
import { getMyReferral } from "@kmo/shared/api";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, rs } from "@/lib/theme";
import { Box, Btn, Empty, Line, Loading, Note, Page, T } from "@/ui/kit";
import { useToast } from "@/ui/overlay";

/** Refer and earn: the dropshipper's invite code and the people they brought. */
export default function DsInvite() {
  const { t } = useLang();
  const toast = useToast();
  const q = useQuery({ queryKey: ["dropship-referral"], queryFn: () => getMyReferral(supabase) });
  const r = q.data;
  const link = r ? `https://dropship.karachimartonline.com/signup?ref=${r.code}` : "";
  const msg = r
    ? t("Earn with me on KMO: sell products on WhatsApp at your own price, no stock needed. Get the KMO app, choose Dropshipper, and write my invite code: {c}", { c: r.code }) + `\n${link}`
    : "";

  return (
    <Page title={t("Invite and earn")} onRefresh={() => q.refetch()}>
      {q.isLoading ? <Loading /> : !r ? <Empty title={t("Not available")} /> : (
        <>
          <Box style={{ gap: 10 }}>
            {r.on ? (
              <T>{t("For every order your friend delivers in their first {d} days, you get {b} in your wallet.", { d: r.days, b: rs(r.bonus) })}</T>
            ) : (
              <Note kind="soft">{t("Invite bonus will start soon. You can already share your code.")}</Note>
            )}
            <T z={13} c={C.mut}>{t("Your invite code")}</T>
            <T w="x" z={32} selectable style={{ letterSpacing: 4 }}>{r.code}</T>
            <T z={13} c={C.mut}>{t("Your invite link")}</T>
            <T z={13} selectable>{link}</T>
            <Btn kind="soft" icon="copy" label={t("Copy link")} onPress={() => void Clipboard.setStringAsync(link).then(() => toast(t("Copied")))} style={{ minHeight: 44 }} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Btn kind="soft" icon="copy" label={t("Copy")} onPress={() => void Clipboard.setStringAsync(msg).then(() => toast(t("Copied")))} style={{ flex: 1, minHeight: 48 }} />
              <Btn icon="chat" label={t("Send on WhatsApp")} onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`)} style={{ flex: 1, minHeight: 48 }} />
            </View>
            <T z={13} c={C.mut}>{t("Bonus comes after delivery. Returned orders give no bonus.")}</T>
          </Box>
          <Box title={t("Earned from invites")}>
            <T w="x" z={24}>{rs(Number(r.earned))}</T>
          </Box>
          <Box title={t("People you invited")}>
            {r.people.length === 0 ? (
              <T c={C.mut}>{t("No one yet. Share your code.")}</T>
            ) : (
              r.people.map((p, i) => (
                <Line
                  key={i}
                  k={p.name}
                  v={p.approved ? t("Bonus until {d}", { d: new Date(p.until).toLocaleDateString() }) : t("Waiting for KMO approval")}
                />
              ))
            )}
          </Box>
        </>
      )}
    </Page>
  );
}
