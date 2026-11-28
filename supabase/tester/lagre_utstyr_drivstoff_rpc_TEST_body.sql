-- Test for 20261128120000_lagre_utstyr_drivstoff_rpc.sql (lagre_utstyr_maler, lagre_drivstoff_satser).
-- ÉN DO-blokk som ALLTID ender med en exception (meldingen er resultatet), så alt rulles tilbake.
-- Kjøres i samme transaksjon som migrasjonen (bare etter Henriks ja, utenom arbeidstid):
--   ( echo "begin;"; cat supabase/migrations/20261128120000_lagre_utstyr_drivstoff_rpc.sql; cat supabase/tester/lagre_utstyr_drivstoff_rpc_TEST_body.sql; echo "rollback;" ) > "$TEMP/t.sql"
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --yes --file "$TEMP/t.sql"
-- (Er migrasjonen alt kjørt, holder det å kjøre denne filen alene.)
-- Forventet: «TEST_OK (alt rullet tilbake): 17 kontroller bestått, 0 feil {}» (TEST_FEIL ellers).
-- IKKE kjørt (verken mot PGlite eller produksjon) da den ble skrevet.
-- Bruker en ekte admins og en ekte vanlig ansatts sesjon KUN som claims i transaksjonen. Skriver bare
-- syntetiske TEST-verdier i innstillinger (id 1), som rulles tilbake (Realtime ser ingenting før commit).
do $test$
declare
  v_admin record; v_ansatt record;
  v jsonb; feil text[] := '{}'; ok int := 0;
  en_um constant jsonb := '[{"id":"um_TEST_1","navn":"TEST - mal","biltype":"","punkter":["TEST"]}]';
  en_ds constant jsonb := '[{"id":"ds_TEST_1","navn":"TEST - sats","type":"bos","verdi":0}]';
  claims_admin text; claims_ansatt text;
