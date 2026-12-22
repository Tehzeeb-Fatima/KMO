-- Customer journey: how far each website visitor got (visit → product →
-- cart → checkout → order). Events older than 14 days are deleted daily.
--
-- Visitors are identified by a random id kept in their browser (no account
-- is created just to track them); user_id is filled when they're signed in
-- (including the anonymous accounts the cart creates).

create table if not exists public.visitor_events (
  id bigint generated always as identity primary key,
  visitor_id uuid not null,
  user_id uuid references auth.users (id) on delete set null,
  event text not null check (event in ('visit', 'product_view', 'add_to_cart', 'checkout_view', 'order_placed')),
  product_id uuid references public.products (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists visitor_events_created_idx on public.visitor_events (created_at desc);
create index if not exists visitor_events_visitor_idx on public.visitor_events (visitor_id, created_at desc);

-- No direct access at all: writes go through track_visitor_event, reads
-- through the admin_* functions below.
alter table public.visitor_events enable row level security;

create or replace function public.track_visitor_event(p_visitor uuid, p_event text, p_product uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_visitor is null or p_event not in ('visit', 'product_view', 'add_to_cart', 'checkout_view', 'order_placed') then
    return;
  end if;
  if p_product is not null and not exists (select 1 from products where id = p_product) then
    p_product := null;
  end if;
  -- Same step on the same product within 30 minutes counts once: keeps
  -- refreshes and repeat clicks from filling the table.
  if exists (
    select 1 from visitor_events
    where visitor_id = p_visitor and event = p_event
      and product_id is not distinct from p_product
      and created_at > now() - interval '30 minutes'
  ) then
    -- Still link the visitor to their account if they've signed in since.
    if auth.uid() is not null then
      update visitor_events set user_id = auth.uid()
      where visitor_id = p_visitor and user_id is null and created_at > now() - interval '14 days';
    end if;
    return;
  end if;
  insert into visitor_events (visitor_id, user_id, event, product_id)
  values (p_visitor, auth.uid(), p_event, p_product);
  if auth.uid() is not null then
    update visitor_events set user_id = auth.uid()
    where visitor_id = p_visitor and user_id is null and created_at > now() - interval '14 days';
  end if;
end;
$$;

revoke all on function public.track_visitor_event(uuid, text, uuid) from public;
grant execute on function public.track_visitor_event(uuid, text, uuid) to anon, authenticated;

create or replace function public.journey_allowed()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin(auth.uid());
$$;

-- Funnel: distinct visitors reaching each step in the last p_days days.
create or replace function public.admin_journey_funnel(p_days integer default 7)
returns table (step text, visitors bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not journey_allowed() then raise exception 'not allowed'; end if;
  return query
  select s.step, count(distinct e.visitor_id)
  from unnest(array['visit', 'product_view', 'add_to_cart', 'checkout_view', 'order_placed']) with ordinality as s(step, ord)
  left join visitor_events e on e.event = s.step and e.created_at > now() - make_interval(days => p_days)
  group by s.step, s.ord
  order by s.ord;
end;
$$;

-- One row per visitor: furthest step reached, who they are (if known).
create or replace function public.admin_journey_visitors(p_days integer default 7, p_limit integer default 200)
returns table (
  visitor_id uuid,
  user_id uuid,
  full_name text,
  phone text,
  email text,
  first_seen timestamptz,
  last_seen timestamptz,
  furthest_step text,
  products_viewed bigint,
  events bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not journey_allowed() then raise exception 'not allowed'; end if;
  return query
  with v as (
    select e.visitor_id,
      (array_agg(e.user_id order by e.created_at desc) filter (where e.user_id is not null))[1] as user_id,
      min(e.created_at) as first_seen,
      max(e.created_at) as last_seen,
      max(case e.event when 'visit' then 1 when 'product_view' then 2 when 'add_to_cart' then 3
                       when 'checkout_view' then 4 when 'order_placed' then 5 end) as step_no,
      count(distinct e.product_id) filter (where e.event = 'product_view') as products_viewed,
      count(*) as events
    from visitor_events e
    where e.created_at > now() - make_interval(days => p_days)
    group by e.visitor_id
  )
  select v.visitor_id, v.user_id, p.full_name, p.phone, u.email::text,
    v.first_seen, v.last_seen,
    (array['visit', 'product_view', 'add_to_cart', 'checkout_view', 'order_placed'])[v.step_no],
    v.products_viewed, v.events
  from v
  left join profiles p on p.id = v.user_id
  left join auth.users u on u.id = v.user_id
  order by v.last_seen desc
  limit least(greatest(p_limit, 1), 1000);
end;
$$;

-- One visitor's timeline, with product names.
create or replace function public.admin_journey_timeline(p_visitor uuid)
returns table (event text, created_at timestamptz, product_id uuid, product_name text, product_slug text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not journey_allowed() then raise exception 'not allowed'; end if;
  return query
  select e.event, e.created_at, e.product_id, pr.name, pr.slug
  from visitor_events e
  left join products pr on pr.id = e.product_id
  where e.visitor_id = p_visitor
  order by e.created_at;
end;
$$;

revoke all on function public.journey_allowed() from public;
revoke all on function public.admin_journey_funnel(integer) from public;
revoke all on function public.admin_journey_visitors(integer, integer) from public;
revoke all on function public.admin_journey_timeline(uuid) from public;
grant execute on function public.journey_allowed() to authenticated;
grant execute on function public.admin_journey_funnel(integer) to authenticated;
grant execute on function public.admin_journey_visitors(integer, integer) to authenticated;
grant execute on function public.admin_journey_timeline(uuid) to authenticated;

-- Keep only 14 days.
select cron.schedule(
  'kmo-visitor-events-cleanup',
  '30 21 * * *', -- 02:30 Karachi time
  $$delete from public.visitor_events where created_at < now() - interval '14 days'$$
);
