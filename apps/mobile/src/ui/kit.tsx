import * as Haptics from "expo-haptics";
import { Image as ExpoImage, type ImageContentPosition } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { cdnImage } from "@kmo/shared/lib/product-image";
import { useLang } from "@/lib/i18n";
import { C, F, S } from "@/lib/theme";
import { Icon, type IconName } from "./icon";

// ------------------------------------------------------------------ text

type TProps = TextProps & {
  w?: "r" | "m" | "s" | "b" | "x" | "mono";
  z?: number;
  c?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
};

const URDU = /[\u0600-\u06ff]/;

export function T({ w = "r", z = 15, c = C.ink, center, style, ...p }: TProps) {
  // Urdu letters join up, so they need more height and no letter spacing
  const ur = [p.children].flat().some((x) => typeof x === "string" && URDU.test(x));
  return (
    <Text
      maxFontSizeMultiplier={1.3}
      {...p}
      style={[
        { fontFamily: F[w], fontSize: z, color: c, lineHeight: Math.round(z * (ur ? 1.6 : z > 20 ? 1.2 : 1.42)) },
        z >= 20 && { letterSpacing: -0.4 },
        center && { textAlign: "center" },
        style,
        ur && { letterSpacing: 0 },
      ]}
    />
  );
}

export const tap = () => {
  if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

// ------------------------------------------------------------------ photos

/** A stored photo at the size needed. If the image service can't serve it
 *  for a moment, the original file is shown instead. */
export function Photo({
  url,
  width,
  style,
  alt = "",
  fit = "cover",
  position,
}: {
  url: string | null | undefined;
  width: number;
  style?: StyleProp<ViewStyle>;
  alt?: string;
  fit?: "cover" | "contain";
  position?: ImageContentPosition;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = url ? (failed === url ? url : cdnImage(url, width)) : undefined;
  return (
    <View style={[{ backgroundColor: C.photo, overflow: "hidden" }, style]}>
      {src ? (
        <ExpoImage
          source={src}
          accessibilityLabel={alt}
          contentFit={fit}
          contentPosition={position}
          transition={180}
          recyclingKey={url}
          onError={() => url && setFailed(url)}
          style={{ width: "100%", height: "100%" }}
        />
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ buttons

export function Btn({
  label,
  onPress,
  kind = "main",
  icon,
  right,
  busy,
  disabled,
  style,
}: {
  label: string;
  onPress?: () => void;
  kind?: "main" | "line" | "soft" | "glass" | "danger";
  icon?: IconName;
  right?: string;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = { main: C.acc, line: C.white, soft: C.tint, glass: "#ffffff26", danger: C.badTint }[kind];
  const fg = { main: C.white, line: C.pri, soft: C.pri, glass: C.white, danger: C.bad }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        S.row,
        {
          minHeight: 54,
          borderRadius: 27,
          backgroundColor: bg,
          paddingHorizontal: 20,
          gap: 9,
          justifyContent: right ? "space-between" : "center",
          opacity: disabled ? 0.5 : 1,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        kind === "line" && { borderWidth: 1.5, borderColor: C.pri },
        kind === "glass" && { borderWidth: 1, borderColor: "#ffffff59" },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon n={icon} s={20} c={fg} /> : null}
      <T w="b" z={16} c={fg} numberOfLines={1}>{label}</T>
      {right ? <T w="b" z={16} c={fg}>{right}</T> : null}
    </Pressable>
  );
}

export function IconBtn({
  icon,
  label,
  onPress,
  badge,
  solid,
  color = C.pri,
  fill,
  size = 22,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  badge?: number;
  solid?: boolean;
  color?: string;
  fill?: string;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      onPress={onPress}
      style={({ pressed }) => [
        { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 },
        solid && { backgroundColor: C.white },
      ]}
    >
      <Icon n={icon} s={size} c={color} fill={fill} />
      {badge ? <Badge n={badge} /> : null}
    </Pressable>
  );
}

export function Badge({ n, style }: { n: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        { position: "absolute", top: -1, right: -1, minWidth: 19, height: 19, borderRadius: 10, backgroundColor: C.acc, paddingHorizontal: 5, alignItems: "center", justifyContent: "center" },
        style,
      ]}
    >
      <T w="b" z={11} c={C.white} maxFontSizeMultiplier={1} style={{ lineHeight: 15 }}>{n > 99 ? "99+" : n}</T>
    </View>
  );
}

export function Link({ label, onPress, color = C.priLight }: { label: string; onPress?: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <T w="b" z={14} c={color}>{label}</T>
    </Pressable>
  );
}

export function Pill({ label, on, onPress, soft, dark }: { label: string; on?: boolean; onPress?: () => void; soft?: boolean; /** on a dark background */ dark?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: "center", backgroundColor: dark ? (on ? C.white : "#ffffff26") : on ? C.pri : soft ? C.tint : C.white }}
    >
      <T w="s" z={14} c={!!dark === !!on ? C.ink : C.white}>{label}</T>
    </Pressable>
  );
}

export function Qty({ n, set, max, label = "" }: { n: number; set: (n: number) => void; max?: number | null; label?: string }) {
  const b = (icon: "minus" | "plus", next: number, off: boolean, text: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text} ${label}`.trim()}
      disabled={off}
      onPress={() => { tap(); set(next); }}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : 1 }}
    >
      <Icon n={icon} s={17} c={C.ink} w={2.2} />
    </Pressable>
  );
  return (
    <View style={[S.row, { borderRadius: 22, borderWidth: 1, borderColor: "#d9cfe1", alignSelf: "flex-start" }]}>
      {b("minus", n - 1, n <= 1, "One less")}
      <T w="b" center style={{ minWidth: 24 }}>{n}</T>
      {b("plus", n + 1, max != null && n >= max, "One more")}
    </View>
  );
}

// ------------------------------------------------------------------ forms

export function Field({
  label,
  error,
  hint,
  style,
  ...p
}: TextInputProps & { label?: string; error?: string | null; hint?: string }) {
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? <T w="s" z={14}>{label}</T> : null}
      <View style={S.row}>
        <TextInput
          accessibilityLabel={label ?? p.placeholder}
          placeholderTextColor="#8d8396"
          maxFontSizeMultiplier={1.2}
          {...p}
          secureTextEntry={p.secureTextEntry && !show}
          onFocus={(e) => { setFocus(true); p.onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
          style={[
            {
              flex: 1,
              minWidth: 0,
              minHeight: 50,
              borderRadius: 16,
              backgroundColor: C.bg,
              paddingHorizontal: 14,
              paddingVertical: 12,
              fontFamily: F.m,
              fontSize: 16,
              color: C.ink,
              borderWidth: 1.5,
              borderColor: error ? C.bad : focus ? C.pri : "transparent",
            },
            Platform.OS === "web" && ({ outlineWidth: 0 } as TextStyle),
            p.multiline && { minHeight: 92, textAlignVertical: "top" },
            p.secureTextEntry && { paddingRight: 52 },
            style,
          ]}
        />
        {p.secureTextEntry ? (
          <View style={{ position: "absolute", right: 4 }}>
            <IconBtn icon="eye" label={show ? "Hide password" : "Show password"} onPress={() => setShow(!show)} color={show ? C.pri : C.mut} size={20} />
          </View>
        ) : null}
      </View>
      {error ? <T z={13} c={C.bad}>{error}</T> : hint ? <T z={13} c={C.mut}>{hint}</T> : null}
    </View>
  );
}

// ------------------------------------------------------------------ page parts

export function Header({ title, right, back = true, bg = C.bg }: { title?: string; right?: ReactNode; back?: boolean; bg?: string }) {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  return (
    <View style={[S.between, { paddingTop: top + 8, paddingBottom: 8, paddingHorizontal: 16, gap: 8, backgroundColor: bg, zIndex: 5 }]}>
      {back ? (
        <IconBtn icon="back" label="Back" solid onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
      ) : (
        <View style={{ width: 44 }} />
      )}
      <T w="b" z={17} center numberOfLines={1} accessibilityRole="header" style={S.flex}>{title}</T>
      {right ?? <View style={{ width: 44 }} />}
    </View>
  );
}

/** A simple scrolling page with a title bar. */
export function Page({
  title,
  right,
  children,
  footer,
  onRefresh,
  back,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onRefresh?: () => Promise<unknown>;
  back?: boolean;
}) {
  const { bottom } = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }}>
      <Header title={title} right={right} back={back} />
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingTop: 6, paddingBottom: footer ? 24 : bottom + 32, gap: 10 }}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={busy} tintColor={C.pri} onRefresh={() => { setBusy(true); void onRefresh().finally(() => setBusy(false)); }} />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
      {footer ? <Footer>{footer}</Footer> : null}
    </KeyboardAvoidingView>
  );
}

export function Footer({ children, tabs }: { children: ReactNode; tabs?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[S.row, { gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: tabs ? 12 : bottom + 14, backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.line }]}>
      {children}
    </View>
  );
}

export function Box({ children, style, title }: { children: ReactNode; style?: StyleProp<ViewStyle>; title?: string }) {
  return (
    <View style={[S.box, style]}>
      {title ? <T w="b" z={18} accessibilityRole="header" style={{ marginBottom: 10 }}>{title}</T> : null}
      {children}
    </View>
  );
}

export function Section({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return (
    <View style={[S.between, { paddingHorizontal: 16, marginTop: 22, marginBottom: 6, minHeight: 44, gap: 12 }]}>
      <T w="b" z={20} accessibilityRole="header" style={S.flex}>{title}</T>
      {action ? <Link label={action} onPress={onPress} /> : null}
    </View>
  );
}

export function Line({ k, v, strong, color }: { k: string; v: string; strong?: boolean; color?: string }) {
  const ur = useLang().locale === "ur";
  return (
    <View style={[S.between, { paddingVertical: 4, gap: 12, flexDirection: ur ? "row-reverse" : "row" }, strong && { borderTopWidth: 1, borderTopColor: C.line, marginTop: 8, paddingTop: 12 }]}>
      <T w={strong ? "x" : "r"} z={strong ? 18 : 15} c={strong ? C.pri : C.ink} style={S.flex}>{k}</T>
      <T w={strong ? "x" : "m"} z={strong ? 18 : 15} c={color ?? (strong ? C.pri : C.ink)}>{v}</T>
    </View>
  );
}

export function Tag({ label, kind = "info" }: { label: string; kind?: "success" | "warning" | "info" | "danger" | "neutral" }) {
  const [bg, fg] = {
    success: [C.okTint, C.ok],
    warning: [C.warnTint, C.warn],
    info: [C.tint2, C.pri],
    danger: [C.badTint, C.bad],
    neutral: [C.bg, C.mut],
  }[kind];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" }}>
      <T w="b" z={12.5} c={fg}>{label}</T>
    </View>
  );
}

export function Note({ children, kind = "warn" }: { children: ReactNode; kind?: "warn" | "bad" | "ok" | "soft" }) {
  const [bg, fg] = { warn: [C.accTint, C.acc], bad: [C.badTint, C.bad], ok: [C.okTint, C.ok], soft: [C.tint, C.pri] }[kind];
  return (
    <View accessibilityRole={kind === "bad" ? "alert" : undefined} style={{ backgroundColor: bg, borderRadius: 16, padding: 13 }}>
      <T w="s" z={14} c={fg}>{children}</T>
    </View>
  );
}

export function Empty({ title, text, action, onPress }: { title: string; text?: string; action?: string; onPress?: () => void }) {
  return (
    <View style={{ paddingVertical: 56, paddingHorizontal: 20, gap: 8, alignItems: "center" }}>
      <T w="b" z={20} center>{title}</T>
      {text ? <T c={C.mut} center>{text}</T> : null}
      {action ? <Btn label={action} onPress={onPress} style={{ marginTop: 12, alignSelf: "stretch" }} /> : null}
    </View>
  );
}

export function Loading() {
  return (
    <View accessibilityLabel="Loading" style={{ paddingVertical: 60, alignItems: "center" }}>
      <ActivityIndicator size="large" color={C.pri} />
    </View>
  );
}

export function Failed({ onRetry }: { onRetry: () => void }) {
  const { t } = useLang();
  return (
    <Empty
      title={t("Couldn't load this")}
      text={t("Please check your internet and try again.")}
      action={t("Try again")}
      onPress={onRetry}
    />
  );
}

export function Stars({ n, s = 15, set }: { n: number; s?: number; set?: (n: number) => void }) {
  return (
    <View style={S.row} accessibilityLabel={set ? undefined : `${n.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const star = <Icon n="star" s={s} c="#d99a1c" fill={i <= Math.round(n) ? "#f0b23e" : "none"} w={1.6} />;
        return set ? (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${i} star`} onPress={() => set(i)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            {star}
          </Pressable>
        ) : (
          <View key={i}>{star}</View>
        );
      })}
    </View>
  );
}

export function MenuRow({ icon, label, sub, onPress, first, right }: { icon: IconName; label: string; sub?: string; onPress: () => void; first?: boolean; right?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [S.row, { gap: 13, minHeight: 56, paddingVertical: 8, opacity: pressed ? 0.6 : 1 }, !first && { borderTopWidth: 1, borderTopColor: C.line }]}
    >
      <Icon n={icon} />
      <View style={S.flex}>
        <T w="s">{label}</T>
        {sub ? <T z={13} c={C.mut}>{sub}</T> : null}
      </View>
      {right ? <T w="b" z={14} c={C.pri}>{right}</T> : null}
      <Icon n="fwd" s={18} c={C.mut} />
    </Pressable>
  );
}

/** Waits for typing to pause before using the text. */
export function useDebounced<V>(value: V, ms = 350): V {
  const [v, set] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => set(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
