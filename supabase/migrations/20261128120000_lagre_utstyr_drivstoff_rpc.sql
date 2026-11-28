-- IKKE KJØRT ENNÅ (skrevet 2026-11-28, kjøres etter Henriks eget ja:
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --file <denne filen>).
-- Test FØRST i rullet-tilbake transaksjon: supabase/tester/lagre_utstyr_drivstoff_rpc_TEST_body.sql.
--
-- Bakgrunn: oppfølging av 20261128100000_tillat_tom_liste_markering.sql (kjørt 2026-11-28).
-- Beskyttelsestriggeren beskytt_innstillinger_lister reverserer STILLE en oppdatering som tømmer
-- en ikke-tom liste i innstillinger, med mindre markeringen app.tillat_tom_liste er satt i samme
-- transaksjon. Den forrige migrasjonen ga markeringen til monteringsveiledninger
-- (lagre_monteringsveiledninger) og kontakter (kontakter_slett). Triggeren sjekker allerede
-- markeringen for utstyr_maler og drivstoff_satser, men ingen klient satte den for dem:
--   * utstyr_maler: «✕» på den SISTE malen (slettUtstyrMalIdx i js/ansatte-utstyr.js) ble vist
--     som slettet, men var tilbake etter omlasting, uten feilmelding.
--   * drivstoff_satser: samme for den siste satsen (slettDrivstoffSats i js/ordre-diverse.js);
--     i praksis legger core.js uansett inn standardsatsene igjen når lista er tom.
--
-- Fiks: to nye funksjoner, nøyaktig samme form som lagre_monteringsveiledninger:
--   - lagre_utstyr_maler(p_liste)     skriver KUN utstyr_maler.
--   - lagre_drivstoff_satser(p_liste) skriver KUN drivstoff_satser.
-- Ingen admin-sjekk: speiler dagens bevisst åpne skrivetilgang for kolonnene (alle innloggede
-- ansatte kunne skrive dem via den generelle upserten). NB: security definer omgår RLS, så et
-- kall uten innlogget ansatt avvises eksplisitt (IKKE_INNLOGGET). "Feil type"-grenen i triggeren
-- (objekt/streng/null i stedet for liste) reverseres fortsatt ALLTID, også via disse funksjonene.
-- beskytt_innstillinger_lister_fn() er IKKE rørt. Klienten (saveUtstyrMaler()/saveDrivstoffSatser()
-- i js/ansatte-utstyr.js, sw.js v120) tar ut de to kolonnene av den generelle upserten, som er
-- omdøpt til saveBiltilsynReisetider() og nå bare skriver biltilsyn_reisetider.
--
-- Rekkefølge: denne migrasjonen FØR klienten (uten den feiler lagring av utstyrsmaler og
-- drivstoffsatser med en konsollfeil og ingen endring). Gammel klient mot ny database er ufarlig
-- (den generelle upserten virker som før, bare uten unntaket for siste mal/sats).
--
-- Rollback (etter at klienten er rullet tilbake):
--   drop function if exists public.lagre_utstyr_maler(jsonb);
--   drop function if exists public.lagre_drivstoff_satser(jsonb);

create or replace function public.lagre_utstyr_maler(p_liste jsonb)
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
  update innstillinger set utstyr_maler = coalesce(p_liste, '[]'::jsonb) where id = 1;
  -- Nullstill med en gang: markeringen gjelder ellers ut transaksjonen.
  perform set_config('app.tillat_tom_liste', '', true);
end;
$$;
revoke all on function public.lagre_utstyr_maler(jsonb) from public, anon;
grant execute on function public.lagre_utstyr_maler(jsonb) to authenticated;

create or replace function public.lagre_drivstoff_satser(p_liste jsonb)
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
  update innstillinger set drivstoff_satser = coalesce(p_liste, '[]'::jsonb) where id = 1;
  perform set_config('app.tillat_tom_liste', '', true);
end;
$$;
revoke all on function public.lagre_drivstoff_satser(jsonb) from public, anon;
grant execute on function public.lagre_drivstoff_satser(jsonb) to authenticated;
