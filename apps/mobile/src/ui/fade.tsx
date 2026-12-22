import { useId } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

/** A colour that fades in from top to bottom, so text on a photo stays readable. */
export function Fade({ color, from = 0, to = 1, strength = 1, style }: { color: string; from?: number; to?: number; strength?: number; style?: StyleProp<ViewStyle> }) {
  const id = `f${useId().replace(/\W/g, "")}`;
  return (
    <View pointerEvents="none" style={[{ position: "absolute" }, style]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={from} stopColor={color} stopOpacity={0} />
            <Stop offset={to} stopColor={color} stopOpacity={strength} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
