// Oppretter en faktura-KLADD i Fiken fra en ordre sine fikenLinjer - aldri en ferdig
// sendt faktura. Henrik godkjenner/sender selv inne i Fiken (se CLAUDE.md-diskusjonen
// om hvorfor: en faktura til en ekte kunde er en irreversibel handling som skal ha et
// menneske i loopen, i alle fall til koblingen har bevist seg over tid).
//
// Kundematching: Fiken sitt API har KUN eksakt navnesøk (bekreftet i api.fiken.no sin
// egen spec, ikke en antakelse) - det finnes ingen fuzzy-match som kunne koblet
// "BOS Drammen" (kortnavn brukt i Salmakern-appen) mot "Bertel O. Steen Drammen" (det
// virkelige navnet i Fiken) automatisk. Løsningen er tabellen fiken_kunde_alias: første
// gang et kundenavn dukker opp uten kjent kobling, sender vi tilbake hele kundelisten
// (customer=true) så en admin kan velge riktig kontakt selv - da huskes koblingen for
// godt, og senere fakturaer for samme kundenavn løses automatisk uten å spørre igjen.
//
// FIKEN_API_KEY er en personlig API-nøkkel (Bearer-token) - satt som Supabase-
// hemmelighet, ALDRI i klientkoden (samme begrunnelse som vegvesen-oppslag).

import { createClient } from 'jsr:@supabase/supabase-js@2'

const FIKEN_API_KEY = Deno.env.get('FIKEN_API_KEY')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const FIKEN_BASE = 'https://api.fiken.no/api/v2'
// Driftskonto fakturaer skal betales til - oppgitt av Henrik 2026-09-17 ("2801 56 52790"),
// lagret uten mellomrom/punktum siden Fiken sitt eget bankAccountNumber-felt (bekreftet
// mot en ekte utstedt faktura) er en ren 11-sifret streng uten formattering.
const FIKEN_DRIFTSKONTO = '28015652790'
// Produktnumre som er ALTERNATIVE varianter av SAMME ombygging og aldri skal stå på samme
// faktura (Rexton: 2400 standard / 2401 Lafinto, bekreftet av Henrik). Holdes lik
// ombygging/lafinto i FIKEN_OMBYGGING_MODELLER (js/ordre-detalj.js).
const ALTERNATIVE_OMBYGGINGER: [string, string][] = [['2400', '2401']]

