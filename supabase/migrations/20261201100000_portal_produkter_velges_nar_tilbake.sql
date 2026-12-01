-- Retter en regresjon (nattens QA 1.12.2026: 0 av 138 rader i portal_produkter hadde «velges når»-regler, mot 16 den 17.11).
-- 20261120100000_portal_produkter_bilde_pris.sql erstattet portal_produkter_synk(p jsonb) for å legge til bilde_url/pris_kr, men bygget
-- på versjonen fra 20261117230000 og mistet dermed velges_nar-håndteringen fra 20261118100000_skal_paa_bilen.sql. Kolonnen
-- portal_produkter.velges_nar står fortsatt (jsonb not null default '[]'), men var ikke med i INSERT, så hver henting ga tom liste på alle
-- rader, og «Skal på bilen» (trinn 3) valgte da ingen tillegg ut fra sjekklista. Edge-funksjonen hent-produkter-fra-portalen sender
-- velges_nar riktig og er ikke rørt.
--
-- Denne versjonen = 20261120100000 (bilde_url/pris_kr, eksplisitt kolonneliste) + velges_nar fra 20261118100000 (temp-kolonne,
-- coalesce til '[]', validering: liste med høyst 20 tekster à 1-100 tegn, og med i INSERT). Ingen skjemaendring, ingen data røres her;
-- reglene fylles igjen ved neste henting fra portalen (knappen «Hent produkter fra portalen», eller automatisk for admin etter 6 t).
-- Vakt: T16-T20 i supabase/tester/portal_produkter_TEST_body.sql (feiler mot 20261120100000-versjonen).
--
-- Rollback (bare hvis DENNE fiksen viser seg å ha en ny feil - det gjeninnfører bugen, så velges_nar igjen blir tom ved hver henting):
--   create or replace function public.portal_produkter_synk(p jsonb) ... (kjør funksjonen fra 20261120100000_portal_produkter_bilde_pris.sql på nytt)

create or replace function public.portal_produkter_synk(p jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
declare
  v_modeller int; v_rader int; v_roller int; v_for_roller jsonb; v_etter_roller jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 5000 then
    raise exception 'UGYLDIG_INPUT';
  end if;

  -- Uten begrensninger (validert under, så feilen alltid blir UGYLDIG_INPUT og ikke en rå constraint-feil).
  create temp table if not exists _pp_inn (portal_id text, type text, modell_slug text, modell_navn text, variant_portal_id text, produktnummer text,
    fiken_nummer text, nummer_status text, navn text, prisgruppe text, app_rolle text, bilde_url text, pris_kr numeric, velges_nar jsonb,
    hentet_at timestamptz) on commit drop;
  truncate _pp_inn;
  insert into _pp_inn (portal_id, type, modell_slug, modell_navn, variant_portal_id, produktnummer, fiken_nummer, nummer_status, navn, prisgruppe,
    app_rolle, bilde_url, pris_kr, velges_nar, hentet_at)
  select nullif(btrim(x.portal_id), ''), x.type, nullif(btrim(x.modell_slug), ''), coalesce(x.modell_navn, ''), nullif(btrim(x.variant_portal_id), ''),
         coalesce(x.produktnummer, ''), nullif(btrim(x.fiken_nummer), ''), x.nummer_status, coalesce(x.navn, ''), x.prisgruppe, x.app_rolle,
         nullif(btrim(x.bilde_url), ''), x.pris_kr, coalesce(x.velges_nar, '[]'::jsonb), now()
  from jsonb_to_recordset(p) as x(portal_id text, type text, modell_slug text, modell_navn text, variant_portal_id text, produktnummer text,
                                  fiken_nummer text, nummer_status text, navn text, prisgruppe text, app_rolle text, bilde_url text, pris_kr numeric,
                                  velges_nar jsonb);

  if exists (select 1 from _pp_inn where portal_id is null or modell_slug is null
               or type is null or type not in ('variant', 'tillegg', 'losning')
               or nummer_status is null or nummer_status not in ('ok', 'intervall', 'mangler', 'ugyldig')
               or (nummer_status = 'ok') <> (fiken_nummer is not null)
               or (fiken_nummer is not null and fiken_nummer !~ '^[1-9][0-9]{0,9}$')
               or (app_rolle is not null and (app_rolle not in ('ombygging', 'personbil', 'lafinto') or type <> 'variant'))
               or (type <> 'variant' and variant_portal_id is null)
               or (bilde_url is not null and length(bilde_url) > 2000)
               or (pris_kr is not null and pris_kr <= 0)
               -- velges_nar: en liste med høyst 20 tekster à 1-100 tegn
               or jsonb_typeof(velges_nar) <> 'array' or jsonb_array_length(velges_nar) > 20
               or exists (select 1 from jsonb_array_elements(velges_nar) e where jsonb_typeof(e) <> 'string' or length(e #>> '{}') not between 1 and 100)) then
    raise exception 'UGYLDIG_INPUT';
  end if;
  if (select count(*) from _pp_inn) <> (select count(distinct portal_id) from _pp_inn) then raise exception 'UGYLDIG_INPUT'; end if;
  if exists (select 1 from _pp_inn where app_rolle is not null group by modell_slug, app_rolle having count(*) > 1) then
    raise exception 'DOBBEL_ROLLE';
  end if;

  select coalesce(jsonb_object_agg(modell_slug || ':' || app_rolle, coalesce(fiken_nummer, '-')), '{}') into v_for_roller
    from portal_produkter where app_rolle is not null;

  delete from portal_produkter where true;  -- «where true»: pg_safeupdate (aktiv for kall via API-et) avviser DELETE uten WHERE med 21000
  -- Eksplisitt kolonneliste (ikke «select *»): _pp_inn og portal_produkter har ulik fysisk kolonnerekkefølge (kolonnene er lagt til
  -- med ALTER TABLE etter hvert). HVER kolonne portalen sender må stå i begge listene: en kolonne som mangler her får bare
  -- tabellens default, uten feilmelding (det var nettopp det som skjedde med velges_nar 20.11).
  insert into portal_produkter (portal_id, type, modell_slug, modell_navn, variant_portal_id, produktnummer, fiken_nummer, nummer_status,
    navn, prisgruppe, app_rolle, bilde_url, pris_kr, velges_nar, hentet_at)
  select portal_id, type, modell_slug, modell_navn, variant_portal_id, produktnummer, fiken_nummer, nummer_status,
    navn, prisgruppe, app_rolle, bilde_url, pris_kr, velges_nar, hentet_at
  from _pp_inn;

  select count(distinct modell_slug), count(*), count(*) filter (where app_rolle is not null) into v_modeller, v_rader, v_roller from portal_produkter;
  select coalesce(jsonb_object_agg(modell_slug || ':' || app_rolle, coalesce(fiken_nummer, '-')), '{}') into v_etter_roller
    from portal_produkter where app_rolle is not null;

  return jsonb_build_object('modeller', v_modeller, 'rader', v_rader, 'roller', v_roller,
    -- Roller som er nye eller har fått et annet nummer siden forrige henting (vises for admin).
    'endredeRoller', (select coalesce(jsonb_agg(e.key order by e.key), '[]') from jsonb_each_text(v_etter_roller) e where (v_for_roller ->> e.key) is distinct from e.value),
    'fjernedeRoller', (select coalesce(jsonb_agg(f.key order by f.key), '[]') from jsonb_each_text(v_for_roller) f where not (v_etter_roller ? f.key)));
end;
$$;
