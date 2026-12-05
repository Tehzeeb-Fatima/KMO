-- A saved address used on an order could not be removed. Orders keep their own
-- copy of the delivery details (ship_*), so just drop the link.
alter table public.orders drop constraint if exists orders_address_id_fkey;
alter table public.orders
  add constraint orders_address_id_fkey
  foreign key (address_id) references public.addresses (id) on delete set null;
