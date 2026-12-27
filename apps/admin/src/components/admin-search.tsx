import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@kmo/shared/auth";
import type { DashboardNavItem } from "@kmo/shared/ui";
import { ADMIN_NAV_ITEMS, canAccessModule } from "../dashboard-nav";

type SearchItem = DashboardNavItem & { module?: string };

/** Home page settings that have no page of their own in the menu. */
const EXTRA: SearchItem[] = [
  { key: "settings", module: "categories", label: "Home page categories", to: "/settings?tab=home&open=categories", group: "Settings, Home page" },
  { key: "settings", module: "banners", label: "Don't Miss This products", to: "/settings?tab=home&open=deal", group: "Settings, Home page" },
  { key: "settings", module: "banners", label: "Mobile app slider", to: "/settings?tab=home&open=slider", group: "Settings, Home page" },
  { key: "settings", label: "Home page settings", to: "/settings?tab=home", group: "Settings" },
];

/** Other words people type for a page, by address. */
const WORDS: Record<string, string> = {
  "/": "dashboard home sales stats report",
  "/vendors": "store shop seller approve suspend",
  "/payouts": "payment vendor money commission",
  "/products": "item catalogue stock approve",
  "/categories": "subcategory menu",
  "/price-updates": "change all prices increase bulk markup rate",
  "/price-approvals": "price change request",
  "/reviews": "rating stars comment",
  "/orders": "sale parcel invoice status",
  "/returns": "exchange refund damaged",
  "/couriers": "delivery charges fee city shipping rates",
  "/courier-requests": "cfs booking delivery parcel",
  "/delivery-caps": "delivery charges fee limit shipping",
  "/customers": "users shoppers buyers",
  "/journey": "analytics visitors traffic cart",
  "/loyalty": "points rewards tiers",
  "/contact-messages": "contact form help support",
  "/messages": "chat inbox",
  "/dropshippers": "reseller",
  "/promotions": "promo countdown timer sale discount offer deal banner percent off",
  "/banners": "slider image photo home page hero top picture",
  "/testimonials": "customer comments feedback",
  "/game-vouchers": "game codes coupon bazaar dash analytics players",
  "/users": "staff role permission team access admin",
  "/audit-log": "history activity who changed",
  "/settings": "whatsapp support phone commission delivery charges fee zones founder hand delivery membership rule book guidelines maintenance mode preview link roles product discounts dropshipping order notifications configuration",
  "/settings?tab=home": "homepage layout",
  "/settings?tab=home&open=categories": "homepage sections",
  "/settings?tab=home&open=deal": "dont miss this homepage deal weekly picks",
  "/settings?tab=home&open=slider": "app mobile home",
};

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** "banners" and "promotions" should find the singular too. */
const stem = (w: string) => (w.length > 3 ? w.replace(/s$/, "") : w);

/** Finds any admin page or home page setting the signed-in user may open,
 *  including the ones that sit inside Settings and are not in the menu. */
export function AdminSearch() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  const words = clean(query).split(" ").filter(Boolean).map(stem);
  const results = ([...ADMIN_NAV_ITEMS, ...EXTRA] as SearchItem[])
    .filter((i) => canAccessModule(profile, i.key) && (!i.module || canAccessModule(profile, i.module)))
    .map((item) => {
      const label = clean(item.label);
      const all = `${label} ${clean(item.group ?? "")} ${WORDS[item.to] ?? ""}`.split(" ");
      const hit = words.every((w) => all.some((a) => a.startsWith(w)));
      // a match in the name itself comes before a match in the other words
      const score = words.filter((w) => label.split(" ").some((a) => a.startsWith(w))).length;
      return { item, hit, score };
    })
    .filter((r) => r.hit)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.item);

  const close = () => {
    dialog.current?.close();
    setOpen(false);
    setQuery("");
    setPicked(0);
  };
  const go = (to: string) => {
    close();
    navigate(to);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") setPicked((p) => Math.min(p + 1, results.length - 1));
    else if (e.key === "ArrowUp") setPicked((p) => Math.max(p - 1, 0));
    else if (e.key === "Enter" && results[picked]) go(results[picked].to);
    // a search box uses Escape to clear itself, which would keep the window open
    else if (e.key === "Escape") close();
    else return;
    e.preventDefault();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search admin"
        className="flex h-9 items-center gap-2 rounded-lg border border-border bg-white px-2.5 text-[13px] text-muted hover:bg-surface-alt sm:w-[210px]"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.8-3.8" />
        </svg>
        <span className="hidden sm:inline">Search admin</span>
      </button>
      {open ? (
        <dialog
          ref={dialog}
          aria-label="Search admin"
          onClose={close}
          onClick={(e) => e.target === e.currentTarget && close()}
          className="mx-auto mt-[10vh] w-[min(520px,calc(100vw-24px))] overflow-hidden rounded-xl border border-border bg-surface p-0 shadow-xl backdrop:bg-black/40"
        >
          <input
            autoFocus
            type="search"
            aria-label="Search admin"
            placeholder="Search: promotion, banner, price…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPicked(0);
            }}
            onKeyDown={onKeyDown}
            className="w-full border-b border-border px-4 py-3.5 text-[16px] text-ink outline-none"
          />
          <ul className="max-h-[55vh] overflow-y-auto p-1.5">
            {results.map((item, i) => (
              <li key={item.to}>
                <button
                  type="button"
                  onClick={() => go(item.to)}
                  onMouseEnter={() => setPicked(i)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left ${i === picked ? "bg-surface-alt" : ""}`}
                >
                  <span className="text-[14px] font-bold text-ink-dark">{item.label}</span>
                  <span className="shrink-0 text-[12.5px] text-muted">{item.group}</span>
                </button>
              </li>
            ))}
            {results.length === 0 ? <li className="px-3 py-5 text-[13.5px] text-muted">Nothing found. Try another word.</li> : null}
          </ul>
        </dialog>
      ) : null}
    </>
  );
}
