// RENT LESEVERKTØY: forteller hvor et Fiken-produktnummer brukes i bestillingsappen (Salmaker'n), slik at Forhandlerportalen kan advare
// før en admin bytter nummer på eller deaktiverer et produkt. Bestillingsappen og faktureringen (fiken-fakturer) slår opp Fiken-produkter
// PÅ NUMMER: endres et nummer i Fiken, stopper faktureringen for det produktet («Fant ikke Fiken-produkt for produktnummer ...») til appen er oppdatert.
//
// Tre kilder:
// 1. Faste numre: Forhandlerportalens katalog (portal_produkter: varianter med rolle og produkter med «velges når», som appen leser
//    numrene fra) pluss en minimal reserveliste for numre appens kode bruker uten at portalen styrer dem. Se logikk.ts (fra 2026-12-02,
//    Henger igjen s09-026/s04-003; før det var dette en håndskrevet liste FASTE_NUMRE her).
// 2. lager_oppskrifter.fiken_produktnummer (oppskrifter som skriver fakturalinjer).
// 3. ordrer.fiken_linjer for ordrer som IKKE er fakturert ennå (fakturagrunnlaget som sendes til Fiken).
// Beskyttet med den delte hemmeligheten (x-sync-secret) fordi svaret inneholder ordredata (regnr/kunde). Skriver aldri noe.
import { fasteGrunner, portalKildeFeil, type PortalRad } from './logikk.ts'

const SYNC_SECRET = Deno.env.get('FIKEN_SYNC_SECRET')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonSvar(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } })
}

const MAX_NUMBERS = 50
const MAX_REASONS = 8
const PAGE_SIZE = 1000

// Sortert på id og lest til en TOM side: uten sortering gir offset-paginering ingen garanti (rader kan hoppes over eller dobles når ordrer oppdateres underveis), og
// et lavere max-rows i prosjektet enn PAGE_SIZE ville stoppet løkken for tidlig hvis vi sluttet på «færre enn PAGE_SIZE».
async function rest(path: string, orderCol = 'id'): Promise<unknown[]> {
  const out: unknown[] = []
  for (let page = 0; page < 200; page++) {
    const offset = out.length
    const sep = path.includes('?') ? '&' : '?'
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}${sep}order=${orderCol}.asc&limit=${PAGE_SIZE}&offset=${offset}`, {
      headers: { apikey: SERVICE_KEY!, Authorization: `Bearer ${SERVICE_KEY}` },
    })
    if (!res.ok) throw new Error(`${path.split('?')[0]} svarte ${res.status}: ${await res.text()}`)
    const rows = (await res.json()) as unknown[]
    if (rows.length === 0) break
    out.push(...rows)
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return jsonSvar({ error: 'Bare POST er støttet' }, 405)
  try {
    if (!SYNC_SECRET) return jsonSvar({ error: 'Ingen delt hemmelighet (FIKEN_SYNC_SECRET) er satt opp ennå' }, 500)
    if (req.headers.get('x-sync-secret') !== SYNC_SECRET) return jsonSvar({ error: 'Ugyldig eller manglende x-sync-secret' }, 401)
    if (!SUPABASE_URL || !SERVICE_KEY) return jsonSvar({ error: 'Mangler Supabase-tilgang i funksjonen' }, 500)

    const body = await req.json().catch(() => null)
    const raw = Array.isArray(body?.productNumbers) ? body.productNumbers : null
    if (!raw || raw.length === 0 || raw.length > MAX_NUMBERS || raw.some((n: unknown) => typeof n !== 'string' || !n.trim() || n.length > 40)) {
      return jsonSvar({ ok: false, error: `productNumbers må være en liste med 1-${MAX_NUMBERS} produktnumre` }, 400)
    }
    const numbers = [...new Set<string>(raw.map((n: string) => n.trim()))]
    const brukt: Record<string, string[]> = Object.fromEntries(numbers.map((n) => [n, []]))
    const add = (nr: string, why: string) => {
      if (brukt[nr] && brukt[nr].length <= MAX_REASONS) brukt[nr].push(why)
    }

    // Feiler lesingen, eller er synken tom/ødelagt, svarer funksjonen 502 (portalen viser «kunne ikke sjekke»), aldri et stille «ikke i bruk».
    const portalRader = (await rest(
      'portal_produkter?select=portal_id,fiken_nummer,type,modell_slug,modell_navn,navn,app_rolle,velges_nar&fiken_nummer=not.is.null',
      'portal_id',
    )) as PortalRad[]
    const kildeFeil = portalKildeFeil(portalRader)
    if (kildeFeil) return jsonSvar({ ok: false, error: kildeFeil }, 502)
    const faste = fasteGrunner(numbers, portalRader)
    for (const nr of numbers) {
      for (const g of faste[nr]) add(nr, g)
    }

    const oppskrifter = (await rest('lager_oppskrifter?select=navn,fiken_produktnummer&fiken_produktnummer=not.is.null')) as { navn: string; fiken_produktnummer: string }[]
    for (const o of oppskrifter) {
      // Feltet kan ha flere numre («500, 502»), se oppskriftProduktnumre() i js/lager.js.
      for (const nr of String(o.fiken_produktnummer ?? '').split(/[\s,;]+/).map((n) => n.trim()).filter(Boolean)) {
        if (brukt[nr]) add(nr, `Lager-oppskrift «${o.navn || 'uten navn'}»`)
      }
    }

    const ordrer = (await rest('ordrer?select=id,regnr,kunde,fiken_linjer&fakturert=eq.false')) as {
      id: string
      regnr: string | null
      kunde: string | null
      fiken_linjer: { produktnummer?: string }[] | null
    }[]
    for (const o of ordrer) {
      const linjer = Array.isArray(o.fiken_linjer) ? o.fiken_linjer : []
      const sett = new Set(linjer.map((l) => String(l?.produktnummer ?? '').trim()))
      for (const nr of numbers) {
        if (sett.has(nr)) add(nr, `Ordre ${o.regnr || o.id}${o.kunde ? ` (${o.kunde})` : ''}, ikke fakturert ennå`)
      }
    }

    return jsonSvar({ ok: true, brukt, kilder: { portalProdukter: portalRader.length, oppskrifter: oppskrifter.length, ikkeFakturerteOrdrer: ordrer.length } })
  } catch (e) {
    return jsonSvar({ ok: false, error: String(e) }, 502)
  }
})
