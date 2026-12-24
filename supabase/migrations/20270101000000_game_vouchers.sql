-- KMO Bazaar Dash: one game per email, the score is worked out on the server
-- (never trusted from the browser), and a good score earns a one-time
-- KMO-funded voucher for orders of Rs.2,500 or more.
--
-- Both tables have RLS on with NO policies: only the `game` and
-- `place_order` edge functions (service role) read or write them. The public
-- share page reads through game_share(), which returns first name + score only.

create table if not exists public.game_plays (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  email text not null check (char_length(email) between 5 and 160),
  ip_hash text,
  seed bigint not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score int,
  caught int[],
  share_id text unique,
  created_at timestamptz not null default now()
);
-- One game per email, case-insensitive.
create unique index if not exists game_plays_email_uniq on public.game_plays (lower(trim(email)));
create index if not exists game_plays_ip_idx on public.game_plays (ip_hash, created_at);
alter table public.game_plays enable row level security;

create table if not exists public.game_vouchers (
  code text primary key,
  play_id uuid not null unique references public.game_plays (id) on delete cascade,
  email text not null,
  percent numeric(5, 2) not null check (percent > 0 and percent <= 50),
  min_order numeric(12, 2) not null default 2500,
  expires_at timestamptz not null default (now() + interval '30 days'),
  used_at timestamptz,
  used_by uuid,
  used_checkout_group uuid,
  created_at timestamptz not null default now()
);
create index if not exists game_vouchers_email_idx on public.game_vouchers (lower(email));
alter table public.game_vouchers enable row level security;

-- What the order got off from a game voucher (KMO pays it, like the wallet:
-- the vendor's net_amount is not touched).
alter table public.orders add column if not exists game_voucher_code text;
alter table public.orders add column if not exists game_discount_amount numeric(12, 2) not null default 0;

-- Public share card: first name and score only, never the email.
create or replace function public.game_share(p_share text)
returns table (first_name text, score int, played_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select split_part(trim(gp.name), ' ', 1), gp.score, gp.finished_at
  from public.game_plays gp
  where gp.share_id = p_share and gp.finished_at is not null
$$;
revoke all on function public.game_share(text) from public;
grant execute on function public.game_share(text) to anon, authenticated;

-- Checkout preview: is this code mine and usable? Only answers for the
-- signed-in customer's own email, so codes can't be probed for other people.
create or replace function public.preview_game_voucher(p_code text)
returns table (code text, percent numeric, min_order numeric, status text)
language sql
stable
security definer
set search_path = public
as $$
  select gv.code, gv.percent, gv.min_order,
    case
      when gv.used_at is not null then 'used'
      when gv.expires_at < now() then 'expired'
      else 'ok'
    end
  from public.game_vouchers gv
  where gv.code = upper(trim(p_code))
    and lower(gv.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;
revoke all on function public.preview_game_voucher(text) from public;
grant execute on function public.preview_game_voucher(text) to authenticated;

-- Admin record: every game, its code, and which orders (and products) the
-- code was used on. Admin or staff with the Orders module.
create or replace function public.admin_game_plays()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_admin(auth.uid()) or public.staff_can('orders')) then
    raise exception 'not allowed';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.started_at desc)
    from (
      select gp.id, gp.name, gp.email, gp.score, gp.started_at, gp.finished_at, gp.share_id,
        (
          select jsonb_build_object(
            'code', gv.code, 'percent', gv.percent, 'min_order', gv.min_order,
            'expires_at', gv.expires_at, 'used_at', gv.used_at,
            'orders', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', o.id, 'order_number', o.order_number, 'total', o.total,
                'game_discount_amount', o.game_discount_amount, 'created_at', o.created_at,
                'products', coalesce((
                  select jsonb_agg(jsonb_build_object(
                    'name', oi.product_name, 'quantity', oi.quantity, 'unit_price', oi.unit_price))
                  from public.order_items oi where oi.order_id = o.id
                ), '[]'::jsonb)
              ) order by o.created_at)
              from public.orders o where o.game_voucher_code = gv.code
            ), '[]'::jsonb)
          )
          from public.game_vouchers gv where gv.play_id = gp.id
        ) as voucher
      from public.game_plays gp
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_game_plays() from public;
grant execute on function public.admin_game_plays() to authenticated;

-- The start screen asks only for the email now: name is optional.
alter table public.game_plays drop constraint if exists game_plays_name_check;
alter table public.game_plays alter column name set default '';
alter table public.game_plays add constraint game_plays_name_len check (char_length(name) <= 60);

-- Play as often as you like; ONE code per email (a better score raises its %).
drop index if exists public.game_plays_email_uniq;
create index if not exists game_plays_email_idx on public.game_plays (lower(email));
create unique index if not exists game_vouchers_email_uniq on public.game_vouchers (lower(email));

-- Guest checkout: the customer types their email on the checkout page (no
-- account yet), so the preview takes that email. A signed-in customer's own
-- email always wins. place_order checks again against the account email,
-- which the guest flow sets before the order is placed.
drop function if exists public.preview_game_voucher(text);
create or replace function public.preview_game_voucher(p_code text, p_email text default null)
returns table (code text, percent numeric, min_order numeric, status text)
language sql
stable
security definer
set search_path = public
as $$
  select gv.code, gv.percent, gv.min_order,
    case
      when gv.used_at is not null then 'used'
      when gv.expires_at < now() then 'expired'
      else 'ok'
    end
  from public.game_vouchers gv
  where gv.code = upper(trim(p_code))
    and lower(gv.email) = lower(trim(coalesce(nullif(auth.jwt() ->> 'email', ''), p_email, '')))
$$;
revoke all on function public.preview_game_voucher(text, text) from public;
grant execute on function public.preview_game_voucher(text, text) to authenticated;

-- Admin: delete game records (e.g. test plays). A play whose code was used on
-- an order is kept, so the order's discount stays explained.
create or replace function public.admin_delete_game_plays(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if not (public.is_admin(auth.uid()) or public.staff_can('orders')) then
    raise exception 'not allowed';
  end if;
  delete from public.game_plays gp
  where gp.id = any(p_ids)
    and not exists (
      select 1 from public.game_vouchers gv where gv.play_id = gp.id and gv.used_at is not null
    );
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.admin_delete_game_plays(uuid[]) from public;
grant execute on function public.admin_delete_game_plays(uuid[]) to authenticated;
