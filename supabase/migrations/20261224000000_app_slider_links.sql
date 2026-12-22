-- Products admin picks for the swipe slider on the mobile app's home page.
alter table public.platform_settings add column if not exists app_slider_links text[] not null default '{}';
