import type { ReactNode } from "react";
import { Redirect, useIsFocused, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Tabs } from "expo-router/js-tabs";
import { useEffect, useState, type ComponentProps } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { setArea, useArea } from "@/lib/area";
import { useLang } from "@/lib/i18n";
import { C, S } from "@/lib/theme";
import { Icon, type IconName } from "./icon";
import { Badge, Box, Btn, IconBtn, Photo, Pill, T, Tag } from "./kit";
import { Radio } from "./address-form";
import { Sheet } from "./overlay";

/* Pieces shared by the store side and the dropshipper side. */

export interface TabDef { name: string; /** a page without its own tab that belongs under this one */ also?: string; icon: IconName; label: string; badge?: number; /** opens a page instead of a tab */ go?: Href }

/** What expo-router hands to a tab bar, taken from expo-router itself so a change there fails the type check. */
type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

/** The bar at the bottom. An item with `go` is the round button in the middle. */
export function TabBar({ tabs, state, emitter, navigateToTab }: { tabs: TabDef[] } & BarProps) {
  const { bottom } = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLang();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, paddingHorizontal: 6, paddingBottom: bottom + 10 }}>
      {tabs.map((d) => {
        if (d.go) {
          return (
            <Pressable key={d.name} accessibilityRole="button" accessibilityLabel={t(d.label)} onPress={() => router.push(d.go!)} style={{ flex: 1, alignItems: "center" }}>
              <View style={{ width: 56, height: 56, borderRadius: 28, marginTop: -22, backgroundColor: C.acc, borderWidth: 4, borderColor: C.white, alignItems: "center", justifyContent: "center" }}>
                <Icon n={d.icon} s={26} c={C.white} w={2.3} />
                {d.badge ? <Badge n={d.badge} style={{ backgroundColor: C.pri, top: -6, right: -6 }} /> : null}
              </View>
            </Pressable>
          );
        }
        const r = state.routes.find((x) => x.name === d.name);
        if (!r) return null;
        const now = state.routes[state.index].name;
        const on = now === d.name || now === d.also;
        return (
          <Pressable
            key={d.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={d.badge ? `${t(d.label)}, ${d.badge}` : t(d.label)}
            onPress={() => {
              const e = emitter.emit({ type: "tabPress", target: r.key, canPreventDefault: true });
              if (now !== d.name && !e.defaultPrevented) navigateToTab(r.key);
            }}
            style={{ flex: 1, alignItems: "center", gap: 2, minHeight: 48 }}
          >
            {/* drawn anew on change: Android loses the round corners when only the colour changes */}
            <View key={on ? "on" : "off"} style={{ width: 54, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: on ? C.tint2 : C.white }}>
              <Icon n={d.icon} c={on ? C.pri : C.mut} />
              {d.badge ? <Badge n={d.badge} style={{ right: 4, top: -3 }} /> : null}
            </View>
            <T w={on ? "b" : "m"} z={12} c={on ? C.pri : C.mut} maxFontSizeMultiplier={1.1} numberOfLines={1}>{t(d.label)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The purple top of the home and money pages. */
export function Hero({ name, sub, onAccount, unread, children }: { name?: string; sub?: string; onAccount?: () => void; unread?: boolean; children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLang();
  const here = useIsFocused();
  return (
    <View style={{ backgroundColor: C.pri, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, paddingTop: top + 14, paddingHorizontal: 18, paddingBottom: 50, gap: 4 }}>
      {/* white clock and battery, only while this page is on screen */}
      {here ? <StatusBar style="light" /> : null}
      {name ? (
        <View style={[S.row, { gap: 12, marginBottom: 16 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Account")} onPress={onAccount} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#ffffff24", alignItems: "center", justifyContent: "center" }}>
            <T w="x" z={19} c={C.white}>{(name.trim()[0] ?? "K").toUpperCase()}</T>
          </Pressable>
          <View style={S.flex}>
            {sub ? <T z={13} c="#e6daf0">{sub}</T> : null}
            <T w="b" z={17} c={C.white} numberOfLines={1}>{name}</T>
          </View>
          <View style={{ backgroundColor: "#ffffff24", borderRadius: 22 }}>
            <IconBtn icon="bell" label={t("Notifications")} color={C.white} onPress={() => router.push("/notifications")} />
            {unread ? <View style={{ position: "absolute", right: 11, top: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: "#ff9a76", borderWidth: 2, borderColor: C.pri }} /> : null}
          </View>
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Toggle({ on, set, label, text, disabled }: { on: boolean; set: (v: boolean) => void; label: string; text?: string; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: on, disabled: !!disabled }} accessibilityLabel={label} disabled={disabled} onPress={() => set(!on)} style={[S.row, { gap: 14, minHeight: 48, opacity: disabled ? 0.5 : 1 }]}>
      <View style={S.flex}>
        <T w="b">{label}</T>
        {text ? <T z={13} c={C.mut}>{text}</T> : null}
      </View>
      <View style={{ width: 52, height: 31, borderRadius: 16, padding: 3, backgroundColor: on ? C.pri : "#cfc3d9", alignItems: on ? "flex-end" : "flex-start" }}>
        <View style={{ width: 25, height: 25, borderRadius: 13, backgroundColor: C.white }} />
      </View>
    </Pressable>
  );
}

/** A row of choices that scrolls sideways. */
export function Choices<V extends string>({ list, value, onPick }: { list: { v: V; label: string; n?: number }[]; value: V; onPick: (v: V) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {list.map((c) => <Pill key={c.v} label={c.n ? `${c.label} ${c.n}` : c.label} on={c.v === value} onPress={() => onPick(c.v)} />)}
    </ScrollView>
  );
}

/** One option of a list where a single one is chosen. */
export function Option({ on, label, text, onPress, first }: { on: boolean; label: string; text?: string; onPress: () => void; first?: boolean }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress} style={[S.row, { gap: 13, minHeight: 54, paddingVertical: 9 }, !first && { borderTopWidth: 1, borderTopColor: C.line }]}>
      <View style={S.flex}>
        <T w={on ? "b" : "s"}>{label}</T>
        {text ? <T z={13} c={C.mut}>{text}</T> : null}
      </View>
      <Radio on={on} />
    </Pressable>
  );
}

export function OrderRow({ photo, small, name, text, money, moneyColor, tag, kind, onPress, sel, onSel }: {
  photo?: string | null; small: string; name: string; text: string; money: string; moneyColor?: string; tag: string;
  kind: "success" | "warning" | "info" | "danger" | "neutral"; onPress: () => void; sel?: boolean; onSel?: () => void;
}) {
  return (
    <View style={[S.row, S.box, { padding: 12, gap: 10, borderWidth: 1.5, borderColor: sel ? C.pri : "transparent" }]}>
      {onSel ? (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!sel }} accessibilityLabel={small} hitSlop={12} onPress={onSel} style={{ width: 26, height: 26, borderRadius: 9, borderWidth: 2, borderColor: sel ? C.pri : "#b9adc4", backgroundColor: sel ? C.pri : C.white, alignItems: "center", justifyContent: "center" }}>
          {sel ? <Icon n="check" s={16} c={C.white} w={2.8} /> : null}
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={`${small}, ${name}`} onPress={onPress} style={({ pressed }) => [S.row, S.flex, { gap: 12, opacity: pressed ? 0.6 : 1 }]}>
        <Photo url={photo} width={160} style={{ width: 62, height: 62, borderRadius: 16 }} />
        <View style={S.flex}>
          <T w="mono" z={11.5} c={C.mut} numberOfLines={1}>{small}</T>
          <T w="b" numberOfLines={1}>{name}</T>
          <T z={13} c={C.mut} numberOfLines={1}>{text}</T>
        </View>
        <View style={{ alignItems: "flex-end", gap: 6 }}>
          <T w="b" c={moneyColor}>{money}</T>
          <Tag label={tag} kind={kind} />
        </View>
      </Pressable>
    </View>
  );
}

export function Stat({ label, value, text, color }: { label: string; value: string; text?: string; color?: string }) {
  return (
    <View style={[S.box, S.flex, { padding: 14 }]}>
      <T z={13} c={C.mut}>{label}</T>
      <T w="x" z={19} c={color ?? C.ink} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
      {text ? <T z={12.5} c={C.mut}>{text}</T> : null}
    </View>
  );
}

export function useLogout() {
  const { signOut } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  return async () => {
    await signOut();
    qc.clear();
    setArea("shop", false);
    router.dismissAll?.();
    router.replace("/");
  };
}

/** A logged-out phone goes back to being a shop, with the login page open. */
export function LoggedOut() {
  const area = useArea();
  useEffect(() => setArea("shop", false), []);
  return area?.area === "shop" ? <Redirect href="/login" /> : null;
}

export function LogoutBtn() {
  const { t } = useLang();
  const out = useLogout();
  const [ask, setAsk] = useState(false);
  return (
    <>
      <Btn kind="soft" icon="out" label={t("Log out")} onPress={() => setAsk(true)} style={{ backgroundColor: C.white }} />
      <Sheet open={ask} onClose={() => setAsk(false)} title={t("Log out?")}>
        <Btn kind="danger" label={t("Log out")} onPress={() => { setAsk(false); void out(); }} />
        <Btn kind="soft" label={t("Stay logged in")} onPress={() => setAsk(false)} />
      </Sheet>
    </>
  );
}

export function LanguageRow() {
  const { t, locale, setLocale } = useLang();
  return (
    <View style={[S.box, S.row, { gap: 10 }]}>
      <T w="s" style={S.flex}>{t("Language")}</T>
      <Pill soft label="English" on={locale === "en"} onPress={() => setLocale("en")} />
      <Pill soft label="اردو" on={locale === "ur"} onPress={() => setLocale("ur")} />
    </View>
  );
}

/** Shown instead of the pages while an account waits for KMO, or is stopped. */
export function Blocked({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  const { t } = useLang();
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 16, paddingTop: top + 80, gap: 12 }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.tint2, alignItems: "center", justifyContent: "center", alignSelf: "center" }}><Icon n="store" s={34} /></View>
      <T w="x" z={24} center accessibilityRole="header">{title}</T>
      <T c={C.mut} center style={{ marginBottom: 12 }}>{text}</T>
      {children}
      <Btn kind="line" label={t("Contact KMO")} onPress={() => router.push("/help")} />
      <LogoutBtn />
    </View>
  );
}

export type Part = [icon: IconName, label: string, to: Href];

/** Every part of the account, one tap away from its home page. */
export function Parts({ list, badge = {} }: { list: Part[]; badge?: Record<string, number> }) {
  const { t } = useLang();
  const router = useRouter();
  return (
    <Box style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 6, paddingVertical: 14, rowGap: 14 }}>
      {list.map(([icon, label, to]) => {
        const n = badge[String(to)] ?? 0;
        return (
          <Pressable key={label} accessibilityRole="button" accessibilityLabel={t(label)} onPress={() => router.navigate(to)} style={({ pressed }) => ({ width: "25%", alignItems: "center", gap: 6, paddingHorizontal: 2, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: C.tint2, alignItems: "center", justifyContent: "center" }}>
              <Icon n={icon} s={24} />
              {n ? <Badge n={n} style={{ right: -4, top: -4 }} /> : null}
            </View>
            <T w="s" z={12} center numberOfLines={2} maxFontSizeMultiplier={1.1}>{t(label)}</T>
          </Pressable>
        );
      })}
    </Box>
  );
}
