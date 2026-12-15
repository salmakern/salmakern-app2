-- Test av 20261215100000_modell_dokumenter.sql («Tester og attester»: modell_dokumenter + privat bøtte modell-dokumenter).
-- ALLTID i en transaksjon som rulles tilbake: testen setter inn TEST-rader i modell_dokumenter og storage.objects (rulles tilbake),
-- og leser ansatte for å lage innloggingsutsagn (request.jwt.claims, samme mønster som pin_nodbrems_TEST_body.sql). Ingen ansatt endres.
-- Kallene gjøres som i PostgREST: databaserolle byttes til authenticated og claims settes, så RLS gjelder på ekte.
-- Kjøring (fra rotmappen). SKRIVENDE mot den delte databasen (create table, rullet tilbake): bare etter Henriks ja, og ALDRI uten
-- rollback-linjen:
--   ( echo "begin;"; cat supabase/migrations/20261215100000_modell_dokumenter.sql; cat supabase/tester/modell_dokumenter_TEST_body.sql; echo "rollback;" ) > "$TEMP/t.sql"
--   bash C:/w/med-las.sh npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --yes --file "$TEMP/t.sql"
-- Alle rader skal være OK. (IKKE kjørt mot produksjon da den ble skrevet, 15.12.2026.)

create temp table _res (n serial, navn text, ok boolean, info text);

-- Kjører én setning som p_rolle med claims; gir 'OK rader=<n>' eller feilmeldingen.
create function pg_temp._md_som(p_rolle text, p_claims jsonb, p_stmt text) returns text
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

-- Teller rader som p_rolle med claims ser (eller gir feilmeldingen).
create function pg_temp._md_tell(p_claims jsonb, p_sql text) returns text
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
  id1 constant text := 'mdok_1765790000001';
  id2 constant text := 'mdok_1765790000002';
