-- Zwei Rechnungsfirmen: 1 = Hauptfirma, 2 = zweite Firma (eigene UID/MWST-Nr. und IBAN).
-- Die Angaben der zweiten Firma liegen in einstellungen (Schluessel firma2_*).
alter table public.auftraege add column if not exists firma_nr smallint not null default 1;
alter table public.auftraege drop constraint if exists auftraege_firma_nr_check;
alter table public.auftraege add constraint auftraege_firma_nr_check check (firma_nr in (1, 2));
