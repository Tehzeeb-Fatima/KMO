-- One return request per ordered item, and the KMO team is told about each one.
create unique index if not exists returns_one_per_item on public.returns (order_item_id)
  where order_item_id is not null;

create or replace function public.notify_admin_of_return()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (recipient_role, type, title, body, link)
  select 'admin', 'return_request', 'Return request for order ' || o.order_number, left(new.reason, 140), '/returns'
  from public.orders o where o.id = new.order_id;
  return new;
end $$;

drop trigger if exists returns_notify_admin on public.returns;
create trigger returns_notify_admin after insert on public.returns
  for each row execute function public.notify_admin_of_return();
