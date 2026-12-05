-- Return requests need at least one photo, taken with the camera in the app.
-- Photos are private: the customer, the KMO team and the order's vendor only.
alter table public.returns add column if not exists photos text[] not null default '{}';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('return-photos', 'return-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- path: <customer id>/<order id>/<file>.jpg
create policy "return_photos_customer_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'return-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "return_photos_select" on storage.objects for select to authenticated
  using (
    bucket_id = 'return-photos' and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin(auth.uid())
      or public.staff_can('returns')
      or exists (
        select 1 from public.orders o join public.vendors v on v.id = o.vendor_id
        where o.id::text = (storage.foldername(name))[2] and v.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "returns_customer_insert" on public.returns;
create policy "returns_customer_insert" on public.returns for insert
  with check (
    customer_id = auth.uid()
    and cardinality(photos) between 1 and 4
    and exists (select 1 from public.orders o where o.id = returns.order_id and o.customer_id = auth.uid())
  );
