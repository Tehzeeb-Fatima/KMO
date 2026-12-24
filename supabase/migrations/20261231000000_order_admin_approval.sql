-- New orders go to KMO first. The vendor sees an order (and is told about it)
-- only after an admin or orders staff approves it. Admin can switch this off
-- in Settings; then orders reach vendors straight away, as before.
-- Dropship orders are approved already (KMO approves the dropship order
-- before these rows are made), so they skip the wait.

alter table public.platform_settings
  add column if not exists orders_need_approval boolean not null default true;

alter table public.orders
  add column if not exists admin_approved_at timestamptz,
  -- No foreign key: a second orders→profiles link would make the API's profiles(...) embed ambiguous.
  add column if not exists admin_approved_by uuid;

-- Everything placed before this change has already reached its vendor.
update public.orders set admin_approved_at = created_at where admin_approved_at is null;

create index if not exists orders_awaiting_approval_idx on public.orders (created_at desc) where admin_approved_at is null;

create or replace function public.orders_approval_default()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.dropship_order_id is not null
     or not coalesce((select orders_need_approval from platform_settings where id = true), true) then
    new.admin_approved_at := coalesce(new.admin_approved_at, now());
  else
    new.admin_approved_at := null;
  end if;
  new.admin_approved_by := null;
  return new;
end;
$$;
drop trigger if exists orders_approval_default on public.orders;
create trigger orders_approval_default before insert on public.orders
  for each row execute function public.orders_approval_default();

-- Only the approve function may set or clear the approval.
create or replace function public.orders_approval_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('kmo.approving_orders', true), '') <> 'on' then
    new.admin_approved_at := old.admin_approved_at;
    new.admin_approved_by := old.admin_approved_by;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_approval_guard on public.orders;
create trigger orders_approval_guard before update on public.orders
  for each row execute function public.orders_approval_guard();

-- The vendor who owns the store can't see or touch an order until it is approved.
-- (Restrictive: it narrows every other policy; customers, admins and staff are unaffected.)
create or replace function public.order_hidden_from_me(p_vendor uuid, p_approved timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select p_approved is null
     and exists (select 1 from vendors v where v.id = p_vendor and v.owner_id = auth.uid())
     and not is_admin(auth.uid())
$$;

drop policy if exists orders_vendor_after_approval on public.orders;
create policy orders_vendor_after_approval on public.orders as restrictive for all to authenticated
  using (not order_hidden_from_me(vendor_id, admin_approved_at));

drop policy if exists order_items_vendor_after_approval on public.order_items;
create policy order_items_vendor_after_approval on public.order_items as restrictive for all to authenticated
  using (not exists (
    select 1 from orders o where o.id = order_items.order_id and order_hidden_from_me(o.vendor_id, o.admin_approved_at)
  ));

-- Approve orders: they appear for their vendors, who get a notification.
create or replace function public.admin_approve_orders(p_ids uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_order record;
  v_count integer := 0;
begin
  if not (is_admin(auth.uid()) or staff_can('orders')) then
    raise exception 'Only KMO can approve orders.';
  end if;
  perform set_config('kmo.approving_orders', 'on', true);
  for v_order in
    update orders set admin_approved_at = now(), admin_approved_by = auth.uid()
    where id = any(p_ids) and admin_approved_at is null and deleted_at is null
    returning id, order_number, vendor_id, total
  loop
    v_count := v_count + 1;
    insert into notifications (recipient_id, type, title, body, link)
    select v.owner_id, 'new_order', 'New order #' || v_order.order_number,
      'Rs. ' || to_char(v_order.total, 'FM999,999,999') || ' · approved by KMO', '/orders'
    from vendors v where v.id = v_order.vendor_id and v.owner_id is not null;
  end loop;
  perform set_config('kmo.approving_orders', 'off', true);
  return v_count;
end;
$$;
revoke all on function public.admin_approve_orders(uuid[]) from public, anon;
grant execute on function public.admin_approve_orders(uuid[]) to authenticated;
