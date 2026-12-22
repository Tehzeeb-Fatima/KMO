-- Stock goes back whenever an order is cancelled, by anyone (store, admin,
-- customer, delete). If an admin brings a cancelled order back, the stock is
-- taken again. One trigger does it, so the two functions below no longer add
-- stock themselves (that would count it twice).

create or replace function public.orders_cancel_stock()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sign int := case when new.status = 'cancelled' then 1 else -1 end;
begin
  update public.products p set stock_quantity = greatest(0, p.stock_quantity + v_sign * i.quantity)
  from (select product_id, sum(quantity) as quantity from public.order_items
        where order_id = new.id and variant_id is null group by product_id) i
  where p.id = i.product_id and p.stock_quantity is not null;

  update public.product_variants v set stock_quantity = greatest(0, v.stock_quantity + v_sign * i.quantity)
  from (select variant_id, sum(quantity) as quantity from public.order_items
        where order_id = new.id and variant_id is not null group by variant_id) i
  where v.id = i.variant_id and v.stock_quantity is not null;
  return null;
end;
$$;
revoke all on function public.orders_cancel_stock() from public, anon, authenticated;

drop trigger if exists orders_cancel_stock on public.orders;
create trigger orders_cancel_stock after update of status on public.orders
  for each row
  when ((new.status = 'cancelled') is distinct from (old.status = 'cancelled'))
  execute function public.orders_cancel_stock();

create or replace function public.customer_cancel_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_order public.orders;
  v_owner uuid;
begin
  select * into v_order from public.orders
  where id = p_order and customer_id = auth.uid() and deleted_at is null
  for update;
  if v_order.id is null then
    raise exception 'Order not found.';
  end if;
  if v_order.status = 'cancelled' then
    return;
  end if;
  if v_order.status <> 'pending'
     or v_order.dropship_order_id is not null
     or v_order.payout_id is not null
     or v_order.courier_tracking_id is not null
     or v_order.courier_booking_status in ('pending_review', 'booked') then
    raise exception 'The store has already confirmed this order, so it can''t be cancelled here. Please chat with KMO.';
  end if;

  update public.orders set status = 'cancelled' where id = p_order;


  select owner_id into v_owner from public.vendors where id = v_order.vendor_id;
  if v_owner is not null then
    insert into public.notifications (recipient_id, type, title, body, link)
    values (v_owner, 'order_status', 'Order #' || v_order.order_number || ' cancelled',
            'The customer cancelled this order. Please don''t pack it.', '/orders');
  end if;
  insert into public.notifications (recipient_role, type, title, body, link)
  values ('admin', 'order_status', 'Order #' || v_order.order_number || ' cancelled',
          'Cancelled by the customer before it was confirmed.', '/orders');
end;
$$;

create or replace function public.admin_soft_delete_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_order public.orders;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Only an admin can delete orders.';
  end if;
  select * into v_order from public.orders where id = p_order and deleted_at is null for update;
  if v_order.id is null then
    raise exception 'Order not found.';
  end if;
  if v_order.status in ('delivered', 'returned') or v_order.payout_id is not null then
    raise exception 'Delivered, returned or paid-out orders can''t be deleted.';
  end if;
  if v_order.courier_tracking_id is not null then
    raise exception 'This order is booked with a courier, so it can''t be deleted.';
  end if;

  if v_order.status <> 'cancelled' then
    update public.orders set status = 'cancelled' where id = p_order;
  end if;

  update public.orders set deleted_at = now() where id = p_order;
end;
$$;

-- A returned parcel: the stock is not added by itself (the vendor checks the
-- item first). The vendor and admin get a message to update the stock.
create or replace function public.orders_returned_notify()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_owner uuid;
  v_items text;
begin
  select string_agg(i.product_name || coalesce(' (' || i.variant_label || ')', '') || ' × ' || i.quantity, ', ')
  into v_items from public.order_items i where i.order_id = new.id;

  select owner_id into v_owner from public.vendors where id = new.vendor_id;
  if v_owner is not null then
    insert into public.notifications (recipient_id, type, title, body, link)
    values (v_owner, 'order_status', 'Order #' || new.order_number || ' returned',
            'The parcel is coming back to you. Check the items, then update your stock: ' || coalesce(v_items, ''), '/orders');
  end if;
  insert into public.notifications (recipient_role, type, title, body, link)
  values ('admin', 'order_status', 'Order #' || new.order_number || ' returned',
          'Returned parcel. The store should update stock: ' || coalesce(v_items, ''), '/orders');
  return null;
end;
$$;
revoke all on function public.orders_returned_notify() from public, anon, authenticated;

drop trigger if exists orders_returned_notify on public.orders;
create trigger orders_returned_notify after update of status on public.orders
  for each row when (new.status = 'returned' and old.status is distinct from 'returned')
  execute function public.orders_returned_notify();
