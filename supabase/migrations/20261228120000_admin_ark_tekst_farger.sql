-- Admin-ark: fri fargevelger på teksten i hver celle (Henrik 2026-12-28, "det må være
-- mulig å kunne velge mellom fargen på skriften" - etter mønster fra deres eksisterende
-- Excel-ark, der ansatte fritt fargelegger celler for å flagge/markere rader).
--
-- Sparsom jsonb: feltnavn (samme camelCase-navn som resten av appen bruker for admin-ark-
-- feltene, f.eks. "forhandler", "chassisNr", "merknader") -> hex-fargekode (f.eks.
-- "#ef4444"). Mangler et felt i objektet (det vanlige), brukes normal temafarge - ingen
-- overstyring. Rollback: `alter table admin_ark drop column if exists tekst_farger;`.
alter table admin_ark add column if not exists tekst_farger jsonb not null default '{}'::jsonb;
