-- The app keeps up to 10,000 budget entries and the server accepts sync
-- requests up to 2 MB. At 128 KB, a plan with a few hundred imported
-- statement movements could no longer be saved as a remote copy.
begin;
alter table public.financial_plans drop constraint if exists financial_plans_payload_size;
alter table public.financial_plans
  add constraint financial_plans_payload_size check (octet_length(payload::text) <= 2097152);
commit;
