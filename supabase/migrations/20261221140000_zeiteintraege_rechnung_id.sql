-- Fremdmontage: Zeiteintrag wurde bereits verrechnet (Rechnung).
alter table public.zeiteintraege add column if not exists rechnung_id text;
