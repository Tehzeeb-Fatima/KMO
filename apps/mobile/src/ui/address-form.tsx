import { useState } from "react";
import { Pressable, View } from "react-native";
import { PAKISTAN_CITIES } from "@kmo/shared/lib/pakistan-cities";
import { useLang } from "@/lib/i18n";
import type { AddressDraft } from "@/lib/shop";
import { C, S } from "@/lib/theme";
import { Icon } from "./icon";
import { Field, T } from "./kit";
import { Sheet } from "./overlay";

export const EMPTY_ADDRESS: AddressDraft = { fullName: "", phone: "", addressLine: "", area: "", city: "" };

export const addressMissing = (a: AddressDraft) => !a.fullName.trim() || !a.phone.trim() || !a.addressLine.trim() || !a.city;

export function AddressFields({ value, onChange, showErrors }: { value: AddressDraft; onChange: (v: AddressDraft) => void; showErrors?: boolean }) {
  const { t } = useLang();
  const set = (k: keyof AddressDraft) => (v: string) => onChange({ ...value, [k]: v });
  const need = (k: keyof AddressDraft) => (showErrors && !value[k].trim() ? t("Please fill this in") : null);
  return (
    <View style={{ gap: 12 }}>
      <Field label={t("Full name")} value={value.fullName} onChangeText={set("fullName")} autoComplete="name" textContentType="name" error={need("fullName")} />
      <Field label={t("Phone number")} value={value.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="03XX XXXXXXX" error={need("phone")} />
      <CityField value={value.city} onChange={set("city")} error={need("city")} />
      <Field label={t("House, street, nearby place")} value={value.addressLine} onChangeText={set("addressLine")} autoComplete="street-address" textContentType="fullStreetAddress" error={need("addressLine")} />
      <Field label={t("Area (optional)")} value={value.area} onChangeText={set("area")} />
    </View>
  );
}

export function CityField({ value, onChange, error = null, cities = PAKISTAN_CITIES }: { value: string; onChange: (v: string) => void; error?: string | null; cities?: readonly string[] }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const list = cities.filter((c) => c.toLowerCase().includes(q)).slice(0, 60);
  return (
    <View style={{ gap: 6 }}>
      <T w="s" z={14}>{t("City")}</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("City")}: ${value || t("Select city")}`}
        onPress={() => { setText(""); setOpen(true); }}
        style={[S.between, { minHeight: 50, borderRadius: 16, backgroundColor: C.bg, paddingHorizontal: 14, borderWidth: 1.5, borderColor: error ? C.bad : "transparent" }]}
      >
        <T w="m" z={16} c={value ? C.ink : "#8d8396"}>{value || t("Select city")}</T>
        <Icon n="down" s={18} c={C.mut} />
      </Pressable>
      {error ? <T z={13} c={C.bad}>{error}</T> : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Select city")}>
        <Field placeholder={t("Search city")} value={text} onChangeText={setText} autoCorrect={false} />
        <View>
          {list.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityState={{ selected: c === value }}
              onPress={() => { onChange(c); setOpen(false); }}
              style={[S.between, { minHeight: 48, borderBottomWidth: 1, borderBottomColor: C.line }]}
            >
              <T w={c === value ? "b" : "r"} c={c === value ? C.pri : C.ink}>{c}</T>
              {c === value ? <Icon n="check" s={18} /> : null}
            </Pressable>
          ))}
          {list.length ? null : <T c={C.mut}>{t("No city found")}</T>}
        </View>
      </Sheet>
    </View>
  );
}

/** A round "chosen" mark for a list of options. */
export function Radio({ on }: { on: boolean }) {
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? C.pri : "#b9adc4", alignItems: "center", justifyContent: "center" }}>
      {on ? <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: C.pri }} /> : null}
    </View>
  );
}
