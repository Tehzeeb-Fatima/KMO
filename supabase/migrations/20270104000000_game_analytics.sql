-- KMO Bazaar Dash analytics: how many people opened /game, shared their score
-- or went on to the shop. Games, scores and codes already live in game_plays
-- and game_vouchers. Visitors carry the same random browser id as the
-- "Customer journey" page (visitor_events); no email or IP is stored here.

create table if not exists public.game_events (
  id bigint generated always as identity primary key,
  visitor_id uuid not null,
  event text not null check (event in ('view', 'share', 'shop_click')),
  created_at timestamptz not null default now()
);
create index if not exists game_events_created_idx on public.game_events (created_at desc);
create index if not exists game_events_visitor_idx on public.game_events (visitor_id, created_at desc);
-- No direct access: writes through track_game_event, reads through admin_game_stats.
alter table public.game_events enable row level security;

create or replace function public.track_game_event(p_visitor uuid, p_event text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_visitor is null or p_event is null or p_event not in ('view', 'share', 'shop_click') then
    return;
  end if;
  -- The same step within 30 minutes counts once (refreshes, repeat clicks).
  if exists (
    select 1 from game_events
    where visitor_id = p_visitor and event = p_event and created_at > now() - interval '30 minutes'
  ) then
    return;
  end if;
  insert into game_events (visitor_id, event) values (p_visitor, p_event);
end;
$$;
revoke all on function public.track_game_event(uuid, text) from public;
grant execute on function public.track_game_event(uuid, text) to anon, authenticated;

create or replace function public.admin_game_stats(p_hours integer default 24)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare since timestamptz := now() - make_interval(hours => least(greatest(coalesce(p_hours, 24), 1), 2160));
begin
  if not (public.is_admin(auth.uid()) or public.staff_can('orders')) then
    raise exception 'not allowed';
  end if;
  return jsonb_build_object(
    'tracking_since', (select min(created_at) from game_events),
    'visitors', (select count(distinct visitor_id) from game_events where event = 'view' and created_at > since),
    'shared', (select count(distinct visitor_id) from game_events where event = 'share' and created_at > since),
    'shop_clicks', (select count(distinct visitor_id) from game_events where event = 'shop_click' and created_at > since),
    'players', (select count(distinct lower(email)) from game_plays where started_at > since),
    'games', (select count(*) from game_plays where started_at > since),
    'finished', (select count(*) from game_plays where started_at > since and finished_at is not null),
    'avg_score', (select round(avg(score)) from game_plays where started_at > since and finished_at is not null),
    'best_score', (select max(score) from game_plays where started_at > since and finished_at is not null),
    'codes_won', (select count(*) from game_vouchers where created_at > since),
    'codes_used', (select count(*) from game_vouchers where used_at > since)
  );
end;
$$;
revoke all on function public.admin_game_stats(integer) from public;
grant execute on function public.admin_game_stats(integer) to authenticated;

-- Keep 90 days.
select cron.schedule(
  'kmo-game-events-cleanup',
  '35 21 * * *', -- 02:35 Karachi time
  $$delete from public.game_events where created_at < now() - interval '90 days'$$
);
