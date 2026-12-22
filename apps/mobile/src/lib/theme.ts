import { StyleSheet } from "react-native";

/** Same colours as the website. */
export const C = {
  bg: "#f4f1f7",
  white: "#ffffff",
  ink: "#241b2b",
  mut: "#6e6478",
  pri: "#4a2266",
  priLight: "#6b2fa0",
  priDark: "#2b1638",
  tint: "#f5f0fa",
  tint2: "#e4d9ee",
  acc: "#c4552f",
  accTint: "#fbefe9",
  ok: "#2e7a4f",
  okTint: "#e8f4ec",
  bad: "#b3261e",
  badTint: "#fdecea",
  warn: "#8a5a00",
  warnTint: "#fdf3dc",
  line: "#e6dfec",
  photo: "#eee8f2",
} as const;

export const F = {
  r: "PlusJakartaSans_400Regular",
  m: "PlusJakartaSans_500Medium",
  s: "PlusJakartaSans_600SemiBold",
  b: "PlusJakartaSans_700Bold",
  x: "PlusJakartaSans_800ExtraBold",
  mono: "IBMPlexMono_400Regular",
} as const;

export const rs = (n: number) => `Rs. ${(Math.round(Number(n) * 100) / 100).toLocaleString("en-PK")}`;

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const dayTime = (iso: string) =>
  `${day(iso)}, ${new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;

export const S = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  flex: { flex: 1, minWidth: 0 },
  box: { backgroundColor: C.white, borderRadius: 24, padding: 16 },
});
