-- Side banner for the homepage "Don't Miss This" block.
alter table public.banners drop constraint if exists banners_placement_check;
alter table public.banners add constraint banners_placement_check check (placement in ('hero', 'middle', 'deal'));
