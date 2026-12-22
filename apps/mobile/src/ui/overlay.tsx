import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "@/lib/theme";
import { T } from "./kit";

const ToastCtx = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { bottom } = useSafeAreaInsets();
  const show = useCallback((s: string) => {
    clearTimeout(timer.current);
    setText(s);
    timer.current = setTimeout(() => setText(null), 2600);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const value = useMemo(() => show, [show]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      {text ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 20, right: 20, bottom: bottom + 84, alignItems: "center" }}>
          <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOutDown.duration(160)} accessibilityLiveRegion="polite" style={{ backgroundColor: C.ink, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 11 }}>
            <T w="s" z={14} c={C.white} center>{text}</T>
          </Animated.View>
        </View>
      ) : null}
    </ToastCtx.Provider>
  );
}

/** Panel that slides up from the bottom. */
export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#1c122270" }} />
        <View style={{ backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: height * 0.86 }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.tint2, alignSelf: "center", marginTop: 10, marginBottom: 6 }} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: bottom + 16, gap: 12 }}>
            {title ? <T w="x" z={20} accessibilityRole="header">{title}</T> : null}
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
