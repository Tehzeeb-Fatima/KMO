-- Dropshipping, phase 4: the dropshipper's money.
--
-- dropship_ledger is the wallet: balance = sum(amount). Nobody writes to it
-- directly; every row comes from a function below.
--
-- What an order puts in the wallet, worked out from its parcels (vendor
-- orders) each time one changes status. Parcels share the order's money by
-- their cost, the same way the courier COD is shared:
--
--   COD (the courier collects for KMO)
--     delivered  + profit
--     returned   - delivery fee - return charge
--     cancelled    nothing
--   Advance (the dropshipper's customer paid the dropshipper, who already
--   paid KMO cost + delivery fee + commission, so the profit is in hand)
--     delivered    nothing
--     returned   + cost + commission back - return charge
--     cancelled  + everything paid to KMO back
--
-- The wallet gets the DIFFERENCE between that total and what the order has
-- already put in, so a corrected status (delivered -> returned) fixes itself
-- and running it twice changes nothing.

-- 1. Settings and columns -----------------------------------------------------

alter table public.platform_settings
  add column if not exists dropship_return_fee numeric(12,2) not null default 0
    check (dropship_return_fee >= 0);

-- Fixed when the order is placed, so a later change never touches old orders.
alter table public.dropship_orders
  add column if not exists return_fee numeric(12,2) not null default 0;

create or replace function public.dropship_orders_return_fee()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.return_fee := coalesce((select dropship_return_fee from platform_settings where id = true), 0);
  return new;
end;
$$;

drop trigger if exists dropship_orders_return_fee on public.dropship_orders;
create trigger dropship_orders_return_fee before insert on public.dropship_orders
  for each row execute function public.dropship_orders_return_fee();

-- First approval. approved_at restarts when a suspended account is approved
-- again, which would hand out the free months twice.
alter table public.dropshippers add column if not exists member_since timestamptz;
update public.dropshippers set member_since = approved_at where member_since is null and approved_at is not null;

create or replace function public.dropshippers_member_since()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.member_since := case when tg_op = 'UPDATE' then old.member_since end;
  if new.member_since is null and new.status = 'approved' then new.member_since := now(); end if;
  return new;
end;
$$;

-- Named to run after dropshippers_guard, which settles the status.
drop trigger if exists dropshippers_member_since on public.dropshippers;
create trigger dropshippers_member_since before insert or update on public.dropshippers
  for each row execute function public.dropshippers_member_since();

-- 2. Payouts and the ledger ------------------------------------------------------

