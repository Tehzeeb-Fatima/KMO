-- Vendor phone and address were readable by anyone through the public
-- `vendors` table (store pages need the row public). Dropshippers must never
-- reach a vendor directly, so the two fields move to their own table that only
-- the store's owner, admin and staff (vendors or orders module) can read.
--
-- Old app versions still write vendors.phone / vendors.address: a trigger moves
-- any value they send into vendor_contacts and leaves the public columns empty.

create table if not exists public.vendor_contacts (
  vendor_id uuid primary key references public.vendors(id) on delete cascade
    deferrable initially deferred,
  phone text,
  address text,
  updated_at timestamptz not null default now()
);

alter table public.vendor_contacts enable row level security;

drop policy if exists "vendor_contacts_read" on public.vendor_contacts;
create policy "vendor_contacts_read" on public.vendor_contacts for select
  using (
    public.is_admin(auth.uid())
    or public.staff_can('vendors')
    or public.staff_can('orders')
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  );

drop policy if exists "vendor_contacts_admin_write" on public.vendor_contacts;
create policy "vendor_contacts_admin_write" on public.vendor_contacts for all
  using (public.is_admin(auth.uid()) or public.staff_can('vendors'))
  with check (public.is_admin(auth.uid()) or public.staff_can('vendors'));

revoke all on public.vendor_contacts from anon;
grant select on public.vendor_contacts to authenticated;
grant insert, update, delete on public.vendor_contacts to authenticated;

-- Writes go through vendors (owner/admin RLS on vendors decides who may write);
-- an empty value leaves the saved one alone.
create or replace function public.vendors_move_contacts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if nullif(btrim(coalesce(new.phone, '')), '') is not null
     or nullif(btrim(coalesce(new.address, '')), '') is not null then
    insert into public.vendor_contacts (vendor_id, phone, address)
    values (new.id, nullif(btrim(new.phone), ''), nullif(btrim(new.address), ''))
    on conflict (vendor_id) do update set
      phone = coalesce(excluded.phone, vendor_contacts.phone),
      address = coalesce(excluded.address, vendor_contacts.address),
      updated_at = now();
  end if;
  new.phone := null;
  new.address := null;
  return new;
end;
$$;
revoke all on function public.vendors_move_contacts() from public, anon, authenticated;

insert into public.vendor_contacts (vendor_id, phone, address)
select id, nullif(btrim(phone), ''), nullif(btrim(address), '')
from public.vendors
where nullif(btrim(coalesce(phone, '')), '') is not null
   or nullif(btrim(coalesce(address, '')), '') is not null
on conflict (vendor_id) do update set
  phone = coalesce(excluded.phone, vendor_contacts.phone),
  address = coalesce(excluded.address, vendor_contacts.address);

drop trigger if exists vendors_move_contacts on public.vendors;
create trigger vendors_move_contacts
  before insert or update of phone, address on public.vendors
  for each row execute function public.vendors_move_contacts();

update public.vendors set phone = null, address = null
where phone is not null or address is not null;
