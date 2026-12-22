import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@kmo/shared/auth";
import { describeDeliveryRate, getMyDropshipper, getMyDropshipRates, listDropshipDeliveryRates } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";

const card = "flex flex-col gap-3 rounded-xl border border-border bg-surface p-5";

/** KMO's charges to this dropshipper: commission and delivery by city and weight. */
export function RatesPage() {
  const { user } = useAuth();
  const me = useQuery({ queryKey: ["my-dropshipper", user?.id], queryFn: () => getMyDropshipper(supabase, user!.id), enabled: !!user });
  const rates = useQuery({
    queryKey: ["my-dropship-rates", me.data?.commission_rate, me.data?.delivery_fee],
    queryFn: () => getMyDropshipRates(supabase, me.data!),
    enabled: !!me.data,
  });
  const delivery = useQuery({ queryKey: ["dropship-delivery-rates"], queryFn: () => listDropshipDeliveryRates(supabase) });

  if (me.isLoading || rates.isLoading) return <p className="text-sm text-muted">Loading…</p>;
  const ownFee = me.data?.delivery_fee;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={card}>
        <p className="font-bold text-ink-dark">KMO commission</p>
        <p className="text-[30px] font-extrabold text-primary">{rates.data?.commissionRate ?? 0}%</p>
        <p className="text-[13px] text-muted">
          Of your selling price on every order. Example: you sell for {rs(1000)}, KMO keeps {rs((rates.data?.commissionRate ?? 0) * 10)}.
        </p>
      </div>

      <div className={card}>
        <p className="font-bold text-ink-dark">Delivery charge (you pay KMO)</p>
        {ownFee != null ? (
          <p className="text-[14px] text-ink">
            Your fixed delivery charge: <b>{rs(ownFee)}</b> per order, any city, any weight.
          </p>
        ) : delivery.isLoading ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : (delivery.data ?? []).length === 0 ? (
          <p className="text-[14px] text-ink">
            {rates.data?.deliveryFee ? <>{rs(rates.data.deliveryFee)} per order, any city.</> : "Free for now."}
          </p>
        ) : (
          <>
            {(delivery.data ?? []).map((r) => (
              <div key={r.id} className="flex justify-between gap-3 border-t border-[#F5F0EE] pt-2 text-[13px] first:border-t-0 first:pt-0">
                <span className="font-semibold text-ink-dark">{r.city.trim().toLowerCase() === "other" ? "Other cities" : r.city}</span>
                <span className="text-right text-muted">{describeDeliveryRate(r)}</span>
              </div>
            ))}
            <p className="text-[12px] text-muted">Weight is the products' weight times quantity. New order shows the exact charge before you send it.</p>
          </>
        )}
      </div>
    </div>
  );
}
