-- "Hand Deliver By the Founder": an optional, Karachi-only delivery the
-- customer can pick at checkout, at a fee the admin sets in Settings.
alter table public.platform_settings
  add column if not exists founder_delivery_enabled boolean not null default false,
  add column if not exists founder_delivery_fee numeric(12,2) not null default 0
    check (founder_delivery_fee >= 0);

alter table public.orders
  add column if not exists delivery_method text not null default 'standard'
    check (delivery_method in ('standard', 'founder'));

comment on column public.orders.delivery_method is
  'standard, or founder = hand delivered by the founder (Karachi only; the founder fee is on the first order of the checkout).';
