-- Dropshipper stores: each approved dropshipper gets a private page
-- (karachimartonline.com/s/<slug>) with their own prices. Only people who get
-- the link see it: it is not listed, linked or indexed anywhere on KMO.
-- Customers order there (cash on delivery) and the order is the dropshipper's.

-- 1. The store on the dropshipper's account ----------------------------------------

alter table public.dropshippers
  add column if not exists store_slug text,
  add column if not exists store_name text,
  add column if not exists store_on boolean not null default false;

alter table public.dropshippers
  drop constraint if exists dropshippers_store_slug_format;
alter table public.dropshippers
  add constraint dropshippers_store_slug_format
  check (store_slug is null or store_slug ~ '^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])$');

create unique index if not exists dropshippers_store_slug_key on public.dropshippers (store_slug);

-- 2. The products in a store, at the dropshipper's price ---------------------------

create table if not exists public.dropship_store_items (
  dropshipper_id uuid not null references public.dropshippers (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  sell_price numeric(12,2) not null check (sell_price > 0),
  created_at timestamptz not null default now(),
  primary key (dropshipper_id, product_id)
);

alter table public.dropship_store_items enable row level security;

drop policy if exists dropship_store_items_own on public.dropship_store_items;
create policy dropship_store_items_own on public.dropship_store_items
  for all using (dropshipper_id = auth.uid())
  with check (dropshipper_id = auth.uid() and public.is_approved_dropshipper());
drop policy if exists dropship_store_items_admin_select on public.dropship_store_items;
create policy dropship_store_items_admin_select on public.dropship_store_items
  for select using (public.is_admin(auth.uid()));

-- 3. Where an order came from --------------------------------------------------------

alter table public.dropship_orders
  add column if not exists source text not null default 'dropshipper';
alter table public.dropship_orders drop constraint if exists dropship_orders_source_check;
alter table public.dropship_orders
  add constraint dropship_orders_source_check check (source in ('dropshipper', 'store'));

-- 4. The public store page -----------------------------------------------------------
-- Never returns the dropshipper's cost, the KMO price or the vendor.

create or replace function public.dropship_store(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ds dropshippers;
begin
  select * into v_ds from dropshippers
  where store_slug = lower(trim(p_slug)) and store_on and status = 'approved';
  if v_ds.id is null then return null; end if;

  return jsonb_build_object(
    'name', coalesce(nullif(trim(v_ds.store_name), ''), v_ds.business_name, v_ds.full_name),
    'slug', v_ds.store_slug,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'description', p.description,
        'description_ur', p.description_ur,
        'price', s.sell_price,
        'stock_quantity', p.stock_quantity,
        'video_url', p.video_url,
        'images', coalesce((select jsonb_agg(i.url order by i.sort_order, i.created_at)
                            from product_images i where i.product_id = p.id), '[]'::jsonb),
        'variants', coalesce((select jsonb_agg(jsonb_build_object(
            'id', pv.id, 'option_name', pv.option_name, 'option_value', pv.option_value,
            'stock_quantity', pv.stock_quantity) order by pv.created_at)
          from product_variants pv where pv.product_id = p.id), '[]'::jsonb)
      ) order by s.created_at desc)
      from dropship_store_items s
      join products p on p.id = s.product_id
      join product_dropship d on d.product_id = p.id
      where s.dropshipper_id = v_ds.id
        and dropship_visible(p.id)
        and s.sell_price >= d.dropship_price
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.dropship_store(text) from public;
grant execute on function public.dropship_store(text) to anon, authenticated;

-- 5. A customer orders from a store (cash on delivery) --------------------------------
-- p_order: { customer_name, customer_phone, address_line, area, city, notes,
--            items: [{ product_id, variant_id, quantity }] }
-- Prices come from the store, never from the customer's browser.

create or replace function public.place_store_order(p_slug text, p_order jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
  v_fee := coalesce(v_ds.delivery_fee, v_settings.dropship_delivery_fee, 0);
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
$$;

revoke all on function public.place_store_order(text, jsonb) from public;
grant execute on function public.place_store_order(text, jsonb) to anon, authenticated;
