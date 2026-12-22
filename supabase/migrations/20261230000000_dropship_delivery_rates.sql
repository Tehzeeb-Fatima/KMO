-- Dropship delivery by city and weight, like vendors' courier slabs.
-- KMO's delivery charge to a dropshipper = the city's fee for the first
-- base_kg, plus per_kg for every started kg above that. per_kg 0 = a fixed fee.
-- A city without its own row uses the "Other" row. Order of use: the
-- dropshipper's own fixed fee (admin-set), then these rates, then the old flat
-- platform setting. A better level can still make delivery free.

create table if not exists public.dropship_delivery_rates (
  id uuid primary key default gen_random_uuid(),
  city text not null check (length(trim(city)) between 1 and 60),
  base_kg numeric(6,2) not null default 1 check (base_kg >= 0),
  fee numeric(10,2) not null check (fee >= 0),
  per_kg numeric(10,2) not null default 0 check (per_kg >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists dropship_delivery_rates_city_key on public.dropship_delivery_rates (lower(trim(city)));

alter table public.dropship_delivery_rates enable row level security;
drop policy if exists dropship_delivery_rates_read on public.dropship_delivery_rates;
create policy dropship_delivery_rates_read on public.dropship_delivery_rates for select to authenticated using (true);
drop policy if exists dropship_delivery_rates_admin_write on public.dropship_delivery_rates;
create policy dropship_delivery_rates_admin_write on public.dropship_delivery_rates for all to authenticated
  using (is_admin(auth.uid()) or staff_can('dropshippers')) with check (is_admin(auth.uid()) or staff_can('dropshippers'));
revoke all on public.dropship_delivery_rates from anon;
grant select, insert, update, delete on public.dropship_delivery_rates to authenticated;

-- null = no rate set for this city (nor "Other").
create or replace function public.dropship_delivery_fee_for(p_city text, p_weight_grams numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select r.fee + ceil(greatest(0, coalesce(p_weight_grams, 0) / 1000.0 - r.base_kg)) * r.per_kg
  from dropship_delivery_rates r
  where lower(trim(r.city)) in (lower(trim(coalesce(p_city, ''))), 'other')
  order by (lower(trim(r.city)) = 'other')
  limit 1
$$;
revoke all on function public.dropship_delivery_fee_for(text, numeric) from public, anon;

-- What the signed-in dropshipper will be charged for delivery of these items
-- to this city (the same rules the order uses). p_items: [{product_id, quantity}].
create or replace function public.my_dropship_delivery_quote(p_city text, p_items jsonb)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  v_ds dropshippers;
  v_weight numeric;
  v_level jsonb;
begin
  select * into v_ds from dropshippers where id = auth.uid();
  if v_ds.id is null then raise exception 'Not a dropshipper.'; end if;
  v_level := dropship_level(v_ds.id) -> 'level';
  if v_level is not null and coalesce((v_level ->> 'free_delivery')::boolean, false) then return 0; end if;
  select coalesce(sum(coalesce(p.weight_grams, 0) * greatest(coalesce((i ->> 'quantity')::int, 1), 0)), 0) into v_weight
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
  join products p on p.id = (i ->> 'product_id')::uuid;
  return coalesce(v_ds.delivery_fee, dropship_delivery_fee_for(p_city, v_weight),
    (select dropship_delivery_fee from platform_settings where id = true), 0);
end;
$$;
revoke all on function public.my_dropship_delivery_quote(text, jsonb) from public, anon;
grant execute on function public.my_dropship_delivery_quote(text, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.place_dropship_order(p_order jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ds dropshippers;
  v_settings platform_settings;
  v_item jsonb;
  v_product products;
  v_variant product_variants;
  v_dprice numeric;
  v_qty integer;
  v_sell numeric;
  v_stock integer;
  v_sale numeric := 0;
  v_cost numeric := 0;
  v_cust_delivery numeric;
  v_rate numeric;
  v_fee numeric;
  v_weight numeric := 0;
  v_commission numeric;
  v_method text;
  v_order_id uuid;
  v_number text;
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
begin
  select * into v_ds from dropshippers where id = auth.uid();
  if v_ds.id is null or v_ds.status <> 'approved' then raise exception 'Your dropship account is not active.'; end if;
  select * into v_settings from platform_settings where id = true;

  v_method := p_order ->> 'payment_method';
  if v_method not in ('cod', 'advance') then raise exception 'Choose COD or advance payment.'; end if;
  if coalesce(trim(p_order ->> 'customer_name'), '') = '' or coalesce(trim(p_order ->> 'customer_phone'), '') = ''
     or coalesce(trim(p_order ->> 'address_line'), '') = '' or coalesce(trim(p_order ->> 'city'), '') = '' then
    raise exception 'Enter the customer''s name, phone, address and city.';
  end if;
  if jsonb_typeof(p_order -> 'items') <> 'array' or jsonb_array_length(p_order -> 'items') = 0 then
    raise exception 'Add at least one product.';
  end if;
  if jsonb_array_length(p_order -> 'items') > 30 then raise exception 'Too many products in one order.'; end if;
  v_cust_delivery := greatest(coalesce((p_order ->> 'customer_delivery')::numeric, 0), 0);

  for v_item in select * from jsonb_array_elements(p_order -> 'items') loop
    v_qty := (v_item ->> 'quantity')::integer;
    v_sell := (v_item ->> 'sell_price')::numeric;
    if v_qty is null or v_qty < 1 or v_qty > 100 then raise exception 'Invalid quantity.'; end if;

    select * into v_product from products where id = (v_item ->> 'product_id')::uuid;
    if v_product.id is null or not dropship_visible(v_product.id) then
      raise exception 'A product in your order is no longer available for dropshipping.';
    end if;
    select dropship_price into v_dprice from product_dropship where product_id = v_product.id;

    v_variant := null;
    if nullif(v_item ->> 'variant_id', '') is not null then
      select * into v_variant from product_variants
      where id = (v_item ->> 'variant_id')::uuid and product_id = v_product.id;
      if v_variant.id is null then raise exception 'Pick a valid option for "%".', v_product.name; end if;
    elsif exists (select 1 from product_variants where product_id = v_product.id) then
      raise exception 'Pick an option (size/colour) for "%".', v_product.name;
    end if;

    v_stock := case when v_variant.id is not null then v_variant.stock_quantity else v_product.stock_quantity end;
    if v_stock is not null and v_stock < v_qty then
      raise exception 'Not enough stock for "%" (only % left).', v_product.name, greatest(v_stock, 0);
    end if;
    if v_sell is null or v_sell < v_dprice then
      raise exception 'Your price for "%" can''t be below your cost (Rs. %).', v_product.name, v_dprice;
    end if;

    v_sale := v_sale + v_sell * v_qty;
    v_weight := v_weight + coalesce(v_product.weight_grams, 0) * v_qty;
    v_cost := v_cost + v_dprice * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'product_name', v_product.name,
      'variant_label', case when v_variant.id is null then null else
        (select string_agg(trim(n) || ': ' || trim(coalesce((string_to_array(v_variant.option_value, ' / '))[i], '')), ', ')
         from unnest(string_to_array(v_variant.option_name, ' / ')) with ordinality as t(n, i)) end,
      'quantity', v_qty,
      'dropship_price', v_dprice,
      'sell_price', v_sell
    );
  end loop;

  v_rate := coalesce(v_ds.commission_rate, v_settings.dropship_commission_rate, 0);
  v_fee := coalesce(v_ds.delivery_fee, dropship_delivery_fee_for(p_order ->> 'city', v_weight), v_settings.dropship_delivery_fee, 0);
  v_commission := round(v_sale * v_rate / 100, 2);

  for attempt in 1..5 loop
    v_number := 'DS-' || (10000 + floor(random() * 90000))::int;
    exit when not exists (select 1 from dropship_orders where order_number = v_number);
  end loop;

  insert into dropship_orders (
    order_number, dropshipper_id, customer_name, customer_phone, address_line, area, city, notes,
    payment_method, status, sale_amount, customer_delivery, cod_amount, cost_amount, delivery_fee,
    commission_rate, commission_amount, profit
  ) values (
    v_number, v_ds.id, trim(p_order ->> 'customer_name'), trim(p_order ->> 'customer_phone'),
    trim(p_order ->> 'address_line'), nullif(trim(p_order ->> 'area'), ''), trim(p_order ->> 'city'),
    nullif(trim(p_order ->> 'notes'), ''),
    v_method, case when v_method = 'advance' then 'awaiting_payment' else 'pending' end,
    v_sale, v_cust_delivery, case when v_method = 'cod' then v_sale + v_cust_delivery else 0 end,
    v_cost, v_fee, v_rate, v_commission, v_sale + v_cust_delivery - v_cost - v_fee - v_commission
  ) returning id into v_order_id;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into dropship_order_items (dropship_order_id, product_id, variant_id, product_name, variant_label, quantity, dropship_price, sell_price)
    values (v_order_id, (v_line ->> 'product_id')::uuid, nullif(v_line ->> 'variant_id', '')::uuid, v_line ->> 'product_name',
      v_line ->> 'variant_label', (v_line ->> 'quantity')::int, (v_line ->> 'dropship_price')::numeric, (v_line ->> 'sell_price')::numeric);
  end loop;

  insert into notifications (recipient_role, type, title, body, link)
  values ('admin', 'new_order', 'New dropship order ' || v_number,
    case when v_method = 'advance' then 'Advance payment: waiting for the dropshipper''s payment.' else 'COD: waiting for your approval.' end,
    '/dropship-orders');

  return jsonb_build_object('id', v_order_id, 'order_number', v_number);
end;
$function$;

CREATE OR REPLACE FUNCTION public.place_store_order(p_slug text, p_order jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_ds dropshippers;
  v_settings platform_settings;
  v_item jsonb;
  v_product products;
  v_variant product_variants;
  v_dprice numeric;
  v_sell numeric;
  v_qty integer;
  v_stock integer;
  v_sale numeric := 0;
  v_cost numeric := 0;
  v_rate numeric;
  v_fee numeric;
  v_weight numeric := 0;
  v_commission numeric;
  v_phone text;
  v_order_id uuid;
  v_number text;
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
begin
  select * into v_ds from dropshippers
  where store_slug = lower(trim(p_slug)) and store_on and status = 'approved';
  if v_ds.id is null then raise exception 'This store is closed.'; end if;
  select * into v_settings from platform_settings where id = true;

  if coalesce(trim(p_order ->> 'customer_name'), '') = '' or coalesce(trim(p_order ->> 'address_line'), '') = ''
     or coalesce(trim(p_order ->> 'city'), '') = '' then
    raise exception 'Enter your name, phone, address and city.';
  end if;
  if length(p_order ->> 'customer_name') > 80 or length(p_order ->> 'address_line') > 300
     or length(coalesce(p_order ->> 'notes', '')) > 500 then
    raise exception 'Some details are too long.';
  end if;
  v_phone := regexp_replace(coalesce(p_order ->> 'customer_phone', ''), '[^0-9]', '', 'g');
  if v_phone like '92%' then v_phone := '0' || substr(v_phone, 3); end if;
  if v_phone !~ '^03[0-9]{9}$' then raise exception 'Enter a mobile number like 03001234567.'; end if;

  -- no flooding: a few orders per phone, and a daily cap per store
  if (select count(*) from dropship_orders where dropshipper_id = v_ds.id and source = 'store'
        and customer_phone = v_phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'You have placed several orders already. Please wait a little.';
  end if;
  if (select count(*) from dropship_orders where dropshipper_id = v_ds.id and source = 'store'
        and created_at > now() - interval '1 day') >= 100 then
    raise exception 'This store cannot take more orders today.';
  end if;

  if jsonb_typeof(p_order -> 'items') <> 'array' or jsonb_array_length(p_order -> 'items') = 0 then
    raise exception 'Choose a product.';
  end if;
  if jsonb_array_length(p_order -> 'items') > 20 then raise exception 'Too many products in one order.'; end if;

  for v_item in select * from jsonb_array_elements(p_order -> 'items') loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 20 then raise exception 'Invalid quantity.'; end if;

    select * into v_product from products where id = (v_item ->> 'product_id')::uuid;
    select sell_price into v_sell from dropship_store_items
    where dropshipper_id = v_ds.id and product_id = v_product.id;
    if v_product.id is null or v_sell is null or not dropship_visible(v_product.id) then
      raise exception 'A product is no longer available.';
    end if;
    select dropship_price into v_dprice from product_dropship where product_id = v_product.id;
    if v_sell < v_dprice then raise exception 'A product is no longer available.'; end if;

    v_variant := null;
    if nullif(v_item ->> 'variant_id', '') is not null then
      select * into v_variant from product_variants
      where id = (v_item ->> 'variant_id')::uuid and product_id = v_product.id;
      if v_variant.id is null then raise exception 'Pick a valid option for "%".', v_product.name; end if;
    elsif exists (select 1 from product_variants where product_id = v_product.id) then
      raise exception 'Pick an option (size/colour) for "%".', v_product.name;
    end if;

    v_stock := case when v_variant.id is not null then v_variant.stock_quantity else v_product.stock_quantity end;
    if v_stock is not null and v_stock < v_qty then
      raise exception 'Not enough stock for "%" (only % left).', v_product.name, greatest(v_stock, 0);
    end if;

    v_sale := v_sale + v_sell * v_qty;
    v_weight := v_weight + coalesce(v_product.weight_grams, 0) * v_qty;
    v_cost := v_cost + v_dprice * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'product_name', v_product.name,
      'variant_label', case when v_variant.id is null then null else
        (select string_agg(trim(n) || ': ' || trim(coalesce((string_to_array(v_variant.option_value, ' / '))[i], '')), ', ')
         from unnest(string_to_array(v_variant.option_name, ' / ')) with ordinality as t(n, i)) end,
      'quantity', v_qty,
      'dropship_price', v_dprice,
      'sell_price', v_sell
    );
  end loop;

  v_rate := coalesce(v_ds.commission_rate, v_settings.dropship_commission_rate, 0);
  v_fee := coalesce(v_ds.delivery_fee, dropship_delivery_fee_for(p_order ->> 'city', v_weight), v_settings.dropship_delivery_fee, 0);
  v_commission := round(v_sale * v_rate / 100, 2);

  for attempt in 1..5 loop
    v_number := 'DS-' || (10000 + floor(random() * 90000))::int;
    exit when not exists (select 1 from dropship_orders where order_number = v_number);
  end loop;

  insert into dropship_orders (
    order_number, dropshipper_id, customer_name, customer_phone, address_line, area, city, notes,
    payment_method, status, sale_amount, customer_delivery, cod_amount, cost_amount, delivery_fee,
    commission_rate, commission_amount, profit, source
  ) values (
    v_number, v_ds.id, trim(p_order ->> 'customer_name'), v_phone,
    trim(p_order ->> 'address_line'), nullif(trim(p_order ->> 'area'), ''), trim(p_order ->> 'city'),
    nullif(trim(p_order ->> 'notes'), ''),
    'cod', 'pending', v_sale, 0, v_sale,
    v_cost, v_fee, v_rate, v_commission, v_sale - v_cost - v_fee - v_commission, 'store'
  ) returning id into v_order_id;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into dropship_order_items (dropship_order_id, product_id, variant_id, product_name, variant_label, quantity, dropship_price, sell_price)
    values (v_order_id, (v_line ->> 'product_id')::uuid, nullif(v_line ->> 'variant_id', '')::uuid, v_line ->> 'product_name',
      v_line ->> 'variant_label', (v_line ->> 'quantity')::int, (v_line ->> 'dropship_price')::numeric, (v_line ->> 'sell_price')::numeric);
  end loop;

  insert into notifications (recipient_role, type, title, body, link)
  values ('admin', 'new_order', 'New dropship store order ' || v_number,
    'COD from ' || coalesce(nullif(trim(v_ds.store_name), ''), v_ds.full_name) || '''s store: waiting for your approval.',
    '/dropship-orders');

  return jsonb_build_object('order_number', v_number, 'total', v_sale);
end;
$function$;
