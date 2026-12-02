// Ren logikk for fiken-nummer-brukt (ingen nettverk, ingen Deno): hvilke Fiken-produktnumre bestillingsappen bruker som «faste».
//
// Fra 2026-12-02 (Henger igjen s09-026/s04-003) er Forhandlerportalens katalog (tabellen portal_produkter, synket av
// hent-produkter-fra-portalen) kilden for alle numre appen faktisk LESER derfra:
//  - varianter med app_rolle (ombygging / personbil / lafinto): ombyggingslinjen på fakturaen (trinn 2, finnFikenOmbyggingModell),
//  - produkter med «velges når» (velges_nar ikke tom): appen velger dem selv fra «Har ved ankomst»-sjekklista (trinn 3).
// Andre produkter i portalen (vanlige tillegg/løsninger uten rolle og uten «velges når») regnes IKKE som faste: de kommer bare på en ordre
// når noen velger dem, og de fanges da av ordre-kilden (ikke fakturerte fiken_linjer). Ellers ville varselet slått ut på alt i portalen.
//
// RESERVE_NUMRE er bare numre som appens kode bruker direkte, og som portalen ikke kan styre (kontrollert mot den ekte
// portal_produkter 2026-12-02, lesende):
//  - 21: drivstoff (FIKEN_PRODUKTNUMMER_DRIVSTOFF i js/ordre-detalj.js). Finnes ikke i portalen (og ikke i fiken_priser, uten fast pris).
//  - 521: hengerfeste (js/ordre-diverse.js, eget valg på ordren). Står i portalen som vanlig tillegg på 12 modeller, men uten rolle og
//    uten «velges når»: appen leser ikke nummeret derfra, så et nytt nummer i portalen ville ikke flyttet appen.
//  - 2000: Dodge Durango (FIKEN_OMBYGGING_MODELLER i js/ordre-detalj.js). Modellen finnes ikke i portalen.
// Får et av disse en rolle eller «velges når» i portalen OG appen begynner å lese det derfra, kan det fjernes her.

export const RESERVE_NUMRE: Record<string, string> = {
  '21': 'Drivstoff (fast fakturalinje)',
  '521': 'Hengerfeste (eget valg på ordren)',
  '2000': 'Ombygging Dodge Durango (modellen finnes ikke i Forhandlerportalen)',
}

const ROLLE_TEKST: Record<string, string> = {
  ombygging: 'ombygging',
  personbil: 'ombygging til personbil',
  lafinto: 'ombygging (Lafinto)',
}

export type PortalRad = {
  fiken_nummer: string | null
  type?: string | null
  modell_navn?: string | null
  modell_slug?: string | null
  navn?: string | null
  app_rolle?: string | null
  velges_nar?: unknown
}

function harVelgesNar(r: PortalRad): boolean {
  return Array.isArray(r.velges_nar) && r.velges_nar.some((t) => typeof t === 'string' && t.trim() !== '')
}

function harRolle(r: PortalRad): boolean {
  return typeof r.app_rolle === 'string' && Object.prototype.hasOwnProperty.call(ROLLE_TEKST, r.app_rolle)
}

// Radene appen faktisk leser numre fra (rolle eller «velges når»), med et gyldig Fiken-nummer.
export function appRelevantePortalRader(rader: PortalRad[]): PortalRad[] {
  return rader.filter((r) => {
    const nr = String(r?.fiken_nummer ?? '').trim()
    return nr !== '' && (harRolle(r) || harVelgesNar(r))
  })
}

// Vern mot en ødelagt eller tom synk: uten noen rolle, eller uten noen «velges når», ville funksjonen stille sluttet å varsle om de
// fleste faste numrene (skjedde med velges_nar 20.11-1.12.2026, se migrasjon 20261201100000). Gir en feiltekst, eller null når alt er i orden.
export function portalKildeFeil(rader: PortalRad[]): string | null {
  const relevante = appRelevantePortalRader(rader)
  if (!relevante.some(harRolle)) return 'portal_produkter har ingen varianter med rolle (ombygging/personbil/lafinto). Hent produkter fra portalen på nytt.'
  if (!relevante.some(harVelgesNar)) return 'portal_produkter har ingen produkter med «velges når». Hent produkter fra portalen på nytt.'
  return null
}

function modell(r: PortalRad): string {
  return String(r.modell_navn || r.modell_slug || 'ukjent modell').trim()
}

export function grunnFraPortal(r: PortalRad): string {
  const navn = String(r.navn || '').trim() || 'uten navn'
  if (harRolle(r)) {
    return `Fra Forhandlerportalen, brukes av bestillingsappen som ${ROLLE_TEKST[r.app_rolle as string]} for ${modell(r)}: ${navn}`
  }
  return `Fra Forhandlerportalen, velges av bestillingsappen fra sjekklista (${modell(r)}): ${navn}`
}

// Grunnene fra de faste kildene (reserve + portal) for hvert spurte nummer, i fast rekkefølge (reserve først, så portalens rader i
// den rekkefølgen de kom). Samme grunn tas bare med én gang.
export function fasteGrunner(numbers: string[], portalRader: PortalRad[]): Record<string, string[]> {
  const spurt = new Set(numbers)
  const ut: Record<string, string[]> = Object.fromEntries(numbers.map((n) => [n, [] as string[]]))
  for (const nr of numbers) {
    if (Object.prototype.hasOwnProperty.call(RESERVE_NUMRE, nr)) ut[nr].push(`Fast i bestillingsappens kode: ${RESERVE_NUMRE[nr]}`)
  }
  for (const r of appRelevantePortalRader(portalRader)) {
    const nr = String(r.fiken_nummer).trim()
    if (!spurt.has(nr)) continue
    const g = grunnFraPortal(r)
    if (!ut[nr].includes(g)) ut[nr].push(g)
  }
  return ut
}
