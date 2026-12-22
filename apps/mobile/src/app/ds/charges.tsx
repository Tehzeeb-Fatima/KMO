import { useQuery } from "@tanstack/react-query";
import { describeDeliveryRate, listDropshipDeliveryRates } from "@kmo/shared/api";
import { useMe, useRates } from "@/lib/dropship";
import { useLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { C, rs } from "@/lib/theme";
import { Box, Line, Loading, Page, T } from "@/ui/kit";

/** KMO's charges to this dropshipper: commission and delivery by city and weight. */
export default function DsCharges() {
  const { t } = useLang();
  const me = useMe().data;
  const rates = useRates();
  const delivery = useQuery({ queryKey: ["dropship-delivery-rates"], queryFn: () => listDropshipDeliveryRates(supabase) });
  const rate = rates.data?.commissionRate ?? 0;
  const rows = delivery.data ?? [];

  return (
    <Page title={t("KMO charges")} onRefresh={() => Promise.all([rates.refetch(), delivery.refetch()])}>
      {rates.isLoading ? <Loading /> : (
        <>
          <Box title={t("KMO commission")}>
            <T w="x" z={30} c={C.pri}>{rate}%</T>
            <T z={13} c={C.mut}>{t("Of your selling price on every order. Example: you sell for {a}, KMO keeps {b}.", { a: rs(1000), b: rs(rate * 10) })}</T>
          </Box>
          <Box title={t("Delivery charge (you pay KMO)")}>
            {me?.delivery_fee != null ? (
              <T>{t("Your fixed delivery charge: {n} per order, any city, any weight.", { n: rs(Number(me.delivery_fee)) })}</T>
            ) : delivery.isLoading ? <Loading /> : rows.length === 0 ? (
              <T>{rates.data?.deliveryFee ? t("{n} per order, any city.", { n: rs(rates.data.deliveryFee) }) : t("Free for now.")}</T>
            ) : (
              <>
                {rows.map((r) => (
                  <Line key={r.id} k={r.city.trim().toLowerCase() === "other" ? t("Other cities") : r.city} v={describeDeliveryRate(r)} />
                ))}
                <T z={13} c={C.mut}>{t("Weight is the products' weight times quantity. New order shows the exact charge before you send it.")}</T>
              </>
            )}
          </Box>
        </>
      )}
    </Page>
  );
}