// Samme digits-only-normalisering som migrasjonen 20261113090000 bruker på org.nr ved
// matching - "" (ingen sifre i det hele tatt) regnes som "ingen orgnr å matche mot", ikke
// en tom streng som kunne feilaktig matche en annen tom/manglende verdi.
function normaliserOrgnr(v: unknown): string | null {
  const sifre = String(v ?? '').replace(/\D/g, '')
  return sifre || null
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonSvar(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
}

const FN = 'fiken-fakturer'
// Oppretter Fiken-kladder i selskapets navn: bare admin (godkjenner og andre ansatte skal ikke kunne fakturere, bestemt av Henrik 2026-10-29).
const TILLATTE_ROLLER = ['admin']
// ── EDGE-AUTH-GATE BEGIN (blokken er byte-lik i fiken-fakturer, send-frakt-epost, vegvesen-oppslag og send-push; test/edge-auth-gate.test.js vokter mot avvik) ──
// Innloggingssjekk innført 2026-10-29: kallet skal komme fra en innlogget ansatt med riktig rolle (TILLATTE_ROLLER). Samme regel som RLS bruker:
// vi spør databasen via current_ansatt() med KALLERENS eget token (aktiv, riktig session_token, rolle slått opp live) - aldri dekoding av JWT her,
// og aldri rolle-claimen i tokenet (den er frosset fra innloggingen). MYK MODUS til håndheving er slått på: kallet slippes alltid gjennom, men
// utfallet logges som én JSON-linje (edge_auth: 1, aldri tokens eller andre verdier fra headerne). Håndheving slås på uten ny utrulling ved å
// legge funksjonsnavnet (eller *) i Supabase-hemmeligheten EDGE_AUTH_ENFORCE (kommaliste) og rulles tilbake ved å fjerne det igjen.
const HAANDHEV = (Deno.env.get('EDGE_AUTH_ENFORCE') ?? '').split(',').map((s) => s.trim()).some((s) => s === '*' || s === FN)
const JWT_FORM = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/

type Sjekk = { via: 'ansatt' | 'ikke_tillatt_rolle' | 'ingen' | 'ukjent'; grunn?: string; rolle?: string; ansattId?: number }

async function sjekkAnsatt(req: Request): Promise<Sjekk> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return { via: 'ingen', grunn: 'ingen_header' }
  // Den offentlige nøkkelen (sb_publishable_...) og alt annet som ikke er en JWT er aldri en ansatt-sesjon: ingen oppslag nødvendig.
  if (token.length > 4096 || !JWT_FORM.test(token)) return { via: 'ingen', grunn: 'ikke_jwt' }
  const url = Deno.env.get('SUPABASE_URL')
  const apikey = Deno.env.get('SUPABASE_ANON_KEY') || req.headers.get('apikey') || ''
  if (!url || !apikey) return { via: 'ukjent', grunn: 'mangler_miljo' }
  const res = await fetch(`${url}/rest/v1/rpc/current_ansatt`, {
    method: 'POST',
    headers: { apikey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(3000),
  })
  if (!res.ok) {
    // Ugyldig/utløpt token er kallerens sak (ingen); alt annet (feil nøkkel hos oss, databasen nede, rate limit) er «ukjent» så vi aldri
    // påstår at en ekte admin ikke er innlogget bare fordi selve sjekken svikter.
    const kode = await res.json().then((b) => String(b?.code ?? '')).catch(() => '')
    return /^PGRST30[13]$/.test(kode) ? { via: 'ingen', grunn: 'ugyldig_eller_utlopt_token' } : { via: 'ukjent', grunn: `postgrest_${res.status}` }
  }
  const rader = await res.json()
  if (!Array.isArray(rader) || rader.length > 1) return { via: 'ukjent', grunn: 'uventet_svar' }
  if (rader.length === 0) return { via: 'ingen', grunn: 'ingen_ansatt_sesjon' }
  const { id, rolle } = rader[0] ?? {}
  if (typeof rolle !== 'string' || !Number.isInteger(id)) return { via: 'ukjent', grunn: 'uventet_svar' }
  return TILLATTE_ROLLER.includes(rolle) ? { via: 'ansatt', rolle, ansattId: id } : { via: 'ikke_tillatt_rolle', rolle, ansattId: id }
}

// Gir null når kallet skal slippes gjennom, ellers statuskoden og meldingen funksjonen skal svare med (i funksjonens eget svarformat).
async function innloggingsgate(req: Request): Promise<{ status: number; melding: string } | null> {
  let sjekk: Sjekk
  try {
    sjekk = await sjekkAnsatt(req)
  } catch (e) {
    sjekk = { via: 'ukjent', grunn: e instanceof Error ? e.name : 'feil' }
  }
  console.log(JSON.stringify({ edge_auth: 1, fn: FN, via: sjekk.via, grunn: sjekk.grunn ?? '', rolle: sjekk.rolle ?? '', ansatt_id: sjekk.ansattId ?? null, haandhevet: HAANDHEV, origin: req.headers.get('origin') ?? '' }))
  if (sjekk.via === 'ansatt' || !HAANDHEV) return null
  if (sjekk.via === 'ukjent') return { status: 503, melding: 'Kunne ikke bekrefte innloggingen akkurat nå - prøv igjen om litt' }
  if (sjekk.via === 'ikke_tillatt_rolle') return { status: 403, melding: 'Rollen din har ikke tilgang til dette' }
  return { status: 401, melding: 'Du må være innlogget - logg inn på nytt og prøv igjen' }
}
// ── EDGE-AUTH-GATE END ──

// Dagens dato i Oslo lokaltid, uavhengig av at serveren selv kjører i UTC - new
// Date().toISOString().slice(0,10) ga feil (gårsdagens) dato på fakturaer opprettet mellom
// ca. 00:00-02:00 norsk tid, siden UTC da fortsatt viser forrige dag. Samme mønster som
// osloNaa() i send-push/index.ts.
function norskDato(): string {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' })
  const deler = Object.fromEntries(fmt.formatToParts(new Date()).map(p => [p.type, p.value]))
  return `${deler.year}-${deler.month}-${deler.day}`
}

async function fikenFetch(path: string, init: RequestInit = {}) {
  const res = await fetch(`${FIKEN_BASE}${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${FIKEN_API_KEY}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  })
  return res
}

// Nøkkelen kan ha tilgang til FLERE foretak (bekreftet i praksis - Henrik sin
// personlige nøkkel dekker også to andre, ubeslektede selskaper) - plukk ALDRI bare
// første treff. Vi vil alltid og bare ha Telemark Salmakerverksted.
const FIKEN_SLUG = 'telemark-salmakerverksted'
async function hentCompanySlug(): Promise<string> {
  const res = await fikenFetch('/companies')
  if (!res.ok) throw new Error(`Fiken /companies svarte ${res.status}`)
  const selskaper = await res.json()
  const match = (selskaper || []).find((s: any) => s.slug === FIKEN_SLUG)
  if (!match) throw new Error(`Fant ikke foretaket "${FIKEN_SLUG}" blant selskapene nøkkelen har tilgang til`)
  return match.slug
}

// "produktnummer" i Salmakern-appen er Fiken sitt EGET, menneskelesbare produktnummer-
// felt (f.eks. "21" for Drivstoff) - IKKE det samme som Fiken sin interne numeriske
// productId (f.eks. 8497364290) som selve faktura-API-et faktisk krever i lines[].
// Bekreftet ved en ekte 404 ("Missing product with id 21") i testing - må alltid slå
// opp riktig productId via produktlisten før en kladd opprettes.
async function hentProduktnummerTilId(slug: string): Promise<Map<string, { productId: number; navn: string; konto: string | null }>> {
  const map = new Map<string, { productId: number; navn: string; konto: string | null }>()
  let page = 0
  while (true) {
    const res = await fikenFetch(`/companies/${slug}/products?page=${page}&pageSize=100`)
    if (!res.ok) throw new Error(`Fiken /products svarte ${res.status}`)
    const produkter = await res.json()
    for (const p of produkter) {
      if (p.productNumber) map.set(String(p.productNumber), { productId: p.productId, navn: p.name || '', konto: p.incomeAccount || null })
    }
    const pageCount = Number(res.headers.get('Fiken-Api-Page-Count') || '1')
    page++
    if (page >= pageCount) break
  }
  return map
}

// Avtalt rabatt er kundespesifikk, ikke en fast regel (bekreftet av Henrik - historikken
// viste at samme produkttype fikk ulik rabatt hos ulike kunder). "ombygging"-linjer
// identifiseres på at PRODUKTNAVNET i Fiken inneholder "ombygging" (dekker "Varebilombygging
// av X" og "Ombygging av X til personbil" og "Ombyggingskit ..." likt) - alt annet regnes
// som ekstra utstyr. Drivstoff (egen unitPrice-override) skal ALDRI ha rabatt, uansett.
function erOmbyggingslinje(produktnavn: string): boolean {
  return /ombygg/i.test(produktnavn || '')
}

// Navnegjetting over feiler på tre bekreftede måter (11.11, Henrik + gjennomgang mot ekte
// produktnavn): (1) skrivefeil i selve ombygging-produktnavnet (2401 "Varebilombyyging",
// 3200 "Varebilombyging" - manglet/dobbel bokstav, treffer ikke /ombygg/i), (2) et tilfeldig
// "ombygging"-ord i et ekstrautstyr-produkts navn (412 "Gummimatte standard ombygging" -
// feilaktig 20% i stedet for 10%), og (3) faste tilleggsprodukter (utstyr-sjekklistepunkter,
// se ansatte-utstyr.js) som Henrik bekreftet HØRER TIL ombygging-jobben selv om produktnavnet
// ikke inneholder "ombygg" (Takluke, Panorama, 4-seter, m.fl.). `fiken_priser.kategori`
// (migrasjon 20261111200000) er en eksplisitt, forhåndsbekreftet kategori per produktnummer -
// brukes her når satt, ellers faller vi tilbake på navnegjetting som før (NULL = uendret
// oppførsel for alt Henrik ikke har sett på ennå). `kategoriMap` fylles rett under.
// 'modulsystem' (migrasjon 20261117100000, Henrik 17.11) finnes BARE som eksplisitt kategori -
// navnegjettingen gir aldri 'modulsystem', så et produkt som ikke er tagget er uendret.
// 'ingen_rabatt' (2026-12-09, Henrik: hengerfeste 521 uten rabatt på KIA EV9, men ikke på de andre modellene): Forhandlerportalen
// sier PER MODELL at et tillegg aldri skal ha forhandlerrabatt (portal_produkter.ingen_rabatt). Sjekkes FØRST, før den globale
// fiken_priser.kategori; et produktnummer som ikke står i `ingenRabatt` er helt uendret (også 'modulsystem', som er fallback).
type FikenKategori = 'ombygging' | 'ekstra_utstyr' | 'modulsystem'
type LinjeKategori = 'ombygging' | 'ekstra' | 'modulsystem' | 'ingen_rabatt'
function linjeKategori(produkt: { navn: string }, kategoriMap: Map<string, FikenKategori>, produktnummer: string, ingenRabatt: Set<string> = new Set()): LinjeKategori {
  if (ingenRabatt.has(String(produktnummer).trim())) return 'ingen_rabatt'
  const eksplisitt = kategoriMap.get(produktnummer)
  if (eksplisitt === 'ombygging') return 'ombygging'
  if (eksplisitt === 'ekstra_utstyr') return 'ekstra'
  if (eksplisitt === 'modulsystem') return 'modulsystem'
  return erOmbyggingslinje(produkt.navn) ? 'ombygging' : 'ekstra'
}

// Hvilke produktnumre på fakturaen Forhandlerportalen sier skal ha 0 % rabatt for DENNE ordrens modell (portal_produkter.ingen_rabatt,
// 2026-12-09). Samme produktnummer (521 hengerfeste) står som tillegg på mange modeller, med ulik verdi, så oppslaget er per modell:
//  - modellen(e) = ordrens portal_modell_slug (portal-/e-postordre, modellvelgeren) PLUSS modellen til hver portal-VARIANT hvis nummer står
//    på fakturaen (f.eks. 500 = KIA EV9 Standard ombygging). Det siste trengs fordi de fleste ordrer er skrevet inn med fritekst og ikke har
//    slug (25.11: 2 av 85).
//  - kandidatene = tilleggene med linjens nummer under de modellene; står ett av dem under akkurat en variant som er på fakturaen, brukes
//    bare de (per variant). 0 % gis bare når det finnes kandidater og ALLE har ingen_rabatt = true. Ellers (ingen kandidat, eller uenige)
//    er linjen uendret: vanlig kategori-logikk, også fiken_priser.kategori = 'modulsystem'. Aldri en gjetning den andre veien.
// Klienten har en identisk kopi (ingenRabattNumreKlient i js/ordre-detalj.js), brukt av fakturaSjekk og rabattspørsmålet: hold dem like.
type PortalProduktRad = { portal_id: string; type: string; modell_slug: string; variant_portal_id: string | null; fiken_nummer: string | null; ingen_rabatt?: boolean | null }
function ingenRabattNumre(rader: PortalProduktRad[], ordreSlug: string | null | undefined, nrPaaFaktura: Set<string>): Set<string> {
  const varianter = rader.filter((r) => r?.type === 'variant' && r.fiken_nummer != null && nrPaaFaktura.has(String(r.fiken_nummer)))
  const modeller = new Set<string>(varianter.map((v) => String(v.modell_slug)))
  if (ordreSlug) modeller.add(String(ordreSlug))
  const variantIder = new Set<string>(varianter.map((v) => String(v.portal_id)))
  const ut = new Set<string>()
  for (const nr of nrPaaFaktura) {
    const kandidater = rader.filter((r) => r?.type === 'tillegg' && String(r.fiken_nummer ?? '') === nr && modeller.has(String(r.modell_slug)))
    const presise = kandidater.filter((r) => variantIder.has(String(r.variant_portal_id)))
    const bruk = presise.length ? presise : kandidater
    if (bruk.length && bruk.every((r) => r.ingen_rabatt === true)) ut.add(nr)
  }
  return ut
}

// Samme sortering som klientens sorterFikenLinjer() (js/ordre-detalj.js) - avgjør blant annet
// HVILKEN linje som får chassis-kommentaren (siste i lista), så server og klient må sortere likt.
function sorterServerFikenLinjer(linjer: any[] | null | undefined): any[] {
  const nr = (l: any) => String(l?.produktnummer ?? '').trim()
  return [...(linjer || [])].sort((a, b) => {
    const na = nr(a), nb = nr(b)
    if (!na || !nb) return !na && !nb ? 0 : !na ? 1 : -1
    if (/^\d+$/.test(na) && /^\d+$/.test(nb)) return Number(na) - Number(nb) || (na < nb ? -1 : na > nb ? 1 : 0)
    return na < nb ? -1 : na > nb ? 1 : 0
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  try {
    const avvist = await innloggingsgate(req)
    if (avvist) return jsonSvar({ error: avvist.melding }, avvist.status)

    if (!FIKEN_API_KEY) return jsonSvar({ error: 'Ingen Fiken API-nøkkel er satt opp ennå' }, 500)
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return jsonSvar({ error: 'Mangler Supabase-tilgang i funksjonen' }, 500)

    const raw = await req.text()
    if (!raw) return jsonSvar({ error: 'Tom body' }, 400)
    const body = JSON.parse(raw)

    // Oppretter en NY kunde i Fiken (organisasjonsnummer bekreftet mot Brønnøysundregisteret
    // av admin på forhånd, aldri gjettet her) - helt separat fra fakturaflyten under. Kun
    // navn er påkrevd av Fiken sitt eget schema (bekreftet mot components.schemas.contact i
    // https://github.com/bjerkio/fiken-js/blob/main/swagger.json), men vi sender alltid med
    // organisasjonsnummer når vi har det siden det er nøkkelen til at kontakten faktisk
    // representerer riktig juridisk enhet.
    if (body.opprettKunde) {
      const { navn, orgnr } = body.opprettKunde
      if (!navn) return jsonSvar({ error: 'Mangler navn for ny kunde' }, 400)
      const slug = await hentCompanySlug()
      const opprettRes = await fikenFetch(`/companies/${slug}/contacts`, {
        method: 'POST',
        body: JSON.stringify({ name: navn, ...(orgnr ? { organizationNumber: String(orgnr) } : {}), customer: true }),
      })
      if (!opprettRes.ok) {
        return jsonSvar({ error: `Fiken avviste ny kunde (${opprettRes.status}): ${await opprettRes.text()}` }, 502)
      }
      const location = opprettRes.headers.get('Location') || ''
      const contactId = Number(location.split('/').filter(Boolean).pop())
      return jsonSvar({ ok: true, contactId, navn }, 201)
    }

    const { ordreId, kundeNavn, kontaktpersonNavn, chassisNr, regnr, referanse, brukRabatt, bekreftetContactId, bekreftetFikenNavn, bekreftetAv } = body
    if (!kundeNavn) return jsonSvar({ error: 'Mangler kundeNavn' }, 400)
    // Pengefelle rettet 5.11 (sikkerhetsgjennomgang): fakturalinjene ble tidligere lest RÅTT fra
    // klientens request-body (body.linjer) - en hvilken som helst klient (en stale fane, eller
    // noen som manuelt formet en forespørsel utenom appen) kunne dermed sende helt vilkårlige
    // produkter/priser/rabatter til en EKTE Fiken-kladd uten at det noensinne var lagret på
    // ordren. Linjene leses nå ALLTID fra ordren sin egen fiken_linjer-kolonne i databasen -
    // den kolonnen skrives KUN via den atomiske RPC-en oppdater_ordre_fiken_linje(_ved_id) (se
    // core.js), aldri av denne funksjonen eller av en full-rad save(), og er derfor alltid den
    // ferskeste, server-godkjente sannheten uavhengig av hvor gammel klientens egen kopi er.
    // ordreId er derfor ikke lenger valgfritt for selve faktureringen (opprettKunde-grenen over
    // er upåvirket - den bruker aldri fakturalinjer).
    if (!ordreId) return jsonSvar({ error: 'Mangler ordreId' }, 400)

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    // Sentinel for den atomiske reservasjonen lenger ned (s90-20261104-6) - deklarert her, FØR
    // idempotens-sjekken under, fordi en reservasjon som står fast (prosessen døde mellom claim
    // og frigjøring, se try/catch lenger ned) ellers ville blitt lest som en EKTE kladd-URL og
    // sendt til klienten som om faktureringen var ferdig.
    const KLADD_RESERVERT = '_opprettes_'

    const { data: eksisterendeOrdre, error: ordreFeil } = await supabase
      .from('ordrer')
      .select('fiken_kladd_url, fiken_linjer, forhandler_kontakt_id, forhandler_orgnr, portal_modell_slug')
      .eq('id', ordreId)
      .maybeSingle()
    if (ordreFeil) return jsonSvar({ error: 'Kunne ikke sjekke ordren: ' + ordreFeil.message }, 500)
    if (!eksisterendeOrdre) return jsonSvar({ error: 'Fant ikke ordren' }, 404)
    // Idempotens (s09-006): hvis denne ordren allerede har en lagret kladd-adresse, har en
    // tidligere (kanskje en annen administrators) kall allerede opprettet kladden i Fiken -
    // opprett ALDRI en ny, bare returner den eksisterende. Denne SELECT-sjekken alene lukker
    // IKKE race-vinduet mellom to nesten samtidige kall (begge kan passere den mens begge ser
    // null) - det gjør den atomiske reservasjonen lenger ned i funksjonen (BØR RETTES-funn 5.11,
    // rettet 14.11); denne sjekken er bare en rask snarvei for det VANLIGE tilfellet (et nytt
    // kall lenge etter at en tidligere kladd ble ferdig). Sentinel-verdien er bevisst UNNTATT
    // her - den betyr "opprettes akkurat nå (eller sto fast)", ikke "ferdig".
    if (eksisterendeOrdre.fiken_kladd_url && eksisterendeOrdre.fiken_kladd_url !== KLADD_RESERVERT) {
      return jsonSvar({ ok: true, draftUrl: eksisterendeOrdre.fiken_kladd_url, alleredeOpprettet: true }, 200)
    }
    const linjer = sorterServerFikenLinjer(eksisterendeOrdre.fiken_linjer)
    if (!Array.isArray(linjer) || !linjer.length) return jsonSvar({ error: 'Ordren har ingen fakturalinjer' }, 400)
    // To varianter av SAMME ombygging (f.eks. Rexton 2400/2401) skal aldri faktureres sammen. Sjekkes her, før
    // kunde-oppslag, rabatt og den atomiske reservasjonen, så en avvisning aldri rekker å reservere eller opprette noe i Fiken.
    const nrPaaOrdren = new Set(linjer.map((l: any) => String(l?.produktnummer ?? '')))
    const dobbel = ALTERNATIVE_OMBYGGINGER.find(([a, b]) => nrPaaOrdren.has(a) && nrPaaOrdren.has(b))
    if (dobbel) {
      return jsonSvar({ error: `Både ${dobbel[0]} og ${dobbel[1]} står i fakturagrunnlaget - de er to varianter av samme ombygging. Fjern den ene før fakturering.` }, 400)
    }

    let contactId: number | null = null

    const { data: alias } = await supabase
      .from('fiken_kunde_alias')
      .select('fiken_contact_id')
      .eq('alias', kundeNavn)
      .maybeSingle()

    if (alias) {
      contactId = alias.fiken_contact_id
    } else if (bekreftetContactId) {
      contactId = bekreftetContactId
      const { error: upsertErr } = await supabase.from('fiken_kunde_alias').upsert({
        alias: kundeNavn,
        fiken_contact_id: bekreftetContactId,
        fiken_navn: bekreftetFikenNavn || '',
        bekreftet_av: bekreftetAv || '',
      }, { onConflict: 'alias' })
      if (upsertErr) return jsonSvar({ error: 'Kunne ikke lagre kunde-koblingen: ' + upsertErr.message }, 500)
    } else {
      // Ukjent kundenavn - Fiken sitt navnesøk er eksakt match, ikke fuzzy, så det
      // hjelper ikke å søke på "kundeNavn" direkte. Send heller hele kundelisten
      // tilbake, så admin kan velge riktig kontakt selv i UI-et. MÅ hente ALLE sider -
      // Henrik har 218 kundekontakter (over 2 sider), og en ny/nylig opprettet kontakt
      // havner ofte utenfor side 0 - bekreftet i praksis da TEST-kontakten manglet.
      const slug = await hentCompanySlug()
      const kontakter: any[] = []
      let page = 0
      while (true) {
        const res = await fikenFetch(`/companies/${slug}/contacts?customer=true&page=${page}&pageSize=100`)
        if (!res.ok) return jsonSvar({ error: `Fiken /contacts (slug=${slug}) svarte ${res.status}: ${await res.text()}` }, 502)
        kontakter.push(...(await res.json()))
        const pageCount = Number(res.headers.get('Fiken-Api-Page-Count') || '1')
        page++
        if (page >= pageCount) break
      }
      return jsonSvar({
        needsBekreftelse: true,
        kandidater: kontakter.map((k: any) => ({ contactId: k.contactId, navn: k.name })),
      })
    }

    const slug = await hentCompanySlug()
    const produktMap = await hentProduktnummerTilId(slug)
    // Eksplisitt, forhåndsbekreftet kategori per produktnummer (se linjeKategori() over) -
    // egen, liten spørring (ikke en del av produktMap, siden den kommer fra Fiken sitt API
    // og ikke kjenner til vårt eget kategori-felt).
    const { data: kategoriRader } = await supabase.from('fiken_priser').select('produktnummer, kategori').not('kategori', 'is', null)
    const kategoriMap = new Map<string, FikenKategori>((kategoriRader || []).map((r: any) => [String(r.produktnummer), r.kategori]))
    // «Ingen rabatt» per modell fra Forhandlerportalen (se ingenRabattNumre over). Feiler lesingen, stoppes faktureringen: ellers kunne
    // et tillegg Henrik har merket «ingen rabatt» stille fått forhandlerens rabatt. (Krever migrasjon 20261209100000 FØR denne utrullingen.)
    const nrPaaFakturaen = new Set<string>(linjer.map((l: any) => String(l?.produktnummer ?? '').trim()).filter(Boolean))
    const { data: portalProduktRader, error: portalProduktFeil } = await supabase
      .from('portal_produkter')
      .select('portal_id, type, modell_slug, variant_portal_id, fiken_nummer, ingen_rabatt')
      .in('fiken_nummer', [...nrPaaFakturaen])
    if (portalProduktFeil) {
      return jsonSvar({ error: 'Kunne ikke lese Forhandlerportalens produktliste (regler for «ingen rabatt»): ' + portalProduktFeil.message + ' - ingenting er sendt til Fiken. Prøv igjen.' }, 502)
    }
    const ingenRabatt = ingenRabattNumre((portalProduktRader || []) as PortalProduktRad[], eksisterendeOrdre.portal_modell_slug, nrPaaFakturaen)
    const ukjente = linjer.map((l: any) => l.produktnummer).filter((n: string) => !produktMap.has(String(n)))
    if (ukjente.length) return jsonSvar({ error: `Fant ikke Fiken-produkt for produktnummer: ${ukjente.join(', ')}` }, 400)
    // Hver fakturalinje MÅ ha en konto (bekreftet av Henrik) - stopp heller kladden helt
    // enn å la Fiken sin egen default (som kan være feil/tom) stille avgjøre kontoen.
    const utenKonto = linjer
      .map((l: any) => ({ produktnummer: String(l.produktnummer), produkt: produktMap.get(String(l.produktnummer)) }))
      .filter((x: any) => !x.produkt?.konto)
    if (utenKonto.length) {
      return jsonSvar({ error: `Produkt uten konto satt opp i Fiken: ${utenKonto.map((x: any) => x.produktnummer).join(', ')} - sett en inntektskonto på produktet i Fiken før fakturering.` }, 400)
    }

    // Avtalt rabatt per kunde. Portalen er FASIT (Henrik, s90-20261104-5/s08-063 fase 2) når
    // ordren er koblet til en forhandler-kontakt (ordrer.forhandler_kontakt_id, s08-004) OG den
    // kontakten finnes i portal_kunde_rabatt (synket inn av hent-rabatter-fra-portalen, 5.11) -
    // bruker da rabatt_standard/rabatt_ekstrautstyr i stedet for den hånd-vedlikeholdte
    // fiken_kunde_rabatt, så satsene aldri driver fra hverandre. Mangler ordren en
    // forhandler-kontakt, eller finnes den forhandleren ikke (ennå) i portal_kunde_rabatt,
    // faller vi tilbake til fiken_kunde_rabatt som før - helt uendret for alt det gjelder.
    // Flere portal-avdelinger på samme Kontakter-kontakt (20.11, uavhengig gjennomgang av
    // henger-igjen-punkt om nettopp dette): se blokken rett under - entydig når avdelingene
    // enten er enige om satsene eller ordrens eget org.nr peker ut én av dem, ellers faller
    // vi tilbake til fiken_kunde_rabatt - AKKURAT SOM FØR denne hele portal-rabatt-funksjonen
    // fantes (aldri en gjetning mellom flere rader, men heller ikke en ny, stoppende feiltype
    // denne ordren ikke ville fått FØR portal_kunde_rabatt ble innført). Produksjonsdata 20.11:
    // 72 av 72 kontakter i portal_kunde_rabatt er i dag entydige (nøyaktig én rad hver), så
    // dette er et forsvar mot en fremtidig tilstand, ikke en retting av en observert feilfakturering.
    // rabatt_modulsystem (17.11): brukes BARE for linjer med fiken_priser.kategori =
    // 'modulsystem' (tillegg som bevisst ikke skal ha forhandlerrabatt). Den finnes bare i
    // portalen - fiken_kunde_rabatt har ingen tilsvarende kolonne - så når portal-raden mangler
    // (ordre uten forhandler_kontakt_id, eller forhandleren finnes ikke i portalen) får en
    // modulsystem-linje 0 %, aldri ombygging-/ekstrautstyr-satsen og aldri en stopp: «ingen
    // rabatt» er nettopp hensikten med kategorien. Samme NULL-sjekk som før gjelder uansett kilde: kun
    // forhåndsutfylt der historikken/portalen var konsekvent. Finnes raden, men ÉN av de to kolonnene er NULL:
    // noen har satt opp den ENE satsen (f.eks. ombygging) men aldri tatt stilling til den andre
    // (ekstra utstyr) - IKKE det samme som "avtalt 0%", og skal ALDRI stille anta 0% (rettet
    // 5.11, uavhengig sikkerhetsgjennomgang: 68 av 100 rader i fiken_kunde_rabatt hadde NULL i
    // minst én kolonne). Stopper fakturering HELT i stedet for å gjette - se sjekken rett under.
    // Mangler HELE raden (ingen treff verken i portal_kunde_rabatt eller fiken_kunde_rabatt):
    // behandles nå IDENTISK med "raden finnes, men kolonnen er NULL" (rettet 23.11, Henriks
    // eksplisitte ja - yuh1zrw3tm3riggltslm: "aldri avtalt noe for denne kunden" ble tidligere
    // stille tolket som 0 % her, usynlig bak et mykt gult varsel i appen - nå samme harde stopp.
    let rabattRad: { rabatt_ombygging: number | null; rabatt_ekstra_utstyr: number | null; rabatt_modulsystem?: number | null } | null = null
    let rabattKilde: 'portal' | 'lokal' = 'lokal'
    const tilRabattRad = (r: { rabatt_standard: number | null; rabatt_ekstrautstyr: number | null; rabatt_modulsystem?: number | null }) =>
      // `?? null`: en rad uten feltet i det hele tatt (eldre testmock/skjema) regnes som NULL (ikke avtalt).
      ({ rabatt_ombygging: r.rabatt_standard, rabatt_ekstra_utstyr: r.rabatt_ekstrautstyr, rabatt_modulsystem: r.rabatt_modulsystem ?? null })
    if (eksisterendeOrdre.forhandler_kontakt_id) {
      // portal_kunde_rabatt sin unike nøkkel er portal_forhandler_id (portalens EGEN
      // avdelings-id), IKKE kontakt_id - samme kontakt_id (en Salmakern Kontakter-rad) kan stå
      // på FLERE rader når flere portal-avdelinger er koblet til samme kunde her (f.eks.
      // BOS-gruppen). Henter derfor ALLE rader (ikke .maybeSingle(), som ville gitt en stille
      // feil -> null ved mer enn én rad, og dermed et USYNLIG fall til fiken_kunde_rabatt uten
      // engang å prøve disambigueringen under).
      const { data: portalRader } = await supabase
        .from('portal_kunde_rabatt')
        .select('orgnr, rabatt_standard, rabatt_ekstrautstyr, rabatt_modulsystem')
        .eq('kontakt_id', eksisterendeOrdre.forhandler_kontakt_id)
      const rader = (portalRader || []) as { orgnr: string | null; rabatt_standard: number | null; rabatt_ekstrautstyr: number | null; rabatt_modulsystem: number | null }[]
      if (rader.length === 1) {
        rabattRad = tilRabattRad(rader[0])
        rabattKilde = 'portal'
      } else if (rader.length > 1) {
        // Flere avdelinger deler denne kontakten. Entydig uten å gjette i to tilfeller:
        //  (a) alle kandidatene er faktisk ENIGE om alle tre satsene (ingen reell uenighet å
        //      løse - hvilken som helst av dem gir samme svar), eller
        //  (b) ordrens EGET org.nr (ordrer.forhandler_orgnr - samme felt s08-004 bruker til å
        //      finne forhandler_kontakt_id i utgangspunktet, uavhengig av om ordren kom fra en
        //      portal-bestilling eller ble opprettet manuelt) peker ut NØYAKTIG én kandidat sitt orgnr.
        // Ellers faller vi tilbake til fiken_kunde_rabatt under - aldri et gjett mellom radene.
        const forste = rader[0]
        const satserLike = (a: typeof forste, b: typeof forste) =>
          (a.rabatt_standard ?? null) === (b.rabatt_standard ?? null) &&
          (a.rabatt_ekstrautstyr ?? null) === (b.rabatt_ekstrautstyr ?? null) &&
          (a.rabatt_modulsystem ?? null) === (b.rabatt_modulsystem ?? null)
        if (rader.every((r) => satserLike(r, forste))) {
          rabattRad = tilRabattRad(forste)
          rabattKilde = 'portal'
        } else {
          const ordreOrgnr = normaliserOrgnr(eksisterendeOrdre.forhandler_orgnr)
          const treff = ordreOrgnr ? rader.filter((r) => normaliserOrgnr(r.orgnr) === ordreOrgnr) : []
          if (treff.length === 1) {
            rabattRad = tilRabattRad(treff[0])
            rabattKilde = 'portal'
          } else {
            // Fortsatt tvetydig: ingen stille gjett, men heller ingen ny, stoppende feiltype
            // denne ordren ikke ville fått FØR portal_kunde_rabatt-oppslaget fantes - faller
            // til fiken_kunde_rabatt under, akkurat som alltid når portal-raden ikke er brukbar.
            // Loggraden er bare for å gjøre den (i dag ikke-observerte) tilstanden synlig i
            // funksjonsloggene, uten å endre svaret til klienten.
            console.log(JSON.stringify({ rabatt_portal_tvetydig: 1, ordre_id: ordreId, kontakt_id: eksisterendeOrdre.forhandler_kontakt_id, antall_avdelinger: rader.length }))
          }
        }
      }
    }
    if (!rabattRad) {
      const { data: lokalRad } = await supabase
        .from('fiken_kunde_rabatt')
        .select('rabatt_ombygging, rabatt_ekstra_utstyr')
        .eq('fiken_contact_id', contactId)
        .maybeSingle()
      rabattRad = lokalRad ?? null
    }
    // Fiken sitt discount-felt på en fakturalinje forventes 0-100 (prosent), samme skala
    // som verdiene er lagret i her - ingen omregning nødvendig. brukRabatt===false betyr
    // admin har bevisst huket av "Bruk kundens avtalte rabatt" på DENNE fakturaen - null
    // ut satsene uansett hva som er avtalt (rettet 5.11: gjelder nå ALLTID, også en linje med
    // en frosset portal-rabatt - før dette ignorerte en slik linje avkrysningen helt, stikk i
    // strid med det teksten "Bruk kundens avtalte rabatt" lover - se linjerMedIndeks under),
    // i stedet for å måtte fjerne dem per linje etterpå.
    const rabattSkalBrukes = brukRabatt !== false
    const rabattOmbygging = rabattSkalBrukes ? (rabattRad?.rabatt_ombygging ?? 0) : 0
    const rabattEkstraUtstyr = rabattSkalBrukes ? (rabattRad?.rabatt_ekstra_utstyr ?? 0) : 0
    // Bare portal-kilden har en modulsystem-sats; lokal kilde (fiken_kunde_rabatt) eller ingen rad = 0 %.
    const rabattModulsystem = rabattSkalBrukes && rabattKilde === 'portal' ? (rabattRad?.rabatt_modulsystem ?? 0) : 0

    if (rabattSkalBrukes) {
      const trengerSats = (kategori: LinjeKategori) => linjer.some((l: any) => {
        const erOverstyrtBelop = l.belop !== undefined && l.belop !== null
        const erLaastRabatt = typeof l.rabatt === 'number' && Number.isFinite(l.rabatt)
        if (erOverstyrtBelop || erLaastRabatt) return false // har sin egen kilde, trenger ikke denne satsen
        const produkt = produktMap.get(String(l.produktnummer))
        return !!produkt && linjeKategori(produkt, kategoriMap, String(l.produktnummer), ingenRabatt) === kategori
      })
      const settStedet = rabattKilde === 'portal'
        ? 'i Forhandlerportalen for denne forhandleren'
        : rabattRad
          ? 'i Fiken-rabatt'
          : 'noe sted (verken i Forhandlerportalen eller i Fiken-rabatt - ingen avtalt rabatt funnet for denne kunden)'
      if ((rabattRad?.rabatt_ombygging ?? null) === null && trengerSats('ombygging')) {
        return jsonSvar({ error: `Kundens ombygging-rabatt er ikke satt ${settStedet} (står tomt, ikke 0 %) - sett en verdi (0 hvis ingen rabatt skal gis) før fakturering, eller huk av «Bruk kundens avtalte rabatt».` }, 400)
      }
      if ((rabattRad?.rabatt_ekstra_utstyr ?? null) === null && trengerSats('ekstra')) {
        return jsonSvar({ error: `Kundens rabatt for ekstra utstyr er ikke satt ${settStedet} (står tomt, ikke 0 %) - sett en verdi (0 hvis ingen rabatt skal gis) før fakturering, eller huk av «Bruk kundens avtalte rabatt».` }, 400)
      }
      // Samme regel for modulsystem, men BARE når portal-raden finnes og har feltet tomt (NULL =
      // ikke tatt stilling til i portalen). Lokal kilde (inkl. "ingen rad i det hele tatt") har
      // ingen slik kolonne/kilde: 0 %, ingen stopp - uendret, Henriks spørsmål 23.11 gjaldt bare
      // ombygging/ekstra utstyr.
      if (rabattKilde === 'portal' && rabattRad?.rabatt_modulsystem === null && trengerSats('modulsystem')) {
        return jsonSvar({ error: `Kundens modulsystem-rabatt er ikke satt ${settStedet} (står tomt, ikke 0 %) - sett en verdi (0 hvis ingen rabatt skal gis) før fakturering, eller huk av «Bruk kundens avtalte rabatt».` }, 400)
      }
    }

    // Kontaktperson (o.eier i appen, kalt "Kontaktperson" i PDF-rapporten) - kobles KUN
    // hvis en person med samme navn allerede finnes registrert på denne Fiken-kontakten.
    // Fiken krever navn+e-post for å OPPRETTE en kontaktperson, og appen har ingen e-post
    // lagret på "eier" - så vi oppretter aldri en ny her, bare bruker en som finnes fra før.
    //
    // s90-...-fiken-kontaktperson (bedt om av Henrik): tidligere hoppet dette BARE stille over
    // uten kontaktperson når ingen match fantes - en selger fra Forhandlerportalen (ny ELLER en
    // av de ca. 270 eksisterende) uten en tilsvarende Fiken-kontaktperson ble aldri synlig for
    // noen. Nå er dette et HARDT STOPP (Henriks eksplisitte svar: ingen unnslippingsluke) -
    // fakturering stanses (samme runde-trip-mønster som needsBekreftelse over for en ukjent
    // kunde) til kontaktpersonen faktisk er opprettet i Fiken (ny edge-funksjon fiken-opprett-
    // kontaktperson), og klienten prøver fakturering på nytt automatisk etterpå.
    let contactPersonId: number | undefined
    if (kontaktpersonNavn) {
      const kontaktRes = await fikenFetch(`/companies/${slug}/contacts/${contactId}`)
      if (kontaktRes.ok) {
        const kontakt = await kontaktRes.json()
        const treff = (kontakt.contactPerson || []).find((p: any) => (p.name || '').toLowerCase() === kontaktpersonNavn.toLowerCase())
        if (treff) {
          contactPersonId = treff.contactPersonId
        } else {
          return jsonSvar({
            needsKontaktperson: true,
            ordreId,
            kundeNavn,
            kontaktpersonNavn,
            contactId,
            fikenKundeNavn: kontakt.name || kundeNavn,
          })
        }
      }
      // kontaktRes.ok === false: kunne ikke sjekke (Fiken nede/feil) - uendret oppførsel, fakturer
      // videre uten kontaktperson fremfor å blokkere på noe vi ikke klarte å bekrefte.
    }

    const idag = norskDato()
    // Ordrereferanse: "<chassis> - <regnr>" hvis regnr finnes, ellers bare chassisnr.
    // Kommentar på siste linje: "Ch. nr. <chassis>" - begge deler bekreftet av Henrik.
    // En LEVERANSE (ordre uten bil, 2026-11-03) kan mangle chassis og sender i stedet en ferdig referanse (merking, reg.nr og chassis det finnes av); den brukes
    // slik den er (maks 100 tegn). Bil-ordrer sender ingen `referanse` og får samme referanse som før.
    const ordreReferanse = typeof referanse === 'string' && referanse.trim()
      ? referanse.trim().slice(0, 100)
      : (chassisNr ? (regnr ? `${chassisNr} - ${regnr}` : chassisNr) : undefined)
    const linjerMedIndeks = linjer.map((l: any, i: number) => {
      const produkt = produktMap.get(String(l.produktnummer))!
      const line: Record<string, unknown> = { productId: produkt.productId, quantity: l.antall || 1 }
      // Fiken arver IKKE nødvendigvis produktets egen inntektskonto automatisk på en
      // fakturalinje opprettet via API-et (bekreftet av Henrik: kontoen kom ikke inn av
      // seg selv) - send den derfor eksplisitt (validert obligatorisk over). Feltnavnet
      // er bekreftet identisk på både produktet og en faktisk utstedt fakturalinje
      // ("incomeAccount") ved å lese en ekte faktura tilbake fra Fiken.
      line.incomeAccount = produkt.konto
      const erOverstyrtBelop = l.belop !== undefined && l.belop !== null
      // Prislås (s09-023): en linje som har fått pris+mva frosset da den ble lagt til/endret
      // på ordren (se oppdater_ordre_fiken_linje(_ved_id) i migrasjon 20261030220000) bruker
      // DEN prisen her, ikke Fikens pris slik den er akkurat denne dagen - ellers kunne en
      // prisendring i Fiken (prissynk) mellom bestilling og fakturering endre det kunden
      // faktureres uten at noen merket det. Linjer uten frosset pris (lagt til før denne
      // migrasjonen, eller produktnummer uten rad i fiken_priser) er uendret: ingen unitPrice
      // satt her, Fiken fyller inn produktets pris slik den er i dag - akkurat som før.
      const erLaastPris = !erOverstyrtBelop && l.pris !== undefined && l.pris !== null && l.mva
      if (erOverstyrtBelop) {
        line.unitPrice = Math.round(Number(l.belop) * 100)
        line.vatType = 'high' // 25% - alltid, uavhengig av drivstoff-satsen som ga beløpet (bekreftet av Henrik)
      } else {
        if (erLaastPris) {
          line.unitPrice = Math.round(Number(l.pris) * 100)
          line.vatType = l.mva
        }
        // s08-048 (Henrik 30.10/31.10 kveld): en linje som kom fra en portal-bestilling har
        // fått forhandlerens rabatt FROSSET på linjen (l.rabatt, satt av
        // leggTilPortalUtstyrLinjer() i js/lager.js da ordren ble bekreftet) - den brukes i
        // stedet for kundens generelle sats i fiken_kunde_rabatt, slik Henrik bestemte
        // ("rabattene skal være de som er i forhandlerportalen"). Linjer uten frosset rabatt
        // (vanlige ordre, eller portal-linjer lagt til før denne endringen) er uendret:
        // kundens avtalte sats, som før. Drivstoff (overstyrt beløp) skal ALDRI ha rabatt.
        // rabattSkalBrukes er nå en TOPPNIVÅ-overstyring (rettet 5.11) - gjelder også en
        // linje med frosset portal-rabatt. Før dette ignorerte en slik linje avkrysningen
        // "Bruk kundens avtalte rabatt" helt, stikk i strid med det teksten lover.
        const erLaastRabatt = typeof l.rabatt === 'number' && Number.isFinite(l.rabatt)
        const kat = linjeKategori(produkt, kategoriMap, String(l.produktnummer), ingenRabatt)
        // 'ingen_rabatt' (portalen, per modell): alltid 0 %. En FROSSET rabatt (erLaastRabatt) vinner fortsatt, uendret.
        const kategoriSats = kat === 'ingen_rabatt' ? 0 : kat === 'ombygging' ? rabattOmbygging : kat === 'modulsystem' ? rabattModulsystem : rabattEkstraUtstyr
        const rabatt = !rabattSkalBrukes ? 0 : (erLaastRabatt ? l.rabatt : kategoriSats)
        if (rabatt > 0) line.discount = rabatt
      }
      if (chassisNr && i === linjer.length - 1) line.comment = `Ch. nr. ${chassisNr}`
      return line
    })
    const draftBody = {
      type: 'invoice',
      customerId: contactId,
      ...(contactPersonId ? { contactPersonId } : {}),
      daysUntilDueDate: 10, // 93,6% av 595 ekte fakturaer bruker 10 dager - verifisert, ikke antatt
      issueDate: idag,
      ourReference: 'Jan Børre Sigurdsen',
      // Driftskontoen fakturaen skal betales til - satt eksplisitt fordi Fiken sin egen
      // default ikke traff riktig konto (bekreftet av Henrik 2026-09-17).
      bankAccountNumber: FIKEN_DRIFTSKONTO,
      ...(ordreReferanse ? { orderReference: ordreReferanse } : {}),
      lines: linjerMedIndeks,
    }

    // Atomisk reservasjon RETT FØR selve Fiken-kallet (BØR RETTES-funn 5.11, s90-20261104-6:
    // "sjekk+skriving i fiken-fakturer har ingen claim mot to samtidige kall"). To nesten
    // samtidige kall (to administratorer, eller ett dobbeltklikk som når frem to ganger) kan
    // begge passere SELECT-sjekken lenger opp mens begge ser fiken_kladd_url som null, og begge
    // opprette en EKTE, egen kladd i Fiken - bare den ene blir husket av appen, den andre blir
    // en usynlig foreldreløs kladd. Samme mønster som send-frakt-epost sin leveranseBestilling
    // (claim FØR ekstern side-effekt, frigi ved feil), bare med en sentinel-verdi (KLADD_RESERVERT,
    // deklarert øverst i funksjonen) i stedet for et eget tidsstempel-felt.
    const { data: klaimet, error: klaimFeil } = await supabase
      .from('ordrer')
      .update({ fiken_kladd_url: KLADD_RESERVERT })
      .eq('id', ordreId)
      .is('fiken_kladd_url', null)
      .select('id')
    if (klaimFeil) return jsonSvar({ error: 'Kunne ikke reservere ordren for fakturering: ' + klaimFeil.message }, 500)
    if (!klaimet || !klaimet.length) {
      // Tapte reservasjonen - et annet, nesten samtidig kall vant. Les ferske tilstanden i
      // stedet for å gjette: er kladden alt opprettet (vinneren rakk å fullføre), returner den
      // som idempotens-sjekken over ville gjort; er den fortsatt midt i et Fiken-kall hos
      // vinneren (sentinel-verdien), si fra i stedet for å opprette en dobbel kladd.
      const { data: friskOrdre } = await supabase.from('ordrer').select('fiken_kladd_url').eq('id', ordreId).maybeSingle()
      if (friskOrdre?.fiken_kladd_url && friskOrdre.fiken_kladd_url !== KLADD_RESERVERT) {
        return jsonSvar({ ok: true, draftUrl: friskOrdre.fiken_kladd_url, alleredeOpprettet: true }, 200)
      }
      return jsonSvar({ error: 'Et annet kall fakturerer allerede denne ordren akkurat nå - vent et par sekunder og prøv igjen' }, 409)
    }

    // Fra her av er ordren RESERVERT (sentinel-verdien) - ALLE utganger herfra og ned, inkludert
    // en uventet exception (f.eks. nettverksfeil mot Fiken), MÅ enten fullføre med en ekte
    // kladd-URL eller eksplisitt frigi reservasjonen igjen. Uten denne garantien ville en
    // forbigående feil (som FØR denne rettelsen bare lot ordren stå uendret, fritt å prøve på
    // nytt) i stedet låse ordren fast for alltid med en sentinel-verdi ingen rydder opp i.
    try {
      const draftRes = await fikenFetch(`/companies/${slug}/invoices/drafts`, {
        method: 'POST',
        body: JSON.stringify(draftBody),
      })
      if (!draftRes.ok) {
        const feiltekst = await draftRes.text()
        await supabase.from('ordrer').update({ fiken_kladd_url: null }).eq('id', ordreId).eq('fiken_kladd_url', KLADD_RESERVERT)
        return jsonSvar({ error: `Fiken avviste kladden (${draftRes.status}): ${feiltekst}` }, 502)
      }

      const draftUrl = draftRes.headers.get('Location') || ''
      if (!draftUrl) {
        // Uventet: Fiken svarte OK, men uten en Location-header å hente kladd-adressen fra. En
        // reell kladd KAN ha blitt opprettet i Fiken likevel, så dette logges for oppfølging -
        // frigi reservasjonen i stedet for å la ordren stå fast med sentinel-verdien for alltid.
        console.error(`fiken-fakturer: Fiken svarte ${draftRes.status} uten Location-header for ordre ${ordreId}`)
        await supabase.from('ordrer').update({ fiken_kladd_url: null }).eq('id', ordreId).eq('fiken_kladd_url', KLADD_RESERVERT)
        return jsonSvar({ error: 'Fiken opprettet kladden, men ga ingen adresse tilbake - sjekk i Fiken om den faktisk ble laget før du prøver igjen' }, 502)
      }
      // Lagres her, server-side, i SAMME kall som kladden faktisk ble opprettet i Fiken - ikke
      // avhengig av at klientens nettleser fortsatt er tilkoblet og rekker sitt eget save()-kall
      // etterpå (se s09-006: "kladd-adressen kastes" var nettopp symptomet på at den eneste
      // lagringen var klient-initiert). fakturert settes også her av samme grunn; klientens egen
      // save() rett etter gjør det samme, men er nå en ufarlig duplikat, ikke den eneste lagringen.
      // fiken_faktura_referanse (4.11, s90-20261104-5): ØYEBLIKKSBILDET av orderReference-teksten
      // slik den faktisk ble sendt til Fiken NÅ - ikke noe fiken-faktura-status-synk skal regne ut
      // på nytt senere fra ordrens DA VÆRENDE chassis/regnr, som kan endre seg (f.eks. et regnr
      // lagt inn etter fakturering) og da aldri mer matche det som faktisk står i Fiken.
      const { error: lagreFeil } = await supabase
        .from('ordrer')
        .update({ fiken_kladd_url: draftUrl, fakturert: true, fiken_faktura_referanse: ordreReferanse ?? null })
        .eq('id', ordreId)
      if (lagreFeil) console.error('Kunne ikke lagre fiken_kladd_url på ordren:', lagreFeil.message)

      return jsonSvar({ ok: true, draftUrl }, 201)
    } catch (e) {
      // Kladden kan i prinsippet ha blitt opprettet i Fiken selv om NETTVERKSSVARET feilet
      // (f.eks. tidsavbrudd rett før svaret kom tilbake) - frigjøringen her kan derfor i et
      // svært sjeldent tilfelle la en reell, foreldreløs kladd stå i Fiken uten at appen vet om
      // den. Dette er samme avveining som FØR denne rettelsen (en feilet fikenFetch ga alltid
      // ubetinget retry), bare nå eksplisitt for reservasjonen også - ALDRI la ordren stå låst.
      await supabase.from('ordrer').update({ fiken_kladd_url: null }).eq('id', ordreId).eq('fiken_kladd_url', KLADD_RESERVERT)
      throw e
    }
  } catch (e) {
    return jsonSvar({ error: String(e) }, 500)
  }
})
