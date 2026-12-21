-- Spesen: Auslagen von Mitarbeitern, die von der Firma zurueckerstattet werden.
create table if not exists public.spesen (
  id text primary key,
  tenant_id uuid not null references public.tenants(id),
  mitarbeiter text not null,
  datum text not null,
  kategorie text not null default 'Übriges',
  beschreibung text not null default '',
  betrag numeric(12,2) not null check (betrag > 0),
  waehrung text not null default 'CHF',
  auftrag_id text,
  ausbezahlt_am text,
  erstellt timestamptz not null default now()
);
create index if not exists spesen_tenant_datum_idx on public.spesen (tenant_id, datum);
alter table public.spesen enable row level security;
drop policy if exists tenant_isolation_spesen on public.spesen;
create policy tenant_isolation_spesen on public.spesen for all to authenticated
  using (tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid() and aktiv = true))
  with check (tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid() and aktiv = true));
