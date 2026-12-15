-- «Tester og attester» (2026-12-15, gren henger/tester-og-attester): formelle referansedokumenter per MODELL, ikke per kundeordre.
-- Fire typer: vektfordeling, fabrikantattest, styrketest, airbagtest. De eksisterende per-ordre-generatorene for Vektfordeling og
-- Fabrikantattest (js/vegvesen-dokumenter.js, lagret i ordrer.dokumenter / bøtta ordre-dokumenter) er IKKE berørt.
--
--   * Tabellen modell_dokumenter: én rad per dokument. data (jsonb) har de type-spesifikke feltene (se js/tester-attester.js,
--     TA_FELT). status 'kladd' -> 'ferdig' når PDF-en er laget; pdf_storage_path settes først da (sti i bøtta modell-dokumenter).
--   * BARE innlogget admin kan lese og skrive (current_ansatt() med rolle admin, samme mønster som portal_bestillinger/hms-sletting).
--     Sletting er bare lov for en kladd: et ferdig dokument er arkivert og kan ikke slettes fra appen (heller ikke via API-et).
--   * Ny PRIVAT bøtte modell-dokumenter (public = false, som bilder/ordre-dokumenter/hms-vedlegg siden 25.11): genererte PDF-er og
--     testbilder. Vises bare via signerte lenker (filBildeAttr/filLenkeAttr i js/core.js). Lese/laste opp/slette krever admin.
-- Ingen eksisterende data endres.
--
-- Utrulling: denne migrasjonen FØR klienten (en klient uten tabellen viser bare en feilmelding på siden «Tester og attester»;
-- ingenting annet i appen leser tabellen). Kjøres med
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --file supabase/migrations/20261215100000_modell_dokumenter.sql
-- Test: supabase/tester/modell_dokumenter_TEST_body.sql (rulles alltid tilbake).
-- Rollback (sletter alle dokumenter og filer, bare hvis ingen ekte dokumenter er laget ennå):
--   drop table if exists public.modell_dokumenter;
--   drop policy if exists "modell_dokumenter_lese" on storage.objects;
--   drop policy if exists "modell_dokumenter_opplasting" on storage.objects;
--   drop policy if exists "modell_dokumenter_endring" on storage.objects;
--   drop policy if exists "modell_dokumenter_sletting" on storage.objects;
--   delete from storage.objects where bucket_id = 'modell-dokumenter';  -- (via Storage-API-et hvis direkte sletting er sperret)
--   delete from storage.buckets where id = 'modell-dokumenter';

create table if not exists public.modell_dokumenter (
  id text primary key check (id ~ '^mdok_[0-9]{10,16}$'),   -- 'mdok_' || epoch-ms, samme mønster som ord_<ms>/oppskrift_<ms>
  type text not null check (type in ('vektfordeling','fabrikantattest','styrketest','airbagtest')),
  modell text not null check (btrim(modell) <> '' and length(modell) <= 200),   -- fritekst, IKKE låst til VEGVESEN_MODELLER
  status text not null default 'kladd' check (status in ('kladd','ferdig')),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  pdf_storage_path text,               -- satt først når status = 'ferdig'
  opprettet_av text,
  opprettet_at timestamptz not null default now(),
  oppdatert_at timestamptz not null default now(),
  constraint modell_dokumenter_ferdig_har_pdf check (status <> 'ferdig' or (pdf_storage_path is not null and btrim(pdf_storage_path) <> ''))
);

create index if not exists modell_dokumenter_type_idx on public.modell_dokumenter (type, opprettet_at desc);

alter table public.modell_dokumenter enable row level security;

drop policy if exists "modell_dokumenter_lese" on public.modell_dokumenter;
drop policy if exists "modell_dokumenter_opprette" on public.modell_dokumenter;
drop policy if exists "modell_dokumenter_endre" on public.modell_dokumenter;
drop policy if exists "modell_dokumenter_slette_kladd" on public.modell_dokumenter;

create policy "modell_dokumenter_lese" on public.modell_dokumenter for select
  using (exists (select 1 from current_ansatt() where rolle = 'admin'));
create policy "modell_dokumenter_opprette" on public.modell_dokumenter for insert
  with check (exists (select 1 from current_ansatt() where rolle = 'admin'));
create policy "modell_dokumenter_endre" on public.modell_dokumenter for update
  using (exists (select 1 from current_ansatt() where rolle = 'admin'))
  with check (exists (select 1 from current_ansatt() where rolle = 'admin'));
create policy "modell_dokumenter_slette_kladd" on public.modell_dokumenter for delete
  using (status = 'kladd' and exists (select 1 from current_ansatt() where rolle = 'admin'));

-- Ingen tilgang for anon i det hele tatt (RLS ville uansett gitt 0 rader, men vær eksplisitt).
revoke all on public.modell_dokumenter from anon;
grant select, insert, update, delete on public.modell_dokumenter to authenticated;

-- oppdatert_at settes av databasen, ikke klienten (en klient med feil klokke skal ikke kunne rote til rekkefølgen).
create or replace function public.modell_dokumenter_oppdatert_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.oppdatert_at := now();
  return new;
end;
$$;

drop trigger if exists modell_dokumenter_oppdatert_at on public.modell_dokumenter;
create trigger modell_dokumenter_oppdatert_at
  before update on public.modell_dokumenter
  for each row execute function public.modell_dokumenter_oppdatert_at();

-- ---------- Storage: PDF-er og testbilder (PRIVAT bøtte) ----------
insert into storage.buckets (id, name, public)
values ('modell-dokumenter', 'modell-dokumenter', false)
on conflict (id) do update set public = false;

drop policy if exists "modell_dokumenter_lese" on storage.objects;
drop policy if exists "modell_dokumenter_opplasting" on storage.objects;
drop policy if exists "modell_dokumenter_endring" on storage.objects;
drop policy if exists "modell_dokumenter_sletting" on storage.objects;

create policy "modell_dokumenter_lese" on storage.objects
  for select
  using (bucket_id = 'modell-dokumenter' and exists (select 1 from current_ansatt() where rolle = 'admin'));

create policy "modell_dokumenter_opplasting" on storage.objects
  for insert
  with check (bucket_id = 'modell-dokumenter' and exists (select 1 from current_ansatt() where rolle = 'admin'));

create policy "modell_dokumenter_endring" on storage.objects
  for update
  using (bucket_id = 'modell-dokumenter' and exists (select 1 from current_ansatt() where rolle = 'admin'))
  with check (bucket_id = 'modell-dokumenter' and exists (select 1 from current_ansatt() where rolle = 'admin'));

create policy "modell_dokumenter_sletting" on storage.objects
  for delete
  using (bucket_id = 'modell-dokumenter' and exists (select 1 from current_ansatt() where rolle = 'admin'));
