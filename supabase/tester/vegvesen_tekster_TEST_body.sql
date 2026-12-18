-- Test av 20261218100000_vegvesen_tekster.sql (redigerbare Vegvesen-tekster, kravRader-nøkler).
-- ALLTID i en transaksjon som rulles tilbake: testen setter inn TEST-rader i vegvesen_tekster
-- (rulles tilbake). Ingen ansatt endres. Kallene gjøres som i PostgREST: databaserolle byttes til
-- authenticated og claims settes, så RLS gjelder på ekte (samme mønster som
-- modell_dokumenter_TEST_body.sql).
-- Kjøring (fra rotmappen). SKRIVENDE mot den delte databasen (create table, rullet tilbake): bare
-- etter Henriks ja, og ALDRI uten rollback-linjen:
--   ( echo "begin;"; cat supabase/migrations/20261218100000_vegvesen_tekster.sql; cat supabase/tester/vegvesen_tekster_TEST_body.sql; echo "rollback;" ) > "$TEMP/t.sql"
--   bash C:/w/med-las.sh npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --yes --file "$TEMP/t.sql"
-- Alle rader skal være OK.

create temp table _res (n serial, navn text, ok boolean, info text);

create function pg_temp._vt_som(p_rolle text, p_claims jsonb, p_stmt text) returns text
language plpgsql as $f$
declare v_n int; v_ut text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_rolle);
  begin
    execute p_stmt;
    get diagnostics v_n = row_count;
    v_ut := 'OK rader=' || v_n;
  exception when others then
    v_ut := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_ut;
end;
$f$;

create function pg_temp._vt_tell(p_claims jsonb, p_sql text) returns text
language plpgsql as $f$
declare v bigint; v_ut text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute 'set local role authenticated';
  begin
    execute 'select count(*) from (' || p_sql || ') x' into v;
    v_ut := v::text;
  exception when others then
    v_ut := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_ut;
end;
$f$;

do $test$
declare
  c_admin jsonb; c_ans jsonb; c_ingen jsonb := '{"role":"authenticated"}'::jsonb;
  v text; v_admin_id bigint; v_ans_id bigint;
  nokkel1 constant text := 'fab_krav_test_0_3';
