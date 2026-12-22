import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@kmo/shared/auth";
import { canAccessModule } from "../dashboard-nav";
import { AppSlider, BannersPage, DealProducts } from "../pages/banners-page";
import { PromotionsPage } from "../pages/promotions-page";
import { TestimonialsPage } from "../pages/testimonials-page";
import { HomeSlots } from "./home-slots";

/** Everything the admin can change on the home page, in one place. One section
 *  is open at a time and is kept in the address, so it can be linked to. */
export function HomeSettings({ unused }: { unused: ReactNode }) {
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const open = params.get("open");

  // module: staff see a section only if they were given that module
  const sections = [
    { key: "banners", module: "banners", title: "Top banners", note: "The slider at the top, and the Don't Miss This banner", body: <BannersPage bannersOnly /> },
    { key: "categories", module: "categories", title: "Categories", note: "Which category shows in which of the three places", body: <HomeSlots /> },
    { key: "promotion", module: "promotions", title: "Promotion", note: "The offer shown above Don't Miss This", body: <PromotionsPage /> },
    { key: "deal", module: "banners", title: "Don't Miss This products", note: "Up to 6 products you pick", body: <DealProducts /> },
    { key: "slider", module: "banners", title: "Mobile app slider", note: "Products shoppers swipe through, only in the app", body: <AppSlider /> },
    { key: "testimonials", module: "testimonials", title: "Testimonials", note: "Customer comments, and whether they show", body: <TestimonialsPage /> },
    { key: "unused", module: "settings", title: "Older settings", note: "Not used by the home page now, so changing them has no effect", body: unused },
  ].filter((s) => canAccessModule(profile, s.module));

  return (
    <div className="flex flex-col gap-3">
      {sections.map((s) => {
        const isOpen = open === s.key;
        return (
          <section key={s.key} className="rounded-xl border border-border bg-surface">
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setParams(isOpen ? { tab: "home" } : { tab: "home", open: s.key }, { replace: true })}
                className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left sm:px-5"
              >
                <span>
                  <span className="block text-[15px] font-bold text-ink">{s.title}</span>
                  <span className="block text-[12.5px] font-normal text-muted">{s.note}</span>
                </span>
                <span aria-hidden className="text-[13px] text-muted">{isOpen ? "▴" : "▾"}</span>
              </button>
            </h2>
            {isOpen ? <div className="border-t border-border p-4 sm:p-5">{s.body}</div> : null}
          </section>
        );
      })}
    </div>
  );
}
