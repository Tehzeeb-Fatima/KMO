-- Dropshipping, phase 2: dropshipper accounts (signup → admin approval) and
-- the catalog they see. Dropshippers never see vendors and vendors never see
-- dropshippers: the catalog functions below return no vendor fields at all.

-- 1. Dropshipper accounts ----------------------------------------------------

create table if not exists public.dropshippers (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  phone text not null,
  city text,
  business_name text,
  cnic text,
  payout_method text check (payout_method in ('bank', 'jazzcash', 'easypaisa')),
  payout_account_title text,
  payout_account_number text,
  bank_name text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'suspended')),
  admin_note text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists dropshippers_status_idx on public.dropshippers (status, created_at desc);

alter table public.dropshippers enable row level security;

-- A user applies for themselves, and only as "pending".
create policy dropshippers_own_select on public.dropshippers
  for select using (id = auth.uid());
create policy dropshippers_own_insert on public.dropshippers
  for insert with check (id = auth.uid() and status = 'pending');
create policy dropshippers_own_update on public.dropshippers
  for update using (id = auth.uid()) with check (id = auth.uid());
create policy dropshippers_admin_all on public.dropshippers
  for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Only an admin changes status / note / approval time.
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
  else
    new.status := 'pending';
    new.admin_note := null;
    new.approved_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists dropshippers_guard on public.dropshippers;
create trigger dropshippers_guard before insert or update on public.dropshippers
  for each row execute function public.dropshippers_guard();

-- New signups from the dropship portal (email confirmation means no session
-- yet, so the row is made here from the signup form's metadata). A separate
-- trigger: handle_new_user is left untouched.
create or replace function public.handle_new_dropshipper()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.raw_user_meta_data ->> 'signup_as' = 'dropshipper' then
    insert into public.dropshippers (id, full_name, phone, city, business_name)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Dropshipper'),
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'phone'), ''), ''),
      nullif(trim(new.raw_user_meta_data ->> 'city'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'business_name'), '')
    )
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_dropshipper on auth.users;
create trigger on_auth_user_created_dropshipper
  after insert on auth.users
  for each row execute function public.handle_new_dropshipper();

create or replace function public.is_approved_dropshipper()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from dropshippers where id = auth.uid() and status = 'approved');
$$;

-- 2. Admin approval of dropship products --------------------------------------
-- A product already live on the website was reviewed then, so it shows to
-- dropshippers as soon as it's switched on. A "dropshippers only" product
-- (not on the website) needs an admin's OK first. Any vendor change to the
-- switch or the rate asks for that OK again; an admin's own save counts as OK.

alter table public.product_dropship add column if not exists approved boolean not null default false;

create or replace function public.product_dropship_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if public.is_admin(auth.uid()) then
    new.approved := true;
  elsif tg_op = 'INSERT'
     or new.enabled is distinct from old.enabled
     or new.dropship_price is distinct from old.dropship_price then
    new.approved := false;
  else
    new.approved := old.approved;
  end if;
  return new;
end;
$$;

-- 3. What dropshippers see ------------------------------------------------------

create or replace function public.dropship_visible(p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from product_dropship d
    join products p on p.id = d.product_id
    join vendors v on v.id = p.vendor_id
    where d.product_id = p_product
      and d.enabled
      and v.verification_status = 'approved'
      and p.status <> 'archived'
      and (p.status = 'published' or d.approved)
  );
$$;

create or replace function public.dropship_catalog(
  p_search text default null,
  p_category uuid default null,
  p_limit integer default 40,
  p_offset integer default 0
)
returns table (
  product_id uuid,
  name text,
  price numeric,
  dropship_price numeric,
  stock_quantity integer,
  image_url text,
  category_name text,
  on_website boolean,
  total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_approved_dropshipper() then raise exception 'not allowed'; end if;
  return query
  select p.id, p.name, p.price, d.dropship_price, p.stock_quantity,
    (select i.url from product_images i where i.product_id = p.id order by i.sort_order, i.created_at limit 1),
    c.name, p.status = 'published',
    count(*) over ()
  from product_dropship d
  join products p on p.id = d.product_id
  join vendors v on v.id = p.vendor_id
  left join categories c on c.id = p.category_id
  where d.enabled
    and v.verification_status = 'approved'
    and p.status <> 'archived'
    and (p.status = 'published' or d.approved)
    and (p_category is null or p.category_id = p_category)
    and (coalesce(trim(p_search), '') = '' or p.name ilike '%' || trim(p_search) || '%')
  order by d.updated_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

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
        'option_name', pv.option_name, 'option_value', pv.option_value,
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

-- 4. Admin: dropship products waiting for an OK -------------------------------

create or replace function public.admin_dropship_pending()
returns table (product_id uuid, name text, price numeric, dropship_price numeric, store_name text, image_url text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  return query
  select p.id, p.name, p.price, d.dropship_price, v.store_name,
    (select i.url from product_images i where i.product_id = p.id order by i.sort_order, i.created_at limit 1),
    d.updated_at
  from product_dropship d
  join products p on p.id = d.product_id
  join vendors v on v.id = p.vendor_id
  where d.enabled and not d.approved and p.status <> 'published' and p.status <> 'archived'
  order by d.updated_at;
end;
$$;

revoke all on function public.is_approved_dropshipper() from public;
revoke all on function public.dropship_visible(uuid) from public;
revoke all on function public.dropship_catalog(text, uuid, integer, integer) from public;
revoke all on function public.dropship_product(uuid) from public;
revoke all on function public.admin_dropship_pending() from public;
grant execute on function public.is_approved_dropshipper() to authenticated;
grant execute on function public.dropship_catalog(text, uuid, integer, integer) to authenticated;
grant execute on function public.dropship_product(uuid) to authenticated;
grant execute on function public.admin_dropship_pending() to authenticated;
revoke all on function public.is_approved_dropshipper() from anon;
revoke all on function public.dropship_catalog(text, uuid, integer, integer) from anon;
revoke all on function public.dropship_product(uuid) from anon;
revoke all on function public.admin_dropship_pending() from anon;
revoke all on function public.dropship_visible(uuid) from anon, authenticated;
