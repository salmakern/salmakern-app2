-- Redigerbare Vegvesen-tekster (2026-12-18, Henrik: «endre teksten som genereres, uten å be meg om
-- kode-fiks hver gang»). Utløst av Annex-referanse-feilen 2026-12-16 (Fabrikantattest, Land Rover).
--
--   * Tabellen vegvesen_tekster er en SPARSOM nøkkel->tekst-overstyringstabell. Den har INGEN
--     "standardtekst"-kolonne - standardverdien er og blir den hardkodede teksten i
--     js/vegvesen-dokumenter.js (VEGVESEN_MODELLER.kravRader, egenerklaeringAvsnitt*-funksjonene).
--     Mangler en nøkkel i tabellen (slik ALLE nøkler gjør rett etter denne migrasjonen), brukes
--     ALLTID standardverdien - output er derfor BEVISLIG byte-for-byte likt som FØR denne
--     endringen til noen faktisk lagrer en overstyring (se vegvesenTekstOverride() i
--     js/vegvesen-dokumenter.js og test/vegvesen-tekster.test.js).
--   * Første runde (2026-12-18) dekker BARE Fabrikantattestens kravRader (alle 8 modeller, én
--     nøkkel per celle: fab_krav_<modellSlug>_<radIndeks>_<kolonneIndeks>). Egenerklæring-
--     avsnittene er IKKE koblet til denne tabellen ennå (egen, større jobb - avsnittene har
--     variabel-innsetting og ekte forgreininger som må håndteres med egne plassholder-tokens
--     FØR de kan gjøres redigerbare, se CLAUDE.md).
--   * LESING: alle innloggede ansatte (document-generering kjører for enhver rolle som åpner en
--     ordre, ikke bare admin - se vegvesenAutoGenererHvisKomplett). SKRIVING: bare admin (samme
--     mønster som andre admin-only redigeringssider i appen).
--   * Ingen migrasjon av eksisterende data - tabellen er tom til noen trykker «Lagre» på
--     siden «Rediger Vegvesen-tekster» (Mer → Administrasjon, bare admin).
--
-- Utrulling: denne migrasjonen FØR klienten (en klient uten tabellen får bare en feilmelding ved
-- lesing i loadFromSupabase, fanget og logget - resten av innlastingen fortsetter som før siden
-- kallet ikke er kritisk). Kjøres med
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --file supabase/migrations/20261218100000_vegvesen_tekster.sql
-- Test: supabase/tester/vegvesen_tekster_TEST_body.sql (rulles alltid tilbake).
-- Rollback (sletter alle overstyringer - ufarlig siden standardteksten uansett ligger i koden):
--   drop table if exists public.vegvesen_tekster;

create table if not exists public.vegvesen_tekster (
  nokkel text primary key check (nokkel ~ '^[a-z0-9_-]{3,100}$'),  -- modell-slugene har bindestrek (kia-ev9)
  tekst text not null check (btrim(tekst) <> ''),
  oppdatert_av text,
  oppdatert_at timestamptz not null default now()
);

alter table public.vegvesen_tekster enable row level security;

drop policy if exists "vegvesen_tekster_lese" on public.vegvesen_tekster;
drop policy if exists "vegvesen_tekster_opprette" on public.vegvesen_tekster;
drop policy if exists "vegvesen_tekster_endre" on public.vegvesen_tekster;
drop policy if exists "vegvesen_tekster_slette" on public.vegvesen_tekster;

-- Lesing: enhver innlogget ansatt (document-generering kjører for alle roller).
create policy "vegvesen_tekster_lese" on public.vegvesen_tekster for select
  using (exists (select 1 from current_ansatt()));
-- Skriving: bare admin.
create policy "vegvesen_tekster_opprette" on public.vegvesen_tekster for insert
  with check (exists (select 1 from current_ansatt() where rolle = 'admin'));
create policy "vegvesen_tekster_endre" on public.vegvesen_tekster for update
  using (exists (select 1 from current_ansatt() where rolle = 'admin'))
  with check (exists (select 1 from current_ansatt() where rolle = 'admin'));
create policy "vegvesen_tekster_slette" on public.vegvesen_tekster for delete
  using (exists (select 1 from current_ansatt() where rolle = 'admin'));

revoke all on public.vegvesen_tekster from anon;
grant select, insert, update, delete on public.vegvesen_tekster to authenticated;

-- oppdatert_at/oppdatert_av: tidspunktet settes av databasen (ikke klienten); navnet kommer fra
-- klienten (samme mønster som opprettet_av andre steder - ingen kobling til current_ansatt()
-- trengs siden dette bare er et visningsfelt, ikke en sikkerhetssjekk).
create or replace function public.vegvesen_tekster_oppdatert_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.oppdatert_at := now();
  return new;
end;
$$;

drop trigger if exists vegvesen_tekster_oppdatert_at on public.vegvesen_tekster;
create trigger vegvesen_tekster_oppdatert_at
  before update on public.vegvesen_tekster
  for each row execute function public.vegvesen_tekster_oppdatert_at();
