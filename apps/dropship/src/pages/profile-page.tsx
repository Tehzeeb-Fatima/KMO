import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { getMyDropshipper, updateMyDropshipper, type PayoutMethod } from "@kmo/shared/api";
import { Button, Input } from "@kmo/shared/ui";
import { supabase } from "../lib/supabase";

export function ProfilePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: me } = useQuery({
    queryKey: ["my-dropshipper", user?.id],
    queryFn: () => getMyDropshipper(supabase, user!.id),
    enabled: !!user,
  });

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [cnic, setCnic] = useState("");
  const [method, setMethod] = useState<PayoutMethod | "">("");
  const [accountTitle, setAccountTitle] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bankName, setBankName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!me) return;
    setFullName(me.full_name);
    setPhone(me.phone);
    setCity(me.city ?? "");
    setBusinessName(me.business_name ?? "");
    setCnic(me.cnic ?? "");
    setMethod(me.payout_method ?? "");
    setAccountTitle(me.payout_account_title ?? "");
    setAccountNumber(me.payout_account_number ?? "");
    setBankName(me.bank_name ?? "");
  }, [me]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateMyDropshipper(supabase, user.id, {
        full_name: fullName.trim(),
        phone: phone.trim(),
        city: city.trim() || null,
        business_name: businessName.trim() || null,
        cnic: cnic.trim() || null,
        payout_method: method || null,
        payout_account_title: accountTitle.trim() || null,
        payout_account_number: accountNumber.trim() || null,
        bank_name: method === "bank" ? bankName.trim() || null : null,
      });
      await queryClient.invalidateQueries({ queryKey: ["my-dropshipper"] });
      setMsg({ ok: true, text: "Saved." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex max-w-[620px] flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <p className="text-[15px] font-bold text-ink">Your details</p>
        <p className="text-xs text-muted">Signed in as {user?.email}</p>
        <Input label="Full name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input label="Phone (WhatsApp)" required value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
        <Input label="Page / shop name" value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
        <Input label="CNIC (optional)" placeholder="xxxxx-xxxxxxx-x" value={cnic} onChange={(e) => setCnic(e.target.value)} />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5">
        <p className="text-[15px] font-bold text-ink">Where we send your profit</p>
        <p className="text-xs text-muted">Profit is added after delivery and paid once a week.</p>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-dark">
          Payout method
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as PayoutMethod | "")}
            className="rounded-lg border border-border bg-surface px-3 py-2.5 text-[14px] font-normal outline-none focus:border-primary-light"
          >
            <option value="">Choose…</option>
            <option value="jazzcash">JazzCash</option>
            <option value="easypaisa">Easypaisa</option>
            <option value="bank">Bank account</option>
          </select>
        </label>
        {method === "bank" ? <Input label="Bank name" value={bankName} onChange={(e) => setBankName(e.target.value)} /> : null}
        {method ? (
          <>
            <Input label="Account title" value={accountTitle} onChange={(e) => setAccountTitle(e.target.value)} />
            <Input
              label={method === "bank" ? "Account number / IBAN" : "Mobile account number"}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
            />
          </>
        ) : null}
      </div>

      {msg ? <p className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p> : null}
      <Button type="submit" disabled={busy} className="self-start">
        {busy ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
