-- ============================================================
-- Salmaker'n - Påminnelser: Time på biltilsynet KVELDEN FØR (2026-11-30)
-- Kjøres med: npx supabase db query --linked --project-ref qoqpenbfdxeduylxirwk --file <denne fila>
-- ============================================================

-- Sporer om varselet «Time på biltilsynet i morgen» (send-push, paaminnelser_sjekk, fra kl. 18:00
-- kvelden før) allerede er sendt for GJELDENDE tid_biltilsynet/tid_biltilsynet_tid. Uavhengig av
-- biltilsyn_varslet (varselet N minutter før samme dag). Begge nullstilles av klienten når
-- timen endres, slik at en flyttet time gir nye, friske varsler.
-- Eksisterende rader får false: en ordre med time i morgen får varselet ved neste kjøring etter
-- kl. 18:00 (ingen gamle datoer treffes, spørringen gjelder bare morgendagens dato).
--
-- Rollback: alter table public.ordrer drop column if exists biltilsyn_kveld_varslet;
-- (Den utrullede send-push må da rulles tilbake FØRST, ellers feiler kveldsspørringen; den
-- feiler i så fall bare i loggen, de andre påminnelsene sendes fortsatt.)
alter table public.ordrer add column if not exists biltilsyn_kveld_varslet boolean not null default false;
