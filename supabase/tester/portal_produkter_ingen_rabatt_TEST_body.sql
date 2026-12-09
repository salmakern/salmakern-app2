-- Test av 20261209100000_portal_produkter_ingen_rabatt.sql (kolonnen ingen_rabatt + portal_produkter_synk som lagrer den).
-- ALLTID i en transaksjon som rulles tilbake (begin; migrasjon; denne fila; den eldre testen; rollback;):
--   (echo "begin;"; cat supabase/migrations/20261209100000_portal_produkter_ingen_rabatt.sql; cat supabase/tester/portal_produkter_ingen_rabatt_TEST_body.sql; \
--    echo "rollback;") > "$TEMP/t.sql"
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --yes --file "$TEMP/t.sql"
-- I1-I4 og I7 FEILER mot funksjonen fra 20261201100000 (den kjenner ikke feltet, så alt blir false) - det er meningen.
create temp table _res_ir (n serial, navn text, ok boolean, info text);

do $test$
declare
  r jsonb;
  -- Samme 521 som tillegg på to modeller: true på EV9, false på Rexton (Henriks sak 9.12). Pluss en rad uten feltet, og en løsning/variant
  -- som (ulovlig) sender true.
  v jsonb := '[
    {"portal_id":"v_IR_ev9","type":"variant","modell_slug":"TEST-ev9","modell_navn":"TEST EV9","produktnummer":"500","fiken_nummer":"500","nummer_status":"ok","navn":"Standard","app_rolle":"ombygging","ingen_rabatt":true},
    {"portal_id":"t_IR_ev9_521","type":"tillegg","modell_slug":"TEST-ev9","variant_portal_id":"v_IR_ev9","produktnummer":"521","fiken_nummer":"521","nummer_status":"ok","navn":"Hengerfeste","ingen_rabatt":true},
    {"portal_id":"t_IR_ev9_502","type":"tillegg","modell_slug":"TEST-ev9","variant_portal_id":"v_IR_ev9","produktnummer":"502","fiken_nummer":"502","nummer_status":"ok","navn":"180","ingen_rabatt":false},
    {"portal_id":"l_IR_ev9","type":"losning","modell_slug":"TEST-ev9","variant_portal_id":"v_IR_ev9","produktnummer":"9","fiken_nummer":"9","nummer_status":"ok","navn":"Løsning","ingen_rabatt":true},
    {"portal_id":"v_IR_rex","type":"variant","modell_slug":"TEST-rexton","modell_navn":"TEST Rexton","produktnummer":"2400","fiken_nummer":"2400","nummer_status":"ok","navn":"Standard","app_rolle":"ombygging"},
    {"portal_id":"t_IR_rex_521","type":"tillegg","modell_slug":"TEST-rexton","variant_portal_id":"v_IR_rex","produktnummer":"521","fiken_nummer":"521","nummer_status":"ok","navn":"Hengerfeste","ingen_rabatt":false},
    {"portal_id":"t_IR_rex_uten","type":"tillegg","modell_slug":"TEST-rexton","variant_portal_id":"v_IR_rex","produktnummer":"2406","fiken_nummer":"2406","nummer_status":"ok","navn":"Matte"}
  ]';
begin
  insert into _res_ir(navn, ok, info) values ('I0 kolonnen finnes: boolean not null default false',
    (select data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false' from information_schema.columns
      where table_schema = 'public' and table_name = 'portal_produkter' and column_name = 'ingen_rabatt'), null);

  r := portal_produkter_synk(v);
  insert into _res_ir values (default, 'I1 synk lagrer alle 7 rader', (r->>'rader')::int = 7, r::text);
  insert into _res_ir values (default, 'I2 samme 521: true på EV9, false på Rexton (per modell, ikke per nummer)',
    (select ingen_rabatt from portal_produkter where portal_id = 't_IR_ev9_521')
    and not (select ingen_rabatt from portal_produkter where portal_id = 't_IR_rex_521'),
    (select string_agg(portal_id || '=' || ingen_rabatt, ' ' order by portal_id) from portal_produkter));
  insert into _res_ir values (default, 'I3 tillegg uten feltet (eldre portal) blir false, ikke avvist',
    not (select ingen_rabatt from portal_produkter where portal_id = 't_IR_rex_uten'), null);
  insert into _res_ir values (default, 'I4 variant og løsning med true tvinges til false (bare et tillegg kan ha ingen rabatt)',
    not (select ingen_rabatt from portal_produkter where portal_id = 'v_IR_ev9')
    and not (select ingen_rabatt from portal_produkter where portal_id = 'l_IR_ev9'), null);
  insert into _res_ir values (default, 'I5 false står som false', not (select ingen_rabatt from portal_produkter where portal_id = 't_IR_ev9_502'), null);

  -- JSON null (portalen skal aldri sende det, men det skal aldri stoppe synken)
  r := portal_produkter_synk(jsonb_set(v, '{1,ingen_rabatt}', 'null'));
  insert into _res_ir values (default, 'I6 ingen_rabatt: null gir false og stopper ikke synken',
    (r->>'rader')::int = 7 and not (select ingen_rabatt from portal_produkter where portal_id = 't_IR_ev9_521'), r::text);

  -- Ny henting der Henrik har krysset av: verdien følger portalen (hele lista byttes ut).
  r := portal_produkter_synk(v);
  insert into _res_ir values (default, 'I7 ny henting med true setter den igjen',
    (select ingen_rabatt from portal_produkter where portal_id = 't_IR_ev9_521'), null);

  -- De eksisterende reglene (velges_nar, bilde_url, pris_kr) virker fortsatt i samme kall.
  r := portal_produkter_synk(jsonb_set(jsonb_set(v, '{1,velges_nar}', '["Hengerfeste"]'), '{1,pris_kr}', '9000'));
  insert into _res_ir values (default, 'I8 velges_nar og pris_kr lagres fortsatt sammen med ingen_rabatt',
    (select velges_nar = '["Hengerfeste"]'::jsonb and pris_kr = 9000 and ingen_rabatt from portal_produkter where portal_id = 't_IR_ev9_521'), null);

  begin perform portal_produkter_synk(jsonb_set(v, '{1,velges_nar}', '"tekst"'));
    insert into _res_ir values (default, 'I9 ugyldig velges_nar avvises fortsatt (valideringen er uendret)', false, 'ingen feil');
  exception when others then insert into _res_ir values (default, 'I9 ugyldig velges_nar avvises fortsatt (valideringen er uendret)', sqlerrm = 'UGYLDIG_INPUT', sqlerrm); end;
  insert into _res_ir values (default, 'I10 lista står urørt etter avvist kall (ingen_rabatt beholdt)',
    (select ingen_rabatt from portal_produkter where portal_id = 't_IR_ev9_521') and (select count(*) from portal_produkter) = 7, null);

  insert into _res_ir values (default, 'I11 rettighetene er uendret: bare service_role kan synke',
    has_function_privilege('service_role', 'public.portal_produkter_synk(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.portal_produkter_synk(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.portal_produkter_synk(jsonb)', 'execute'), null);
end;
$test$;

select navn, ok, info from _res_ir order by n;
