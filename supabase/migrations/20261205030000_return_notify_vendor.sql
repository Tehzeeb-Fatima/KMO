-- The vendor is told about a return on their order too.
create or replace function public.notify_admin_of_return()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (recipient_role, type, title, body, link)
  select 'admin', 'return_request', 'Return request for order ' || o.order_number, left(new.reason, 140), '/returns'
  from public.orders o where o.id = new.order_id;

  insert into public.notifications (recipient_id, type, title, body, link)
  select v.owner_id, 'return_request', 'Return request for order ' || o.order_number, left(new.reason, 140), '/orders'
  from public.orders o join public.vendors v on v.id = o.vendor_id
  where o.id = new.order_id and v.owner_id is not null;
  return new;
end $$;
