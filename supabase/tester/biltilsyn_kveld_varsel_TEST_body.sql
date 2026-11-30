-- Test av 20261130100000_biltilsyn_kveld_varsel.sql (ny kolonne ordrer.biltilsyn_kveld_varslet) og av utvalget de to nye
-- sikkerhetsnettene i send-push (paaminnelser_sjekk) gjør: «i morgen»-spørringen og «glemt time»-spørringen, skrevet som SQL
-- med NØYAKTIG de samme filtrene som supabase-js-kallene i supabase/functions/send-push/index.ts.
-- ALLTID i en transaksjon som rulles tilbake: testen setter inn TEST-ordrer (id-prefiks ord_test_bts_, merke TESTBTS) og alt rulles
-- tilbake. Ingen UPDATE på ordrer (triggerne «ordre-push» m.fl. er AFTER UPDATE; ingen trigger på INSERT), så ingen varsler sendes.
-- Selve nullstillingen av flaggene skjer i klienten (test/biltilsyn-varslet-nullstilling.test.js), ikke i databasen.
-- Kjøring (fra rotmappen). Et SKRIVENDE steg (ALTER TABLE tar en kort lås på ordrer til rollback): bare etter Henriks ja, utenom arbeidstid:
--   ( echo "begin;"; cat supabase/migrations/20261130100000_biltilsyn_kveld_varsel.sql; cat supabase/tester/biltilsyn_kveld_varsel_TEST_body.sql; echo "rollback;" ) > "$TEMP/t.sql"
--   bash C:/w/med-las.sh npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --yes --file "$TEMP/t.sql"
-- Alle rader skal være OK. Etterpå: kolonnen finnes ikke (select count(*) from information_schema.columns where table_name='ordrer' and column_name='biltilsyn_kveld_varslet' = 0).

create temp table _res (n serial, navn text, ok boolean, info text);

do $test$
declare
  v_idag constant date := (now() at time zone 'Europe/Oslo')::date;
  v_imorgen constant date := (now() at time zone 'Europe/Oslo')::date + 1;
  v_ider text[];
