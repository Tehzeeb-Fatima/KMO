-- A customer can cancel their own order until the store confirms it (status is
-- still 'pending'). Cancelling first lets the existing triggers give back
-- wallet money and points; then the stock goes back.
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

  update public.products p set stock_quantity = p.stock_quantity + i.quantity
  from (select product_id, sum(quantity) as quantity from public.order_items
        where order_id = p_order and variant_id is null group by product_id) i
  where p.id = i.product_id and p.stock_quantity is not null;

  update public.product_variants v set stock_quantity = v.stock_quantity + i.quantity
  from (select variant_id, sum(quantity) as quantity from public.order_items
        where order_id = p_order and variant_id is not null group by variant_id) i
  where v.id = i.variant_id and v.stock_quantity is not null;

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
revoke all on function public.customer_cancel_order(uuid) from public, anon;
grant execute on function public.customer_cancel_order(uuid) to authenticated;

-- A store with an old screen open must not bring a cancelled order back to
-- life: its wallet money, points and stock have already been returned.
create or replace function public.orders_stay_cancelled()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (select 1 from public.vendors v where v.id = old.vendor_id and v.owner_id = auth.uid()) then
    raise exception 'This order was cancelled. Please refresh the page.';
  end if;
  return new;
end;
$$;
revoke all on function public.orders_stay_cancelled() from public, anon, authenticated;
drop trigger if exists orders_0_stay_cancelled on public.orders;
create trigger orders_0_stay_cancelled before update of status on public.orders
  for each row when (old.status = 'cancelled' and new.status <> 'cancelled')
  execute function public.orders_stay_cancelled();
