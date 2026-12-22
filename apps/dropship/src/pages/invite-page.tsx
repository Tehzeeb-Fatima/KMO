import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyReferral } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";

const card = "flex flex-col gap-3 rounded-xl border border-border bg-surface p-5";

/** Refer and earn: the invite code and the people this dropshipper brought. */
export function InvitePage() {
  const q = useQuery({ queryKey: ["dropship-referral"], queryFn: () => getMyReferral(supabase) });
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const r = q.data;
  if (q.isLoading) return <p className="text-sm text-muted">Loading…</p>;
  if (!r) return <p className="text-sm text-muted">Not available.</p>;
  const signup = `${window.location.origin}/signup?ref=${r.code}`;
  const msg = `Earn with me on KMO: sell products on WhatsApp at your own price, no stock needed. Join here with my invite code ${r.code}: ${signup}`;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card}>
        {r.on ? (
          <p className="text-[14px] text-ink">
            For every order your friend delivers in their first <b>{r.days} days</b>, you get <b>{rs(r.bonus)}</b> in your wallet.
          </p>
        ) : (
          <p className="rounded-lg bg-surface-alt px-3 py-2 text-[13px] text-muted">Invite bonus will start soon. You can already share your code.</p>
        )}
        <p className="text-[12px] text-muted">Your invite code</p>
        <p className="text-[30px] font-extrabold tracking-[0.25em] text-primary">{r.code}</p>
        <p className="text-[12px] text-muted">Your invite link</p>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-alt p-1.5 pl-3">
          <input
            readOnly
            value={signup}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Your invite link"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none"
          />
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(signup).then(() => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000); })}
            className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-[12.5px] font-bold text-white"
          >
            {linkCopied ? "Copied ✓" : "Copy link"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(msg).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
            className="rounded-lg border border-border px-3.5 py-2 text-[13px] font-semibold text-ink"
          >
            {copied ? "Copied ✓" : "Copy invite"}
          </button>
          <a href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="rounded-lg bg-[#25D366] px-3.5 py-2 text-[13px] font-bold text-white">
            Send on WhatsApp
          </a>
        </div>
        <p className="text-[12px] text-muted">Bonus comes after delivery. Returned orders give no bonus.</p>
      </div>

      <div className="flex flex-col gap-4">
        <div className={card}>
          <p className="text-[12px] text-muted">Earned from invites</p>
          <p className="text-[24px] font-extrabold text-success">{rs(Number(r.earned))}</p>
        </div>
        <div className={card}>
          <p className="text-[15px] font-bold text-ink-dark">People you invited</p>
          {r.people.length === 0 ? (
            <p className="text-[13px] text-muted">No one yet. Share your code.</p>
          ) : (
            r.people.map((p, i) => (
              <div key={i} className="flex justify-between border-t border-border pt-2 text-[13px]">
                <span>{p.name}</span>
                <span className="text-muted">{p.approved ? `Bonus until ${new Date(p.until).toLocaleDateString()}` : "Waiting for KMO approval"}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