begin
  select id, jsonb_build_object('role','authenticated','ansatt_id', id, 'session_token', coalesce(session_token,''), 'logget_inn_at', now()::text)
    into v_admin_id, c_admin from public.ansatte where aktiv and rolle = 'admin' and not flere_enheter order by id limit 1;
  select id, jsonb_build_object('role','authenticated','ansatt_id', id, 'session_token', coalesce(session_token,''), 'logget_inn_at', now()::text)
    into v_ans_id, c_ans from public.ansatte where aktiv and rolle = 'ansatt' and not flere_enheter order by id limit 1;
  insert into _res(navn, ok, info) values ('Forutsetning: fant en admin og en vanlig ansatt', v_admin_id is not null and v_ans_id is not null, format('admin=%s ansatt=%s', v_admin_id, v_ans_id));
  insert into _res(navn, ok, info) values ('Forutsetning: admin-claimene gir current_ansatt() med rolle admin',
    pg_temp._md_tell(c_admin, 'select 1 from current_ansatt() where rolle = ''admin''') = '1', null);

  -- M1-M4: admin kan opprette, lese, endre, og slette en kladd
  v := pg_temp._md_som('authenticated', c_admin, format($s$insert into public.modell_dokumenter (id, type, modell, data, opprettet_av) values (%L, 'styrketest', 'TEST - KIA EV9', '{"mp": 740}', 'TEST')$s$, id1));
  insert into _res(navn, ok, info) values ('M1 admin oppretter en kladd', v = 'OK rader=1', v);
  insert into _res(navn, ok, info) select 'M2 standardverdier: status kladd, pdf_storage_path null, oppdatert_at satt',
    status = 'kladd' and pdf_storage_path is null and oppdatert_at is not null, status from public.modell_dokumenter where id = id1;
  v := pg_temp._md_tell(c_admin, format('select 1 from public.modell_dokumenter where id = %L', id1));
  insert into _res(navn, ok, info) values ('M3 admin ser raden', v = '1', v);
  v := pg_temp._md_som('authenticated', c_admin, format($s$update public.modell_dokumenter set data = '{"mp": 800}' where id = %L$s$, id1));
  insert into _res(navn, ok, info) values ('M4 admin endrer data', v = 'OK rader=1', v);

  -- A1-A6: vanlig ansatt og uten ansatt-innlogging ser og endrer ingenting
  v := pg_temp._md_tell(c_ans, 'select 1 from public.modell_dokumenter');
  insert into _res(navn, ok, info) values ('A1 vanlig ansatt ser 0 rader', v = '0', v);
  v := pg_temp._md_tell(c_ingen, 'select 1 from public.modell_dokumenter');
  insert into _res(navn, ok, info) values ('A2 innlogget uten ansatt ser 0 rader', v = '0', v);
  v := pg_temp._md_som('authenticated', c_ans, format($s$insert into public.modell_dokumenter (id, type, modell) values (%L, 'airbagtest', 'TEST')$s$, id2));
  insert into _res(navn, ok, info) values ('A3 vanlig ansatt kan ikke opprette', v like '%row-level security%', v);
  v := pg_temp._md_som('authenticated', c_ans, format($s$update public.modell_dokumenter set modell = 'hacket' where id = %L$s$, id1));
  insert into _res(navn, ok, info) values ('A4 vanlig ansatt endrer 0 rader', v = 'OK rader=0', v);
  v := pg_temp._md_som('authenticated', c_ans, format($s$delete from public.modell_dokumenter where id = %L$s$, id1));
  insert into _res(navn, ok, info) values ('A5 vanlig ansatt sletter 0 rader', v = 'OK rader=0', v);
  v := pg_temp._md_som('anon', null, 'select 1 from public.modell_dokumenter');
  insert into _res(navn, ok, info) values ('A6 anon har ingen tilgang til tabellen', v like '%permission denied%', v);
  insert into _res(navn, ok, info) select 'A7 raden er uendret etter forsøkene', modell = 'TEST - KIA EV9' and data = '{"mp": 800}'::jsonb, modell from public.modell_dokumenter where id = id1;

  -- K1-K6: kontrollregler
  v := pg_temp._md_som('authenticated', c_admin, format($s$update public.modell_dokumenter set status = 'ferdig' where id = %L$s$, id1));
  insert into _res(navn, ok, info) values ('K1 ferdig uten pdf_storage_path avvises', v like '%modell_dokumenter_ferdig_har_pdf%', v);
  v := pg_temp._md_som('authenticated', c_admin, $s$insert into public.modell_dokumenter (id, type, modell) values ('mdok_1765790000003', 'egenerklaering', 'TEST')$s$);
  insert into _res(navn, ok, info) values ('K2 ukjent type avvises', v like '%check constraint%', v);
  v := pg_temp._md_som('authenticated', c_admin, $s$insert into public.modell_dokumenter (id, type, modell) values ('ord_1765790000004', 'styrketest', 'TEST')$s$);
  insert into _res(navn, ok, info) values ('K3 id som ikke er mdok_<ms> avvises', v like '%check constraint%', v);
  v := pg_temp._md_som('authenticated', c_admin, $s$insert into public.modell_dokumenter (id, type, modell) values ('mdok_1765790000005', 'styrketest', '   ')$s$);
  insert into _res(navn, ok, info) values ('K4 blank modell avvises', v like '%check constraint%', v);
  v := pg_temp._md_som('authenticated', c_admin, $s$insert into public.modell_dokumenter (id, type, modell, data) values ('mdok_1765790000006', 'styrketest', 'TEST', '[1,2]')$s$);
  insert into _res(navn, ok, info) values ('K5 data som ikke er et objekt avvises', v like '%check constraint%', v);
  v := pg_temp._md_som('authenticated', c_admin, $s$insert into public.modell_dokumenter (id, type, modell, status) values ('mdok_1765790000007', 'styrketest', 'TEST', 'arkivert')$s$);
  insert into _res(navn, ok, info) values ('K6 ukjent status avvises', v like '%check constraint%', v);

  -- F1-F3: ferdig dokument med PDF; kan ikke slettes, heller ikke av admin
  v := pg_temp._md_som('authenticated', c_admin, format($s$update public.modell_dokumenter set status = 'ferdig', pdf_storage_path = %L where id = %L$s$, id1 || '/test.pdf', id1));
  insert into _res(navn, ok, info) values ('F1 admin fullfører med pdf_storage_path', v = 'OK rader=1', v);
  v := pg_temp._md_som('authenticated', c_admin, format($s$delete from public.modell_dokumenter where id = %L$s$, id1));
  insert into _res(navn, ok, info) values ('F2 et ferdig dokument slettes ikke (0 rader, også for admin)', v = 'OK rader=0', v);
  insert into _res(navn, ok, info) select 'F3 det ferdige dokumentet står fortsatt', count(*) = 1, null from public.modell_dokumenter where id = id1;
  v := pg_temp._md_som('authenticated', c_admin, format($s$insert into public.modell_dokumenter (id, type, modell) values (%L, 'airbagtest', 'TEST - VW ID. Buzz')$s$, id2));
  v := pg_temp._md_som('authenticated', c_admin, format($s$delete from public.modell_dokumenter where id = %L$s$, id2));
  insert into _res(navn, ok, info) values ('F4 admin kan slette en kladd', v = 'OK rader=1', v);

  -- T1: oppdatert_at settes av databasen (en klient kan ikke sette et falskt tidspunkt)
  v := pg_temp._md_som('authenticated', c_admin, format($s$update public.modell_dokumenter set oppdatert_at = '2000-01-01' where id = %L$s$, id1));
  insert into _res(navn, ok, info) select 'T1 oppdatert_at overstyres av triggeren', oppdatert_at > '2001-01-01', oppdatert_at::text from public.modell_dokumenter where id = id1;

  -- S1-S4: bøtta er privat, og bare admin ser filene i den
  insert into _res(navn, ok, info) select 'S1 bøtta modell-dokumenter finnes og er PRIVAT', count(*) = 1, null from storage.buckets where id = 'modell-dokumenter' and public = false;
  -- Settes inn direkte (som eieren av testen); feiler det (manglende rettighet på storage.objects), sier S2 fra i stedet for å
  -- velte resten av testen.
  begin
    insert into storage.objects (bucket_id, name) values ('modell-dokumenter', id1 || '/TEST-fil.pdf');
  exception when others then
    insert into _res(navn, ok, info) values ('S2-forutsetning: kunne ikke sette inn en TEST-fil i storage.objects', false, sqlerrm);
  end;
  v := pg_temp._md_tell(c_admin, format($s$select 1 from storage.objects where bucket_id = 'modell-dokumenter' and name = %L$s$, id1 || '/TEST-fil.pdf'));
  insert into _res(navn, ok, info) values ('S2 admin ser filen i bøtta', v = '1', v);
  v := pg_temp._md_tell(c_ans, $s$select 1 from storage.objects where bucket_id = 'modell-dokumenter'$s$);
  insert into _res(navn, ok, info) values ('S3 vanlig ansatt ser 0 filer i bøtta (ingen annen regel slipper til)', v = '0', v);
  v := pg_temp._md_som('authenticated', c_ans, format($s$insert into storage.objects (bucket_id, name) values ('modell-dokumenter', %L)$s$, id1 || '/TEST-ansatt.pdf'));
  insert into _res(navn, ok, info) values ('S4 vanlig ansatt kan ikke laste opp', v like '%row-level security%', v);
end;
$test$;

select n, navn, case when ok then 'OK' else 'FEIL' end as resultat, info from _res order by n;
