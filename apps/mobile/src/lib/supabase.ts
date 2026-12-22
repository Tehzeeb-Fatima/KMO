import "./polyfills";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type User } from "@supabase/supabase-js";
import type { Database } from "@kmo/shared/types";
import { AppState, Platform } from "react-native";

/** Public address and publishable key only. The secret key must never be in the app. */
export const supabase = createClient<Database>(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } },
);

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

let starting: Promise<string> | null = null;

/** Cart and saved items need a customer id even before signing up: a visitor
 *  gets a silent guest session, which becomes a real account at checkout. */
export async function ensureCustomerId(user: User | null): Promise<string> {
  if (user) return user.id;
  starting ??= (async () => {
    const { data: existing } = await supabase.auth.getSession();
    if (existing.session) return existing.session.user.id;
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error || !data.user) throw new Error("Couldn't start a session. Please check your connection and try again.");
    return data.user.id;
  })().finally(() => {
    starting = null;
  });
  return starting;
}
