-- Product links picked for the homepage "Don't Miss This" block (empty = automatic weekly mix).
alter table public.platform_settings add column if not exists home_deal_links text[] not null default '{}';
update public.platform_settings set home_deal_links = array[
  'https://karachimartonline.com/product/dhanak-shawl-winter-essential-3f91500c?colour=Purple',
  'https://karachimartonline.com/product/premium-fleece-co-ord-set-48e0faeb?colour=Brown%20%26%20White',
  'https://karachimartonline.com/product/zoha-winter-collection-dhanak-412eeffb?colour=Brown%20Gold%20Teardrop',
  'https://karachimartonline.com/product/zainab-chottani-stripe-dhanak-airjet-15837217?colour=Grey',
  'https://karachimartonline.com/product/-dreamy-butterfly-loungewear-set--mvf7va5u?colour=Baby%20Pink',
  'https://karachimartonline.com/product/zoha-winter-collection-dhanak-412eeffb?colour=Grey%20Red%20Floral'
] where id;
