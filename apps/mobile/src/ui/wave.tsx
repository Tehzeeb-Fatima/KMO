import { Image as ExpoImage } from "expo-image";
import { useEffect, useId, useRef, useState } from "react";
import { AccessibilityInfo, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { ClipPath, Defs, Image as SvgImage, Path } from "react-native-svg";
import { cdnImage } from "@kmo/shared/lib/product-image";
import { C } from "@/lib/theme";

const MS = 1050;
const N = 28;

/** The filled area under a moving wave that rises from the bottom (k 0 → 1). */
function wavePath(k: number, w: number, h: number): string {
  const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
  const y = 108 - e * 118;
  const a = 4.2 * Math.sin(Math.PI * Math.min(1, k * 1.15));
  let d = "";
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const py = y + a * Math.sin(u * 7.5 + k * 9) + a * 0.4 * Math.sin(u * 15 - k * 13);
    d += `${i ? "L" : "M"}${(u * w).toFixed(1)} ${((py / 100) * h).toFixed(1)}`;
  }
  return `${d}L${w} ${h + 2}L0 ${h + 2}Z`;
}

/** A product photo. When the colour changes, the new photo rises over the old
 *  one behind a wave. */
export function WavePhoto({ url, alt, style, width = 1000 }: { url: string | undefined; alt: string; style?: StyleProp<ViewStyle>; width?: number }) {
  const clip = `w${useId().replace(/\W/g, "")}`;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [shown, setShown] = useState(url);
  const [next, setNext] = useState<string | null>(null);
  const [k, setK] = useState(0);
  const [failed, setFailed] = useState(false);
  const still = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { still.current = v; }, () => {});
  }, []);

  useEffect(() => {
    if (!url || url === shown) {
      setNext(null);
      return;
    }
    let raf = 0;
    let live = true;
    setFailed(false);
    let tidy: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      setShown(url);
      // keep the overlay until the photo underneath has been swapped
      tidy = setTimeout(() => setNext(null), 160);
    };
    // Load it first, so the wave never uncovers an empty photo.
    const src = cdnImage(url, width);
    const wait = new Promise<boolean>((r) => setTimeout(() => r(false), 4000));
    void Promise.race([ExpoImage.prefetch(src).catch(() => false), wait]).then((ok) => {
      if (!live) return;
      if (!ok || still.current || !size.w) return finish();
      setK(0);
      setNext(url);
      // one beat for the new photo to be decoded before it starts to show
      const start = performance.now() + 120;
      const frame = (now: number) => {
        if (!live) return;
        const p = Math.min(1, Math.max(0, (now - start) / MS));
        setK(p);
        if (p < 1) raf = requestAnimationFrame(frame);
        else finish();
      };
      raf = requestAnimationFrame(frame);
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      clearTimeout(tidy);
    };
    // `shown` follows `url`; restarting on it would cut the wave short
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={alt}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[{ backgroundColor: C.photo, overflow: "hidden" }, style]}
    >
      {shown ? (
        <ExpoImage source={failed ? shown : cdnImage(shown, width)} onError={() => setFailed(true)} contentFit="cover" style={{ width: "100%", height: "100%" }} />
      ) : null}
      {next && size.w ? (
        <Svg width={size.w} height={size.h} style={{ position: "absolute", left: 0, top: 0 }}>
          <Defs>
            <ClipPath id={clip}>
              <Path d={wavePath(k, size.w, size.h)} />
            </ClipPath>
          </Defs>
          <SvgImage href={{ uri: cdnImage(next, width) }} width={size.w} height={size.h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
        </Svg>
      ) : null}
    </View>
  );
}