begin
  -- B1: kolonnen
  insert into _res(navn, ok, info) select 'B1 kolonnen finnes: boolean, not null, default false',
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ordrer' and column_name = 'biltilsyn_kveld_varslet'
            and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false'),
    (select data_type || ' / ' || is_nullable || ' / ' || coalesce(column_default, 'null') from information_schema.columns
      where table_schema = 'public' and table_name = 'ordrer' and column_name = 'biltilsyn_kveld_varslet');

  -- B2: alle eksisterende rader har false (ingen varsler er «brukt opp» av migrasjonen)
  insert into _res(navn, ok, info) select 'B2 alle eksisterende ordrer har biltilsyn_kveld_varslet = false',
    not exists (select 1 from public.ordrer where biltilsyn_kveld_varslet), (select count(*)::text || ' rader' from public.ordrer);

  -- B3: biltilsyn_varslet er urørt (samme kolonne som før)
  insert into _res(navn, ok, info) select 'B3 biltilsyn_varslet finnes fortsatt (boolean, not null, default false)',
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ordrer' and column_name = 'biltilsyn_varslet'
            and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false'), null;

  -- Testrader. En rad uten biltilsyn_kveld_varslet i insert-en får default false.
  insert into public.ordrer (id, ordretype, kunde, chassis, merke, ordre_status, status, kun_ekstrautstyr, tid_biltilsynet, tid_biltilsynet_tid, tid_biltilsynet_sted)
  values
    ('ord_test_bts_imorgen',      'bil', 'TEST', 'TESTBTS0000000001', 'TESTBTS', 'paabegynt',      'aktiv',    false, v_imorgen,  '09:30', 'Tønsberg'),
    ('ord_test_bts_imorgen_utid', 'bil', 'TEST', 'TESTBTS0000000002', 'TESTBTS', 'paabegynt',      'aktiv',    false, v_imorgen,  null,    ''),
    ('ord_test_bts_glemt',        'bil', 'TEST', 'TESTBTS0000000003', 'TESTBTS', 'paabegynt',      'aktiv',    false, v_idag - 3, '10:00', 'Tønsberg'),
    ('ord_test_bts_glemt2',       'bil', 'TEST', 'TESTBTS0000000004', 'TESTBTS', 'klar_biltilsyn', 'aktiv',    false, v_idag - 1, '08:00', ''),
    ('ord_test_bts_vist',         'bil', 'TEST', 'TESTBTS0000000005', 'TESTBTS', 'vist_biltilsyn', 'aktiv',    false, v_idag - 3, '10:00', ''),
    ('ord_test_bts_klar',         'bil', 'TEST', 'TESTBTS0000000006', 'TESTBTS', 'klar_henting',   'aktiv',    false, v_idag - 3, '10:00', ''),
    ('ord_test_bts_hentet',       'bil', 'TEST', 'TESTBTS0000000007', 'TESTBTS', 'hentet',         'aktiv',    false, v_idag - 3, '10:00', ''),
    ('ord_test_bts_arkiv',        'bil', 'TEST', 'TESTBTS0000000008', 'TESTBTS', 'paabegynt',      'arkivert', false, v_idag - 3, '10:00', ''),
    ('ord_test_bts_kun',          'bil', 'TEST', 'TESTBTS0000000009', 'TESTBTS', 'paabegynt',      'aktiv',    true,  v_idag - 3, '10:00', ''),
    ('ord_test_bts_idag',         'bil', 'TEST', 'TESTBTS0000000010', 'TESTBTS', 'paabegynt',      'aktiv',    false, v_idag,     '13:00', ''),
    ('ord_test_bts_ingen',        'bil', 'TEST', 'TESTBTS0000000011', 'TESTBTS', 'paabegynt',      'aktiv',    false, null,       null,    '');
  insert into public.ordrer (id, ordretype, kunde, chassis, merke, ordre_status, status, tid_biltilsynet, tid_biltilsynet_tid)
  values ('ord_test_bts_lev', 'leveranse', 'TEST', 'TESTBTS0000000012', 'TESTBTS', 'lev_under_arbeid', 'aktiv', v_idag - 3, '10:00');
  insert into public.ordrer (id, ordretype, kunde, chassis, merke, ordre_status, status, tid_biltilsynet, tid_biltilsynet_tid, biltilsyn_kveld_varslet)
  values ('ord_test_bts_imorgen_varslet', 'bil', 'TEST', 'TESTBTS0000000013', 'TESTBTS', 'paabegynt', 'aktiv', v_imorgen, '11:00', true);

  -- B4: default på en ny rad
  insert into _res(navn, ok, info) select 'B4 ny rad uten verdi får biltilsyn_kveld_varslet = false',
    (select not biltilsyn_kveld_varslet from public.ordrer where id = 'ord_test_bts_imorgen'), null;

  -- B5: «i morgen»-spørringen (eq tid_biltilsynet = i morgen, eq biltilsyn_kveld_varslet = false, tid_biltilsynet_tid not null)
  select array_agg(id order by id) into v_ider from public.ordrer
   where id like 'ord_test_bts_%' and tid_biltilsynet = v_imorgen and biltilsyn_kveld_varslet = false and tid_biltilsynet_tid is not null;
  insert into _res(navn, ok, info) select 'B5 i morgen-spørringen velger bare ordren med time i morgen, klokkeslett og ikke varslet',
    v_ider = array['ord_test_bts_imorgen'], array_to_string(v_ider, ',');

  -- B6: «glemt»-spørringen (status aktiv, ordretype bil, kun_ekstrautstyr false, tid_biltilsynet < i dag, ordre_status utenfor de tre)
  select array_agg(id order by id) into v_ider from public.ordrer
   where id like 'ord_test_bts_%' and status = 'aktiv' and ordretype = 'bil' and kun_ekstrautstyr = false
     and tid_biltilsynet < v_idag and ordre_status not in ('vist_biltilsyn', 'klar_henting', 'hentet');
  insert into _res(navn, ok, info) select 'B6 glemt-spørringen velger bare de to glemte (ikke vist/klar/hentet/arkivert/leveranse/kun/i dag/uten time)',
    v_ider = array['ord_test_bts_glemt', 'ord_test_bts_glemt2'], array_to_string(v_ider, ',');

  -- B7: ordre_status er aldri null (ellers ville «not in» i PostgREST utelate raden stille)
  insert into _res(navn, ok, info) select 'B7 ordrer.ordre_status har ingen NULL-verdier i de ekte dataene',
    not exists (select 1 from public.ordrer where ordre_status is null and id not like 'ord_test_bts_%'), null;
end;
$test$;

select n, navn, case when ok then 'OK' else 'FEIL' end as resultat, info from _res order by n;
