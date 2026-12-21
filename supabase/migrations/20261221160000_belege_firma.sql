-- Eingangsrechnungen und Spesen gehoeren zu einer der beiden Rechnungsfirmen
-- (1 = Hauptfirma, 2 = zweite Firma), damit MWST und Export pro UID getrennt sind.
alter table public.eingangsrechnungen add column if not exists firma_nr smallint not null default 1;
alter table public.eingangsrechnungen drop constraint if exists eingangsrechnungen_firma_nr_check;
alter table public.eingangsrechnungen add constraint eingangsrechnungen_firma_nr_check check (firma_nr in (1, 2));
alter table public.spesen add column if not exists firma_nr smallint not null default 1;
alter table public.spesen drop constraint if exists spesen_firma_nr_check;
alter table public.spesen add constraint spesen_firma_nr_check check (firma_nr in (1, 2));
