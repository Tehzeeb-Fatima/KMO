-- Supabase's API refuses an UPDATE without a WHERE clause (safeupdate), so
-- "Change all prices" failed with "UPDATE requires a WHERE clause". Same
-- function as before, with a WHERE that matches every product.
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
      paused_sale_price = case when paused_sale_price is null then null else paused_sale_price + p_amount end
  where id is not null;
  get diagnostics n = row_count;

  update public.product_variants
  set price_override = price_override + p_amount
  where price_override is not null;

  insert into public.price_markup_log (amount, products_changed, done_by)
  values (p_amount, n, auth.uid());
  return n;
end;
$$;