begin
  select id, session_token into v_admin  from ansatte where aktiv and rolle = 'admin'  and session_token is not null order by id limit 1;
  select id, session_token into v_ansatt from ansatte where aktiv and rolle = 'ansatt' and session_token is not null and not flere_enheter order by id limit 1;
  if v_admin.id is null or v_ansatt.id is null then raise exception 'TEST_AVBRUTT: fant ikke admin/ansatt å teste med'; end if;
  -- logget_inn_at MÅ med (current_ansatt() i produksjon krever den; uten ga en forenklet lokal
  -- stub et falskt grønt resultat i tillat_tom_liste_markering_TEST_body.sql, se git-historikken der).
  claims_admin  := json_build_object('role','authenticated','ansatt_id',v_admin.id,'session_token',v_admin.session_token,'logget_inn_at',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;
  claims_ansatt := json_build_object('role','authenticated','ansatt_id',v_ansatt.id,'session_token',v_ansatt.session_token,'logget_inn_at',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;

  -- Kontroll av oppsettet: claimene gir faktisk en innlogget ansatt (ellers ville (i)/(ii) feilet
  -- med IKKE_INNLOGGET, men vi vil ha en tydelig melding).
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  if exists (select 1 from current_ansatt()) then ok := ok + 1; else feil := feil || '(oppsett) current_ansatt() er tom med admin-claims'::text; end if;
  reset role;

  -- (i) lagre_utstyr_maler('[]') tømmer en ikke-tom liste
  update innstillinger set utstyr_maler = en_um where id = 1;
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  perform lagre_utstyr_maler('[]'::jsonb);
  reset role;
  select utstyr_maler into v from innstillinger where id = 1;
  if v = '[]'::jsonb then ok := ok + 1; else feil := feil || ('(i) siste mal ble ikke slettet: ' || v::text); end if;
  if coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then ok := ok + 1;
  else feil := feil || '(i) markeringen sto igjen etter lagre_utstyr_maler'::text; end if;

  -- (i-b) vanlig lagring via RPC-en som vanlig ansatt
  perform set_config('request.jwt.claims', claims_ansatt, true);
  set local role authenticated;
  perform lagre_utstyr_maler(en_um);
  reset role;
  select utstyr_maler into v from innstillinger where id = 1;
  if v = en_um then ok := ok + 1; else feil := feil || ('(i-b) vanlig lagring av utstyr_maler feilet: ' || v::text); end if;

  -- (ii) lagre_drivstoff_satser('[]') tømmer en ikke-tom liste
  update innstillinger set drivstoff_satser = en_ds where id = 1;
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  perform lagre_drivstoff_satser('[]'::jsonb);
  reset role;
  select drivstoff_satser into v from innstillinger where id = 1;
  if v = '[]'::jsonb then ok := ok + 1; else feil := feil || ('(ii) siste sats ble ikke slettet: ' || v::text); end if;
  if coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then ok := ok + 1;
  else feil := feil || '(ii) markeringen sto igjen etter lagre_drivstoff_satser'::text; end if;

  -- (ii-b) vanlig lagring som vanlig ansatt
  perform set_config('request.jwt.claims', claims_ansatt, true);
  set local role authenticated;
  perform lagre_drivstoff_satser(en_ds);
  reset role;
  select drivstoff_satser into v from innstillinger where id = 1;
  if v = en_ds then ok := ok + 1; else feil := feil || ('(ii-b) vanlig lagring av drivstoff_satser feilet: ' || v::text); end if;

  -- (ii-c) RPC-ene rører bare sin egen kolonne
  update innstillinger set utstyr_maler = en_um, drivstoff_satser = en_ds where id = 1;
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  perform lagre_utstyr_maler('[]'::jsonb);
  reset role;
  select drivstoff_satser into v from innstillinger where id = 1;
  if v = en_ds then ok := ok + 1; else feil := feil || ('(ii-c) lagre_utstyr_maler endret drivstoff_satser: ' || v::text); end if;
  update innstillinger set utstyr_maler = en_um where id = 1;
  set local role authenticated;
  perform lagre_drivstoff_satser('[]'::jsonb);
  reset role;
  select utstyr_maler into v from innstillinger where id = 1;
  if v = en_um then ok := ok + 1; else feil := feil || ('(ii-c) lagre_drivstoff_satser endret utstyr_maler: ' || v::text); end if;

  -- (iii) rå update til [] UTEN markering reverseres fortsatt (utstyr_maler)
  perform set_config('app.tillat_tom_liste', '', true);
  update innstillinger set utstyr_maler = en_um where id = 1;
  update innstillinger set utstyr_maler = '[]'::jsonb where id = 1;
  select utstyr_maler into v from innstillinger where id = 1;
  if v = en_um then ok := ok + 1; else feil := feil || ('(iii) rå tømming av utstyr_maler ble ikke reversert: ' || v::text); end if;

  -- (iv) samme for drivstoff_satser
  update innstillinger set drivstoff_satser = en_ds where id = 1;
  update innstillinger set drivstoff_satser = '[]'::jsonb where id = 1;
  select drivstoff_satser into v from innstillinger where id = 1;
  if v = en_ds then ok := ok + 1; else feil := feil || ('(iv) rå tømming av drivstoff_satser ble ikke reversert: ' || v::text); end if;

  -- (iv-b) feil type via RPC-en reverseres (RPC-en kan ikke omgå "feil type"-grenen)
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  perform lagre_utstyr_maler('{"id":"TEST objekt"}'::jsonb);
  perform lagre_drivstoff_satser('"TEST streng"'::jsonb);
  reset role;
  select utstyr_maler into v from innstillinger where id = 1;
  if v = en_um then ok := ok + 1; else feil := feil || ('(iv-b) lagre_utstyr_maler fikk lagre et objekt: ' || v::text); end if;
  select drivstoff_satser into v from innstillinger where id = 1;
  if v = en_ds then ok := ok + 1; else feil := feil || ('(iv-b) lagre_drivstoff_satser fikk lagre en streng: ' || v::text); end if;

  -- (v) uten innlogget ansatt avvises begge
  perform set_config('request.jwt.claims', json_build_object('role','authenticated')::text, true);
  begin
    set local role authenticated;
    perform lagre_utstyr_maler('[]'::jsonb);
    reset role;
    feil := feil || '(v) lagre_utstyr_maler godtok kall uten innlogget ansatt'::text;
  exception when others then
    reset role;
    if sqlerrm like '%IKKE_INNLOGGET%' then ok := ok + 1; else feil := feil || ('(v) utstyr: feil melding: ' || sqlerrm); end if;
  end;
  begin
    set local role authenticated;
    perform lagre_drivstoff_satser('[]'::jsonb);
    reset role;
    feil := feil || '(v) lagre_drivstoff_satser godtok kall uten innlogget ansatt'::text;
  exception when others then
    reset role;
    if sqlerrm like '%IKKE_INNLOGGET%' then ok := ok + 1; else feil := feil || ('(v) drivstoff: feil melding: ' || sqlerrm); end if;
  end;

  -- (vi) anon har ikke EXECUTE, authenticated har
  if not has_function_privilege('anon', 'public.lagre_utstyr_maler(jsonb)', 'execute')
     and has_function_privilege('authenticated', 'public.lagre_utstyr_maler(jsonb)', 'execute') then ok := ok + 1;
  else feil := feil || '(vi) feil EXECUTE-rettigheter på lagre_utstyr_maler'::text; end if;
  if not has_function_privilege('anon', 'public.lagre_drivstoff_satser(jsonb)', 'execute')
     and has_function_privilege('authenticated', 'public.lagre_drivstoff_satser(jsonb)', 'execute') then ok := ok + 1;
  else feil := feil || '(vi) feil EXECUTE-rettigheter på lagre_drivstoff_satser'::text; end if;

  raise exception '% (alt rullet tilbake): % kontroller bestått, % feil %',
    case when coalesce(array_length(feil, 1), 0) = 0 then 'TEST_OK' else 'TEST_FEIL' end,
    ok, coalesce(array_length(feil, 1), 0), feil;
end $test$;
