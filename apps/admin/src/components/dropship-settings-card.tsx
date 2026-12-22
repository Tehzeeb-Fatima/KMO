import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type DropshipSettings = {
  dropship_enabled: boolean;
  dropship_free_months: number;
  dropship_monthly_fee: number;
  dropship_payout_weekday: number;
  dropship_commission_rate: number;
  dropship_delivery_fee: number;
  dropship_return_fee: number;
};

// The dropship columns aren't in the generated types yet, hence the casts.
const COLUMNS =
  "dropship_enabled, dropship_free_months, dropship_monthly_fee, dropship_payout_weekday, dropship_commission_rate, dropship_delivery_fee, dropship_return_fee";

/** Admin Settings: the dropshipping programme's on/off, signup fee and payout day. */
export function DropshipSettingsCard() {
  const { data, refetch } = useQuery({
    queryKey: ["dropship-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("platform_settings").select(COLUMNS as "*").eq("id", true).single();
      if (error) throw error;
      return data as unknown as DropshipSettings;
    },
  });

  const [enabled, setEnabled] = useState(false);
  const [freeMonths, setFreeMonths] = useState("2");
  const [fee, setFee] = useState("0");
  const [weekday, setWeekday] = useState(1);
  const [commission, setCommission] = useState("0");
  const [deliveryFee, setDeliveryFee] = useState("0");
  const [returnFee, setReturnFee] = useState("0");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.dropship_enabled);
    setFreeMonths(String(data.dropship_free_months));
    setFee(String(data.dropship_monthly_fee));
    setWeekday(data.dropship_payout_weekday);
    setCommission(String(data.dropship_commission_rate ?? 0));
    setDeliveryFee(String(data.dropship_delivery_fee ?? 0));
    setReturnFee(String(data.dropship_return_fee ?? 0));
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      const months = Number(freeMonths);
      const monthly = Number(fee);
      if (!Number.isInteger(months) || months < 0) throw new Error("Free months must be 0 or more.");
      if (!(monthly >= 0)) throw new Error("Monthly fee must be 0 or more.");
      const rate = Number(commission);
      const delivery = Number(deliveryFee);
      if (!(rate >= 0 && rate <= 100)) throw new Error("Commission must be 0–100%.");
      if (!(delivery >= 0)) throw new Error("Delivery charge must be 0 or more.");
      const returnCharge = Number(returnFee);
      if (!(returnCharge >= 0)) throw new Error("Return charge must be 0 or more.");
      const { error } = await supabase
        .from("platform_settings")
        .update({
          dropship_enabled: enabled,
          dropship_free_months: months,
          dropship_monthly_fee: monthly,
          dropship_payout_weekday: weekday,
          dropship_commission_rate: rate,
          dropship_delivery_fee: delivery,
          dropship_return_fee: returnCharge,
        } as never)
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      void refetch();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
  });

  const input =
    "w-[160px] rounded-lg border border-border px-[13px] py-[9px] text-[13.5px] outline-none focus:border-primary-light";

  return (
    <div className="flex flex-col gap-3.5 rounded-xl border border-border bg-surface p-[22px_24px]">
      <p className="text-[15px] font-bold text-ink">Dropshipping</p>
      <p className="text-xs text-muted">
        Dropshippers sell products that vendors or you switched on for dropshipping. Vendors and dropshippers never
        see each other: both deal only with KMO. Commission and delivery here are the defaults; you can set
        different ones per dropshipper on the Dropshippers page.
      </p>
      <label className="flex items-center gap-2 text-[13.5px] text-ink">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Dropshipping programme is open
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink">
          Free months after signup
          <input inputMode="numeric" value={freeMonths} onChange={(e) => setFreeMonths(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink">
          Monthly fee after that (Rs.)
          <input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink">
          KMO commission on sales (%)
          <input inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink">
          Delivery charge if no city rate (Rs.)
          <input inputMode="numeric" value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink">
          Extra charge per returned parcel (Rs.)
          <input inputMode="numeric" value={returnFee} onChange={(e) => setReturnFee(e.target.value)} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-ink">
          Weekly payout day
          <select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))} className={input}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={save.isPending || !data}
          onClick={() => save.mutate()}
          className="rounded-lg bg-primary px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60"
        >
          {save.isPending ? "Saving…" : "Save dropshipping settings"}
        </button>
        {saved ? <span className="text-xs font-semibold text-success">Saved</span> : null}
        {save.error ? <span className="text-xs font-semibold text-danger">{(save.error as Error).message}</span> : null}
      </div>
    </div>
  );
}
