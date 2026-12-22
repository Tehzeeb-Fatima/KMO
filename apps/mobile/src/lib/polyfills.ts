import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

// The shared code calls crypto.randomUUID(), which phones don't have built in.
if (Platform.OS !== "web") {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string; getRandomValues?: unknown } };
  if (!g.crypto) Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true, writable: true });
  if (!g.crypto!.randomUUID) g.crypto!.randomUUID = () => Crypto.randomUUID();
  if (!g.crypto!.getRandomValues) g.crypto!.getRandomValues = Crypto.getRandomValues;
}
