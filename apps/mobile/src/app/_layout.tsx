import "@/lib/polyfills";
import { IBMPlexMono_400Regular } from "@expo-google-fonts/ibm-plex-mono";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { Stack } from "expo-router/stack";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "@kmo/shared/auth";
import { LanguageProvider } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C } from "@/lib/theme";
import { track } from "@/lib/track";
import { ToastProvider } from "@/ui/overlay";

void SplashScreen.preventAutoHideAsync().catch(() => {});

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, gcTime: 30 * 60_000, retry: 1 } },
});

// Opening the app again refreshes what is on screen.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (s) => focusManager.setFocused(s === "active"));
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    IBMPlexMono_400Regular,
  });
  const ready = loaded || !!error;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  useEffect(() => {
    void track("visit");
  }, []);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={client}>
          <AuthProvider supabase={supabase}>
            <LanguageProvider>
              <ToastProvider>
                <StatusBar style="dark" />
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />
              </ToastProvider>
            </LanguageProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** A page that breaks shows this, instead of the whole app closing. It sits
 *  outside every provider, so it uses nothing from them. */
export function ErrorBoundary({ retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => void SplashScreen.hideAsync().catch(() => {}), []);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center", padding: 24, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: C.ink, textAlign: "center" }}>Something went wrong</Text>
      <Text style={{ fontSize: 16, color: C.mut, textAlign: "center" }}>Please try again.{"\n"}کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} style={{ minHeight: 54, borderRadius: 27, backgroundColor: C.acc, alignItems: "center", justifyContent: "center", marginTop: 8 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: C.white }}>Try again</Text>
      </Pressable>
    </View>
  );
}
