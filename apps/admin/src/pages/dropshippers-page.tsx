import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminCreateDropshipper,
  adminDropshipperEmails,
  adminListDropshippers,
  adminListPendingDropshipProducts,
  adminReviewDropshipProduct,
  adminSetDropshipperRates,
  adminSetDropshipperStatus,
  type Dropshipper,
  type DropshipperStatus,
} from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { AccountSection } from "../components/vendor-account-section";
import { DropshipPayouts } from "../components/dropship-payouts";

const STATUS_STYLE: Record<DropshipperStatus, { label: string; color: string }> = {
  pending: { label: "Pending", color: "var(--color-warning)" },
  approved: { label: "Approved", color: "var(--color-success)" },
  rejected: { label: "Rejected", color: "var(--color-danger)" },
  suspended: { label: "Suspended", color: "var(--color-muted)" },
};

function whatsappLink(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

/** Admin: dropshipper applications and dropshippers-only products waiting for an OK. */
export function DropshippersPage() {
  const [tab, setTab] = useState<"people" | "products" | "payouts">("people");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        {(
          [
            ["people", "Dropshippers"],
            ["products", "Products to approve"],
            ["payouts", "Payouts"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-full px-4 py-1.5 text-[13px] font-bold ${tab === k ? "bg-primary text-white" : "border border-border bg-surface text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "people" ? <People /> : tab === "products" ? <Products /> : <DropshipPayouts />}
    </div>
  );
}

function People() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<DropshipperStatus | "all">("pending");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dropshippers"],
    queryFn: () => adminListDropshippers(supabase),
  });
  const setStatus = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: DropshipperStatus; note?: string | null }) =>
      adminSetDropshipperStatus(supabase, id, status, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-dropshippers"] }),
  });

  const ids = (data ?? []).map((d) => d.id);
  const emails = useQuery({
    queryKey: ["admin-dropshipper-emails", ids.join()],
    queryFn: () => adminDropshipperEmails(supabase, ids),
    enabled: ids.length > 0,
    placeholderData: (old) => old,
  });
  const [account, setAccount] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  const rows = (data ?? []).filter((d) => filter === "all" || d.status === filter);
  const count = (s: DropshipperStatus) => (data ?? []).filter((d) => d.status === s).length;

  function act(d: Dropshipper, status: DropshipperStatus) {
    let note: string | null | undefined;
    if (status === "rejected" || status === "suspended") {
      const answer = window.prompt("Reason (the dropshipper will see this). Leave empty for none.", d.admin_note ?? "");
      if (answer === null) return;
      note = answer.trim() || null;
    }
    setStatus.mutate({ id: d.id, status, note });
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap gap-2 border-b border-border px-5 py-3">
        {(["pending", "approved", "suspended", "rejected", "all"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={`rounded-full px-3 py-1 text-[12px] font-bold ${filter === s ? "bg-accent text-white" : "border border-border text-ink"}`}
          >
            {s === "all" ? "All" : `${STATUS_STYLE[s].label} (${count(s)})`}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setAdded(null);
            setAdding(true);
          }}
          className="ml-auto rounded-md bg-accent px-4 py-1.5 text-[13px] font-semibold text-white"
        >
          + Add dropshipper
        </button>
      </div>
      {added ? <p role="status" className="px-5 pt-4 text-sm font-semibold text-success">{added}</p> : null}
      {adding ? (
        <AddDropshipperDialog
          onClose={() => setAdding(false)}
          onAdded={(message) => {
            setAdding(false);
            setAdded(message);
            setFilter("approved");
          }}
        />
      ) : null}
      {error ? (
        <p className="p-5 text-sm text-danger">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="p-5 text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="p-5 text-sm text-muted">Nobody here.</p>
      ) : (
        rows.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#F5F0EE] px-5 py-4 text-[13px] first:border-t-0">
            <div className="min-w-[220px] flex-1">
              <p className="font-bold text-ink-dark">
                <Link to={`/dropshippers/${d.id}`} className="hover:text-primary hover:underline">{d.full_name}</Link>
                {d.business_name ? <span className="font-normal text-muted"> · {d.business_name}</span> : null}
              </p>
              <p className="break-all text-muted">
                {emails.data?.[d.id] ? (
                  <a href={`mailto:${emails.data[d.id]}`} className="font-semibold text-ink-dark">{emails.data[d.id]}</a>
                ) : emails.isLoading ? (
                  "Loading email…"
                ) : emails.isError ? (
                  "Couldn't load the email"
                ) : (
                  "No email"
                )}
              </p>
              <p className="text-muted">
                {d.city ?? "—"} ·{" "}
                {d.phone ? (
                  <a href={whatsappLink(d.phone)} target="_blank" rel="noreferrer" className="font-semibold text-success">
                    {d.phone}
                  </a>
                ) : (
                  "no phone"
                )}{" "}
                · applied {new Date(d.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              </p>
              {d.payout_method ? (
                <p className="text-muted">
                  Payout: {d.payout_method} {d.bank_name ? `(${d.bank_name})` : ""} · {d.payout_account_title ?? ""}{" "}
                  {d.payout_account_number ?? ""}
                </p>
              ) : null}
              {d.admin_note ? <p className="text-xs text-muted">Note: {d.admin_note}</p> : null}
              {d.status === "approved" ? <Rates d={d} /> : null}
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11.5px] font-bold text-white"
              style={{ background: STATUS_STYLE[d.status].color }}
            >
              {STATUS_STYLE[d.status].label}
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-expanded={account === d.id}
                onClick={() => setAccount(account === d.id ? null : d.id)}
                className="rounded-lg border border-border px-3 py-1.5 text-[12.5px] font-bold text-primary"
              >
                Password
              </button>
              {d.status !== "approved" ? (
                <button
                  type="button"
                  disabled={setStatus.isPending}
                  onClick={() => act(d, "approved")}
                  className="rounded-lg bg-success px-3 py-1.5 text-[12.5px] font-bold text-white"
                >
                  Approve
                </button>
              ) : (
                <button
                  type="button"
                  disabled={setStatus.isPending}
                  onClick={() => act(d, "suspended")}
                  className="rounded-lg border border-border px-3 py-1.5 text-[12.5px] font-bold text-ink"
                >
                  Suspend
                </button>
              )}
              {d.status === "pending" ? (
                <button
                  type="button"
                  disabled={setStatus.isPending}
                  onClick={() => act(d, "rejected")}
                  className="rounded-lg border border-danger px-3 py-1.5 text-[12.5px] font-bold text-danger"
                >
                  Reject
                </button>
              ) : null}
            </div>
            {account === d.id ? (
              <div className="w-full">
                <AccountSection userId={d.id} email={emails.data?.[d.id]} isLoading={emails.isLoading} person="dropshipper" />
              </div>
            ) : null}
          </div>
        ))
      )}
      {setStatus.error ? <p className="px-5 pb-4 text-sm text-danger">{(setStatus.error as Error).message}</p> : null}
    </div>
  );
}

