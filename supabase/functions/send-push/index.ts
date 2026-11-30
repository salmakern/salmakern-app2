import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const VAPID_PUBLIC  = Deno.env.get('VAPID_PUBLIC_KEY')!
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY')!
const VAPID_EMAIL   = Deno.env.get('VAPID_EMAIL')!

webpush.setVapidDetails(`mailto:${VAPID_EMAIL}`, VAPID_PUBLIC, VAPID_PRIVATE)

const STATUS_NAVN: Record<string, string> = {
  hentet:          'Hentet',
  klar_henting:    'Klar for henting',
  vist_biltilsyn:  'Vist på biltilsynet',
  klar_visning:    'Klar for visning',
  ikke_veid:       'Ikke veid',
  paabegynt:       'Påbegynt',
  ikke_paabegynt:  'Ikke påbegynt',
  paa_vei:         'På vei',
  // Leveranse (ordre uten bil, 2026-11-03): egne statuser, ellers ville varselet vist den rå statuskoden («er under_arbeid»)
  under_arbeid:    'Under arbeid',
  klar_sending:    'Klar til sending',
  sendt:           'Sendt',
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const FN = 'send-push'
// Klient-kallene (godkjenner-chat, møter, fravær, lager, ny ordre) kommer fra enhver innlogget ansatt, ikke bare admin - derfor alle kjente roller, som vegvesen-oppslag.
const TILLATTE_ROLLER = ['admin', 'godkjenner', 'ansatt', 'verneombud']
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

// ── SERVER-KALLER BEGIN (bare send-push - ligger bevisst UTENFOR den delte blokken over, som dermed er byte-lik i alle fire funksjonene; test/edge-auth-gate.test.js vokter begge) ──
// send-push har to slags legitime kallere: innloggede ansatte i nettleseren (den delte gaten) og SERVER-til-server-kall som aldri har en ansatt-sesjon: cron-jobbene
// «paaminnelser-sjekk» og «daglig-paaminnelse» og triggeren «ordre-push» (public.ordre_push_trigger_fn). De sender en EGEN delt hemmelighet i headeren x-server-secret
// (funksjonshemmeligheten SEND_PUSH_SERVER_SECRET, og Vault-hemmeligheten send_push_server_secret i databasen). Et kall med riktig hemmelighet er en egen, gyldig kategori
// (via: 'server'): ingen oppslag mot databasen, slippes gjennom også når håndheving er på, og logges som én edge_auth-linje som resten (aldri hemmeligheten).
// Hvorfor ikke service_role-nøkkelen i Authorization (første forsøk 31.10): nøkkelen i Vault er en ANNEN verdi enn SUPABASE_SERVICE_ROLE_KEY funksjonen ser (bekreftet med
// SHA-256-sammendrag), så en sammenligning mot den traff aldri. En egen hemmelighet er uavhengig av hva plattformen legger i de innebygde nøklene. Authorization er uendret og
// brukes bare av Supabase-porten (verify_jwt); x-server-secret er ikke i CORS-listen, så en nettleser kan ikke engang sende den.
// Sammenligningen går på SHA-256 av begge sider med en løkke uten tidlig avbrudd, så verken lengde eller første avvikende tegn lekker. Manglende eller for kort
// hemmelighet (under 32 tegn) i miljøet gir aldri treff. Rollback = fjern SEND_PUSH_SERVER_SECRET (da regnes alle som vanlige kallere; i myk modus endres ingenting) eller fjern navnet fra EDGE_AUTH_ENFORCE.
async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
}

async function erServerKall(req: Request): Promise<boolean> {
  const hemmelighet = Deno.env.get('SEND_PUSH_SERVER_SECRET') ?? ''
  const sendt = (req.headers.get('x-server-secret') ?? '').trim()
  if (hemmelighet.length < 32 || !sendt) return false
  const [a, b] = await Promise.all([sha256(sendt), sha256(hemmelighet)])
  let avvik = 0
  for (let i = 0; i < a.length; i++) avvik |= a[i] ^ b[i]
  return avvik === 0
}

