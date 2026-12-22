-- Price updates: admin or staff (module "prices") note new prices in the shops,
-- even offline, and submit them; only an admin approves, which applies them.

create table if not exists public.price_change_requests (
  id uuid primary key default gen_random_uuid(),
  -- set by the phone when the price is written down, so a resend after a bad
  -- connection never creates a second request
  client_ref uuid not null unique,
  product_id uuid not null references public.products(id) on delete cascade,
  old_price numeric(12,2) not null,
  old_compare_at_price numeric(12,2),
  new_price numeric(12,2) not null check (new_price > 0),
  new_compare_at_price numeric(12,2) check (new_compare_at_price is null or new_compare_at_price > 0),
  note text check (note is null or char_length(note) <= 300),
  noted_at timestamptz not null default now(),
  submitted_by uuid not null references public.profiles(id),
  submitted_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz
);
create index if not exists price_change_requests_pending on public.price_change_requests (status, submitted_at desc);

alter table public.price_change_requests enable row level security;
-- reads only: every write goes through the functions below
drop policy if exists price_change_requests_admin_read on public.price_change_requests;
create policy price_change_requests_admin_read on public.price_change_requests for select
  using (public.is_admin(auth.uid()));
drop policy if exists price_change_requests_own_read on public.price_change_requests;
create policy price_change_requests_own_read on public.price_change_requests for select
  using (submitted_by = auth.uid() and public.staff_can('prices'));

-- Stores with products, for the picker (drafts included: e.g. grocery before it goes live).
create or replace function public.price_update_vendors()
returns table (id uuid, store_name text, products bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.id, v.store_name, count(p.id)
  from public.vendors v join public.products p on p.vendor_id = v.id and p.status <> 'archived'
  where public.staff_can('prices')
  group by v.id, v.store_name
  order by v.store_name
$$;

-- One store's products with what the price screen shows.
create or replace function public.price_update_products(p_vendor_id uuid)
returns table (id uuid, name text, sku text, price numeric, compare_at_price numeric, status text,
               category text, image_url text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, p.sku, p.price, p.compare_at_price, p.status::text, c.name,
         (select i.url from public.product_images i where i.product_id = p.id order by i.sort_order limit 1)
  from public.products p left join public.categories c on c.id = p.category_id
  where public.staff_can('prices') and p.vendor_id = p_vendor_id and p.status <> 'archived'
  order by c.name nulls last, p.name
$$;

-- Submit noted prices: [{client_ref, product_id, new_price, new_compare_at_price, note, noted_at}].
-- Records the price at the time of submitting, so the approver sees old -> new.
create or replace function public.submit_price_changes(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_count integer := 0;
begin
  if not public.staff_can('prices') then
    raise exception 'You do not have access to price updates.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'Send between 1 and 500 prices at a time.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.price_change_requests
      (client_ref, product_id, old_price, old_compare_at_price, new_price, new_compare_at_price, note, noted_at, submitted_by)
    select (v_item->>'client_ref')::uuid, p.id, p.price, p.compare_at_price,
           (v_item->>'new_price')::numeric, nullif(v_item->>'new_compare_at_price', '')::numeric,
           nullif(left(trim(v_item->>'note'), 300), ''),
           coalesce(nullif(v_item->>'noted_at', '')::timestamptz, now()), auth.uid()
    from public.products p
    where p.id = (v_item->>'product_id')::uuid
    on conflict (client_ref) do nothing;
    if found then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end;
$$;

-- Admin approves (applies) or rejects requests.
create or replace function public.review_price_changes(p_ids uuid[], p_approve boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_count integer := 0;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Only an admin can approve prices.';
  end if;

  for r in
    select * from public.price_change_requests
    where id = any (p_ids) and status = 'pending'
    order by submitted_at
    for update
  loop
    if p_approve then
      update public.products
         set price = r.new_price,
             compare_at_price = case when r.new_compare_at_price > r.new_price then r.new_compare_at_price else null end
       where id = r.product_id;
    end if;
    update public.price_change_requests
       set status = case when p_approve then 'approved' else 'rejected' end,
           reviewed_by = auth.uid(), reviewed_at = now()
     where id = r.id;
    if p_approve then
      -- older prices still waiting for this product are now out of date
      update public.price_change_requests
         set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
       where product_id = r.product_id and status = 'pending' and submitted_at <= r.submitted_at and id <> r.id;
    end if;
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (actor_id, action, target_type, metadata)
  values (auth.uid(), case when p_approve then 'prices.approved' else 'prices.rejected' end,
          'price_change_requests', jsonb_build_object('count', v_count));
  return v_count;
end;
$$;

revoke all on function public.price_update_vendors() from public, anon;
revoke all on function public.price_update_products(uuid) from public, anon;
revoke all on function public.submit_price_changes(jsonb) from public, anon;
revoke all on function public.review_price_changes(uuid[], boolean) from public, anon;
grant execute on function public.price_update_vendors() to authenticated;
grant execute on function public.price_update_products(uuid) to authenticated;
grant execute on function public.submit_price_changes(jsonb) to authenticated;
grant execute on function public.review_price_changes(uuid[], boolean) to authenticated;

-- Staff can be given the "prices" module.
CREATE OR REPLACE FUNCTION public.admin_set_user_role(target_id uuid, new_role user_role, modules text[] DEFAULT NULL::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  old_role public.user_role;
  admin_count integer;
  clean_modules text[] := '{}';
  allowed_modules text[] := array[
    'vendors', 'orders', 'products', 'customers', 'payouts', 'categories',
    'couriers', 'delivery-caps', 'promotions', 'banners', 'returns', 'reviews',
    'contact', 'audit-log', 'settings', 'loyalty', 'courier', 'messages', 'prices'
  ];
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    raise exception 'Only admins can change roles.' using errcode = '42501';
  end if;

  if target_id = auth.uid() and new_role <> 'admin' then
    raise exception 'You cannot remove your own admin access.';
  end if;

  select p.role into old_role from public.profiles p where p.id = target_id for update;
  if not found then
    raise exception 'User not found.';
  end if;

  if old_role = 'admin' and new_role <> 'admin' then
    select count(*) into admin_count from public.profiles p where p.role = 'admin';
    if admin_count <= 1 then
      raise exception 'At least one admin must remain.';
    end if;
  end if;

  if new_role = 'staff' then
    clean_modules := coalesce(modules, '{}');
    if exists (select 1 from unnest(clean_modules) m where m <> all (allowed_modules)) then
      raise exception 'Unknown dashboard module.';
    end if;
  end if;

  update public.profiles
  set role = new_role, admin_modules = clean_modules
  where id = target_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    auth.uid(),
    'user.role_changed',
    'profile',
    target_id::text,
    jsonb_build_object('from', old_role, 'to', new_role, 'modules', clean_modules)
  );
end;
$function$;
