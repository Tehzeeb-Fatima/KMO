-- Dropshipping, phase 1: which products dropshippers may sell, and at what rate.
--
-- Kept in its own table, not on products: products is readable by every
-- visitor, and the dropship (wholesale) rate must never reach customers.
-- Only the product's vendor and admin/staff can see or change a row here;
-- approved dropshippers get read access in a later phase.

create table if not exists public.product_dropship (
  product_id uuid primary key references public.products (id) on delete cascade,
  enabled boolean not null default false,
  dropship_price numeric(12,2) check (dropship_price is null or dropship_price > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  -- switched on only with a rate
  constraint product_dropship_price_when_enabled check (not enabled or dropship_price is not null)
);

comment on table public.product_dropship is
  'Dropship availability and rate per product. Private: vendor of the product, admin/staff (and later approved dropshippers).';

create index if not exists product_dropship_enabled_idx on public.product_dropship (product_id) where enabled;

alter table public.product_dropship enable row level security;

-- the product's own vendor
create policy "product_dropship_vendor_all" on public.product_dropship for all
  using (exists (
    select 1 from public.products p join public.vendors v on v.id = p.vendor_id
    where p.id = product_dropship.product_id and v.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.products p join public.vendors v on v.id = p.vendor_id
    where p.id = product_dropship.product_id and v.owner_id = auth.uid()
  ));

create policy "product_dropship_admin_all" on public.product_dropship for all
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "product_dropship_staff_all" on public.product_dropship for all
  using (public.staff_can('products')) with check (public.staff_can('products'));

-- Who changed it last, set by the database (not trusted from the browser).
create or replace function public.product_dropship_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists product_dropship_touch on public.product_dropship;
create trigger product_dropship_touch before insert or update on public.product_dropship
  for each row execute function public.product_dropship_touch();

-- Module settings (used from phase 2 on).
alter table public.platform_settings
  add column if not exists dropship_enabled boolean not null default false,
  add column if not exists dropship_free_months integer not null default 2
    check (dropship_free_months >= 0),
  add column if not exists dropship_monthly_fee numeric(12,2) not null default 0
    check (dropship_monthly_fee >= 0),
  -- 0 = Sunday … 6 = Saturday
  add column if not exists dropship_payout_weekday smallint not null default 1
    check (dropship_payout_weekday between 0 and 6);
