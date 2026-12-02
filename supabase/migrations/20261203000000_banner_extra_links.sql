-- Extra clickable spots on a banner (e.g. a "Shop Men" and a "Shop Women" button).
-- Each item: { "url": "/category/x", "area": {...}, "area_mobile": {...} }
alter table public.banners add column if not exists extra_links jsonb;
