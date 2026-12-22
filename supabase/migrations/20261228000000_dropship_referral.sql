-- "Refer and earn" for dropshippers.
-- Each dropshipper has an invite code. A new dropshipper who signs up with it is
-- linked to them. For the first N days after joining, every order of the new
-- dropshipper that gets delivered (with no return) gives the old one a fixed
-- bonus in their wallet. Off until admin turns it on. KMO pays the bonus; prices
-- don't change.

alter table public.platform_settings
  add column if not exists dropship_referral_on boolean not null default false,
  add column if not exists dropship_referral_bonus numeric(10,2) not null default 50 check (dropship_referral_bonus >= 0),
  add column if not exists dropship_referral_days integer not null default 30 check (dropship_referral_days between 1 and 365);

alter table public.dropshippers
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references public.dropshippers (id) on delete set null,
  add column if not exists referred_at timestamptz;

update public.dropshippers
set referral_code = upper(substr(md5(id::text || clock_timestamp()::text), 1, 6))
where referral_code is null;

create unique index if not exists dropshippers_referral_code_key on public.dropshippers (referral_code);
create index if not exists dropshippers_referred_by_idx on public.dropshippers (referred_by) where referred_by is not null;

create or replace function public.dropshippers_referral_code()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.referral_code is null then
    loop
      new.referral_code := upper(substr(md5(gen_random_uuid()::text), 1, 6));
      exit when not exists (select 1 from dropshippers where referral_code = new.referral_code);
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists dropshippers_referral_code on public.dropshippers;
create trigger dropshippers_referral_code before insert on public.dropshippers
  for each row execute function public.dropshippers_referral_code();

-- Only the system sets who referred whom (dropshippers can't change it).
create or replace function public.dropshippers_referral_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.is_admin(auth.uid()) or auth.uid() is null then return new; end if;
  new.referral_code := old.referral_code;
  new.referred_by := old.referred_by;
  new.referred_at := old.referred_at;
  return new;
end;
$$;
drop trigger if exists dropshippers_referral_guard on public.dropshippers;
create trigger dropshippers_referral_guard before update on public.dropshippers
  for each row execute function public.dropshippers_referral_guard();

-- Signup: same as before, plus the invite code ("ref") if it is valid.
create or replace function public.handle_new_dropshipper()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref uuid;
  v_phone text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'phone'), ''), '');
begin
  if new.raw_user_meta_data ->> 'signup_as' = 'dropshipper' then
    select d.id into v_ref from public.dropshippers d
    where d.referral_code = upper(nullif(trim(new.raw_user_meta_data ->> 'ref'), ''))
      and d.status = 'approved'
      and regexp_replace(d.phone, '\D', '', 'g') <> regexp_replace(v_phone, '\D', '', 'g');

    insert into public.dropshippers (id, full_name, phone, city, business_name, referred_by, referred_at)
    values (
      new.id,
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Dropshipper'),
      v_phone,
      nullif(trim(new.raw_user_meta_data ->> 'city'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'business_name'), ''),
      v_ref,
      case when v_ref is not null then now() end
    )
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

-- Wallet rows for the bonus. They point at the order with referral_order_id
-- (not dropship_order_id), so the order's own profit math is not touched.
alter table public.dropship_ledger drop constraint if exists dropship_ledger_kind_check;
alter table public.dropship_ledger add constraint dropship_ledger_kind_check
  check (kind in ('order', 'payout', 'fee', 'adjustment', 'referral'));
alter table public.dropship_ledger
  add column if not exists referral_order_id uuid references public.dropship_orders (id) on delete restrict;
create index if not exists dropship_ledger_referral_idx on public.dropship_ledger (referral_order_id) where referral_order_id is not null;

-- Runs after an order's profit row changes: gives (or takes back) the bonus.
create or replace function public.dropship_referral_settle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o dropship_orders;
  v_d dropshippers;
  v_s platform_settings;
  v_target numeric := 0;
  v_delta numeric;
begin
  if new.kind <> 'order' or new.dropship_order_id is null then return null; end if;
  select * into v_o from dropship_orders where id = new.dropship_order_id;
  select * into v_d from dropshippers where id = v_o.dropshipper_id;
  if v_d.referred_by is null or v_d.referred_at is null then return null; end if;
  select * into v_s from platform_settings where id = true;

  perform pg_advisory_xact_lock(hashtext('dropship:' || v_d.referred_by::text));

  if v_s.dropship_referral_on
     and v_o.created_at <= v_d.referred_at + make_interval(days => v_s.dropship_referral_days)
     and exists (select 1 from orders where dropship_order_id = v_o.id and status = 'delivered')
     and not exists (select 1 from orders where dropship_order_id = v_o.id and status = 'returned') then
    -- Keep a bonus once given, even if admin later changes the amount.
    select coalesce(max(amount), v_s.dropship_referral_bonus) into v_target
    from dropship_ledger where referral_order_id = v_o.id and kind = 'referral' and amount > 0;
  end if;

  select v_target - coalesce(sum(amount), 0) into v_delta
  from dropship_ledger where referral_order_id = v_o.id and kind = 'referral';
  if v_delta = 0 then return null; end if;

  insert into dropship_ledger (dropshipper_id, amount, kind, referral_order_id, note)
  values (v_d.referred_by, v_delta, 'referral', v_o.id,
    'Invite bonus: ' || v_d.full_name || ' ' || v_o.order_number
      || case when v_delta < 0 then ' (returned)' else '' end);
  return null;
end;
$$;
revoke all on function public.dropship_referral_settle() from public, anon, authenticated;
drop trigger if exists dropship_ledger_referral on public.dropship_ledger;
create trigger dropship_ledger_referral after insert on public.dropship_ledger
  for each row when (new.kind = 'order') execute function public.dropship_referral_settle();

-- What the app shows on the "Invite" screen. Names of invited people are
-- shown only by first name.
create or replace function public.my_dropship_referral()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'on', s.dropship_referral_on,
    'bonus', s.dropship_referral_bonus,
    'days', s.dropship_referral_days,
    'code', d.referral_code,
    'earned', coalesce((select sum(amount) from dropship_ledger l where l.dropshipper_id = d.id and l.kind = 'referral'), 0),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', split_part(r.full_name, ' ', 1),
        'joined', r.referred_at,
        'approved', r.status = 'approved',
        'until', r.referred_at + make_interval(days => s.dropship_referral_days)
      ) order by r.referred_at desc)
      from dropshippers r where r.referred_by = d.id), '[]'::jsonb)
  )
  from dropshippers d, platform_settings s
  where d.id = auth.uid() and s.id = true;
$$;
revoke all on function public.my_dropship_referral() from public, anon;
grant execute on function public.my_dropship_referral() to authenticated;
