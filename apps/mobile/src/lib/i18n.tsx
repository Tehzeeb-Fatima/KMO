import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { UR } from "./urdu";

export type Locale = "en" | "ur";
interface Lang {
  locale: Locale;
  setLocale: (l: Locale) => void;
  /** English text in, the chosen language out. {name} parts are filled from `v`. */
  t: (text: string, v?: Record<string, string | number>) => string;
}

const Ctx = createContext<Lang | null>(null);
const KEY = "kmo_language";

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, set] = useState<Locale>("en");
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => v === "ur" && set("ur"), () => {});
  }, []);
  const setLocale = useCallback((l: Locale) => {
    set(l);
    AsyncStorage.setItem(KEY, l).catch(() => {});
  }, []);
  const value = useMemo<Lang>(
    () => ({
      locale,
      setLocale,
      t: (text, v) => {
        const found = locale === "ur" ? UR[text] : undefined;
        // the mark keeps a line that starts with "KMO" or a number in Urdu order
        const out = found ? `\u200f${found}` : text;
        return v ? out.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? "")) : out;
      },
    }),
    [locale, setLocale],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang(): Lang {
  const c = useContext(Ctx);
  if (!c) throw new Error("useLang must be inside LanguageProvider");
  return c;
}
