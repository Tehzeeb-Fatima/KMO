-- Dropshipping, phase 3: dropship orders.
--
-- A dropshipper places an order for their own customer at their own price.
-- COD orders wait for an admin's OK; advance orders first wait for the admin
-- to mark the payment received. On approval KMO creates normal vendor orders
-- (one per vendor) at the dropship price, so the vendor packs and ships them
-- like any KMO order and never learns who the dropshipper is.
--
-- Money on a dropship order:
--   sale_amount       = dropshipper's selling price x qty (what their customer pays for the goods)
--   customer_delivery = delivery the dropshipper charges their customer (optional)
--   cod_amount        = what the courier collects: sale + customer delivery (0 for advance)
--   cost_amount       = dropship price x qty (goes to the vendor's order)
--   delivery_fee      = KMO's delivery charge for this dropshipper (admin sets)
--   commission_amount = KMO's % of sale_amount for this dropshipper (admin sets)
--   profit            = sale + customer delivery - cost - delivery fee - commission

-- 1. Admin-set rates -------------------------------------------------------------

alter table public.platform_settings
  add column if not exists dropship_commission_rate numeric(5,2) not null default 0
    check (dropship_commission_rate >= 0 and dropship_commission_rate <= 100),
  add column if not exists dropship_delivery_fee numeric(12,2) not null default 0
    check (dropship_delivery_fee >= 0);

-- Per dropshipper; null = use the platform default above.
alter table public.dropshippers
  add column if not exists commission_rate numeric(5,2)
    check (commission_rate is null or (commission_rate >= 0 and commission_rate <= 100)),
  add column if not exists delivery_fee numeric(12,2)
    check (delivery_fee is null or delivery_fee >= 0);

-- Only an admin sets a dropshipper's rates (extends the phase 2 guard).
create or replace function public.dropshippers_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if public.is_admin(auth.uid()) then
    if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
      new.approved_at := now();
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.status := old.status;
    new.admin_note := old.admin_note;
    new.approved_at := old.approved_at;
    new.created_at := old.created_at;
    new.commission_rate := old.commission_rate;
    new.delivery_fee := old.delivery_fee;
  else
    new.status := 'pending';
    new.admin_note := null;
    new.approved_at := null;
    new.commission_rate := null;
    new.delivery_fee := null;
  end if;
  return new;
end;
$$;

-- 2. Orders ------------------------------------------------------------------------

create table if not exists public.dropship_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  dropshipper_id uuid not null references public.dropshippers (id) on delete restrict,
  customer_name text not null,
  customer_phone text not null,
  address_line text not null,
  area text,
  city text not null,
  notes text,
  payment_method text not null check (payment_method in ('cod', 'advance')),
  status text not null default 'pending'
    check (status in ('awaiting_payment', 'pending', 'approved', 'rejected', 'cancelled')),
  sale_amount numeric(12,2) not null,
  customer_delivery numeric(12,2) not null default 0,
  cod_amount numeric(12,2) not null,
  cost_amount numeric(12,2) not null,
  delivery_fee numeric(12,2) not null,
  commission_rate numeric(5,2) not null,
  commission_amount numeric(12,2) not null,
  profit numeric(12,2) not null,
  admin_note text,
  payment_received_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists dropship_orders_dropshipper_idx on public.dropship_orders (dropshipper_id, created_at desc);
create index if not exists dropship_orders_status_idx on public.dropship_orders (status, created_at);

create table if not exists public.dropship_order_items (
  id uuid primary key default gen_random_uuid(),
  dropship_order_id uuid not null references public.dropship_orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name text not null,
  variant_label text,
  quantity integer not null check (quantity > 0),
  dropship_price numeric(12,2) not null,
  sell_price numeric(12,2) not null
);

create index if not exists dropship_order_items_order_idx on public.dropship_order_items (dropship_order_id);

-- Vendor orders made from a dropship order point back to it (KMO side only;
-- vendors already read orders, and this id tells them nothing).
alter table public.orders add column if not exists dropship_order_id uuid references public.dropship_orders (id) on delete set null;
create index if not exists orders_dropship_order_idx on public.orders (dropship_order_id) where dropship_order_id is not null;

alter table public.dropship_orders enable row level security;
alter table public.dropship_order_items enable row level security;

-- Dropshippers read their own; all writes go through the functions below.
create policy dropship_orders_own_select on public.dropship_orders
  for select using (dropshipper_id = auth.uid());
create policy dropship_orders_admin_select on public.dropship_orders
  for select using (public.is_admin(auth.uid()));
create policy dropship_order_items_own_select on public.dropship_order_items
  for select using (exists (
    select 1 from public.dropship_orders o where o.id = dropship_order_id and o.dropshipper_id = auth.uid()
  ));
create policy dropship_order_items_admin_select on public.dropship_order_items
  for select using (public.is_admin(auth.uid()));

-- 3. Placing an order (dropshipper) -------------------------------------------------
-- p_order: { customer_name, customer_phone, address_line, area, city, notes,
--            payment_method, customer_delivery,
--            items: [{ product_id, variant_id, quantity, sell_price }] }

create or replace function public.place_dropship_order(p_order jsonb)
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
  v_qty integer;
  v_sell numeric;
  v_stock integer;
  v_sale numeric := 0;
  v_cost numeric := 0;
  v_cust_delivery numeric;
  v_rate numeric;
  v_fee numeric;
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
$$;

-- Dropshipper cancels their own order before it's approved.
create or replace function public.cancel_dropship_order(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update dropship_orders set status = 'cancelled'
  where id = p_id and dropshipper_id = auth.uid() and status in ('awaiting_payment', 'pending');
  if not found then raise exception 'This order can no longer be cancelled.'; end if;
end;
$$;

-- 4. Admin review ---------------------------------------------------------------------

create or replace function public.admin_mark_dropship_paid(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  update dropship_orders set status = 'pending', payment_received_at = now()
  where id = p_id and status = 'awaiting_payment';
  if not found then raise exception 'This order is not waiting for payment.'; end if;
end;
$$;

create or replace function public.admin_reject_dropship_order(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  update dropship_orders set status = 'rejected', admin_note = nullif(trim(p_note), '')
  where id = p_id and status in ('awaiting_payment', 'pending');
  if not found then raise exception 'This order can no longer be rejected.'; end if;
end;
$$;

-- Approve: one normal vendor order per vendor, at the dropship price, with the
-- end customer's delivery details. The KMO order's "customer" is the approving
-- admin (never the dropshipper), so neither side can see the other.
create or replace function public.admin_approve_dropship_order(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o dropship_orders;
  v_settings platform_settings;
  v_vendor record;
  v_rate numeric;
  v_base numeric;
  v_commission numeric;
  v_order_id uuid;
  v_number text;
  v_group uuid := gen_random_uuid();
  v_line record;
  v_stock integer;
  v_created jsonb := '[]'::jsonb;
begin
  if not is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  select * into v_o from dropship_orders where id = p_id for update;
  if v_o.id is null or v_o.status <> 'pending' then raise exception 'Only orders waiting for approval can be approved.'; end if;
  select * into v_settings from platform_settings where id = true;

  -- Stock again: it may have sold on the website meanwhile.
  for v_line in
    select i.*, p.name as pname, p.stock_quantity as pstock, pv.stock_quantity as vstock
    from dropship_order_items i
    join products p on p.id = i.product_id
    left join product_variants pv on pv.id = i.variant_id
    where i.dropship_order_id = p_id
  loop
    v_stock := case when v_line.variant_id is not null then v_line.vstock else v_line.pstock end;
    if v_stock is not null and v_stock < v_line.quantity then
      raise exception 'Not enough stock for "%" (only % left).', v_line.pname, greatest(v_stock, 0);
    end if;
  end loop;

  for v_vendor in
    select p.vendor_id, v.commission_rate, v.membership_started_at, v.owner_id,
      sum(i.dropship_price * i.quantity) as base, count(*) as lines
    from dropship_order_items i
    join products p on p.id = i.product_id
    join vendors v on v.id = p.vendor_id
    where i.dropship_order_id = p_id
    group by p.vendor_id, v.commission_rate, v.membership_started_at, v.owner_id
  loop
    v_rate := case
      when coalesce(v_vendor.membership_started_at, 'epoch'::timestamptz)
           + make_interval(months => coalesce(v_settings.commission_free_months, 0)) > now() then 0
      else coalesce(v_vendor.commission_rate, v_settings.default_commission_rate, 0) end;
    v_base := v_vendor.base;
    v_commission := round(v_base * v_rate / 100, 2);

    for attempt in 1..5 loop
      v_number := 'KMO-' || (10000 + floor(random() * 90000))::int;
      exit when not exists (select 1 from orders where order_number = v_number);
    end loop;

    insert into orders (
      checkout_group, order_number, customer_id, vendor_id,
      ship_name, ship_phone, ship_address_line, ship_area, ship_city,
      payment_method, subtotal, delivery_fee, total,
      commission_rate, commission_amount, net_amount, loyalty_points_to_earn, dropship_order_id
    ) values (
      v_group, v_number, auth.uid(), v_vendor.vendor_id,
      v_o.customer_name, v_o.customer_phone, v_o.address_line, v_o.area, v_o.city,
      'cod', v_base, 0, v_base,
      v_rate, v_commission, v_base - v_commission, 0, v_o.id
    ) returning id into v_order_id;

    insert into order_items (order_id, product_id, variant_id, product_name, variant_label, unit_price, quantity)
    select v_order_id, i.product_id, i.variant_id, i.product_name, i.variant_label, i.dropship_price, i.quantity
    from dropship_order_items i
    join products p on p.id = i.product_id
    where i.dropship_order_id = p_id and p.vendor_id = v_vendor.vendor_id;

    -- Stock out (untracked stock, null, stays null).
    update product_variants pv set stock_quantity = pv.stock_quantity - i.quantity
    from dropship_order_items i join products p on p.id = i.product_id
    where i.dropship_order_id = p_id and p.vendor_id = v_vendor.vendor_id
      and pv.id = i.variant_id and pv.stock_quantity is not null;
    update products p set stock_quantity = p.stock_quantity - i.quantity
    from dropship_order_items i
    where i.dropship_order_id = p_id and i.variant_id is null and p.id = i.product_id
      and p.vendor_id = v_vendor.vendor_id and p.stock_quantity is not null;

    if v_vendor.owner_id is not null then
      insert into notifications (recipient_id, type, title, body, link)
      values (v_vendor.owner_id, 'new_order', 'New order #' || v_number,
        'Rs. ' || to_char(v_base, 'FM999,999,990') || ' · ' || v_vendor.lines || ' item' || case when v_vendor.lines = 1 then '' else 's' end,
        '/orders');
    end if;

    v_created := v_created || jsonb_build_object('id', v_order_id, 'order_number', v_number);
  end loop;

  update dropship_orders set status = 'approved', approved_at = now() where id = p_id;
  return v_created;
end;
$$;

-- Product detail now carries option ids, so a dropshipper can order one.
create or replace function public.dropship_product(p_product uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not is_approved_dropshipper() then raise exception 'not allowed'; end if;
  if not dropship_visible(p_product) then return null; end if;
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'description', p.description,
    'description_ur', p.description_ur,
    'price', p.price,
    'dropship_price', d.dropship_price,
    'stock_quantity', p.stock_quantity,
    'video_url', p.video_url,
    'category_name', c.name,
    'on_website', p.status = 'published',
    'slug', case when p.status = 'published' then p.slug end,
    'images', coalesce((select jsonb_agg(i.url order by i.sort_order, i.created_at) from product_images i where i.product_id = p.id), '[]'::jsonb),
    'variants', coalesce((select jsonb_agg(jsonb_build_object(
        'id', pv.id, 'option_name', pv.option_name, 'option_value', pv.option_value,
        'stock_quantity', pv.stock_quantity, 'price_override', pv.price_override) order by pv.created_at)
      from product_variants pv where pv.product_id = p.id), '[]'::jsonb)
  ) into v
  from products p
  join product_dropship d on d.product_id = p.id
  left join categories c on c.id = p.category_id
  where p.id = p_product;
  return v;
end;
$$;

-- Dropshipper view of how their approved orders are moving (status only;
-- no vendor details).
create or replace function public.my_dropship_order_progress(p_id uuid)
returns table (status text, courier_tracking_id text, courier_live_status text)
language sql
stable
security definer
set search_path = public
as $$
  select o.status::text, o.courier_tracking_id, o.courier_live_status
  from orders o
  join dropship_orders d on d.id = o.dropship_order_id
  where d.id = p_id and d.dropshipper_id = auth.uid();
$$;

revoke all on function public.place_dropship_order(jsonb) from public, anon;
revoke all on function public.cancel_dropship_order(uuid) from public, anon;
revoke all on function public.admin_mark_dropship_paid(uuid) from public, anon;
revoke all on function public.admin_reject_dropship_order(uuid, text) from public, anon;
revoke all on function public.admin_approve_dropship_order(uuid) from public, anon;
revoke all on function public.my_dropship_order_progress(uuid) from public, anon;
grant execute on function public.place_dropship_order(jsonb) to authenticated;
grant execute on function public.cancel_dropship_order(uuid) to authenticated;
grant execute on function public.admin_mark_dropship_paid(uuid) to authenticated;
grant execute on function public.admin_reject_dropship_order(uuid, text) to authenticated;
grant execute on function public.admin_approve_dropship_order(uuid) to authenticated;
grant execute on function public.my_dropship_order_progress(uuid) to authenticated;
