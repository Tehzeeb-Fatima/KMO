-- "Dropshippers only" products: live (published, reviewed) but hidden from
-- the website. Before this, hiding meant saving the product as a draft, which
-- isn't what a draft is. The public read rules now skip hidden products, so
-- every storefront list, search and product page leaves them out.

alter table public.products add column if not exists website_hidden boolean not null default false;

alter policy "products_public_select" on public.products
  using (
    status = 'published'::product_status
    and not website_hidden
    and exists (
      select 1 from vendors v
      where v.id = products.vendor_id and v.verification_status = 'approved'::vendor_verification_status
    )
  );

alter policy "product_images_public_select" on public.product_images
  using (
    exists (
      select 1
      from products pr
      join vendors v on v.id = pr.vendor_id
      where pr.id = product_images.product_id
        and pr.status = 'published'::product_status
        and not pr.website_hidden
        and v.verification_status = 'approved'::vendor_verification_status
    )
  );

alter policy "product_variants_public_select" on public.product_variants
  using (
    exists (
      select 1
      from products pr
      join vendors v on v.id = pr.vendor_id
      where pr.id = product_variants.product_id
        and pr.status = 'published'::product_status
        and not pr.website_hidden
        and v.verification_status = 'approved'::vendor_verification_status
    )
  );

-- Dropship functions: "on the website" now means published and not hidden.
-- A published product (hidden or not) was reviewed, so dropshippers see it.
create or replace function public.dropship_catalog(
  p_search text default null,
  p_category uuid default null,
  p_limit integer default 40,
  p_offset integer default 0
)
returns table (
  product_id uuid,
  name text,
  price numeric,
  dropship_price numeric,
  stock_quantity integer,
  image_url text,
  category_name text,
  on_website boolean,
  total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_approved_dropshipper() then raise exception 'not allowed'; end if;
  return query
  select p.id, p.name, p.price, d.dropship_price, p.stock_quantity,
    (select i.url from product_images i where i.product_id = p.id order by i.sort_order, i.created_at limit 1),
    c.name, p.status = 'published' and not p.website_hidden,
    count(*) over ()
  from product_dropship d
  join products p on p.id = d.product_id
  join vendors v on v.id = p.vendor_id
  left join categories c on c.id = p.category_id
  where d.enabled
    and v.verification_status = 'approved'
    and p.status <> 'archived'
    and (p.status = 'published' or d.approved)
    and (p_category is null or p.category_id = p_category)
    and (coalesce(trim(p_search), '') = '' or p.name ilike '%' || trim(p_search) || '%')
  order by d.updated_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

-- Fix the one product hidden the old way (saved as a draft while switched
-- to dropshippers only): make it live-but-hidden instead.
update public.products p
set status = 'published', website_hidden = true
from public.product_dropship d
where d.product_id = p.id
  and d.enabled
  and p.status = 'draft'
  and p.id = '14e16275-a304-4bb0-97f4-81741559dc33';
