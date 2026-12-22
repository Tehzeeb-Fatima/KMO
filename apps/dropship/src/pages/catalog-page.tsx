import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { listDropshipCatalog, listDropshipCollections, listDropshipList, type DropshipListMode } from "@kmo/shared/api";
import { supabase } from "../lib/supabase";
import { rs } from "../lib/format";

const PAGE = 40;

export function CatalogPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  // "" = all; otherwise a list: trending, profit, new, or c:<collection id>
  const [list, setList] = useState("");
  const { data: cols } = useQuery({ queryKey: ["ds-collections"], staleTime: 10 * 60_000, queryFn: () => listDropshipCollections(supabase) });
  const listQuery = useQuery({
    queryKey: ["dropship-list", list],
    enabled: !!list,
    queryFn: () =>
      list.startsWith("c:")
        ? listDropshipList(supabase, "collection", { collection: list.slice(2), limit: 200 })
        : listDropshipList(supabase, list as DropshipListMode, { limit: 60 }),
  });
  const [cat, setCat] = useState("");
  const { data: cats } = useQuery({
    queryKey: ["categories"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("id, name, parent_id");
      if (error) throw error;
      return data ?? [];
    },
  });
  const mains = (cats ?? []).filter((c) => !c.parent_id).sort((a, b) => a.name.localeCompare(b.name));
  // a main category holds its sub-categories' products too
  const catQuery = useQuery({
    queryKey: ["dropship-catalog-cat", cat, query],
    enabled: !!cat,
    queryFn: async () => {
      const ids = [cat, ...(cats ?? []).filter((c) => c.parent_id === cat).map((c) => c.id)];
      const lists = await Promise.all(ids.map((id) => listDropshipCatalog(supabase, { search: query, category: id, limit: 500 })));
      const seen = new Set<string>();
      return lists.flat().filter((p) => (seen.has(p.product_id) ? false : (seen.add(p.product_id), true)));
    },
  });
  const all = useInfiniteQuery({
    enabled: !cat,
    queryKey: ["dropship-catalog", query],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => listDropshipCatalog(supabase, { search: query, limit: PAGE, offset: pageParam }),
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
  });
  const { fetchNextPage, isFetchingNextPage } = all;
  const q2 = query.toLowerCase();
  const listItems = (listQuery.data ?? []).filter((p) => !q2 || p.name.toLowerCase().includes(q2));
  const hasNextPage = !list && !cat && all.hasNextPage;
  const items = list ? listItems : cat ? catQuery.data ?? [] : all.data?.pages.flat() ?? [];
  const total = list || cat ? items.length : Number(all.data?.pages[0]?.[0]?.total ?? 0);
  const isLoading = list ? listQuery.isLoading : cat ? catQuery.isLoading : all.isLoading;
  const error = list ? listQuery.error : cat ? catQuery.error : all.error;
  const pills: [string, string][] = [
    ["", "All"],
    ["trending", "🔥 Selling most"],
    ["profit", "💰 Best profit"],
    ["new", "🆕 New"],
    ...(cols ?? []).filter((c) => c.active).map((c): [string, string] => [`c:${c.id}`, `${c.emoji ?? ""} ${c.name}`.trim()]),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {pills.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setList(k)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${list === k ? "bg-primary text-white" : "border border-border bg-surface text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          placeholder="Search products…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-[360px] rounded-lg border border-border bg-surface px-3.5 py-2.5 text-[14px] outline-none focus:border-primary-light"
        />
        {list ? null : <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          aria-label="Category"
          className="rounded-lg border border-border bg-surface px-3 py-2.5 text-[14px]"
        >
          <option value="">All categories</option>
          {mains.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>}
        <span className="text-xs text-muted">{total ? `${total.toLocaleString()} product${total === 1 ? "" : "s"}` : null}</span>
      </div>

      {error ? (
        <p className="text-sm text-danger">{(error as Error).message}</p>
      ) : isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-6 text-sm text-muted">
          {query ? "No products match your search." : list === "new" ? "No new products in the last 2 weeks." : list ? "Nothing here yet." : cat ? "Nothing to sell in this category yet." : "No products available for dropshipping yet. Check back soon."}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((p) => {
            const profit = Number(p.price) - Number(p.dropship_price);
            const outOfStock = p.stock_quantity !== null && p.stock_quantity <= 0;
            return (
              <Link
                key={p.product_id}
                to={`/product/${p.product_id}`}
                className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface transition-shadow hover:shadow-md"
              >
                <span className="relative block aspect-square bg-surface-alt">
                  {p.image_url ? (
                    <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : null}
                  {outOfStock ? (
                    <span className="absolute left-2 top-2 rounded-full bg-danger px-2 py-0.5 text-[11px] font-bold text-white">
                      Out of stock
                    </span>
                  ) : null}
                </span>
                <span className="flex flex-col gap-1 p-3">
                  <span className="line-clamp-2 text-[13px] font-semibold text-ink-dark">{p.name}</span>
                  <span className="text-[12px] text-muted">Your cost</span>
                  <span className="text-[16px] font-extrabold text-primary">{rs(p.dropship_price)}</span>
                  <span className="text-[11.5px] text-muted">
                    Suggested price {rs(p.price)}
                    {profit > 0 ? <span className="font-bold text-success"> · profit {rs(profit)}</span> : null}
                  </span>
                  {"sold" in p && Number(p.sold) > 0 ? <span className="text-[11.5px] font-semibold text-accent">{Number(p.sold)} sold in 30 days</span> : null}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {hasNextPage ? (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="self-center rounded-full border border-border bg-surface px-5 py-2 text-sm font-semibold text-ink"
        >
          {isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}