begin
  select id, jsonb_build_object('role','authenticated','ansatt_id', id, 'session_token', coalesce(session_token,''), 'logget_inn_at', now()::text)
    into v_admin_id, c_admin from public.ansatte where aktiv and rolle = 'admin' and not flere_enheter order by id limit 1;
  select id, jsonb_build_object('role','authenticated','ansatt_id', id, 'session_token', coalesce(session_token,''), 'logget_inn_at', now()::text)
    into v_ans_id, c_ans from public.ansatte where aktiv and rolle = 'ansatt' and not flere_enheter order by id limit 1;
  insert into _res(navn, ok, info) values ('Forutsetning: fant en admin og en vanlig ansatt', v_admin_id is not null and v_ans_id is not null, format('admin=%s ansatt=%s', v_admin_id, v_ans_id));

  -- M1-M3: admin kan opprette, lese og endre en overstyring
  v := pg_temp._vt_som('authenticated', c_admin, format($s$insert into public.vegvesen_tekster (nokkel, tekst, oppdatert_av) values (%L, 'TEST - Annex 7 og 8', 'TEST')$s$, nokkel1));
  insert into _res(navn, ok, info) values ('M1 admin oppretter en overstyring', v = 'OK rader=1', v);
  v := pg_temp._vt_tell(c_admin, format('select 1 from public.vegvesen_tekster where nokkel = %L', nokkel1));
  insert into _res(navn, ok, info) values ('M2 admin ser raden', v = '1', v);
  v := pg_temp._vt_som('authenticated', c_admin, format($s$update public.vegvesen_tekster set tekst = 'TEST - rettet' where nokkel = %L$s$, nokkel1));
  insert into _res(navn, ok, info) values ('M3 admin endrer teksten', v = 'OK rader=1', v);

  -- A1-A5: vanlig ansatt LESER (dokumentgenerering kjører for alle roller), men kan ikke skrive
  v := pg_temp._vt_tell(c_ans, format('select 1 from public.vegvesen_tekster where nokkel = %L', nokkel1));
  insert into _res(navn, ok, info) values ('A1 vanlig ansatt SER raden (lesing er ikke admin-only)', v = '1', v);
  v := pg_temp._vt_tell(c_ingen, 'select 1 from public.vegvesen_tekster');
  insert into _res(navn, ok, info) values ('A2 innlogget uten ansatt ser 0 rader', v = '0', v);
  v := pg_temp._vt_som('authenticated', c_ans, $s$insert into public.vegvesen_tekster (nokkel, tekst) values ('fab_krav_test_9_9', 'hacket')$s$);
  insert into _res(navn, ok, info) values ('A3 vanlig ansatt kan ikke opprette', v like '%row-level security%', v);
  v := pg_temp._vt_som('authenticated', c_ans, format($s$update public.vegvesen_tekster set tekst = 'hacket' where nokkel = %L$s$, nokkel1));
  insert into _res(navn, ok, info) values ('A4 vanlig ansatt endrer 0 rader', v = 'OK rader=0', v);
  v := pg_temp._vt_som('authenticated', c_ans, format($s$delete from public.vegvesen_tekster where nokkel = %L$s$, nokkel1));
  insert into _res(navn, ok, info) values ('A5 vanlig ansatt sletter 0 rader', v = 'OK rader=0', v);
  v := pg_temp._vt_som('anon', null, 'select 1 from public.vegvesen_tekster');
  insert into _res(navn, ok, info) values ('A6 anon har ingen tilgang til tabellen', v like '%permission denied%', v);
  insert into _res(navn, ok, info) select 'A7 raden er uendret etter forsøkene', tekst = 'TEST - rettet', tekst from public.vegvesen_tekster where nokkel = nokkel1;

  -- K1-K3: kontrollregler
  v := pg_temp._vt_som('authenticated', c_admin, $s$insert into public.vegvesen_tekster (nokkel, tekst) values ('Ugyldig Nøkkel', 'TEST')$s$);
  insert into _res(navn, ok, info) values ('K1 nøkkel med store bokstaver/mellomrom avvises', v like '%check constraint%', v);
  v := pg_temp._vt_som('authenticated', c_admin, $s$insert into public.vegvesen_tekster (nokkel, tekst) values ('fab_krav_test_1_1', '   ')$s$);
  insert into _res(navn, ok, info) values ('K2 blank tekst avvises', v like '%check constraint%', v);
  v := pg_temp._vt_som('authenticated', c_admin, format($s$insert into public.vegvesen_tekster (nokkel, tekst) values (%L, 'duplikat')$s$, nokkel1));
  insert into _res(navn, ok, info) values ('K3 samme nøkkel to ganger avvises (primary key)', v like '%duplicate key%', v);
  v := pg_temp._vt_som('authenticated', c_admin, $s$insert into public.vegvesen_tekster (nokkel, tekst) values ('fab_krav_kia-ev9_0_3', 'TEST - bindestrek i modell-slugen er lov')$s$);
  insert into _res(navn, ok, info) values ('K4 en nøkkel med bindestrek (modell-slug) godtas', v = 'OK rader=1', v);
  v := pg_temp._vt_som('authenticated', c_admin, $s$delete from public.vegvesen_tekster where nokkel = 'fab_krav_kia-ev9_0_3'$s$);
  insert into _res(navn, ok, info) values ('K4-opprydding: slettet igjen', v = 'OK rader=1', v);

  -- T1: oppdatert_at settes av databasen
  v := pg_temp._vt_som('authenticated', c_admin, format($s$update public.vegvesen_tekster set oppdatert_at = '2000-01-01' where nokkel = %L$s$, nokkel1));
  insert into _res(navn, ok, info) select 'T1 oppdatert_at overstyres av triggeren', oppdatert_at > '2001-01-01', oppdatert_at::text from public.vegvesen_tekster where nokkel = nokkel1;

  -- D1: admin kan slette en overstyring (tilbake til standardtekst i koden)
  v := pg_temp._vt_som('authenticated', c_admin, format($s$delete from public.vegvesen_tekster where nokkel = %L$s$, nokkel1));
  insert into _res(navn, ok, info) values ('D1 admin kan slette en overstyring', v = 'OK rader=1', v);
end;
$test$;

select n, navn, case when ok then 'OK' else 'FEIL' end as resultat, info from _res order by n;
