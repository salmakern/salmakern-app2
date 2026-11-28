-- KJØRT mot produksjon (bekreftet 2026-11-28 ved direkte spørring: kolonnen
-- innstillinger.monteringsveiledninger og triggerutvidelsen finnes). Merk: tom-liste-grenen for
-- monteringsveiledninger i triggeren under er endret av 20261128100000_tillat_tom_liste_markering.sql.
-- Opprinnelig notat:
-- IKKE KJØRT ENNÅ (skrevet 2026-11-23, kjøres etter Henriks eget ja - se CLAUDE.md,
-- "Database"/"Kjente begrensninger i dette utviklingsmiljøet": npx supabase db query --linked
-- --project-ref qoqpenbfdxeduylxirwk --file <denne filen>).
--
-- Monteringsveiledninger (Henrik: ansatte skal kunne se hvordan ting er montert/satt sammen
-- under en ombygging - per modell, bilder + tekst). Egen fane «Montering» i appen (js/montering.js),
-- admin redigerer, alle innloggede ansatte leser. Datastrukturen er beskrevet i fil-headeren i
-- js/montering.js.
--
-- Ren tilleggskolonne på den eksisterende innstillinger-singleton-raden (samme mønster som
-- utstyr_maler/drivstoff_satser/biltilsyn_reisetider, se 20260807092228_beskytt_utstyrmaler.sql
-- og 20260926120000_kontakter_sikker_sletting_og_databeskyttelse.sql): en liste av veiledninger,
-- lagret/lest via en EGEN, MÅLRETTET update (saveMonteringsveiledninger() i js/montering.js) -
-- aldri via den generelle "lagre alt"-upserten (saveInnstillinger() i js/ansatte-utstyr.js).
--
-- Rekkefølge: denne migrasjonen FØR klienten rulles ut (klienten leser/skriver kolonnen direkte
-- via Supabase-klienten, ingen ny RPC). En GAMMEL klient mot en NY database er ufarlig (kolonnen
-- har default '[]'::jsonb, ukjent for den gamle klienten). En NY klient mot en GAMMEL database
-- (kolonnen finnes ikke ennå): siden laster og viser fanen «Montering» som vanlig (sR.data?.
-- monteringsveiledninger er bare undefined -> tom liste), men en lagring (ny veiledning, nytt
-- steg, bilde) feiler synlig med en konsollfeil "column ... does not exist" og en uendret liste -
-- ingen datatap, bare "virker ikke før migrasjonen er kjørt".
--
-- Beskyttet på SAMME måte som utstyr_maler/kontakter/drivstoff_satser/hms (se
-- beskytt_innstillinger_lister_fn(), sist rettet i 20261116100000_beskytt_innstillinger_lister_type_vakt.sql):
-- en oppdatering som ved en feil (klientbug, type-glipp) ville satt kolonnen til noe som ikke er
-- en liste, eller tømt en IKKE-tom liste, beholder i stedet den gamle verdien - samme forsvar
-- mot en "lagre alt"-funksjon som uforvarende skriver over en annen admins nylig lagrede data.
--
-- Rollback (før klienten er rullet tilbake, se rekkefølgen over):
--   create or replace function public.beskytt_innstillinger_lister_fn() ... (kjør filen
--   20261116100000_beskytt_innstillinger_lister_type_vakt.sql på nytt - gjenoppretter funksjonen
--   UTEN monteringsveiledninger-sjekken)
--   alter table public.innstillinger drop column if exists monteringsveiledninger;
--
-- Test: ingen egen SQL-test skrevet ennå (ren additiv jsonb-kolonne + en utvidelse av en
-- eksisterende, allerede testet trigger-funksjon - ikke kjørt mot verken PGlite eller produksjon
-- i denne omgangen). Kjør denne i en rullet-tilbake transaksjon mot produksjon FØR den kjøres for
-- ekte, som for alle andre migrasjoner (se supabase/README.md).

alter table public.innstillinger add column if not exists monteringsveiledninger jsonb not null default '[]'::jsonb;
comment on column public.innstillinger.monteringsveiledninger is 'Monteringsveiledninger per modell (bilder + tekst, fane "Montering" i appen). Liste av {id, modell, tittel, steg:[{tittel,tekst,bilder,video}], oppdatertAv, oppdatertAt}. Lagres KUN via saveMonteringsveiledninger() (js/montering.js) - aldri via saveInnstillinger().';

-- Utvider den eksisterende beskyttelsestriggeren (samme type-vakt-mønster som de fire andre
-- kolonnene) med monteringsveiledninger - se fil-headeren for begrunnelsen.
create or replace function public.beskytt_innstillinger_lister_fn()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if jsonb_array_length(coalesce(old.utstyr_maler, '[]'::jsonb)) > 0
     and jsonb_typeof(new.utstyr_maler) is distinct from 'array' then
    new.utstyr_maler := old.utstyr_maler;
  elsif jsonb_array_length(coalesce(old.utstyr_maler, '[]'::jsonb)) > 0
     and jsonb_array_length(new.utstyr_maler) = 0 then
    new.utstyr_maler := old.utstyr_maler;
  end if;

  if jsonb_array_length(coalesce(old.kontakter, '[]'::jsonb)) > 0
     and jsonb_typeof(new.kontakter) is distinct from 'array' then
    new.kontakter := old.kontakter;
  elsif jsonb_array_length(coalesce(old.kontakter, '[]'::jsonb)) > 0
     and jsonb_array_length(new.kontakter) = 0 then
    new.kontakter := old.kontakter;
  end if;

  if jsonb_array_length(coalesce(old.drivstoff_satser, '[]'::jsonb)) > 0
     and jsonb_typeof(new.drivstoff_satser) is distinct from 'array' then
    new.drivstoff_satser := old.drivstoff_satser;
  elsif jsonb_array_length(coalesce(old.drivstoff_satser, '[]'::jsonb)) > 0
     and jsonb_array_length(new.drivstoff_satser) = 0 then
    new.drivstoff_satser := old.drivstoff_satser;
  end if;

  if jsonb_array_length(coalesce(old.hms, '[]'::jsonb)) > 0
     and jsonb_typeof(new.hms) is distinct from 'array' then
    new.hms := old.hms;
  elsif jsonb_array_length(coalesce(old.hms, '[]'::jsonb)) > 0
     and jsonb_array_length(new.hms) = 0 then
    new.hms := old.hms;
  end if;

  if jsonb_array_length(coalesce(old.monteringsveiledninger, '[]'::jsonb)) > 0
     and jsonb_typeof(new.monteringsveiledninger) is distinct from 'array' then
    new.monteringsveiledninger := old.monteringsveiledninger;
  elsif jsonb_array_length(coalesce(old.monteringsveiledninger, '[]'::jsonb)) > 0
     and jsonb_array_length(new.monteringsveiledninger) = 0 then
    new.monteringsveiledninger := old.monteringsveiledninger;
  end if;

  return new;
end;
$$;