create table if not exists public.dropship_payouts (
  id uuid primary key default gen_random_uuid(),
  dropshipper_id uuid not null references public.dropshippers (id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  -- The account as it was when paid.
  paid_to text,
  reference text,
  paid_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists dropship_payouts_person_idx on public.dropship_payouts (dropshipper_id, created_at desc);

create table if not exists public.dropship_ledger (
  id uuid primary key default gen_random_uuid(),
  dropshipper_id uuid not null references public.dropshippers (id) on delete restrict,
  amount numeric(12,2) not null check (amount <> 0),
  kind text not null check (kind in ('order', 'payout', 'fee', 'adjustment')),
  dropship_order_id uuid references public.dropship_orders (id) on delete restrict,
  payout_id uuid references public.dropship_payouts (id) on delete restrict,
  fee_month date,
  note text not null,
  created_at timestamptz not null default now()
);
create index if not exists dropship_ledger_person_idx on public.dropship_ledger (dropshipper_id, created_at desc);
create index if not exists dropship_ledger_order_idx on public.dropship_ledger (dropship_order_id) where dropship_order_id is not null;
-- A month's fee can only be taken once.
create unique index if not exists dropship_ledger_fee_once on public.dropship_ledger (dropshipper_id, fee_month) where kind = 'fee';

alter table public.dropship_payouts enable row level security;
alter table public.dropship_ledger enable row level security;
-- Read only: no insert/update/delete policies on purpose.
create policy dropship_payouts_own_select on public.dropship_payouts for select using (dropshipper_id = auth.uid());
create policy dropship_payouts_admin_select on public.dropship_payouts for select using (public.is_admin(auth.uid()));
create policy dropship_ledger_own_select on public.dropship_ledger for select using (dropshipper_id = auth.uid());
create policy dropship_ledger_admin_select on public.dropship_ledger for select using (public.is_admin(auth.uid()));

create or replace function public.dropship_balance(p_dropshipper uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(amount), 0)::numeric(12,2) from dropship_ledger where dropshipper_id = p_dropshipper;
$$;

-- 3. Orders -> wallet ---------------------------------------------------------------

create or replace function public.dropship_settle_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o dropship_orders;
  v_delivered numeric;
  v_returned numeric;
  v_cancelled numeric;
  v_returns integer;
  v_target numeric;
  v_delta numeric;
begin
  select * into v_o from dropship_orders where id = p_order;
  if v_o.id is null or v_o.status <> 'approved' or v_o.cost_amount <= 0 then return; end if;
  perform pg_advisory_xact_lock(hashtext('dropship:' || v_o.dropshipper_id::text));

  -- Each group's share of the order, 0 to 1.
  select
    coalesce(sum(subtotal) filter (where status = 'delivered'), 0) / v_o.cost_amount,
    coalesce(sum(subtotal) filter (where status = 'returned'), 0) / v_o.cost_amount,
    coalesce(sum(subtotal) filter (where status = 'cancelled'), 0) / v_o.cost_amount,
    count(*) filter (where status = 'returned')
  into v_delivered, v_returned, v_cancelled, v_returns
  from orders where dropship_order_id = p_order;

  if v_o.payment_method = 'cod' then
    v_target := v_delivered * v_o.profit - v_returned * v_o.delivery_fee;
  else
    v_target := v_returned * (v_o.cost_amount + v_o.commission_amount)
              + v_cancelled * (v_o.cost_amount + v_o.commission_amount + v_o.delivery_fee);
  end if;
  v_target := round(v_target - v_returns * v_o.return_fee, 2);

  select v_target - coalesce(sum(amount), 0) into v_delta from dropship_ledger where dropship_order_id = p_order;
  if v_delta = 0 then return; end if;

  insert into dropship_ledger (dropshipper_id, amount, kind, dropship_order_id, note)
  values (v_o.dropshipper_id, v_delta, 'order', p_order,
    v_o.order_number || case
      when v_returns > 0 then ': returned'
      when v_cancelled > 0 and v_delivered = 0 then ': cancelled'
      when v_delivered > 0 then ': delivered'
      else ': status corrected' end);
end;
$$;

create or replace function public.dropship_on_parcel_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform dropship_settle_order(new.dropship_order_id);
  return null;
end;
$$;

drop trigger if exists orders_dropship_wallet on public.orders;
create trigger orders_dropship_wallet after update of status on public.orders
  for each row when (new.dropship_order_id is not null and new.status is distinct from old.status)
  execute function public.dropship_on_parcel_status();

-- Orders that finished before this migration.
select public.dropship_settle_order(id) from public.dropship_orders where status = 'approved';

-- 4. Monthly fee -----------------------------------------------------------------------
-- Taken from the wallet on the dropshipper's own monthly date, once the free
-- months are over. Only the current month is ever charged: switching the fee
-- on later never bills the past. A balance can go below zero; it is made up
-- from the next profits.

create or replace function public.dropship_charge_fees()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s platform_settings;
  v_today date := (now() at time zone 'Asia/Karachi')::date;
  v_d record;
  v_start date;
  v_months integer;
  v_count integer := 0;
begin
  select * into v_s from platform_settings where id = true;
  if not coalesce(v_s.dropship_enabled, false) or coalesce(v_s.dropship_monthly_fee, 0) <= 0 then return 0; end if;
  for v_d in select id, member_since from dropshippers where status = 'approved' and member_since is not null loop
    v_start := (v_d.member_since at time zone 'Asia/Karachi')::date;
    v_months := extract(year from age(v_today, v_start)) * 12 + extract(month from age(v_today, v_start));
    continue when v_months < v_s.dropship_free_months;
    insert into dropship_ledger (dropshipper_id, amount, kind, fee_month, note)
    values (v_d.id, -v_s.dropship_monthly_fee, 'fee', (v_start + make_interval(months => v_months))::date,
      'Monthly fee from ' || to_char(v_start + make_interval(months => v_months), 'DD Mon YYYY'))
    on conflict do nothing;
    if found then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end;
$$;

select cron.schedule('kmo-dropship-fees', '30 19 * * *', $$select public.dropship_charge_fees()$$); -- 00:30 Karachi time

-- 5. Dropshipper's view ------------------------------------------------------------------

create or replace function public.dropship_next_payout_date()
returns date
language sql
stable
security definer
set search_path = public
as $$
  select t.d + ((s.dropship_payout_weekday - extract(dow from t.d)::int + 7) % 7)
  from platform_settings s, (select (now() at time zone 'Asia/Karachi')::date as d) t
  where s.id = true;
$$;

create or replace function public.my_dropship_wallet()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me dropshippers;
  v_s platform_settings;
begin
  select * into v_me from dropshippers where id = auth.uid();
  if v_me.id is null then raise exception 'not allowed'; end if;
  select * into v_s from platform_settings where id = true;
  return jsonb_build_object(
    'balance', dropship_balance(v_me.id),
    -- COD profit of approved orders whose parcels are all still on the way.
    'on_the_way', coalesce((select sum(o.profit) from dropship_orders o
      where o.dropshipper_id = v_me.id and o.status = 'approved' and o.payment_method = 'cod'
        and not exists (select 1 from orders p where p.dropship_order_id = o.id and p.status in ('delivered', 'returned', 'cancelled'))), 0),
    'paid_out', coalesce((select sum(amount) from dropship_payouts where dropshipper_id = v_me.id), 0),
    'next_payout', dropship_next_payout_date(),
    'return_fee', v_s.dropship_return_fee,
    'monthly_fee', v_s.dropship_monthly_fee,
    'fee_starts', ((v_me.member_since at time zone 'Asia/Karachi')::date + make_interval(months => v_s.dropship_free_months))::date
  );
end;
$$;

-- 6. Admin ----------------------------------------------------------------------------------

create or replace function public.admin_dropship_balances()
returns table (
  dropshipper_id uuid, full_name text, business_name text, phone text, status text,
  payout_method text, payout_account_title text, payout_account_number text, bank_name text,
  balance numeric, last_paid_at timestamptz, next_payout date
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  return query
    select d.id, d.full_name, d.business_name, d.phone, d.status,
      d.payout_method, d.payout_account_title, d.payout_account_number, d.bank_name,
      dropship_balance(d.id),
      (select max(p.created_at) from dropship_payouts p where p.dropshipper_id = d.id),
      dropship_next_payout_date()
    from dropshippers d
    where exists (select 1 from dropship_ledger l where l.dropshipper_id = d.id)
    order by 10 desc, d.full_name;
end;
$$;

-- Record money already sent. p_amount is what the admin saw on screen: if a
-- return has lowered the balance since, this refuses instead of overpaying.
create or replace function public.admin_pay_dropshipper(p_dropshipper uuid, p_amount numeric, p_reference text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d dropshippers;
  v_payout uuid;
begin
  if not is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('dropship:' || p_dropshipper::text));
  select * into v_d from dropshippers where id = p_dropshipper;
  if v_d.id is null then raise exception 'Dropshipper not found.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nothing to pay.'; end if;
  if dropship_balance(p_dropshipper) < p_amount then
    raise exception 'The balance has changed to Rs. %. Refresh and check again.', dropship_balance(p_dropshipper);
  end if;
  insert into dropship_payouts (dropshipper_id, amount, paid_to, reference, paid_by)
  values (p_dropshipper, round(p_amount, 2),
    nullif(concat_ws(' ', v_d.payout_method, v_d.bank_name, v_d.payout_account_title, v_d.payout_account_number), ''),
    nullif(trim(p_reference), ''), auth.uid())
  returning id into v_payout;
  insert into dropship_ledger (dropshipper_id, amount, kind, payout_id, note)
  values (p_dropshipper, -round(p_amount, 2), 'payout', v_payout,
    'Paid to you' || coalesce(' (' || nullif(trim(p_reference), '') || ')', ''));
end;
$$;

-- Corrections: a payout recorded by mistake, a lost parcel, a waived fee.
create or replace function public.admin_adjust_dropship_wallet(p_dropshipper uuid, p_amount numeric, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_admin(auth.uid()) then raise exception 'not allowed'; end if;
  if p_amount is null or round(p_amount, 2) = 0 then raise exception 'Enter an amount.'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Enter a reason (the dropshipper will see it).'; end if;
  perform pg_advisory_xact_lock(hashtext('dropship:' || p_dropshipper::text));
  insert into dropship_ledger (dropshipper_id, amount, kind, note)
  values (p_dropshipper, round(p_amount, 2), 'adjustment', trim(p_note));
end;
$$;

revoke all on function public.dropship_balance(uuid) from public, anon, authenticated;
revoke all on function public.dropship_settle_order(uuid) from public, anon, authenticated;
revoke all on function public.dropship_charge_fees() from public, anon, authenticated;
revoke all on function public.dropship_next_payout_date() from public, anon, authenticated;
revoke all on function public.my_dropship_wallet() from public, anon;
revoke all on function public.admin_dropship_balances() from public, anon;
revoke all on function public.admin_pay_dropshipper(uuid, numeric, text) from public, anon;
revoke all on function public.admin_adjust_dropship_wallet(uuid, numeric, text) from public, anon;
grant execute on function public.my_dropship_wallet() to authenticated;
grant execute on function public.admin_dropship_balances() to authenticated;
grant execute on function public.admin_pay_dropshipper(uuid, numeric, text) to authenticated;
grant execute on function public.admin_adjust_dropship_wallet(uuid, numeric, text) to authenticated;
