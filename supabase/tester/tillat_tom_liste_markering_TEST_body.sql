-- Test for 20261128100000_tillat_tom_liste_markering.sql (markeringen app.tillat_tom_liste i
-- beskytt_innstillinger_lister_fn(), ny lagre_monteringsveiledninger, kontakter_slett med markering).
-- ÉN DO-blokk som ALLTID ender med en exception (meldingen er resultatet), så alt rulles tilbake.
-- Kjøres i samme transaksjon som migrasjonen (bare etter Henriks ja, utenom arbeidstid):
--   ( echo "begin;"; cat supabase/migrations/20261128100000_tillat_tom_liste_markering.sql; cat supabase/tester/tillat_tom_liste_markering_TEST_body.sql; echo "rollback;" ) > "$TEMP/t.sql"
--   npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --yes --file "$TEMP/t.sql"
-- (Er migrasjonen alt kjørt, holder det å kjøre denne filen alene.)
-- Forventet: «TEST_OK (alt rullet tilbake): 18 kontroller bestått, 0 feil {}» (TEST_FEIL ellers).
-- Kjørt mot PGlite 2026-11-28 med stubbet ansatte/current_ansatt()/innstillinger: 18/18 OK; kalibrert
-- med den gamle triggeren (fra 20261123100000) gir (i), (ii) og (iv-c) feil. IKKE kjørt mot produksjon.
-- Bruker en ekte admins og en ekte vanlig ansatts sesjon KUN som claims i transaksjonen. Skriver bare
-- syntetiske TEST-verdier i innstillinger (id 1), som rulles tilbake (Realtime ser ingenting før commit).
do $test$
declare
  v_admin record; v_ansatt record;
  v jsonb; n int; feil text[] := '{}'; ok int := 0;
  en_mv constant jsonb := '[{"id":"mv_TEST_1","modell":"TEST modell","tittel":"","steg":[]}]';
  en_k  constant jsonb := '[{"id":"k_TEST_tom_1","navn":"TEST - tom liste","kontaktpersoner":[]}]';
  claims_admin text; claims_ansatt text;
