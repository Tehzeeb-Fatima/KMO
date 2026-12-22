-- Dropship growth: what sells, new-product news, seasonal collections, the
-- sender name on the parcel, a tracking link for the customer, levels
-- (Bronze/Silver/Gold) and a weekly leaderboard.

-- 1. Settings (admin) ---------------------------------------------------------------

alter table public.platform_settings
  add column if not exists dropship_tiers_enabled boolean not null default false,
  add column if not exists dropship_tiers jsonb not null default '[
    {"name": "Bronze", "min_sales": 0, "commission_rate": null, "free_delivery": false},
    {"name": "Silver", "min_sales": 50000, "commission_rate": null, "free_delivery": false},
    {"name": "Gold", "min_sales": 150000, "commission_rate": null, "free_delivery": false}
  ]'::jsonb,
  add column if not exists dropship_weekly_prize text;

-- 2. Sender name on the parcel ("blind shipping") -------------------------------------
-- 'kmo': sent as Karachi Mart Online. 'store': sent in the dropshipper's store name.
-- Only the name changes: the phone on the parcel stays KMO's, so the vendor
-- packing it never gets the dropshipper's contact.

alter table public.dropshippers
  add column if not exists ship_as_default text not null default 'kmo';
alter table public.dropshippers drop constraint if exists dropshippers_ship_as_default_check;
alter table public.dropshippers
  add constraint dropshippers_ship_as_default_check check (ship_as_default in ('kmo', 'store'));

alter table public.dropship_orders
  add column if not exists ship_as text not null default 'kmo',
  add column if not exists sender_name text,
  add column if not exists track_code text;
alter table public.dropship_orders drop constraint if exists dropship_orders_ship_as_check;
alter table public.dropship_orders
  add constraint dropship_orders_ship_as_check check (ship_as in ('kmo', 'store'));
create unique index if not exists dropship_orders_track_code_key on public.dropship_orders (track_code);

update public.dropship_orders
set track_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
where track_code is null;

-- The vendor's parcel carries the name too (null = Karachi Mart Online).
alter table public.orders add column if not exists ship_from_name text;

-- 3. Delivered sales and levels ---------------------------------------------------------

/** Sale value of a dropshipper's parcels that reached the customer, for orders since p_since. */
create or replace function public.dropship_delivered_sales(p_ds uuid, p_since timestamptz)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(d.sale_amount * least(1,
    coalesce((select sum(o.subtotal) from orders o where o.dropship_order_id = d.id and o.status = 'delivered'), 0)
    / nullif(d.cost_amount, 0))), 0)
  from dropship_orders d
  where d.dropshipper_id = p_ds and d.status = 'approved' and d.created_at >= p_since;
$$;

revoke all on function public.dropship_delivered_sales(uuid, timestamptz) from public, anon, authenticated;

