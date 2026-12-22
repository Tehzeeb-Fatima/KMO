import { useLang } from "@/lib/i18n";
import { rs } from "@/lib/theme";
import { Note } from "@/ui/kit";

/** Tells a dropshipper what their customer pays for delivery: nothing, unless
 *  the dropshipper adds a charge in the order. `free`: KMO charges them nothing too. */
export function FreeDelivery({ free, charge = 0 }: { free: boolean; charge?: number }) {
  const { t } = useLang();
  if (charge > 0) return <Note kind="soft">{t("Your customer pays {n} for delivery.", { n: rs(charge) })}</Note>;
  return (
    <Note kind="soft">
      {free
        ? t("Delivery is free for your customer. Your customer pays only your price.")
        : t("Delivery is free for your customer, because you pay it. You can charge your customer for it in the order.")}
    </Note>
  );
}