// Brukes i stedet for innloggingsgate() i handleren: server-kall slippes gjennom, alt annet går til den delte gaten (som logger og eventuelt avviser).
async function sendPushGate(req: Request): Promise<{ status: number; melding: string } | null> {
  let server = false
  try {
    server = await erServerKall(req)
  } catch {
    // Selve sammenligningen feilet (skal ikke skje): la den delte gaten avgjøre i stedet for å anta server.
  }
  if (!server) return innloggingsgate(req)
  console.log(JSON.stringify({ edge_auth: 1, fn: FN, via: 'server', grunn: 'delt_hemmelighet', rolle: '', ansatt_id: null, haandhevet: HAANDHEV, origin: req.headers.get('origin') ?? '' }))
  return null
}
// ── SERVER-KALLER END ──

// Gir dagens dato og klokkeslett (i minutter siden midnatt) i Oslo lokaltid, uavhengig
// av at serveren selv kjører i UTC - håndterer sommer-/vintertid automatisk via Intl.
function osloNaa(): { dato: string, minutter: number } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  })
  const deler = Object.fromEntries(fmt.formatToParts(new Date()).map(p => [p.type, p.value]))
  return { dato: `${deler.year}-${deler.month}-${deler.day}`, minutter: Number(deler.hour) * 60 + Number(deler.minute) }
}
function imorgenDato(dagensDato: string): string {
  const d = new Date(dagensDato + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
// "2026-10-23" -> "23.10" - kort norsk datoformat til varseltekst.
function fmtDatoKort(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}.${m}`
}

// Biltilsyn-meldingene (samme dag, kvelden før og glemt time) bruker samme identifikator og stedformat.
function biltilsynBil(o: { chassis?: string | null, regnr?: string | null, kunde?: string | null }): string {
  return o.chassis || o.regnr || o.kunde || 'Bil'
}
function biltilsynStedTekst(o: { tid_biltilsynet_sted?: string | null }): string {
  return o.tid_biltilsynet_sted ? ` (${o.tid_biltilsynet_sted})` : ''
}
// Glemt-sjekken: kl. 07:30 norsk tid, og statusene som viser at bilen er vist (eller kommet lenger).
const GLEMT_BILTILSYN_MINUTT = 7 * 60 + 30
const BILTILSYN_FERDIG_STATUSER = ['vist_biltilsyn', 'klar_henting', 'hentet']

// Sender hver melding kun til abonnentene som hører til deltakerIder - tom/manglende
// deltakerIder betyr "alle" (bevarer eksisterende oppførsel for biltilsyn-varsler m.m.).
// ordreId (når meldingen faktisk gjelder én bestemt ordre) legges på url-en som
// ?ordre=<id>, slik at et klikk på selve varselet kan hoppe rett til den ordren
// i stedet for bare å åpne appen på forsiden - se notificationclick i sw.js.
async function sendTilAbonnenter(
  supabase: ReturnType<typeof createClient>,
  meldinger: { title: string, body: string, deltakerIder?: number[], ordreId?: string }[]
) {
  if (!meldinger.length) return
  const { data: subs } = await supabase.from('push_abonnement').select('*')
  if (!subs?.length) return
  for (const msg of meldinger) {
    const mottakere = (msg.deltakerIder && msg.deltakerIder.length)
      ? subs.filter((s: any) => msg.deltakerIder!.includes(s.ansatt_id))
      : subs
    if (!mottakere.length) continue
    const url = '/salmakern.html' + (msg.ordreId ? `?ordre=${msg.ordreId}` : '')
    const melding = JSON.stringify({ title: msg.title, body: msg.body, url })
    await Promise.allSettled(mottakere.map(async (sub: any) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, melding)
      } catch (e: any) {
        if (e.statusCode === 410 || e.statusCode === 404) {
          await supabase.from('push_abonnement').delete().eq('endpoint', sub.endpoint)
        }
      }
    }))
  }
}

// Gir " (Navn1, Navn2)" for et sett ansatt-IDer, eller '' hvis ingen er valgt ELLER
// utvalget tilfeldigvis dekker samtlige aktive ansatte (da regnes det som "alle").
async function deltakerNavnSuffiks(supabase: ReturnType<typeof createClient>, ider?: number[]): Promise<string> {
  if (!ider || !ider.length) return ''
  const { data: aktive } = await supabase.from('ansatte').select('id').eq('aktiv', true)
  const aktiveIder = (aktive ?? []).map((a: any) => a.id)
  const dekkerAlleAktive = aktiveIder.length > 0 && aktiveIder.every((id: number) => ider.includes(id))
  if (dekkerAlleAktive) return ''
  const { data } = await supabase.from('ansatte').select('id, navn').in('id', ider)
  const navn = (data ?? []).map((a: any) => a.navn).filter(Boolean)
  return navn.length ? ` (${navn.join(', ')})` : ''
}

Deno.serve(async (req) => {
  // Nettlesere sender en tom "preflight"-forespørsel (OPTIONS) før selve POST-kallet
  // når man kaller funksjonen direkte fra en annen origin med Authorization-header.
  // Uten dette svaret prøver koden under å JSON-parse den tomme OPTIONS-requesten og krasjer,
  // og selve POST-kallet med det ekte innholdet blokkeres av nettleseren.
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  try {
    const avvist = await sendPushGate(req)
    if (avvist) return new Response(avvist.melding, { status: avvist.status, headers: CORS_HEADERS })

    const raw = await req.text()
    if (!raw) {
      // Rettet 5.11 (sikkerhetsgjennomgang): logget tidligere ALLE headere, inkl. Authorization
      // (bearer-token) og apikey - en tom-body-forespørsel (f.eks. en utenforstående som prøver
      // seg, eller en helt vanlig feilkonfigurert klient) ville da lagret ekte legitimasjon i
      // klartekst i funksjonsloggene i opptil 7 dager, lesbart for alle med dashbord-tilgang.
      console.error('Tom body mottatt. Method:', req.method)
      return new Response('tom body', { status: 400, headers: CORS_HEADERS })
    }
    const payload = JSON.parse(raw)
    console.log('Payload type:', payload.type)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    // Sendes fra klienten idet en ny melding postes i chatten mellom admin/godkjennere -
    // varsler alle ANDRE deltakere (aldri avsenderen selv om sin egen melding). Kun én av
    // de to admin-kontoene (id 17, Jan Henrik) er med i denne chatten - se samme sperre i
    // js/arkiv-mer.js (GODKJENNER_CHAT_ADMIN_ID) og RLS-policyene for godkjenner_meldinger.
    const GODKJENNER_CHAT_ADMIN_ID = 17
    if (payload.type === 'godkjenner_melding') {
      const { data: mottakere } = await supabase
        .from('ansatte')
        .select('id, rolle')
        .in('rolle', ['admin', 'godkjenner'])
        .eq('aktiv', true)
        .neq('id', payload.avsenderId)
      const mottakerIder = (mottakere ?? [])
        .filter((a: any) => a.rolle === 'godkjenner' || a.id === GODKJENNER_CHAT_ADMIN_ID)
        .map((a: any) => a.id)
      if (mottakerIder.length) {
        await sendTilAbonnenter(supabase, [{
          title: `Ny melding fra ${payload.avsenderNavn}`,
          body: payload.tekst,
          deltakerIder: mottakerIder
        }])
      }
      return new Response('ok', { status: 200, headers: CORS_HEADERS })
    }

    // Sendes fra klienten idet et møte opprettes - umiddelbart varsel, kun til de
    // eventuelt utvalgte deltakerne (tom liste = alle).
    if (payload.type === 'nytt_mote') {
      const navnSuffiks = await deltakerNavnSuffiks(supabase, payload.deltakerIder)
      await sendTilAbonnenter(supabase, [{
        title: 'Nytt møte satt',
        body: `${payload.tittel} - ${payload.dato?.split('-').reverse().join('.')} kl. ${payload.tid}${navnSuffiks}`,
        deltakerIder: payload.deltakerIder
      }])
      return new Response('ok', { status: 200, headers: CORS_HEADERS })
    }

    // Sendes fra klienten (timer.js, varsleAdminOmFravaer()) idet en ansatt registrerer
    // syk eller egenmelding - KUN til admin-kontoer, aldri alle ansatte (dette er
    // lønnsrelatert informasjon om en navngitt kollega). Bedt om av Henrik 2026-10-23: han
    // skal vite med en gang i stedet for å oppdage det tilfeldigvis senere.
    if (payload.type === 'fravaer_registrert') {
      const { data: adminer, error: adminErr } = await supabase
        .from('ansatte')
        .select('id')
        .eq('rolle', 'admin')
        .eq('aktiv', true)
      if (adminErr) console.error('Henting av admin-liste feilet:', adminErr.message)
      const adminIder = (adminer ?? []).map((a: any) => a.id)
      if (adminIder.length) {
        const typeTekst = payload.fravaerType === 'syk' ? 'sykmeldt'
          : payload.fravaerType === 'ugyldig_fravaer' ? 'har registrert UGYLDIG FRAVÆR'
          : 'har registrert egenmelding'
        const periodeTekst = payload.fraDato === payload.tilDato
          ? fmtDatoKort(payload.fraDato)
          : `${fmtDatoKort(payload.fraDato)}-${fmtDatoKort(payload.tilDato)}`
        const ubetaltTekst = payload.betalt === false ? ' - UBETALT (mer enn 4 egenmeldinger siste 12 mnd)' : ''
        await sendTilAbonnenter(supabase, [{
          title: `${payload.ansattNavn} ${typeTekst}`,
          body: `${periodeTekst}${ubetaltTekst}`,
          deltakerIder: adminIder
        }])
      }
      return new Response('ok', { status: 200, headers: CORS_HEADERS })
    }

    // Samlet PIN-sperre (migrasjon 20261125200000_pin_nodbrems.sql): sendes BARE fra databasen
    // (_sikkerhet_push) når den automatiske 30-feil-sperren slår inn, og når en admin trekker eller
    // opphever nødbremsen. Godtas kun som server-kall (riktig x-server-secret), ellers kunne enhver
    // innlogget ansatt sende falske sikkerhetsvarsler til admin. Går bare til aktive admin-kontoer,
    // ved nødbrems ikke til den som trakk/opphevet (de vet det allerede). NB: tom deltakerliste
    // betyr «alle» i sendTilAbonnenter, så den sendes bare når det faktisk finnes mottakere.
    if (payload.type === 'pin_global_sperre') {
      let server = false
      try { server = await erServerKall(req) } catch { server = false }
      if (!server) {
        console.log('pin_global_sperre avvist: ikke et server-kall')
        return new Response('bare server', { status: 403, headers: CORS_HEADERS })
      }
      const hendelse = String(payload.hendelse ?? '')
      const avId = Number.isInteger(payload.avId) ? payload.avId : null
      const tekster: Record<string, { title: string, body: string }> = {
        global_sperre: {
          title: 'PIN-innlogging sperret',
          body: '30 feil PIN-forsøk på 10 minutter - all PIN-innlogging er sperret i inntil 10 minutter (også for admin).',
        },
        nodbrems_pa: { title: 'Nødbrems trukket', body: 'All PIN-innlogging er stengt og alle økter er logget ut.' },
        nodbrems_av: { title: 'Nødbrems opphevet', body: 'PIN-innlogging er åpnet igjen. Alle må sette ny PIN ved neste innlogging.' },
      }
      const tekst = tekster[hendelse]
      if (!tekst) return new Response('ukjent hendelse', { status: 400, headers: CORS_HEADERS })
      const { data: adminer, error: adminErr } = await supabase
        .from('ansatte')
        .select('id, navn')
        .eq('rolle', 'admin')
        .eq('aktiv', true)
      if (adminErr) console.error('Henting av admin-liste feilet:', adminErr.message)
      const av = (adminer ?? []).find((a: any) => a.id === avId)
      const mottakere = (adminer ?? []).map((a: any) => a.id).filter((id: number) => hendelse === 'global_sperre' || id !== avId)
      if (mottakere.length) {
        await sendTilAbonnenter(supabase, [{
          title: tekst.title,
          body: av ? `${tekst.body} (${av.navn})` : tekst.body,
          deltakerIder: mottakere,
        }])
      }
      return new Response('ok', { status: 200, headers: CORS_HEADERS })
    }

    // Kalles jevnlig av en cron-jobb (ikke fra klienten) - sjekker selv om noe er i ferd
    // til å skje, istedenfor å få beskjed om det. Kan sende flere ulike varsler i ett kall.
    if (payload.type === 'paaminnelser_sjekk') {
      const naa = osloNaa()
      const meldinger: { title: string, body: string, deltakerIder?: number[], ordreId?: string }[] = []

      // --- Time på biltilsynet, sendes når det er N minutter eller mindre igjen ---
      // N er 30 som standard, men kan overstyres per stasjonsnavn (tid_biltilsynet_sted) via
      // innstillinger.biltilsyn_reisetider (Henrik 11.11: fyller inn reisetid per stasjon
      // selv - se Mer → Reisetid pr. kontrollstasjon i appen). Ukjent/ikke-registrert sted
      // bruker fortsatt 30 min, uendret oppførsel for alle som ikke har registrert noe.
      const { data: innst, error: innstErr } = await supabase
        .from('innstillinger')
        .select('biltilsyn_reisetider')
        .eq('id', 1)
        .maybeSingle()
      if (innstErr) console.error('Henting av reisetider feilet:', innstErr.message)
      const reisetider = new Map<string, number>()
      for (const r of (innst?.biltilsyn_reisetider ?? []) as { sted?: string, minutter?: number }[]) {
        if (r?.sted && Number(r.minutter) > 0) reisetider.set(String(r.sted).trim().toLowerCase(), Number(r.minutter))
      }

      const { data: ordre, error: ordreErr } = await supabase
        .from('ordrer')
        .select('id, chassis, regnr, kunde, tid_biltilsynet, tid_biltilsynet_tid, tid_biltilsynet_sted')
        .eq('tid_biltilsynet', naa.dato)
        .eq('biltilsyn_varslet', false)
        .not('tid_biltilsynet_tid', 'is', null)
      if (ordreErr) console.error('Henting av ordre feilet:', ordreErr.message)

      const varsletOrdreIder: string[] = []
      for (const o of ordre ?? []) {
        if (!o.tid_biltilsynet_tid) continue
        const [t, m] = o.tid_biltilsynet_tid.split(':').map(Number)
        if (Number.isNaN(t) || Number.isNaN(m)) continue
        const diff = (t * 60 + m) - naa.minutter
        const grense = reisetider.get(String(o.tid_biltilsynet_sted || '').trim().toLowerCase()) ?? 30
        if (diff >= 0 && diff <= grense) {
          const bil = biltilsynBil(o)
          const stedTekst = biltilsynStedTekst(o)
          meldinger.push({ title: 'Time på biltilsynet snart', body: `${bil} skal på biltilsynet kl. ${o.tid_biltilsynet_tid}${stedTekst}`, ordreId: o.id })
          varsletOrdreIder.push(o.id)
        }
      }
      if (varsletOrdreIder.length) {
        await supabase.from('ordrer').update({ biltilsyn_varslet: true }).in('id', varsletOrdreIder)
      }

      // --- Time på biltilsynet i morgen, sendes fra kl 18:00 kvelden før (2026-11-30) ---
      // Et ekstra sikkerhetsnett i tillegg til varselet N minutter før (over), samme gate som
      // møtene under. Eget flagg (biltilsyn_kveld_varslet, migrasjon 20261130100000), uavhengig av
      // biltilsyn_varslet: begge nullstilles av klienten når tiden/datoen/stedet endres.
      // Sendes til alle ansatte (ingen deltakerIder), som varselet samme dag.
      if (naa.minutter >= 18 * 60) {
        const { data: imorgen, error: imorgenErr } = await supabase
          .from('ordrer')
          .select('id, chassis, regnr, kunde, tid_biltilsynet, tid_biltilsynet_tid, tid_biltilsynet_sted')
          .eq('tid_biltilsynet', imorgenDato(naa.dato))
          .eq('biltilsyn_kveld_varslet', false)
          .not('tid_biltilsynet_tid', 'is', null)
        if (imorgenErr) console.error('Henting av biltilsyn i morgen feilet:', imorgenErr.message)
        const kveldVarsletIder: string[] = []
        for (const o of imorgen ?? []) {
          if (!o.tid_biltilsynet_tid) continue
          meldinger.push({
            title: 'Time på biltilsynet i morgen',
            body: `${biltilsynBil(o)} skal på biltilsynet i morgen kl. ${o.tid_biltilsynet_tid}${biltilsynStedTekst(o)}`,
            ordreId: o.id,
          })
          kveldVarsletIder.push(o.id)
        }
        if (kveldVarsletIder.length) {
          await supabase.from('ordrer').update({ biltilsyn_kveld_varslet: true }).in('id', kveldVarsletIder)
        }
      }

      // --- Glemt eller ikke oppdatert biltilsyn-time, sendes én gang om morgenen (2026-11-30) ---
      // Aktive bil-ordrer (ikke «kun ekstrautstyr») med en time på biltilsynet FØR i dag, der
      // statusen aldri har kommet til Vist på biltilsynet (eller lenger). Én samlet melding, bare til
      // administratorer. Intet flagg: cron kjører hvert 5. minutt på hele 5-minutter, så vinduet
      // 07:30-07:34 treffes av nøyaktig én kjøring per dag (et vindu i stedet for nøyaktig 07:30,
      // så en kjøring som starter noen sekunder for sent likevel teller). Forsvinner av seg selv
      // når statusen oppdateres eller timen endres/fjernes.
      if (naa.minutter >= GLEMT_BILTILSYN_MINUTT && naa.minutter < GLEMT_BILTILSYN_MINUTT + 5) {
        const { data: glemte, error: glemtErr } = await supabase
          .from('ordrer')
          .select('id, chassis, regnr, kunde, tid_biltilsynet, tid_biltilsynet_tid, tid_biltilsynet_sted, ordre_status')
          .eq('status', 'aktiv')
          .eq('ordretype', 'bil')
          .eq('kun_ekstrautstyr', false)
          .lt('tid_biltilsynet', naa.dato)
          .not('ordre_status', 'in', `(${BILTILSYN_FERDIG_STATUSER.join(',')})`)
          .order('tid_biltilsynet', { ascending: true })
        if (glemtErr) console.error('Henting av glemte biltilsyn-timer feilet:', glemtErr.message)
        const liste = (glemte ?? []).filter((o: any) => o.tid_biltilsynet && !BILTILSYN_FERDIG_STATUSER.includes(o.ordre_status))
        if (liste.length) {
          const { data: adminer, error: adminErr } = await supabase
            .from('ansatte')
            .select('id')
            .eq('rolle', 'admin')
            .eq('aktiv', true)
          if (adminErr) console.error('Henting av admin-liste feilet:', adminErr.message)
          const adminIder = (adminer ?? []).map((a: any) => a.id)
          // Tom deltakerliste betyr «alle» i sendTilAbonnenter: uten admin-mottakere sendes ingenting.
          if (adminIder.length) {
            const deler = liste.slice(0, 10).map((o: any) => {
              const sted = o.tid_biltilsynet_sted ? `, ${o.tid_biltilsynet_sted}` : ''
              return `${biltilsynBil(o)} (${fmtDatoKort(o.tid_biltilsynet)}${sted})`
            })
            if (liste.length > 10) deler.push(`og ${liste.length - 10} til`)
            meldinger.push({
              title: 'Sjekk biltilsyn-timer',
              body: deler.join(' · '),
              deltakerIder: adminIder,
              ...(liste.length === 1 ? { ordreId: liste[0].id } : {}),
            })
          }
        }
      }

      // --- Møter, sendes kl 18:00 kvelden før ---
      if (naa.minutter >= 18 * 60) {
        const { data: moter, error: moterErr } = await supabase
          .from('moter')
          .select('id, tittel, tid, deltaker_ider')
          .eq('dato', imorgenDato(naa.dato))
          .eq('varslet', false)
        if (moterErr) console.error('Henting av møter feilet:', moterErr.message)
        const varsletMoteIder: string[] = []
        for (const m of moter ?? []) {
          const navnSuffiks = await deltakerNavnSuffiks(supabase, m.deltaker_ider)
          meldinger.push({ title: 'Møte i morgen', body: `${m.tittel} kl. ${m.tid}${navnSuffiks}`, deltakerIder: m.deltaker_ider })
          varsletMoteIder.push(m.id)
        }
        if (varsletMoteIder.length) {
          await supabase.from('moter').update({ varslet: true }).in('id', varsletMoteIder)
        }
      }

      if (!meldinger.length) return new Response('ingen påminnelser', { status: 200, headers: CORS_HEADERS })
      await sendTilAbonnenter(supabase, meldinger)
      return new Response('ok', { status: 200, headers: CORS_HEADERS })
    }

    let title = "Salmaker'n"
    let body  = ''
    let ordreId: string | undefined

    if (payload.type === 'daglig') {
      title = 'Påminnelse'
      body = 'Husk å starte timer!'

    } else if (payload.type === 'UPDATE') {
      const { record, old_record } = payload
      ordreId = record.id
      // En leveranse har ofte verken chassis eller reg.nr: merkingen (leveranse.merking) er det den kjennes igjen på.
      const bil = record.ordretype === 'leveranse'
        ? ('Leveranse ' + (record.leveranse?.merking || record.regnr || record.chassis || record.kunde || '')).trim()
        : (record.chassis || record.regnr || record.kunde || 'Bil')
      const statusEndret = record.ordre_status !== old_record?.ordre_status
      const vektNy  = record.vekter?.totalvekt?.v
      const vektGml = old_record?.vekter?.totalvekt?.v
      const vektEndret = vektNy && !vektGml
      const hengerfesteNy  = record.utstyr?.hengerfesteMontert
      const hengerfesteGml = old_record?.utstyr?.hengerfesteMontert
      const hengerfesteBlittMontert     = hengerfesteNy === 'montert'     && hengerfesteGml !== 'montert'
      const hengerfesteBlittLedningsnett = hengerfesteNy === 'ledningsnett' && hengerfesteGml !== 'ledningsnett'

      console.log('bil:', bil, 'ordre_status ny:', record.ordre_status, 'gammel:', old_record?.ordre_status, 'statusEndret:', statusEndret)

      if (statusEndret) {
        const statusNavn = STATUS_NAVN[record.ordre_status] || record.ordre_status
        title = 'Statusendring'
        body = `${bil} er ${statusNavn.toLowerCase()}`
      } else if (vektEndret) {
        title = 'Vekt registrert'
        body = `${bil} er veid: ${vektNy} kg`
      } else if (hengerfesteBlittMontert) {
        title = 'Hengerfeste'
        body = `${bil} har fått montert hengerfeste`
      } else if (hengerfesteBlittLedningsnett) {
        title = 'Hengerfeste'
        body = `${bil} har fått montert ledningsnett til hengerfeste`
      }
    } else if (payload.type === 'lav_lager') {
      title = `Lav beholdning: ${payload.vareNavn}`
      body = `${payload.antall} ${payload.enhet} igjen (grense: ${payload.minAntall})`

    } else if (payload.type === 'mangelfull_levering') {
      title = `Mangelfull levering: ${payload.vareNavn}`
      body = `Forventet ${payload.forventet}, fikk kun ${payload.mottatt} ${payload.enhet} (mangler ${payload.mangler})`

    } else if (payload.type === 'ny_ordre') {
      // Sendes fra klienten (ordre-diverse.js, opprettOrdre()) idet en ansatt oppretter en
      // ny ordre manuelt - bedt om av Henrik 30.10 (s09-017), samme begrunnelse som
      // fravaer_registrert: skal vite med en gang i stedet for å oppdage det tilfeldigvis i
      // listene senere. Dekker IKKE ordrer som kommer automatisk fra Forhandlerportalen -
      // den har sitt eget push-varsel (se portal-bestilling-funksjonen).
      ordreId = payload.ordreId
      title = 'Ny ordre'
      body = `${payload.bil || 'Bil'} er registrert av ${payload.ansattNavn || '?'}`

    } else {
      console.log('Ukjent type, payload:', JSON.stringify(payload).slice(0, 200))
    }

    if (!body) {
      console.log('Ingen varsel å sende')
      return new Response('ingen varsel', { status: 200, headers: CORS_HEADERS })
    }

    const { data: subs, error: subErr } = await supabase.from('push_abonnement').select('*')
    console.log('Abonnenter:', subs?.length ?? 0, subErr?.message ?? '')
    if (!subs?.length) return new Response('ingen abonnenter', { status: 200, headers: CORS_HEADERS })

    const url = '/salmakern.html' + (ordreId ? `?ordre=${ordreId}` : '')
    const melding = JSON.stringify({ title, body, url })
    console.log('Sender:', melding)

    await Promise.allSettled(subs.map(async sub => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          melding
        )
        console.log('Sendt til:', sub.endpoint.slice(0, 50))
      } catch (e: any) {
        console.error('Push-feil:', e.statusCode, e.message)
        if (e.statusCode === 410 || e.statusCode === 404) {
          await supabase.from('push_abonnement').delete().eq('endpoint', sub.endpoint)
        }
      }
    }))

    return new Response('ok', { status: 200, headers: CORS_HEADERS })
  } catch (e) {
    console.error('Kritisk feil:', e)
    return new Response(String(e), { status: 500, headers: CORS_HEADERS })
  }
})