/** A dropshipper's level from their delivered sales in the last 30 days. */
create or replace function public.dropship_level(p_ds uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_on boolean;
  v_tiers jsonb;
  v_sales numeric;
  v_level jsonb;
  v_next jsonb;
begin
  select dropship_tiers_enabled, dropship_tiers into v_on, v_tiers from platform_settings where id = true;
  if not coalesce(v_on, false) or jsonb_typeof(v_tiers) <> 'array' or jsonb_array_length(v_tiers) = 0 then
    return jsonb_build_object('enabled', false);
  end if;
  v_sales := dropship_delivered_sales(p_ds, now() - interval '30 days');
  select t into v_level from jsonb_array_elements(v_tiers) t
  where coalesce((t ->> 'min_sales')::numeric, 0) <= v_sales
  order by coalesce((t ->> 'min_sales')::numeric, 0) desc limit 1;
  select t into v_next from jsonb_array_elements(v_tiers) t
  where coalesce((t ->> 'min_sales')::numeric, 0) > v_sales
  order by coalesce((t ->> 'min_sales')::numeric, 0) limit 1;
  return jsonb_build_object('enabled', true, 'sales', round(v_sales), 'level', v_level, 'next', v_next, 'tiers', v_tiers);
end;
$$;

revoke all on function public.dropship_level(uuid) from public, anon, authenticated;

create or replace function public.my_dropship_level()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when is_approved_dropshipper() then dropship_level(auth.uid()) end;
$$;

revoke all on function public.my_dropship_level() from public, anon;
grant execute on function public.my_dropship_level() to authenticated;

-- 4. Every new dropship order: tracking code, sender name, level discount ----------------

create or replace function public.dropship_orders_prepare()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ds dropshippers;
  v_level jsonb;
  v_rate numeric;
begin
  select * into v_ds from dropshippers where id = new.dropshipper_id;

  new.track_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  new.ship_as := case when new.source = 'store' then 'store' else coalesce(v_ds.ship_as_default, 'kmo') end;
  new.sender_name := case when new.ship_as = 'store'
    then coalesce(nullif(trim(v_ds.store_name), ''), nullif(trim(v_ds.business_name), ''), v_ds.full_name) end;

  -- A better level lowers the commission and can make KMO's delivery free.
  v_level := dropship_level(new.dropshipper_id) -> 'level';
  if v_level is not null then
    v_rate := nullif(v_level ->> 'commission_rate', '')::numeric;
    if v_rate is not null and v_rate < new.commission_rate then
      new.commission_rate := v_rate;
      new.commission_amount := round(new.sale_amount * v_rate / 100, 2);
    end if;
    if coalesce((v_level ->> 'free_delivery')::boolean, false) then
      new.delivery_fee := 0;
    end if;
    new.profit := new.sale_amount + new.customer_delivery - new.cost_amount - new.delivery_fee - new.commission_amount;
  end if;
  return new;
end;
$$;

drop trigger if exists dropship_orders_prepare on public.dropship_orders;
create trigger dropship_orders_prepare before insert on public.dropship_orders
  for each row execute function public.dropship_orders_prepare();

-- The dropshipper changes the sender name before KMO accepts the order.
create or replace function public.set_dropship_ship_as(p_id uuid, p_ship_as text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ds dropshippers;
begin
  if p_ship_as not in ('kmo', 'store') then raise exception 'Choose KMO or your store name.'; end if;
  select * into v_ds from dropshippers where id = auth.uid();
  update dropship_orders
  set ship_as = p_ship_as,
      sender_name = case when p_ship_as = 'store'
        then coalesce(nullif(trim(v_ds.store_name), ''), nullif(trim(v_ds.business_name), ''), v_ds.full_name) end
  where id = p_id and dropshipper_id = auth.uid() and status in ('awaiting_payment', 'pending');
  if not found then raise exception 'This order can no longer be changed.'; end if;
end;
$$;

revoke all on function public.set_dropship_ship_as(uuid, text) from public, anon;
grant execute on function public.set_dropship_ship_as(uuid, text) to authenticated;

-- The vendor's parcels made from it carry the same name.
create or replace function public.orders_dropship_sender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.dropship_order_id is not null then
    select case when ship_as = 'store' then sender_name end into new.ship_from_name
    from dropship_orders where id = new.dropship_order_id;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_dropship_sender on public.orders;
create trigger orders_dropship_sender before insert on public.orders
  for each row when (new.dropship_order_id is not null)
  execute function public.orders_dropship_sender();

-- 5. Tracking page for the customer (karachimartonline.com/t/<code>) ------------------------
-- No prices except what the customer pays, no cost, no vendor.

create or replace function public.dropship_track(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order_number', d.order_number,
    'from', case when d.ship_as = 'store' then d.sender_name end,
    'status', d.status,
    'created_at', d.created_at,
    'cod_amount', d.cod_amount,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.product_name, 'option', i.variant_label, 'quantity', i.quantity))
                       from dropship_order_items i where i.dropship_order_id = d.id), '[]'::jsonb),
    'parcels', coalesce((select jsonb_agg(jsonb_build_object(
                  'status', o.status, 'tracking_id', o.courier_tracking_id,
                  'live_status', o.courier_live_status, 'expected', o.courier_expected_delivery) order by o.created_at)
                from orders o where o.dropship_order_id = d.id), '[]'::jsonb)
  )
  from dropship_orders d
  where d.track_code = p_code and length(p_code) = 12;
$$;

revoke all on function public.dropship_track(text) from public;
grant execute on function public.dropship_track(text) to anon, authenticated;

-- 6. Seasonal collections (admin makes them; dropshippers browse) ---------------------------

create table if not exists public.dropship_collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  emoji text,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.dropship_collection_items (
  collection_id uuid not null references public.dropship_collections (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_id, product_id)
);

alter table public.dropship_collections enable row level security;
alter table public.dropship_collection_items enable row level security;

drop policy if exists dropship_collections_read on public.dropship_collections;
create policy dropship_collections_read on public.dropship_collections
  for select using (active and public.is_approved_dropshipper());
drop policy if exists dropship_collections_admin on public.dropship_collections;
create policy dropship_collections_admin on public.dropship_collections
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
drop policy if exists dropship_collection_items_admin on public.dropship_collection_items;
create policy dropship_collection_items_admin on public.dropship_collection_items
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- 7. Lists for dropshippers: best selling, best profit, new, a collection -------------------