begin
  select id, session_token into v_admin  from ansatte where aktiv and rolle = 'admin'  and session_token is not null order by id limit 1;
  select id, session_token into v_ansatt from ansatte where aktiv and rolle = 'ansatt' and session_token is not null and not flere_enheter order by id limit 1;
  if v_admin.id is null or v_ansatt.id is null then raise exception 'TEST_AVBRUTT: fant ikke admin/ansatt å teste med'; end if;
  -- logget_inn_at MÅ med (current_ansatt() i produksjon krever den siden nødbrems-migrasjonen,
  -- se CLAUDE.md "PIN-nødbrems" - en PGlite-stub av current_ansatt() uten dette kravet ga et
  -- falskt grønt resultat lokalt, fanget da testen faktisk ble kjørt mot ekte produksjon).
  claims_admin  := json_build_object('role','authenticated','ansatt_id',v_admin.id,'session_token',v_admin.session_token,'logget_inn_at',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;
  claims_ansatt := json_build_object('role','authenticated','ansatt_id',v_ansatt.id,'session_token',v_ansatt.session_token,'logget_inn_at',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text;

  -- (i) lagre_monteringsveiledninger('[]') tømmer en ikke-tom liste (fiksen virker)
  update innstillinger set monteringsveiledninger = en_mv where id = 1;
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  perform lagre_monteringsveiledninger('[]'::jsonb);
  reset role;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = '[]'::jsonb then ok := ok + 1; else feil := feil || ('(i) siste veiledning ble ikke slettet: ' || v::text); end if;
  -- markeringen skal være nullstilt etter kallet
  if coalesce(current_setting('app.tillat_tom_liste', true), '') != '1' then ok := ok + 1;
  else feil := feil || '(i) markeringen sto igjen etter lagre_monteringsveiledninger'::text; end if;

  -- (i-b) en vanlig, ikke-tom lagring via RPC-en virker (og fungerer for en vanlig ansatt, som RLS i dag)
  perform set_config('request.jwt.claims', claims_ansatt, true);
  set local role authenticated;
  perform lagre_monteringsveiledninger(en_mv);
  reset role;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = en_mv then ok := ok + 1; else feil := feil || ('(i-b) vanlig lagring via RPC feilet: ' || v::text); end if;

  -- (i-c) uten innlogget ansatt avvises RPC-en
  perform set_config('request.jwt.claims', json_build_object('role','authenticated')::text, true);
  begin
    set local role authenticated;
    perform lagre_monteringsveiledninger('[]'::jsonb);
    reset role;
    feil := feil || '(i-c) lagre_monteringsveiledninger godtok kall uten innlogget ansatt'::text;
  exception when others then
    reset role;
    if sqlerrm like '%IKKE_INNLOGGET%' then ok := ok + 1; else feil := feil || ('(i-c) feil melding: ' || sqlerrm); end if;
  end;

  -- (ii) kontakter_slett på den SISTE kontakten gir tom liste
  update innstillinger set kontakter = en_k where id = 1;
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  v := kontakter_slett('k_TEST_tom_1');
  reset role;
  if v = '[]'::jsonb then ok := ok + 1; else feil := feil || ('(ii) returverdi ikke tom: ' || coalesce(v::text, 'NULL')); end if;
  select kontakter into v from innstillinger where id = 1;
  if v = '[]'::jsonb then ok := ok + 1; else feil := feil || ('(ii) siste kontakt ble ikke slettet: ' || v::text); end if;

  -- (ii-b) KUN_ADMIN gjelder fortsatt
  update innstillinger set kontakter = en_k where id = 1;
  perform set_config('request.jwt.claims', claims_ansatt, true);
  begin
    set local role authenticated;
    perform kontakter_slett('k_TEST_tom_1');
    reset role;
    feil := feil || '(ii-b) kontakter_slett godtok en vanlig ansatt'::text;
  exception when others then
    reset role;
    if sqlerrm like '%KUN_ADMIN%' then ok := ok + 1; else feil := feil || ('(ii-b) feil melding: ' || sqlerrm); end if;
  end;

  -- kontakter_slett nullstiller ikke markeringen selv (bevisst byte-lik med én linje lagt til;
  -- via PostgREST slutter transaksjonen rett etter). Nullstill her før rå-testene.
  perform set_config('app.tillat_tom_liste', '', true);

  -- (iii) rå update til [] UTEN markering reverseres fortsatt (monteringsveiledninger)
  update innstillinger set monteringsveiledninger = en_mv where id = 1;
  update innstillinger set monteringsveiledninger = '[]'::jsonb where id = 1;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = en_mv then ok := ok + 1; else feil := feil || ('(iii) rå tømming av monteringsveiledninger ble ikke reversert: ' || v::text); end if;

  -- (iv) rå update til [] UTEN markering reverseres fortsatt (kontakter)
  select kontakter into v from innstillinger where id = 1;
  if v != en_k then feil := feil || '(iv) oppsett: kontakter er ikke testraden'::text; end if;
  update innstillinger set kontakter = '[]'::jsonb where id = 1;
  select kontakter into v from innstillinger where id = 1;
  if v = en_k then ok := ok + 1; else feil := feil || ('(iv) rå tømming av kontakter ble ikke reversert: ' || v::text); end if;

  -- (iv-b) de tre andre listene: rå tømming reverseres fortsatt
  update innstillinger set utstyr_maler = '[{"id":"um_TEST"}]', drivstoff_satser = '[{"id":"ds_TEST"}]', hms = '[{"id":"hms_TEST"}]' where id = 1;
  update innstillinger set utstyr_maler = '[]', drivstoff_satser = '[]', hms = '[]' where id = 1;
  select count(*) into n from innstillinger where id = 1
    and utstyr_maler = '[{"id":"um_TEST"}]' and drivstoff_satser = '[{"id":"ds_TEST"}]' and hms = '[{"id":"hms_TEST"}]';
  if n = 1 then ok := ok + 1; else feil := feil || '(iv-b) rå tømming av utstyr_maler/drivstoff_satser/hms ble ikke reversert'::text; end if;

  -- (iv-c) markeringen virker også for de tre andre (triggeren er lik for alle fem), men ingen
  -- klientkode setter den for dem; bekrefter bare at grenen oppfører seg som beskrevet.
  perform set_config('app.tillat_tom_liste', '1', true);
  update innstillinger set utstyr_maler = '[]' where id = 1;
  select count(*) into n from innstillinger where id = 1 and utstyr_maler = '[]'::jsonb;
  if n = 1 then ok := ok + 1; else feil := feil || '(iv-c) markeringen slapp ikke gjennom tømming av utstyr_maler'::text; end if;

  -- (v) feil type reverseres ALLTID, også med markeringen satt (markeringen er fortsatt '1' her)
  update innstillinger set monteringsveiledninger = '"TEST streng"'::jsonb where id = 1;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = en_mv then ok := ok + 1; else feil := feil || ('(v) streng i monteringsveiledninger ble godtatt med markering: ' || v::text); end if;
  update innstillinger set monteringsveiledninger = '{"id":"TEST objekt"}'::jsonb where id = 1;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = en_mv then ok := ok + 1; else feil := feil || ('(v) objekt i monteringsveiledninger ble godtatt med markering: ' || v::text); end if;
  update innstillinger set kontakter = '{"id":"TEST objekt"}'::jsonb where id = 1;
  select kontakter into v from innstillinger where id = 1;
  if v = en_k then ok := ok + 1; else feil := feil || ('(v) objekt i kontakter ble godtatt med markering: ' || v::text); end if;
  update innstillinger set kontakter = 'null'::jsonb where id = 1;
  select kontakter into v from innstillinger where id = 1;
  if v = en_k then ok := ok + 1; else feil := feil || ('(v) JSON null i kontakter ble godtatt med markering: ' || coalesce(v::text, 'NULL')); end if;
  -- og uten markering
  perform set_config('app.tillat_tom_liste', '', true);
  update innstillinger set monteringsveiledninger = '"TEST streng"'::jsonb where id = 1;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = en_mv then ok := ok + 1; else feil := feil || ('(v) streng i monteringsveiledninger ble godtatt uten markering: ' || v::text); end if;

  -- (vi) lagre_monteringsveiledninger med feil type: triggeren reverserer (RPC-en kan ikke omgå den)
  perform set_config('request.jwt.claims', claims_admin, true);
  set local role authenticated;
  perform lagre_monteringsveiledninger('{"id":"TEST objekt"}'::jsonb);
  reset role;
  select monteringsveiledninger into v from innstillinger where id = 1;
  if v = en_mv then ok := ok + 1; else feil := feil || ('(vi) RPC-en fikk lagre et objekt: ' || v::text); end if;

  -- (vii) anon kan ikke kalle lagre_monteringsveiledninger
  if not has_function_privilege('anon', 'public.lagre_monteringsveiledninger(jsonb)', 'execute')
     and has_function_privilege('authenticated', 'public.lagre_monteringsveiledninger(jsonb)', 'execute') then ok := ok + 1;
  else feil := feil || '(vii) feil EXECUTE-rettigheter på lagre_monteringsveiledninger'::text; end if;

  raise exception '% (alt rullet tilbake): % kontroller bestått, % feil %',
    case when coalesce(array_length(feil, 1), 0) = 0 then 'TEST_OK' else 'TEST_FEIL' end,
    ok, coalesce(array_length(feil, 1), 0), feil;
end $test$;
