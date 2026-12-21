-- Farbe pro Mitarbeiter fuer den Kalender (Hex, z.B. #16a34a). Leer = automatische Standardfarbe.
alter table public.mitarbeiter add column if not exists kalender_farbe text;