create or replace function public.dropship_list(p_mode text, p_collection uuid default null, p_limit integer default 40)
returns table (
  product_id uuid,
  name text,
  price numeric,
  dropship_price numeric,
  stock_quantity integer,
  image_url text,
  category_name text,
  on_website boolean,
  total bigint,
  sold bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_approved_dropshipper() then raise exception 'not allowed'; end if;
  if p_mode not in ('trending', 'profit', 'new', 'collection') then raise exception 'unknown list'; end if;
  return query
  with sales as (
    select oi.product_id, sum(oi.quantity)::bigint as qty
    from order_items oi
    join orders o on o.id = oi.order_id
    where o.created_at >= now() - interval '30 days'
      and o.status not in ('cancelled', 'returned')
      and o.deleted_at is null
    group by oi.product_id
  )
  select p.id, p.name, p.price, d.dropship_price, p.stock_quantity,
    (select i.url from product_images i where i.product_id = p.id order by i.sort_order, i.created_at limit 1),
    c.name, p.status = 'published' and not p.website_hidden,
    count(*) over (),
    coalesce(s.qty, 0)
  from product_dropship d
  join products p on p.id = d.product_id
  join vendors v on v.id = p.vendor_id
  left join categories c on c.id = p.category_id
  left join sales s on s.product_id = p.id
  where d.enabled
    and v.verification_status = 'approved'
    and p.status <> 'archived'
    and (p.status = 'published' or d.approved)
    and (p_mode <> 'trending' or coalesce(s.qty, 0) > 0)
    and (p_mode <> 'new' or d.updated_at >= now() - interval '14 days')
    and (p_mode <> 'collection' or exists (
      select 1 from dropship_collection_items ci
      join dropship_collections dc on dc.id = ci.collection_id and dc.active
      where ci.collection_id = p_collection and ci.product_id = p.id))
  order by
    case when p_mode = 'trending' then coalesce(s.qty, 0) end desc nulls last,
    case when p_mode = 'profit' then p.price - d.dropship_price end desc nulls last,
    d.updated_at desc
  limit least(greatest(p_limit, 1), 100);
end;
$$;

revoke all on function public.dropship_list(text, uuid, integer) from public, anon;
grant execute on function public.dropship_list(text, uuid, integer) to authenticated;

-- 8. News: a new product to sell ------------------------------------------------------------
-- One notification per dropshipper at a time: while it's unread and under a
-- day old, later products are added to it instead of sending another.

alter table public.product_dropship add column if not exists announced_at timestamptz;
update public.product_dropship set announced_at = now()
where announced_at is null and public.dropship_visible(product_id);

create or replace function public.product_dropship_announce()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_ds record;
  v_note notifications;
begin
  if new.announced_at is not null or not dropship_visible(new.product_id) then return null; end if;
  update product_dropship set announced_at = now() where product_id = new.product_id;
  select name into v_name from products where id = new.product_id;

  for v_ds in select id from dropshippers where status = 'approved' loop
    select * into v_note from notifications
    where recipient_id = v_ds.id and type = 'new_product' and read_at is null
      and created_at > now() - interval '1 day'
    order by created_at desc limit 1;
    if v_note.id is null then
      insert into notifications (recipient_id, type, title, body, link)
      values (v_ds.id, 'new_product', 'New product to sell', v_name, '/products/' || new.product_id);
    else
      update notifications
      set title = 'New products to sell',
          body = case when body like '% and more' then body else body || ' and more' end,
          link = '/products'
      where id = v_note.id;
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists product_dropship_announce on public.product_dropship;
create trigger product_dropship_announce after insert or update of enabled, approved on public.product_dropship
  for each row when (new.enabled and new.announced_at is null)
  execute function public.product_dropship_announce();

-- A product approved for the website later (published) is announced then.
create or replace function public.products_dropship_announce()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update product_dropship set enabled = enabled where product_id = new.id and enabled and announced_at is null;
  return null;
end;
$$;

drop trigger if exists products_dropship_announce on public.products;
create trigger products_dropship_announce after update of status on public.products
  for each row when (new.status = 'published' and old.status is distinct from 'published')
  execute function public.products_dropship_announce();

-- 9. Weekly leaderboard -----------------------------------------------------------------------
-- Sales KMO accepted this week (Monday to Sunday, Karachi time). Names are
-- shortened for other dropshippers: store name, or first name and initial.

create or replace function public.dropship_leaderboard(p_week_offset integer default 0)
returns table (rank bigint, name text, sales numeric, order_count bigint, is_me boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start timestamptz := (date_trunc('week', now() at time zone 'Asia/Karachi') - make_interval(weeks => greatest(p_week_offset, 0))) at time zone 'Asia/Karachi';
  v_admin boolean := is_admin(auth.uid());
begin
  if not v_admin and not is_approved_dropshipper() then raise exception 'not allowed'; end if;
  return query
  with totals as (
    select d.dropshipper_id, sum(d.sale_amount) as sales, count(*) as n
    from dropship_orders d
    where d.status = 'approved'
      and d.created_at >= v_start and d.created_at < v_start + interval '7 days'
    group by d.dropshipper_id
  ), ranked as (
    select t.*, row_number() over (order by t.sales desc, t.n desc) as r from totals t
  )
  select r.r,
    case when v_admin then coalesce(nullif(trim(ds.business_name), ''), ds.full_name)
      else coalesce(nullif(trim(ds.store_name), ''),
        split_part(trim(ds.full_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(trim(ds.full_name), ' ', 2), 1), '') || '.', ''))
    end,
    r.sales, r.n, r.dropshipper_id = auth.uid()
  from ranked r
  join dropshippers ds on ds.id = r.dropshipper_id
  where r.r <= 10 or r.dropshipper_id = auth.uid() or v_admin
  order by r.r;
end;
$$;

revoke all on function public.dropship_leaderboard(integer) from public, anon;
grant execute on function public.dropship_leaderboard(integer) to authenticated;
