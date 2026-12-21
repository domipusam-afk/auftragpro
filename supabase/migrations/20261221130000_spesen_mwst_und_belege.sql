-- Spesen: MWST-Satz pro Beleg und optionales Belegfoto/-PDF.
alter table public.spesen add column if not exists mwst_satz numeric(5,2) not null default 8.1 check (mwst_satz >= 0 and mwst_satz <= 20);
create table if not exists public.spesen_belege (
  spesen_id text primary key references public.spesen(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id),
  name text not null default 'Beleg',
  mime text not null,
  daten text not null,
  erstellt timestamptz not null default now()
);
alter table public.spesen_belege enable row level security;
drop policy if exists tenant_isolation_spesen_belege on public.spesen_belege;
create policy tenant_isolation_spesen_belege on public.spesen_belege for all to authenticated
  using (tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid() and aktiv = true))
  with check (tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid() and aktiv = true));
