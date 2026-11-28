-- IKKE KJØRT ENNÅ (skrevet 2026-11-28, kjøres etter Henriks eget ja:
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --file <denne filen>).
-- Test FØRST i rullet-tilbake transaksjon: supabase/tester/tillat_tom_liste_markering_TEST_body.sql.
--
-- Bakgrunn (funnet ved live-testing mot produksjon 2026-11-28):
-- Beskyttelsestriggeren beskytt_innstillinger_lister (beskytt_innstillinger_lister_fn(), sist
-- endret i 20261123100000_monteringsveiledninger.sql) reverserer STILLE enhver oppdatering som
-- tømmer en ikke-tom liste i innstillinger (utstyr_maler, kontakter, drivstoff_satser, hms,
-- monteringsveiledninger). Den kan ikke skille en bug fra en admins BEVISSTE sletting av det
-- siste elementet - begge ser ut som "ikke-tom -> tom". To konkrete følger:
--   1. Montering: å slette den SISTE monteringsveiledningen ble vist som vellykket i appen, men
--      var tilbake etter omlasting, uten feilmelding. Bildene i Storage var likevel slettet
--      (egen, ikke-transaksjonell operasjon), så gjentatte forsøk kan etterlate en veiledning
--      uten bilder.
--   2. kontakter_slett (i bruk i produksjon i dag): å slette den SISTE kontakten/forhandleren
--      reverseres stille på samme måte.
--
-- Fiks: en transaksjonslokal markering 'app.tillat_tom_liste' (samme idiom som
-- 'app.pin_innlogging' i ansatte_beskytt_skriving_fn(): set_config(..., true) + current_setting
-- (..., true)). Settes den til '1' av en klarert funksjon i samme transaksjon, får en tomming
-- stå. Bare "tom liste"-grenen kan omgås; "feil type"-grenen (objekt/streng/JSON null/SQL NULL i
-- stedet for en liste) reverseres ALLTID - en feil type er alltid en bug.
--   - lagre_monteringsveiledninger(p_liste) (NY): erstatter klientens direkte update i
--     saveMonteringsveiledninger() (js/montering.js). Ingen admin-sjekk: speiler dagens bevisst
--     åpne skrivetilgang for kolonnen (UI-only admin-gating, samme nivå som saveGPS()), bare med
--     markeringen lagt til.
--   - kontakter_slett: byte-lik 20261001100000_kontakter_rpc_krever_admin.sql bortsett fra én
--     linje (set_config rett før update). KUN_ADMIN-sjekken er uendret.
--   - kontakter_upsert, kontakter_orgnr_batch_oppdater, kontaktperson-funksjonene og
--     portal_selgere_synk er IKKE rørt: de endrer/erstatter elementer eller kontaktpersoner inni
--     et element, og kan aldri gjøre selve kontakter-lista tom.
--   - utstyr_maler/drivstoff_satser/hms: ingen setter markeringen for dem i denne omgangen, så
--     beskyttelsen for dem er nøyaktig som før. Funn (bare rapportert, ikke rettet):
--       * utstyr_maler: NÅBAR. «✕» på hver mal (renderUtstyrMaler -> slettUtstyrMalIdx i
--         js/ansatte-utstyr.js) splicer lokalt og lagrer via saveInnstillinger() (generell
--         upsert). Slettes den siste malen, reverserer triggeren stille (vises som slettet til
--         omlasting). slettUtstyrMal(id) i samme fil har ingen kallere.
--       * drivstoff_satser: NÅBAR i triggeren på samme måte («✕» i renderDrivstoffSatser ->
--         slettDrivstoffSats i js/ordre-diverse.js -> saveInnstillinger()), men i praksis
--         uten virkning på sluttresultatet: core.js legger uansett inn standardsatsene
--         (Uten Mva, BOS) igjen ved innlasting når lista er tom.
--       * hms: ingen js/*.js skriver innstillinger.hms lenger (HMS flyttet til hms_*-tabeller
--         2026-10-30, se kommentar i js/ansatte-utstyr.js; saveInnstillinger() har ikke hms, og
--         ingen kaller hms_upsert). hms_upsert (20261022170000) finnes fortsatt i databasen,
--         men kan bare legge til/erstatte, aldri tømme.
--
-- Rekkefølge: denne migrasjonen FØR klienten (js/montering.js kaller den nye RPC-en; uten
-- migrasjonen feiler lagring av monteringsveiledninger med en konsollfeil og ingen endring).
-- Gammel klient mot ny database er ufarlig (den direkte update-en virker som før, bare uten
-- unntaket for siste veiledning).
--
-- Rollback (i denne rekkefølgen, etter at klienten er rullet tilbake):
--   1. create or replace function public.beskytt_innstillinger_lister_fn() ... - kjør
--      create-or-replace-blokken for funksjonen fra 20261123100000_monteringsveiledninger.sql
--      på nytt (IKKE alter table-linjene der).
--   2. create or replace function public.kontakter_slett(text) ... - kjør den fra
--      20261001100000_kontakter_rpc_krever_admin.sql på nytt (bare den funksjonen).
--   3. drop function if exists public.lagre_monteringsveiledninger(jsonb);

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
     and jsonb_array_length(new.utstyr_maler) = 0
     and coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then
    new.utstyr_maler := old.utstyr_maler;
  end if;

  if jsonb_array_length(coalesce(old.kontakter, '[]'::jsonb)) > 0
     and jsonb_typeof(new.kontakter) is distinct from 'array' then
    new.kontakter := old.kontakter;
  elsif jsonb_array_length(coalesce(old.kontakter, '[]'::jsonb)) > 0
     and jsonb_array_length(new.kontakter) = 0
     and coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then
    new.kontakter := old.kontakter;
  end if;

  if jsonb_array_length(coalesce(old.drivstoff_satser, '[]'::jsonb)) > 0
     and jsonb_typeof(new.drivstoff_satser) is distinct from 'array' then
    new.drivstoff_satser := old.drivstoff_satser;
  elsif jsonb_array_length(coalesce(old.drivstoff_satser, '[]'::jsonb)) > 0
     and jsonb_array_length(new.drivstoff_satser) = 0
     and coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then
    new.drivstoff_satser := old.drivstoff_satser;
  end if;

  if jsonb_array_length(coalesce(old.hms, '[]'::jsonb)) > 0
     and jsonb_typeof(new.hms) is distinct from 'array' then
    new.hms := old.hms;
  elsif jsonb_array_length(coalesce(old.hms, '[]'::jsonb)) > 0
     and jsonb_array_length(new.hms) = 0
     and coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then
    new.hms := old.hms;
  end if;

  if jsonb_array_length(coalesce(old.monteringsveiledninger, '[]'::jsonb)) > 0
     and jsonb_typeof(new.monteringsveiledninger) is distinct from 'array' then
    new.monteringsveiledninger := old.monteringsveiledninger;
  elsif jsonb_array_length(coalesce(old.monteringsveiledninger, '[]'::jsonb)) > 0
     and jsonb_array_length(new.monteringsveiledninger) = 0
     and coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then
    new.monteringsveiledninger := old.monteringsveiledninger;
  end if;

  return new;
end;
$$;

-- Lagrer hele lista av monteringsveiledninger (kalt fra saveMonteringsveiledninger() i
-- js/montering.js). Speiler saveGPS()-mønsteret (målrettet skriving av én kolonne), bare med
-- markeringen satt så admin kan slette den SISTE veiledningen. Ingen admin-sjekk: kolonnen er i
-- dag bevisst åpen for alle innloggede via RLS (UI-only admin-gating, se fil-headeren i
-- js/montering.js), og denne funksjonen skal ikke endre det. NB: security definer omgår RLS, så
-- et kall uten innlogget ansatt avvises eksplisitt (samme nivå som RLS på innstillinger i dag).
create or replace function public.lagre_monteringsveiledninger(p_liste jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not exists (select 1 from current_ansatt()) then
    raise exception 'IKKE_INNLOGGET';
  end if;
  perform set_config('app.tillat_tom_liste', '1', true);
  update innstillinger set monteringsveiledninger = coalesce(p_liste, '[]'::jsonb) where id = 1;
  -- Nullstill med en gang: markeringen gjelder ellers ut transaksjonen (via PostgREST er det
  -- bare dette ene kallet, men en annen transaksjon som kaller funksjonen skal ikke arve den).
  perform set_config('app.tillat_tom_liste', '', true);
end;
$$;
revoke all on function public.lagre_monteringsveiledninger(jsonb) from public, anon;
grant execute on function public.lagre_monteringsveiledninger(jsonb) to authenticated;

create or replace function public.kontakter_slett(p_kontakt_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ny jsonb;
begin
  if not exists (select 1 from current_ansatt() where rolle = 'admin') then
    raise exception 'KUN_ADMIN';
  end if;

  select coalesce(jsonb_agg(k), '[]'::jsonb)
  into v_ny
  from innstillinger, jsonb_array_elements(kontakter) k
  where innstillinger.id = 1 and k->>'id' != p_kontakt_id;

  perform set_config('app.tillat_tom_liste', '1', true);
  update innstillinger set kontakter = coalesce(v_ny, '[]'::jsonb) where id = 1;
  return v_ny;
end;
$$;
