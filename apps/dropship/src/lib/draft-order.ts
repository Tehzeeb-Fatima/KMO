import { useSyncExternalStore } from "react";

/** One line of the order the dropshipper is putting together (kept in this
 *  browser until they place it). */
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
}

const KEY = "kmo_dropship_draft";
const listeners = new Set<() => void>();
let cache: DraftLine[] | null = null;

function read(): DraftLine[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? "[]") as DraftLine[];
  } catch {
    cache = [];
  }
  return cache;
}

function write(lines: DraftLine[]) {
  cache = lines;
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    /* storage full/blocked: keep it in memory */
  }
  listeners.forEach((l) => l());
}

export function useDraftOrder(): DraftLine[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    read,
  );
}

export function addDraftLine(line: Omit<DraftLine, "key">) {
  const key = `${line.product_id}:${line.variant_id ?? ""}`;
  const lines = read();
  const existing = lines.find((l) => l.key === key);
  write(
    existing
      ? lines.map((l) => (l.key === key ? { ...l, quantity: l.quantity + line.quantity, sell_price: line.sell_price } : l))
      : [...lines, { ...line, key }],
  );
}

export function updateDraftLine(key: string, patch: Partial<Pick<DraftLine, "quantity" | "sell_price">>) {
  write(read().map((l) => (l.key === key ? { ...l, ...patch } : l)));
}

export function removeDraftLine(key: string) {
  write(read().filter((l) => l.key !== key));
}

export function clearDraft() {
  write([]);
}
