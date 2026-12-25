-- Admin: raise (or lower) the price of EVERY product by a fixed amount, e.g.
-- +100 turns 1100 into 1200. The extra is KMO's: before the first change a
-- product's current price is saved as its vendor price (product_costs), and
-- the vendor keeps being paid on that. The difference shows as KMO margin in
-- Bookkeeping. A negative amount takes a markup back off.
--
-- Super admin only (product_costs is super-admin data).

create table if not exists public.price_markup_log (
  id uuid primary key default gen_random_uuid(),
  amount numeric(12, 2) not null,
  products_changed int not null,
  done_by uuid,
  created_at timestamptz not null default now()
);
alter table public.price_markup_log enable row level security;
create policy "price_markup_log_super_admin_select" on public.price_markup_log
  for select to authenticated using (public.is_super_admin());

create or replace function public.admin_bulk_price_markup(p_amount numeric)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if not public.is_super_admin() then
    raise exception 'Only the super admin can change all prices.';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 then
    raise exception 'Enter an amount, e.g. 100 (or -100 to take it back).';
  end if;
  -- A price may not drop below Rs.1 or below what the vendor is paid.
  if p_amount < 0 and exists (
    select 1 from public.products p
    left join public.product_costs c on c.product_id = p.id
    where p.price + p_amount < greatest(1, coalesce(c.vendor_price, 0))
  ) then
    raise exception 'Some products would go below their vendor price. Use a smaller amount.';
  end if;

  -- Vendor keeps being paid the price before KMO's markup.
  insert into public.product_costs (product_id, vendor_price)
  select p.id, p.price from public.products p
  where not exists (select 1 from public.product_costs c where c.product_id = p.id);

  update public.products
  set price = price + p_amount,
      compare_at_price = case when compare_at_price is null then null else compare_at_price + p_amount end,
      paused_sale_price = case when paused_sale_price is null then null else paused_sale_price + p_amount end;
  get diagnostics n = row_count;

  update public.product_variants
  set price_override = price_override + p_amount
  where price_override is not null;

  insert into public.price_markup_log (amount, products_changed, done_by)
  values (p_amount, n, auth.uid());
  return n;
end;
$$;
revoke all on function public.admin_bulk_price_markup(numeric) from public;
grant execute on function public.admin_bulk_price_markup(numeric) to authenticated;

-- What the vendor gets per unit on each order line (their price before KMO's
-- markup). Vendors and admins can read it with the order line; the vendor
-- panel shows this instead of the customer price. Written by place_order.
alter table public.order_items add column if not exists vendor_unit_price numeric(12, 2);
update public.order_items oi set vendor_unit_price = c.vendor_unit_price
  from public.order_item_costs c
  where c.order_item_id = oi.id and oi.vendor_unit_price is null;
update public.order_items set vendor_unit_price = unit_price where vendor_unit_price is null;
