-- Private wholesaler/purchase price per product. Kept in its own table (not a
-- column on products) so it can never leak through the public product API.
create table if not exists public.product_purchase_prices (
  product_id uuid primary key references public.products (id) on delete cascade,
  purchase_price numeric not null check (purchase_price >= 0),
  updated_at timestamptz not null default now()
);

alter table public.product_purchase_prices enable row level security;

drop policy if exists "product_purchase_prices_all" on public.product_purchase_prices;
create policy "product_purchase_prices_all"
  on public.product_purchase_prices for all
  using (
    exists (
      select 1 from public.products p
      join public.vendors v on v.id = p.vendor_id
      where p.id = product_purchase_prices.product_id and v.owner_id = auth.uid()
    )
    or exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'admin')
  )
  with check (
    exists (
      select 1 from public.products p
      join public.vendors v on v.id = p.vendor_id
      where p.id = product_purchase_prices.product_id and v.owner_id = auth.uid()
    )
    or exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'admin')
  );

revoke all on public.product_purchase_prices from anon;
grant select, insert, update, delete on public.product_purchase_prices to authenticated;
