import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listCategories, updateCategoryHomepage } from "@kmo/shared/api";
import { HOME_SLOTS } from "@kmo/shared/lib";
import { supabase } from "../lib/supabase";

/** Which category shows in each of the home page's three places, on the website and in the app. */
export function HomeSlots() {
  const queryClient = useQueryClient();
  const { data: categories = [] } = useQuery({ queryKey: ["categories"], queryFn: () => listCategories(supabase) });
  // each main category, followed by its subcategories
  const choices = categories
    .filter((c) => !c.parent_id)
    .flatMap((m) => [m, ...categories.filter((c) => c.parent_id === m.id)]);
  const save = useMutation({
    mutationFn: async (p: { order: number; categoryId: string; on: boolean }) => {
      // the place is emptied first, so it never holds two categories
      for (const c of categories) {
        if (c.homepage_order === p.order && c.id !== p.categoryId) {
          await updateCategoryHomepage(supabase, c.id, { show_on_homepage: false, homepage_order: 0 });
        }
      }
      if (p.categoryId) {
        await updateCategoryHomepage(supabase, p.categoryId, { show_on_homepage: p.on, homepage_order: p.order });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["categories"] }),
  });

  return (
    <section className="max-w-[640px] rounded-xl border border-border bg-surface p-4 sm:p-5">
      <p className="mb-3 text-[12.5px] text-muted">
        Choose a category for a place and tick it on. Its products then show there, on the website and in the app,
        within a minute or two. A place that is off shows nothing.
      </p>
      <div className="flex flex-col">
        {HOME_SLOTS.map((slot) => {
          const current = categories.find((c) => c.homepage_order === slot.order);
          return (
            <div key={slot.order} className="flex flex-wrap items-center gap-3 border-t border-[#F5F0EE] py-3 text-[13px]">
              <span className="min-w-[190px] flex-1 font-semibold text-ink-dark">{slot.label}</span>
              <select
                aria-label={`Category: ${slot.label}`}
                value={current?.id ?? ""}
                disabled={save.isPending || !categories.length}
                onChange={(e) => save.mutate({ order: slot.order, categoryId: e.target.value, on: true })}
                className="rounded-md border border-border px-2.5 py-2 text-[13px] text-ink-dark disabled:opacity-60"
              >
                <option value="">No category</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parent_id ? "\u00a0\u00a0\u21b3 " : ""}
                    {c.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 font-semibold text-ink-dark">
                <input
                  type="checkbox"
                  aria-label={`Show: ${slot.label}`}
                  checked={!!current?.show_on_homepage}
                  disabled={!current || save.isPending}
                  onChange={(e) => current && save.mutate({ order: slot.order, categoryId: current.id, on: e.target.checked })}
                />
                On
              </label>
            </div>
          );
        })}
      </div>
      {save.error ? <p className="mt-1 text-[12.5px] font-semibold text-danger">{(save.error as Error).message}</p> : null}
    </section>
  );
}
