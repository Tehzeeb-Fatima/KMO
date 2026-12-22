import Svg, { Path, Circle, Rect, G } from "react-native-svg";
import type { ReactNode } from "react";

const I = {
  search: <><Circle cx={11} cy={11} r={7} /><Path d="m20.5 20.5-4.500-4.500" /></>,
  cart: <><Circle cx={9} cy={20} r={1.5} /><Circle cx={18} cy={20} r={1.5} /><Path d="M2 3h3l2.600 12h11l2.400-8.500H6" /></>,
  truck: <><Path d="M2 6h12v11H2zM14 10h4l4 4v3h-8z" /><Circle cx={6.5} cy={18.5} r={2} /><Circle cx={17.5} cy={18.5} r={2} /></>,
  box: <><Path d="M21 8 12 3 3 8v8l9 5 9-5z" /><Path d="M3 8l9 5 9-5M12 13v8" /></>,
  back: <Path d="m15 5-7 7 7 7" />,
  fwd: <Path d="m9 5 7 7-7 7" />,
  down: <Path d="m5 9 7 7 7-7" />,
  home: <Path d="M3 10.500 12 3l9 7.500V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  grid: <><Rect x={3} y={3} width={7} height={7} rx={1.5} /><Rect x={14} y={3} width={7} height={7} rx={1.5} /><Rect x={3} y={14} width={7} height={7} rx={1.5} /><Rect x={14} y={14} width={7} height={7} rx={1.5} /></>,
  user: <><Circle cx={12} cy={8} r={4} /><Path d="M4 21c0-4 3.600-6.500 8-6.500s8 2.500 8 6.500" /></>,
  pin: <><Path d="M12 21s7-6 7-11.500a7 7 0 0 0-14 0C5 15 12 21 12 21z" /><Circle cx={12} cy={9.5} r={2.5} /></>,
  heart: <Path d="M12 20.500S3.500 15.500 3.500 9.300A4.700 4.700 0 0 1 12 6.800a4.700 4.700 0 0 1 8.500 2.500c0 6.200-8.500 11.200-8.500 11.200z" />,
  chat: <Path d="M21 11.500a8.500 8.500 0 0 1-12.500 7.500L3 21l2-5.500A8.500 8.500 0 1 1 21 11.500z" />,
  wallet: <><Rect x={3} y={6} width={18} height={14} rx={2.5} /><Path d="M3 10h18M16 15h2" /></>,
  bell: <Path d="M6 9a6 6 0 0 1 12 0c0 6 2.500 7 2.500 7h-17S6 15 6 9M10 20a2.200 2.200 0 0 0 4 0" />,
  check: <Path d="m5 12.500 4.500 4.500L19 7.500" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  share: <><Circle cx={18} cy={5} r={2.5} /><Circle cx={6} cy={12} r={2.5} /><Circle cx={18} cy={19} r={2.5} /><Path d="m8.200 10.800 7.600-4.500M8.200 13.200l7.600 4.500" /></>,
  tune: <><Path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><Circle cx={15} cy={7} r={2} /><Circle cx={9} cy={17} r={2} /></>,
  cash: <><Rect x={2} y={6} width={20} height={12} rx={2} /><Circle cx={12} cy={12} r={2.5} /></>,
  swap: <Path d="M4 8h13l-3-3M20 16H7l3 3" />,
  x: <Path d="m6 6 12 12M18 6 6 18" />,
  globe: <><Circle cx={12} cy={12} r={9} /><Path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>,
  store: <><Path d="M4 10v10h16V10M3 10l2-6h14l2 6" /><Path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" /></>,
  star: <Path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z" />,
  camera: <><Path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><Circle cx={12} cy={13.5} r={3.8} /></>,
  play: <Path d="M8 5.500v13l11-6.500z" />,
  trash: <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  edit: <Path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  gift: <><Rect x={3} y={9} width={18} height={12} rx={1.5} /><Path d="M3 13h18M12 9v12M12 9S9 3.500 6.500 5 8 9 12 9zM12 9s3-5.500 5.500-4S16 9 12 9z" /></>,
  help: <><Circle cx={12} cy={12} r={9} /><Path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 17h.01" /></>,
  out: <Path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  eye: <><Path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12z" /><Circle cx={12} cy={12} r={3} /></>,
  tag: <><Path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><Circle cx={8} cy={8} r={1.5} /></>,
  chart: <Path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  copy: <><Rect x={8} y={8} width={13} height={13} rx={2} /><Path d="M16 8V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h4" /></>,
  save: <Path d="M12 3v12m-5-5 5 5 5-5M4 20h16" />,
  upload: <Path d="M12 15V3m-5 5 5-5 5 5M4 20h16" />,
  phone: <Path d="M5 3h4l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />,
  pct: <><Path d="M19 5 5 19" /><Circle cx={7} cy={7} r={2.5} /><Circle cx={17} cy={17} r={2.5} /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof I;

export function Icon({ n, s = 22, c = "#4a2266", fill = "none", w = 1.9 }: { n: IconName; s?: number; c?: string; fill?: string; w?: number }) {
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24">
      <G fill={fill} stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">{I[n]}</G>
    </Svg>
  );
}