const FIELDS = [
  { key: "fullName", label: "Name (required)", type: "text" },
  { key: "phone", label: "Phone / WhatsApp (required)", type: "tel" },
  { key: "email", label: "Email (required)", type: "email" },
  { key: "password", label: "Password (required, at least 8 characters)", type: "password" },
  { key: "city", label: "City (optional)", type: "text" },
  { key: "businessName", label: "Business name (optional)", type: "text" },
] as const;

function AddDropshipperDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", password: "", city: "", businessName: "" });
  const create = useMutation({
    mutationFn: () => adminCreateDropshipper(supabase, form),
    onSuccess: async ({ existing }) => {
      await queryClient.invalidateQueries({ queryKey: ["admin-dropshippers"] });
      onAdded(
        existing
          ? `${form.fullName} added and approved. This email already had a KMO account, so they sign in with their old password.`
          : `${form.fullName} added and approved. They can sign in now with this email and password.`,
      );
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Add dropshipper">
      <form
        className="max-h-full w-full max-w-[480px] overflow-y-auto rounded-xl bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!create.isPending) create.mutate();
        }}
      >
        <p className="text-[17px] font-bold text-ink-dark">Add dropshipper</p>
        <p className="mt-1 text-xs text-muted">
          They are approved straight away and sign in with this email and password. Share the password with them privately.
        </p>
        <div className="mt-4 flex flex-col gap-3">
          {FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col gap-1 text-xs font-bold text-ink-dark">
              {f.label}
              <input
                type={f.type}
                required={!f.label.includes("optional")}
                minLength={f.type === "password" ? 8 : undefined}
                autoComplete={f.type === "password" ? "new-password" : "off"}
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13px] font-normal text-ink-dark outline-none focus:border-primary-light"
              />
            </label>
          ))}
        </div>
        {create.isError ? <p role="alert" className="mt-3 text-[12.5px] text-danger">{(create.error as Error).message}</p> : null}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-border px-4 py-2 text-[13px] font-semibold text-ink-dark">
            Cancel
          </button>
          <button type="submit" disabled={create.isPending} className="rounded-md bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50">
            {create.isPending ? "Adding…" : "Add dropshipper"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Products() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-dropship-pending"],
    queryFn: () => adminListPendingDropshipProducts(supabase),
  });
  const review = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => adminReviewDropshipProduct(supabase, id, approve),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-dropship-pending"] }),
  });

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <p className="border-b border-border px-5 py-3 text-xs text-muted">
        "Dropshippers only" products from vendors (not on the website) wait here for your OK. Products already live on
        the website show to dropshippers straight away.
      </p>
      {error ? (
        <p className="p-5 text-sm text-danger">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="p-5 text-sm text-muted">Loading…</p>
      ) : !data || data.length === 0 ? (
        <p className="p-5 text-sm text-muted">Nothing waiting.</p>
      ) : (
        data.map((p) => (
          <div key={p.product_id} className="flex flex-wrap items-center gap-4 border-t border-[#F5F0EE] px-5 py-3.5 text-[13px] first:border-t-0">
            <span className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-surface-alt">
              {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : null}
            </span>
            <div className="min-w-[200px] flex-1">
              <p className="font-bold text-ink-dark">{p.name}</p>
              <p className="text-muted">
                {p.store_name} · price Rs. {Number(p.price).toLocaleString()} · dropship Rs.{" "}
                {Number(p.dropship_price).toLocaleString()}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={review.isPending}
                onClick={() => review.mutate({ id: p.product_id, approve: true })}
                className="rounded-lg bg-success px-3 py-1.5 text-[12.5px] font-bold text-white"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={review.isPending}
                onClick={() => review.mutate({ id: p.product_id, approve: false })}
                className="rounded-lg border border-danger px-3 py-1.5 text-[12.5px] font-bold text-danger"
              >
                Refuse
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/** This dropshipper's KMO commission % and delivery charge (empty = the
 *  default from Settings → Dropshipping). */
function Rates({ d }: { d: Dropshipper }) {
  const queryClient = useQueryClient();
  const [rate, setRate] = useState(d.commission_rate === null ? "" : String(d.commission_rate));
  const [fee, setFee] = useState(d.delivery_fee === null ? "" : String(d.delivery_fee));
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () => {
      const r = rate.trim() === "" ? null : Number(rate);
      const f = fee.trim() === "" ? null : Number(fee);
      if (r !== null && !(r >= 0 && r <= 100)) throw new Error("Commission must be 0–100%.");
      if (f !== null && !(f >= 0)) throw new Error("Delivery charge must be 0 or more.");
      return adminSetDropshipperRates(supabase, d.id, { commission_rate: r, delivery_fee: f });
    },
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      void queryClient.invalidateQueries({ queryKey: ["admin-dropshippers"] });
    },
  });
  const box = "w-[90px] rounded-md border border-border px-2 py-1 text-[12.5px]";
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
      KMO commission
      <input value={rate} onChange={(e) => setRate(e.target.value)} placeholder="default" className={box} />%
      · delivery Rs.
      <input value={fee} onChange={(e) => setFee(e.target.value)} placeholder="default" className={box} />
      <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="font-bold text-accent">
        {saved ? "Saved ✓" : "Save"}
      </button>
      {save.error ? <span className="text-danger">{(save.error as Error).message}</span> : null}
    </div>
  );
}
