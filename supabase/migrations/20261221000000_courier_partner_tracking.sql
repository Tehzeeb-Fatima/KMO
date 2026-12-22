-- The third-party courier's own tracking number, as reported by Courier Fast
-- Service (CFS). Empty on a booked order = the parcel is in CFS but has not
-- been handed to the third party (kept internal, e.g. Karachi, or the push
-- failed). Apply BEFORE deploying courier_push_booking / courier_sync_statuses.
alter table public.orders
  add column if not exists courier_partner_tracking_id text;
