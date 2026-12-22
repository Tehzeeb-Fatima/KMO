import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

/** The order a dropshipper is putting together, kept on this phone until it is sent. */
export interface DraftLine {
  key: string;
  product_id: string;
  variant_id: string | null;
  name: string;
  option: string | null;
  image: string | null;
  quantity: number;
  dropship_price: number;
  sell_price: number;
  /** how many were in stock when it was added; null or missing means not counted */
  max?: number | null;
}

const KEY = "kmo_dropship_draft";
const subs = new Set<() => void>();
let lines: DraftLine[] = [];
let touched = false;
const write = (next: DraftLine[]) => {
  touched = true;
  lines = next;
  subs.forEach((f) => f());
  AsyncStorage.setItem(KEY, JSON.stringify(lines)).catch(() => {});
};
AsyncStorage.getItem(KEY).then((v) => {
  if (!v || touched) return;
  lines = JSON.parse(v) as DraftLine[];
  subs.forEach((f) => f());
}).catch(() => {});

export const useDraft = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lines, () => lines);

export function addDraft(l: Omit<DraftLine, "key">) {
  const key = `${l.product_id}:${l.variant_id ?? ""}`;
  write(
    lines.some((x) => x.key === key)
      ? lines.map((x) => (x.key === key ? { ...x, ...l, quantity: Math.min(x.quantity + l.quantity, l.max ?? Infinity) } : x))
      : [...lines, { ...l, key }],
  );
}
export const editDraft = (key: string, p: Partial<Pick<DraftLine, "quantity" | "sell_price">>) => write(lines.map((l) => (l.key === key ? { ...l, ...p } : l)));
export const dropDraft = (key: string) => write(lines.filter((l) => l.key !== key));
export const clearDraft = () => write([]);
