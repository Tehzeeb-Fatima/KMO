import { dropshipError, type ProductDropship } from "../api/dropship";

type Audience = "website" | "dropship" | "both";

const AUDIENCES: { key: Audience; label: string; hint: string }[] = [
  { key: "website", label: "Website only", hint: "Customers buy it on karachimartonline.com." },
  { key: "dropship", label: "Dropshippers only", hint: "Hidden from the website; only KMO dropshippers can sell it." },
  { key: "both", label: "Both", hint: "On the website, and dropshippers can sell it too." },
];

/** "Who sees this product" for the vendor and admin product forms: the
 *  website, KMO dropshippers, or both, plus the rate dropshippers pay. The
 *  rate is private: customers never see it. Stock is the product's own. */
export function DropshipFields({
  value,
  onChange,
  onWebsite,
  onWebsiteChange,
  sellingPrice,
  stock,
}: {
  value: ProductDropship;
  onChange: (next: ProductDropship) => void;
  /** False for "dropshippers only": the product stays live but is hidden
   *  from the website (products.website_hidden). Separate from Live/Draft. */
  onWebsite: boolean;
  onWebsiteChange: (next: boolean) => void;
  /** The product's website price, to show the dropshipper's margin. */
  sellingPrice: number | null;
  /** Stock dropshippers will see (null = not tracked). */
  stock: number | null;
}) {
  const error = dropshipError(value, sellingPrice);
  const margin =
    value.dropshipPrice !== null && sellingPrice !== null && sellingPrice > value.dropshipPrice
      ? sellingPrice - value.dropshipPrice
      : null;

  const audience: Audience = !value.enabled ? "website" : onWebsite ? "both" : "dropship";
  const pick = (a: Audience) => {
    onWebsiteChange(a !== "dropship");
    onChange({ ...value, enabled: a !== "website" });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-[14px] font-bold text-ink-dark">Who can see this product?</span>
        <span className="text-xs text-muted">
          Dropshippers never see the store name or contact; their orders reach the vendor as KMO orders.
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {AUDIENCES.map((a) => (
          <button
            key={a.key}
            type="button"
            aria-pressed={audience === a.key}
            onClick={() => pick(a.key)}
            className="flex flex-col gap-0.5 rounded-lg border px-3 py-2.5 text-left transition-colors"
            style={{
              borderColor: audience === a.key ? "var(--color-accent)" : "var(--color-border)",
              background: audience === a.key ? "var(--color-accent-tint, #fff4ef)" : "transparent",
            }}
          >
            <span className="text-[13px] font-bold text-ink-dark">{a.label}</span>
            <span className="text-[11.5px] text-muted">{a.hint}</span>
          </button>
        ))}
      </div>

      {value.enabled ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-ink-dark">Dropship price (Rs.)</span>
            <input
              inputMode="numeric"
              placeholder="e.g. 1200 — what dropshippers pay"
              value={value.dropshipPrice === null ? "" : String(value.dropshipPrice)}
              onChange={(e) => {
                const text = e.target.value.trim();
                const n = Number(text);
                onChange({ ...value, dropshipPrice: text === "" || !Number.isFinite(n) ? null : n });
              }}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13.5px] text-ink-dark outline-none focus:border-primary-light sm:w-[240px]"
            />
          </label>
          <p className="text-xs text-muted">
            Website price: {sellingPrice ? `Rs. ${sellingPrice.toLocaleString()}` : "—"}
            {margin !== null ? ` · dropshipper's margin at that price: Rs. ${margin.toLocaleString()}` : ""}
            {" · "}Stock they see: {stock === null ? "not tracked" : stock.toLocaleString()}
          </p>
          <p className="text-xs text-muted">Hidden from customers. Delivery is paid by the dropshipper.</p>
        </div>
      ) : null}

      {error ? <p className="text-[12.5px] font-semibold text-danger">{error}</p> : null}
    </div>
  );
}
