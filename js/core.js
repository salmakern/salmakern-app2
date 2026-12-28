// ════════════════════════════════════════════════════
// CONFIG & STATE
// ════════════════════════════════════════════════════
const SUPA_URL     = 'https://qoqpenbfdxeduylxirwk.supabase.co';
const SUPA_KEY     = 'sb_publishable_46JAdcBUbQYS8NbDwP-MXg_zKWA8Ojz';
const STORE        = 'salmakern_v2';
// Krever 6-sifret PIN for innlogging FRA denne datoen (Henrik 12.11: gamle 4-sifrede PIN-er
// fortsetter å VIRKE for innlogging for alltid - denne datoen styrer bare når den sperrende
// "bytt PIN til 6 sifre"-skjermen (pinByttSkjerm) begynner å vises for dem som ikke har
// byttet ennå, se fortsettEtterInnlogging()). Flytt denne datoen (og push på nytt) hvis
// Henrik vil utsette det.
const PIN6_KREVES_FRA = new Date('2026-11-13T00:00:00+01:00').getTime();
// Overlever en vanlig sideoppdatering av SAMME fane (gjenopprettOktFraEksisterendeSesjon kan da
// gjenopprette økta), men tømmes når fanen/appen faktisk LUKKES - til forskjell fra localStorage.
// Gjelder kun personlige kontoer (er_delt_stasjon = false); en delt verksted-stasjon har ingen
// slik sperre, kun den server-håndhevede 2-timersgrensen (okt_maks_minutter).
const OKT_FORTSETTER_NOKKEL = 'salmakern_okt_fortsetter';
const VAPID_PUBLIC = 'BP9J3aYGhu16WMGy_LflngbHxGzxip5VrnDyYnwS4a429Cc5XPBGYjC-mqyAfXkQUbeLhPzKiv6y6CpfmTeYJDc';

// Feilovervåking (Sentry) - av så lenge denne er tom. For å skru på: opprett gratis konto
// på sentry.io → nytt prosjekt (type "Browser") → lim DSN-en (ser ut som
// "https://xxxx@xxxx.ingest.sentry.io/xxxx") inn her. Se CLAUDE.md "Feilovervåking".
const SENTRY_DSN = 'https://0d9ac7114a72a938a776e0c6adb8ce99@o4512338671828992.ingest.de.sentry.io/4512338683166800';

// Sporer bilder som er lastet opp i minnet men ikke nødvendigvis bekreftet i Supabase ennå
const inFlightFotos = {};

// Laster Sentry sitt CDN-bundle KUN hvis en DSN er satt over - ellers null ekstra
// nettverkskall/kostnad for de som ikke har konfigurert det ennå. Fanger både JS-feil og
// avviste Promises (f.eks. en mislykket Supabase-lagring ingen fikk med seg fordi
// feilen bare gikk til console.error, usynlig med mindre noen hadde devtools åpne).
function initFeilovervaking() {
  if (!SENTRY_DSN) return;
  // Ikke fra utviklingsmaskinen: feil under lokal testing (f.eks. et skript lastet to ganger, JAVASCRIPT-J 2026-11) forurenset feillista.
  if (typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
  const script = document.createElement('script');
  script.src = 'https://browser.sentry-cdn.com/8.45.0/bundle.min.js';
  script.crossOrigin = 'anonymous';
  script.onload = () => {
    if (!window.Sentry) return;
    window.Sentry.init({
      dsn: SENTRY_DSN,
      environment: 'produksjon',
      // Ikke send med noe fra selve appens tilstand (S) automatisk - unngår at
      // kunde-/ansattdata utilsiktet havner i feilrapporter.
      beforeSend(event) { return event; }
    });
  };
  document.head.appendChild(script);
}
initFeilovervaking();

// ════════════════════════════════════════════════════
// AUTO-SKJUL TOPPBAR VED SCROLL
// ════════════════════════════════════════════════════
// Toppbaren (logo/varsler/logg ut + faneknappene) er alltid synlig (position:sticky) og tar
// opp mye skjermplass på mobil, spesielt inne på en ordre som allerede har sin egen sticky
// knapperad rett under. Skjuler toppbaren når brukeren scroller NEDOVER forbi en liten
// dødsone (for å unngå flimring ved småskjelving), viser den igjen ved MINSTE oppover-
// scroll eller nær toppen av siden - bedt om av Henrik 2026-10-29 ("skreller ned over så
// forsvinner den, blar litt opp så kommer den fram igjen"). Ordre-detaljens egen sticky
// knapperad (se buildOrdreDetail() i ordre-detalj.js) følger automatisk med via CSS-
// variabelen --top-h i stedet for en fast px-verdi beregnet kun én gang ved rendering,
// slik at den alltid flytter seg til der toppbaren faktisk er (0 når den er skjult).
let toppbarHoyde = 0;
let toppbarSkjult = false;
let toppbarSisteScrollY = 0;
function oppdaterToppbarHoyde() {
  const el = document.querySelector('.top');
  if (el) toppbarHoyde = el.offsetHeight;
  document.documentElement.style.setProperty('--top-h', (toppbarSkjult ? 0 : toppbarHoyde) + 'px');
}
function settToppbarSkjult(skjul) {
  if (skjul === toppbarSkjult) return;
  toppbarSkjult = skjul;
  document.querySelector('.top')?.classList.toggle('skjult', skjul);
  document.documentElement.style.setProperty('--top-h', (toppbarSkjult ? 0 : toppbarHoyde) + 'px');
}
if (typeof window !== 'undefined') {
  window.addEventListener('load', oppdaterToppbarHoyde);
  window.addEventListener('resize', oppdaterToppbarHoyde);
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    const diff = y - toppbarSisteScrollY;
    if (y > 80 && diff > 4) settToppbarSkjult(true);
    else if (diff < -4 || y <= 80) settToppbarSkjult(false);
    toppbarSisteScrollY = y;
  }, { passive: true });
}

// Skrur av nettleserens "husk det jeg skrev sist"-forslag (autofyll) på alle felt i
// appen - både de som finnes ved sideinnlasting og de som lages dynamisk senere
// (skjemaer, modaler, rad-redigering i f.eks. Kontakter/Admin-ark). Rører aldri et
// felt som allerede har fått en bevisst autocomplete-verdi satt i markup.
function skruAvAutofyll(rot) {
  rot.querySelectorAll('input, textarea, select').forEach(el => {
    if (!el.hasAttribute('autocomplete')) el.setAttribute('autocomplete', 'off');
  });
}
// Guard mot testmiljøet (Node vm-sandbox i test/): document der er en enkel objekt-stub
// uten ekte DOM-metoder (querySelectorAll/documentElement), og MutationObserver finnes
// ikke i det hele tatt - uten denne sjekken feiler HVER test som laster core.js.
if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function' && typeof MutationObserver !== 'undefined') {
  skruAvAutofyll(document);
  new MutationObserver(mutasjoner => {
    for (const m of mutasjoner) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches?.('input, textarea, select')) node.setAttribute('autocomplete', 'off');
        skruAvAutofyll(node);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// Gjør om 'YYYY-MM-DD' til 'DD.MM.YYYY' for visning. Lagret/redigert verdi er fortsatt ISO.
function fmtDatoKort(iso) {
  if (!iso) return '';
  const [aar, mnd, dag] = String(iso).split('-');
  if (!aar || !mnd || !dag) return iso;
  return `${dag}.${mnd}.${aar}`;
}

function visToast(melding, type='feil', varighetMs=8000) {
  let el = document.getElementById('globalToast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'globalToast';
    el.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);padding:10px 16px;border-radius:8px;font-size:13px;z-index:9999;max-width:90vw;text-align:center;white-space:pre-line;box-shadow:0 4px 12px rgba(0,0,0,0.5);transition:opacity 0.3s;pointer-events:none';
    document.body.appendChild(el);
  }
  if (type === 'ok') {
    el.style.background = '#14532d'; el.style.border = '1px solid #22c55e'; el.style.color = '#86efac';
  } else {
    el.style.background = '#450a0a'; el.style.border = '1px solid #ef4444'; el.style.color = '#fca5a5';
  }
  el.textContent = melding;
  el.style.opacity = '1'; el.style.display = 'block';
  clearTimeout(el._tid);
  el._tid = setTimeout(() => { el.style.opacity='0'; setTimeout(()=>el.style.display='none',300); }, varighetMs);
}

// ════════════════════════════════════════════════════
// KALL TIL EDGE FUNCTIONS (fiken-fakturer, send-frakt-epost, vegvesen-oppslag, send-push)
// ════════════════════════════════════════════════════
// ALLE kall til /functions/v1/ skal gå via denne - aldri en direkte fetch() (vokter:
// test/ingen-direkte-edge-kall.test.js). Funksjonene skal kreve at kalleren er en innlogget
// ansatt: ansatt = anonym Supabase-sesjon + PIN, og access-token-et i sesjonen bærer
// ansatt_id/rolle/session_token (custom_access_token_hook). Funksjonene verifiserer
// token-et mot databasen (rpc/current_ansatt): fiken-fakturer, send-frakt-epost og
// vegvesen-oppslag gjør det i dag, i MYK modus (logger, blokkerer ikke) til EDGE_AUTH_ENFORCE
// slås på. send-push har samme gate, deployet 31.10 også i myk modus. Den har en egen server-
// kategori for ordre-push-triggeren og cron-jobbene (egen delt hemmelighet i headeren
// x-server-secret, se supabase/README.md). Håndheving slås på først når loggene viser via=ansatt
// for appens varsler og via=server for cron og ordre-push.
// Den offentlige SUPA_KEY (som står i åpen kildekode og
// ikke er en JWT) skal ikke lenger være nok alene - den sendes bare som apikey-header.
// Returnerer en vanlig Response, akkurat som fetch(), så hvert kallsted beholder sin egen
// parsing/feilhåndtering. Body må kunne sendes to ganger (streng/JSON, ikke en stream) siden
// et 401 gir ÉN fornyelse av sesjonen og ÉTT nytt forsøk - aldri flere (ingen løkke).
// Supabase-porten (verify_jwt) avviser et ugyldig/utløpt JWT med 401 FØR funksjonen kjører,
// så 401 er det vanlige tegnet på utløpt sesjon. Kaster (og viser toast) hvis det ikke
// finnes noen sesjon i det hele tatt - alle kallstedene har try/catch eller .catch().
// `stille` (s00-022 punkt 3) - for kall som er rene bakgrunnsvarsler (send-push-kallene i
// timer.js/lager.js/arkiv-mer.js) der kalleren allerede har sin egen .catch() og en feilende
// toast bare forvirrer en ansatt som ikke selv ba om noe. `navigator.onLine` brukes til å
// skille "faktisk ikke innlogget" fra "bare offline akkurat nå" - uten det viste et vanlig
// nettbrudd samme skremmende "logg inn på nytt"-melding som en reelt utløpt sesjon.
// typeof-vakt siden `navigator` ikke finnes i de isolerte vm-testmiljøene (se
// test/edge-fetch-og-utlogging.test.js) - i en ekte nettleser finnes den alltid.
function erOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
let edgeFetchAktive = 0;
async function edgeFetch(funksjon, init = {}, { stille = false } = {}) {
  edgeFetchAktive++;
  try {
    const url = `${SUPA_URL}/functions/v1/${funksjon}`;
    const hentToken = async (fornyet) => {
      if (!db) return null;
      const { data } = fornyet ? await db.auth.refreshSession() : await db.auth.getSession();
      return data?.session?.access_token || null;
    };
    const kall = (token) => {
      // Headers (ikke et vanlig objekt) slik at en Authorization fra kalleren, uansett store/små
      // bokstaver, alltid erstattes av ansatt-token-et i stedet for å bli sendt ved siden av.
      const headers = new Headers(init.headers);
      headers.set('Authorization', 'Bearer ' + token);
      headers.set('apikey', SUPA_KEY);
      return fetch(url, { ...init, headers });
    };

    let token = null;
    try { token = await hentToken(false); } catch(e) { console.warn('Kunne ikke hente sesjon:', e); }
    if (!token) {
      const melding = erOffline()
        ? 'Ingen nettforbindelse akkurat nå - prøv igjen når du er tilkoblet'
        : 'Du er ikke innlogget - logg inn på nytt';
      if (!stille) visToast(melding);
      throw new Error(melding);
    }

    let res = await kall(token);
    if (res.status !== 401) return res;

    let nyttToken = null;
    try { nyttToken = await hentToken(true); } catch(e) { console.warn('Sesjonsfornyelse feilet:', e); }
    if (nyttToken) res = await kall(nyttToken);
    if (res.status === 401 && !stille) {
      visToast(erOffline()
        ? 'Ingen nettforbindelse akkurat nå - prøv igjen når du er tilkoblet'
        : 'Innloggingen din er utløpt eller ugyldig - logg ut og inn igjen');
    }
    return res;
  } finally {
    edgeFetchAktive--;
  }
}

// Delt av dokDrop() (ordre-diverse.js) og fullmaktDrop() (ansatte-utstyr.js) - begge gjorde
// tidligere INGENTING (ingen toast, ingen feilmelding) når en drag-og-slipp ikke inneholdt
// noen faktisk fil, noe som så ut som appen "hang" fremfor at noe faktisk feilet. Vanligste
// årsak (bekreftet 2026-10-22, se kildene i samtalen): den nye Outlook-appen blokkerer å dra
// vedlegg direkte fra en e-post inn i nettlesere - en Microsoft-side begrensning som gjelder
// alle nettsider, ikke noe som kan rettes i denne appens kode. Eneste praktiske løsning er å
// lagre vedlegget til disk først.
function visTomDropToast() {
  visToast('Fant ingen fil i det du dro inn. Vanligste årsak: den nye Outlook-appen tillater ikke å dra vedlegg direkte fra en e-post til en nettside - lagre vedlegget på datamaskinen først, og dra/velg den lagrede filen i stedet.');
}

// ════════════════════════════════════════════════════
// SIGNERTE FIL-LENKER (Storage, 2026-11-16)
// ════════════════════════════════════════════════════
// Bøttene bilder / ordre-dokumenter / hms-vedlegg var offentlige: den som hadde lenken til en fil
// kunne åpne den for alltid uten innlogging (målt 16.11: HTTP 200 uten noen form for innlogging).
// Databasen lagrer fortsatt den "offentlige" adressen (.../object/public/<bøtte>/<sti>) - den er
// filens faste NAVN (brukt til sletting, storageFilBrukesAvAndre osv.) og skal ALDRI byttes ut med
// en signert lenke. Alt som VISER eller ÅPNER en fil går derimot gjennom hjelperne under, som ber
// Storage om en kortlevd signert lenke (krever innlogget ansatt via RLS-reglene på storage.objects).
// Virker likt enten bøtta er offentlig eller privat, så klienten kan rulles ut FØR bøttene stenges.
//   filBildeAttr(url)  -> src + data-fil til en <img> (plassholder til signeringen er ferdig)
//   filLenkeAttr(url)  -> href + onclick til en <a> (åpner signert lenke i ny fane)
//   filUrlNaa(url)     -> signert lenke hvis den alt finnes, ellers den lagrede (utskriftsvinduer)
//   filSigner([url])   -> løfte som er ferdig når lenkene er signert (én forespørsel per bøtte)
//   filHent(url)       -> fetch() av filen via signert lenke
// Vakt: test/fil-signerte-lenker.test.js.
// modell-dokumenter (2026-12-15): PDF-er og testbilder fra «Tester og attester» (js/tester-attester.js), privat fra start.
const FIL_BOTTER = ['bilder', 'ordre-dokumenter', 'hms-vedlegg', 'modell-dokumenter'];
const FIL_SIGNERT_SEK = 2 * 60 * 60;        // lenken virker i 2 timer
const FIL_GJENBRUK_MS = 90 * 60 * 1000;     // ... og gjenbrukes i 1,5 (alltid minst 30 min igjen når den deles ut)
const FIL_VENTER_BILDE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const _filSignert = new Map();              // lagret adresse -> { url, til }
let _filKo = new Set();
let _filKoLofte = null;

function filDel(url) {
  const m = /\/storage\/v1\/object\/(?:public|sign)\/([^/?#]+)\/([^?#]+)/.exec(String(url || ''));
  if (!m || !FIL_BOTTER.includes(m[1])) return null;
  let sti = m[2];
  try { sti = decodeURI(sti); } catch (e) { /* behold som den står */ }
  return { bucket: m[1], sti };
}
function filAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function filSignertGyldig(url) {
  const s = _filSignert.get(url);
  return s && s.til > Date.now() ? s.url : null;
}
function filUrlNaa(url) { return filSignertGyldig(url) || url; }

async function filSignerNaa(urls) {
  const perBotte = {};
  urls.forEach(u => { const d = filDel(u); if (d) (perBotte[d.bucket] = perBotte[d.bucket] || []).push({ u, sti: d.sti }); });
  await Promise.all(Object.keys(perBotte).map(async bucket => {
    const rader = perBotte[bucket];
    try {
      if (!db) return;
      const { data, error } = await db.storage.from(bucket).createSignedUrls(rader.map(r => r.sti), FIL_SIGNERT_SEK);
      if (error || !Array.isArray(data)) { console.warn('Signering av fil-lenker feilet (' + bucket + '):', error && error.message); return; }
      const til = Date.now() + FIL_GJENBRUK_MS;
      data.forEach((rad, i) => { if (rad && rad.signedUrl && !rad.error && rader[i]) _filSignert.set(rader[i].u, { url: rad.signedUrl, til }); });
    } catch (e) { console.warn('Signering av fil-lenker feilet (' + bucket + '):', e); }
  }));
}
// Bytter plassholderen i alle <img data-fil> som venter på en av disse adressene. Lyktes ikke
// signeringen (f.eks. uten nett), settes den lagrede adressen: service workeren kan ha filen.
function filOppdaterDom(urls) {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const sett = new Set(urls);
  document.querySelectorAll('img[data-fil]').forEach(img => {
    const u = img.getAttribute('data-fil');
    if (!sett.has(u)) return;
    const mal = filUrlNaa(u);
    if (img.getAttribute('src') !== mal) img.setAttribute('src', mal);
  });
}
// Samler alle adresser som trengs i samme rendering til ÉN forespørsel per bøtte.
function filSigner(urls) {
  (urls || []).forEach(u => { if (u && filDel(u) && !filSignertGyldig(u)) _filKo.add(u); });
  if (!_filKo.size) return _filKoLofte || Promise.resolve();
  if (!_filKoLofte) {
    _filKoLofte = new Promise(ferdig => setTimeout(async () => {
      const ko = [..._filKo]; _filKo = new Set(); _filKoLofte = null;
      try { await filSignerNaa(ko); } catch (e) { console.warn('Signering av fil-lenker feilet:', e); }
      try { filOppdaterDom(ko); } catch (e) { console.warn(e); }
      ferdig();
    }, 0));
  }
  return _filKoLofte;
}
function filBildeAttr(url) {
  if (!filDel(url)) return `src="${url}"`;
  const klar = filSignertGyldig(url);
  if (!klar) filSigner([url]);
  return `src="${filAttr(klar || FIL_VENTER_BILDE)}" data-fil="${filAttr(url)}"`;
}
function filLenkeAttr(url) {
  const grunn = `href="${filAttr(url)}" target="_blank" rel="noopener"`;
  if (!filDel(url)) return grunn;
  filSigner([url]);   // forvarmer, så klikket som regel kan åpne lenken direkte
  return `${grunn} data-fil-lenke="${filAttr(url)}" onclick="apneFil(event,this.getAttribute('data-fil-lenke'))"`;
}
// window.open() må kalles synkront i klikket (ellers blokkeres fanen), så finnes ikke en signert
// lenke ennå, åpnes fanen tom først og sendes videre når lenken er klar (samme knep som vegvesenSkrivUt).
function apneFil(ev, url) {
  if (!filDel(url)) return;
  if (ev && ev.preventDefault) ev.preventDefault();
  const klar = filSignertGyldig(url);
  if (klar) { window.open(klar, '_blank', 'noopener'); return; }
  const vindu = window.open('', '_blank');
  if (!vindu) { visToast('Kunne ikke åpne filen - tillat sprettoppvinduer for denne siden og prøv igjen'); return; }
  try { vindu.opener = null; } catch (e) { /* ikke kritisk */ }
  filSigner([url]).then(() => { vindu.location.href = filUrlNaa(url); });
}
async function filHent(url) {
  if (filDel(url)) await filSigner([url]);
  return fetch(filUrlNaa(url));
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}
const STATUSER = [
  {id:'paa_vei',        lbl:'På vei',              border:'#f472b6', bg:'#50072488', txt:'#fce7f3'},
  {id:'ikke_paabegynt', lbl:'Ikke påbegynt',        border:'#ef4444', bg:'#450a0a88', txt:'#fca5a5'},
  {id:'paabegynt',      lbl:'Påbegynt',             border:'#60a5fa', bg:'#17255488', txt:'#bfdbfe'},
  {id:'ikke_veid',      lbl:'Ikke veid',            border:'#facc15', bg:'#42200688', txt:'#fef08a'},
  {id:'klar_visning',   lbl:'Klar for visning',     border:'#22c55e', bg:'#052e1688', txt:'#86efac'},
  {id:'vist_biltilsyn', lbl:'Vist på biltilsynet',  border:'#f97316', bg:'#43140788', txt:'#fed7aa'},
  {id:'klar_henting',   lbl:'Klar for henting',     border:'#a1a1aa', bg:'#09090b88', txt:'#e4e4e7'},
  {id:'hentet',         lbl:'Hentet',               border:'#2dd4bf', bg:'#03302888', txt:'#99f6e4'},
];
// Statuser for en LEVERANSE (ordre uten bil, 2026-11-03). Egen liste, bevisst IKKE i STATUSER: alle bil-nedtrekk (ordrelista, admin-ark, flåte)
// bygger på STATUSER og skal aldri vise disse. statusInfo() kjenner begge, så et kort/en pille alltid får riktig tekst og farge.
const LEVERANSE_STATUSER = [
  {id:'under_arbeid', lbl:'Under arbeid',     border:'#22d3ee', bg:'#08333c88', txt:'#a5f3fc'},
  {id:'klar_sending', lbl:'Klar til sending', border:'#a3e635', bg:'#1a2e0588', txt:'#d9f99d'},
  {id:'sendt',        lbl:'Sendt',            border:'#2dd4bf', bg:'#03302888', txt:'#99f6e4'},
];
function statusInfo(id) { return STATUSER.find(s=>s.id===id) || LEVERANSE_STATUSER.find(s=>s.id===id) || STATUSER[1]; }
// rolle lagres/sammenlignes alltid med små bokstaver (ansatt/godkjenner/admin) - denne
// er KUN for visning, rører aldri selve verdien noe sted den brukes i logikk/sammenligning.
function rolleVis(rolle) { return rolle ? rolle.charAt(0).toUpperCase() + rolle.slice(1) : ''; }
const STATUS_SORT = {hentet:0,klar_henting:2,vist_biltilsyn:3,klar_visning:4,ikke_veid:5,paabegynt:6,ikke_paabegynt:7,paa_vei:8, sendt:0,klar_sending:2,under_arbeid:6};
// Alle bil-statuser fra og med Påbegynt til og med Hentet (altså IKKE "På vei"/"Ikke påbegynt") - brukt av
// endreStatus() (js/oversikt-kalender.js) til å avgjøre når kravene for å begynne å jobbe på en bil (minst én
// ansatt meldt på, alle 6 ankomstbilder) skal håndheves, uansett hvilken status overgangen
// kommer FRA. Tettet 2026-11-20 (Henrik): tidligere gjaldt kravene kun fra nøyaktig "Ikke påbegynt", så en bil
// kunne hoppe forbi sjekken rett fra "På vei" til "Påbegynt" eller lenger, eller fra "Ikke påbegynt" rett forbi
// "Påbegynt" til en senere status, uten noen kontroll i det hele tatt. Diagnose-kravet (lagt til 2026-11-20) er
// fjernet igjen 2026-11-25 (Henrik: «diagnose skal ikke være der») - se endreStatus().
const PAABEGYNT_ELLER_LENGER_STATUSER = new Set(['paabegynt', 'ikke_veid', 'klar_visning', 'vist_biltilsyn', 'klar_henting', 'hentet']);
function erPaabegyntEllerLenger(status) { return PAABEGYNT_ELLER_LENGER_STATUSER.has(status); }
// "Bestilt frakt" er ikke lenger en verdi i ordreStatus-nedtrekkslisten (bedt om av Henrik
// 2026-09-30: den krevde et manuelt valg som lett ble glemt, og "stjal" plassen til den
// faktiske statusen). I stedet en uavhengig markering PÅ ordren - samme mønster som
// `prioritert` (kantlinje+merkelapp på ordrekortet, se BESTILT_FRAKT_BADGE_FARGE/
// bestiltFraktBadgeHTML() og oversikt-kalender.js) - satt automatisk når frakt bestilles
// på e-post fra Admin-ark (js/admin-ark.js). henteKlarDato er en valgfri dato valgt i
// samme dialog, brukt i badge-teksten OG til å sortere listene under (mest hastverk øverst).
const BESTILT_FRAKT_BADGE_FARGE = '#a78bfa';
// Skjules når ordren faktisk er hentet (bedt om av Henrik 2026-10-01) - badgen/kant-
// fargen er bare relevant mens man venter på henting, ikke lenger når det faktisk har
// skjedd (bestiltFrakt-flagget på ordren røres ikke, kun selve visningen). Samme regel
// styrer filteret «Bestilt frakt» i Ordre-lista (oversikt-kalender.js), så lista viser
// akkurat de kortene som har merket.
function erBestiltFraktAktiv(o) { return !!o.bestiltFrakt && o.ordreStatus !== 'hentet'; }
// ÉN pille-komponent for alle merkene på ordrekortene (Henrik 2026-11-25, «Alternativ 3: konsolidering uten skjuling» fra designgjennomgangen av
// «badge-suppa»). Før hadde COC/Fullmakt, PORTAL, KUN EKSTRAUTSTYR, BESTILT FRAKT, flåte, hengerfeste og «utstyr ikke bekreftet» hver sin egen stil
// (ulike grønnfarger, størrelser og hjørner). Nå: faste toner, fargene ligger BARE i CSS-klassene `.pill.<tone>` i salmakern.html (som resten av appen
// også bruker), og størrelsen i `.status-pill`. Label og title escapes her (send rå tekst inn). Ukjent tone blir 'neutral'.
//   ok = grønn, bad = rød, warn = amber, info = blå, neutral = grå, special = lilla (portal bekreftet, kun ekstrautstyr, bestilt frakt)
const STATUS_PILL_TONER = ['ok', 'bad', 'warn', 'info', 'neutral', 'special'];
// Egen escaping (ikke esc() fra ordre-detalj.js): core.js lastes alene i flere tester, og pillen skal tåle det.
function statusPillEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function statusPill(label, tone, opts) {
  const t = STATUS_PILL_TONER.includes(tone) ? tone : 'neutral';
  const tittel = opts && opts.title ? ` title="${statusPillEsc(opts.title)}"` : '';
  return `<span class="pill ${t} status-pill"${tittel}>${statusPillEsc(label)}</span>`;
}
// «Bestilt frakt» / «Henteklar DD.MM.YYYY»: en vanlig pille i kortets merke-rad (tone special = lilla, samme familie som BESTILT_FRAKT_BADGE_FARGE).
// Før 2026-11-25 et hjørnemerke (position:absolute) som i tillegg farget kortets kant lilla; kanten er nå ALLTID statusfargen.
function bestiltFraktBadgeHTML(o) {
  if (!erBestiltFraktAktiv(o)) return '';
  const tekst = o.henteKlarDato ? `HENTEKLAR ${fmtDatoKort(o.henteKlarDato)}` : 'BESTILT FRAKT';
  return statusPill(tekst, 'special', { title: 'Frakt er bestilt' });
}
// Prioritert ordre: en liten gul stjerne foran tittelen (før 2026-11-25 et hjørnemerke «PRIORITERT» og gul kant, som ikke kunne skilles fra
// statusen «Ikke veid» med samme gule kantfarge).
function prioritertStjerneHTML(o) {
  return o && o.prioritert ? '<span title="Prioritert" aria-label="Prioritert" style="color:#facc15;margin-right:5px">★</span>' : '';
}
// Ordre som kom fra Forhandlerportalen (Bestill-knappen): «PORTAL» (blå) når Salmakerverksted har bekreftet, og «PORTAL · IKKE BEKREFTET» (gul/amber)
// til en ansatt har sett over chassis.nr og trykket Bekreft i ordredetaljen. Selve merket er KUN visning og står i kortets merke-rad (ordreKortMerkerHTML
// i oversikt-kalender.js). `kort` gir bare «PORTAL» (fargen viser fortsatt bekreftet/ikke): brukes i ordredetaljens smale
// høyrekolonne, der en lang tekst kunne presse chassis.nr smalere enn 17 tegn på en liten telefon (banneret sier «ikke bekreftet» tydelig der). erUbekreftetPortalOrdre
// brukes også av filteret «Fra portal, ikke bekreftet».
function erUbekreftetPortalOrdre(o) { return !!o.portalBestillingId && !o.portalBekreftetAt; }
function portalBadgeHTML(o, kort) {
  // Trinn 5: en ordre laget av en bestilling på e-post får samme slags merke («E-POST · IKKE BEKREFTET» / «E-POST»).
  // Tone (2026-11-25, statusPill): ikke bekreftet = warn (amber), bekreftet = special (lilla). To ULIKE toner er nødvendig: i ordredetaljens
  // korte utgave («PORTAL»/«E-POST») er fargen det eneste som viser om ordren er bekreftet.
  if (!o.portalBestillingId && o.epostBestillingId) {
    const ub = !o.epostBekreftetAt;
    const t = ub ? 'Bestilt på e-post - ikke bekreftet av Salmakerverksted ennå' : 'Bestilt på e-post' + (o.epostBekreftetAv ? ' - bekreftet av ' + o.epostBekreftetAv : '');
    return statusPill(ub && !kort ? 'E-POST · IKKE BEKREFTET' : 'E-POST', ub ? 'warn' : 'special', { title: t });
  }
  if (!o.portalBestillingId) return '';
  const ubekreftet = !o.portalBekreftetAt;
  const tittel = ubekreftet ? 'Bestilt i Forhandlerportalen - ikke bekreftet av Salmakerverksted ennå' : 'Bestilt i Forhandlerportalen' + (o.portalBekreftetAv ? ' - bekreftet av ' + o.portalBekreftetAv : '');
  return statusPill(ubekreftet && !kort ? 'PORTAL · IKKE BEKREFTET' : 'PORTAL', ubekreftet ? 'warn' : 'special', { title: tittel });
}
// Viser hvem som er meldt på ordren direkte på kortet (Ordre-lista og begge Oversikt-listene) -
// før dette måtte man åpne ordren for å se hvem, kortet bare lyste grønt (pulseGlow, se ansatte-
// signert-sjekken rundt kortets egen style). Bedt om av Henrik 2026-11-14 ("forslag A" i samtalen):
// navnet rett på kortet man uansett skroller forbi, i stedet for en egen side å åpne. Samme
// "meldt på HH:MM" tekst som renderAnsOrdre() i ordre-detalj.js sin "Ansatte på ordren"-boks -
// `a.tid` er bare et klokkeslett (HH:MM, satt av fmt() i ordre-detalj.js/ordre-diverse.js når
// noen melder seg på), ikke en full dato, så det vises akkurat slik det står, ikke regnet om til
// "hvor lenge siden".
function ansatteSignertChipHTML(o) {
  if (!o.ansatteSignert || !o.ansatteSignert.length) return '';
  return `<div style="display:flex;flex-direction:column;gap:4px">${o.ansatteSignert.map(a => `
    <div style="background:rgba(34,197,94,.12);border:1px solid #22c55e;border-radius:8px;padding:4px 9px;display:flex;align-items:center;gap:7px;min-width:0">
      <span style="width:6px;height:6px;border-radius:999px;background:#22c55e;flex-shrink:0"></span>
      <span class="small" style="color:#4ade80;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.navn)} · siden ${esc(a.tid)}</span>
    </div>`).join('')}</div>`;
}
// Meld seg på direkte fra kortet (Ordre-lista/Oversikt) uten å måtte åpne ordren først - bedt
// om av Henrik 2026-11-14 ("ta A" av to viste forslag): det vanligste tilfellet er at man
// uansett ser på lista. Gjenbruker meldPaa() (ordre-diverse.js) UENDRET - samme funksjon som
// "+ Meld meg på" i ordredetaljens "Ansatte på ordren"-kort, så "kan bare stå på én bil om
// gangen" (finnAndreApneOrdreForAnsatt, meldes automatisk av andre åpne ordre) og
// klokke-oppstarten gjelder likt uansett hvor man trykker fra. Vises bare når jeg ikke allerede
// er meldt på DENNE ordren - er jeg det, viser ansatteSignertChipHTML() mitt eget navn der;
// avmelding gjøres fortsatt i ordredetaljen (uendret, ikke bedt om her).
function meldPaaKnappHTML(o) {
  if (!me || me.id == null || (o.ansatteSignert||[]).some(a=>a.id===me.id)) return '';
  return `<button class="btn sm" style="background:rgba(34,197,94,.14);border-color:#22c55e;color:#4ade80;text-align:left;width:100%" onclick="meldPaa('${o.id}')">+ Meld meg på</button>`;
}
function sorterOrdre(a,b) {
  const pd = (b.prioritert?1:0) - (a.prioritert?1:0);
  if (pd !== 0) return pd;
  // Henteklar-dato (valgt ved fraktbestilling) sorteres nærmeste dato først - mest
  // hastverk øverst. Ordre uten dato havner etter de som har en.
  if (a.henteKlarDato && b.henteKlarDato) {
    const hd = a.henteKlarDato.localeCompare(b.henteKlarDato);
    if (hd !== 0) return hd;
  } else if (a.henteKlarDato && !b.henteKlarDato) return -1;
  else if (!a.henteKlarDato && b.henteKlarDato) return 1;
  const sd=(STATUS_SORT[a.ordreStatus]??99)-(STATUS_SORT[b.ordreStatus]??99);
  if(sd!==0) return sd;
  return (a.ankomstdato||'').localeCompare(b.ankomstdato||'');
}

// Delt oppslag for de tre bilde-seksjonene på ordredetaljen (Ankomst/Levering/
// Avstand-skader) - felt-navnet på ordre-objektet og etikettene på hver boks.
// Brukes både av rendering (ordre-detalj.js) og opplasting/sletting (ordre-diverse.js)
// slik at man slipper egne if/else-grener for hver side hvert sted.
const FOTO_SIDER = {
  a: { felt: 'bilderAnkomst', labler: ['Front','Høyre','Venstre','Bak','Div 1','Div 2'] },
  l: { felt: 'bilderLevering', labler: ['Front','Høyre','Venstre','Bak','Div 1','Div 2'] },
  s: { felt: 'bilderAvstandSkader', labler: ['Avstand','Skade 1','Skade 2'] }
};

let db = null;
let S  = {ansatte:[], ordrer:[], timer:[], flater:[], dagensPIN:'1234', nextId:100, gps:{lat:null,lng:null,radius:300}, beskjeder:[], kontakter:[], utstyrMaler:[], drivstoffSatser:[], biltilsynReisetider:[], moter:[], godkjennerMeldinger:[], hmsAvvik:[], hmsRisikovurderinger:[], hmsStoffkartotek:[], hmsVernerunder:[], hmsVernerundeMal:null, hmsHandbok:null, timesatsKr:null, lagerForslagAktiv:false, monteringsveiledninger:[]};
let me = null;
// Timeren som håndhever ansatte.okt_maks_minutter klient-side (ren UX - selve håndhevingen
// skjer server-side i current_ansatt()/hent_innlogget_ansatt() uansett). Satt/fornyet i
// aktiverInnloggetApp(), nullstilt i nullstillLokalOkt().
let _oktUtlopTimer = null;
// Periodisk sjekk av at økta fortsatt gjelder (nødbrems, se sjekkOktFortsattGyldig).
let _oktSjekkTimer = null;
const OKT_SJEKK_INTERVALL_MS = 2 * 60 * 1000;
let _oktSjekkPagar = null;

// Gjelder økta fortsatt i databasen? Brukes av nødbremsen (migrasjon 20261125200000_pin_nodbrems.sql): Realtime-hendelsen
// på sikkerhet_tilstand, når fanen kommer tilbake, og ca. hvert 2. minutt. hent_innlogget_ansatt() har nøyaktig samme
// vilkår som current_ansatt() (som all RLS bruker), så et tomt svar betyr at økta ikke kan gjøre noe lenger. For ikke å
// logge ut noen ved et uhell («vi blir logget ut hele tiden», 12.11): bare et TOMT svar uten feil teller, aldri en
// nettverksfeil, og først etter én sesjonsfornyelse og en ny sjekk. Ikke mens PIN-byttet etter nødbrems pågår (da er
// økta bevisst ugyldig til PIN-en er byttet). Gir true hvis appen logget ut.
function sjekkOktFortsattGyldig(grunn) {
  if (_oktSjekkPagar) return _oktSjekkPagar;
  _oktSjekkPagar = (async () => {
    if (!db || !me || me.ny_pin_kreves || utloggingPagar) return false;
    const gjelder = async () => {
      const { data, error } = await db.rpc('hent_innlogget_ansatt');
      if (error) return null; // ukjent: aldri logg ut på en feil
      return Array.isArray(data) && data.length > 0;
    };
    try {
      let ok = await gjelder();
      if (ok !== false) return false;
      try { await db.auth.refreshSession(); } catch (e) { /* sjekkes på nytt under uansett */ }
      if (!me || me.ny_pin_kreves) return false;
      ok = await gjelder();
      if (ok !== false || !me) return false;
      dokLogg('okt_ugyldig', { grunn });
      visToast(grunn === 'nodbrems' ? 'Admin har stengt innloggingen - du er logget ut' : 'Økten gjelder ikke lenger - logg inn på nytt');
      doLogout(true);
      return true;
    } catch (e) {
      console.warn('Sjekk av økta feilet:', e && e.message);
      return false;
    }
  })().finally(() => { _oktSjekkPagar = null; });
  return _oktSjekkPagar;
}

// Kan en «feil PIN» skyldes at PIN-en må byttes etter en nødbrems? Sant mens nødbremsen er aktiv og i 30 dager etter
// at den ble opphevet. Databasen svarer bevisst likt for feil PIN og PIN som må byttes, så dette er bare et hint i teksten.
const NODBREMS_PIN_HINT_DAGER = 30;
async function nodbremsPinBytteKanGjelde() {
  try {
    const { data, error } = await db.from('sikkerhet_tilstand').select('nodbrems_aktiv, nodbrems_opphevet_at').eq('id', 1).maybeSingle();
    if (error || !data) return false;
    if (data.nodbrems_aktiv) return true;
    const t = data.nodbrems_opphevet_at ? new Date(data.nodbrems_opphevet_at).getTime() : NaN;
    return !isNaN(t) && Date.now() - t < NODBREMS_PIN_HINT_DAGER * 86400000;
  } catch (e) { return false; }
}

// Er nødbremsen aktiv akkurat nå? (PIN-skjermen; alle med en Auth-sesjon, også en fersk anonym, kan lese raden.)
async function nodbremsErAktiv() {
  try {
    const { data, error } = await db.from('sikkerhet_tilstand').select('nodbrems_aktiv').eq('id', 1).maybeSingle();
    return !error && !!data?.nodbrems_aktiv;
  } catch (e) { return false; }
}
// Satt av et klikk på et push-varsel om en bestemt ordre (postMessage fra sw.js) - kan
// komme inn før innlogging/datahenting er ferdig, derfor mellomlagres den her og
// hentes ut av apneOrdreFraVarselHvisKlar() når S.ordrer faktisk er klar.
let pendingDeepLinkOrdreId = null;
function apneOrdreFraVarselHvisKlar() {
  if (!pendingDeepLinkOrdreId || !me || !S.ordrer.length) return;
  const id = pendingDeepLinkOrdreId;
  pendingDeepLinkOrdreId = null;
  if (S.ordrer.find(o => o.id === id)) openOrdre(id);
}
let activeOrdreId = null;
let openedFromArkiv = false;
let openedFraOversikt = false; // tilbakeOrdreList() sender tilbake til Oversikt i stedet for Ordre-lista når ordren ble åpnet derfra
const ignorerRealtimeFor = new Set(); // ordre-ID-er vi nettopp lagret
// LOKALE ENDRINGER SOM EN FULL INNLASTING IKKE SKAL OVERSKRIVE (2026-11-17, Sentry JAVASCRIPT-K). loadFromSupabase() bytter ut hele S.ordrer med det
// databasen svarte. Leste den ordren MENS (eller rett før) denne enheten endret den, la den et eldre bilde over det nye på skjermen: sett 16.11, da fire
// Vegvesen-dokumenter ble lagret mens sanntidsforbindelsen falt ut og utløste full innlasting, og lista viste 2 av 4 («dokumenter forsvinner, tilbake etter F5»).
// Hver lokal endring av en ordre merkes derfor med tidspunkt: alt som kaller ignorerRealtimeFor.add (save() og alle målrettede skrivinger) og
// dokumentskrivingene (som får lista tilbake fra RPC-en). loadFromSupabase() beholder det lokale objektet for ordrer endret etter at innlastingen startet,
// eller inntil LOKAL_ENDRING_MARGIN_MS før (skrivingen kan ha vært underveis da databasen ble lest).
const ordreLokaltEndretAt = {}; // ordre-id -> tidspunkt (ms) for siste lokale endring
const LOKAL_ENDRING_MARGIN_MS = 10000;
function merkLokalOrdreEndring(id) { if (id != null) ordreLokaltEndretAt[String(id)] = Date.now(); }
function ordreLokaltEndretEtter(id, tidspunkt) { return (ordreLokaltEndretAt[String(id)] || 0) >= tidspunkt; }
{
  const leggTil = ignorerRealtimeFor.add.bind(ignorerRealtimeFor);
  ignorerRealtimeFor.add = (id) => { merkLokalOrdreEndring(id); return leggTil(id); };
}
const ignorerRealtimeAnsatt = new Set(); // ansatt-ID-er vi nettopp lagret
const ignorerRealtimeAdminArk = new Set(); // admin_ark-ID-er vi nettopp lagret
const ignorerRealtimeFlate = new Set(); // flate-ID-er vi nettopp lagret
const ignorerRealtimeTimer = new Set(); // timer_entries-ID-er vi nettopp lagret
let ignorerRealtimeInnstillinger = false; // innstillinger er én rad - enkelt flagg holder
let ignorerRealtimeInnstillingerTimer = null;
let flyttOrdreId  = null;
let timerStart    = null;
let timerType     = 'normal';
let timerTick     = null;
let timerPINMode  = 'gps'; // 'gps' eller 'manuell'
let ordreTimerTicks = {}; // nøkkel: felt+'_'+ordreId - to uavhengige tidtakere kan gå samtidig på samme ordre
let calWeekOffset = 0;

// ════════════════════════════════════════════════════
// STARTUP
// ════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('loadingOverlay').style.display = 'flex';
  try {
    db = window.supabase.createClient(SUPA_URL, SUPA_KEY);
    // En vanlig utlogging i ÉN fane/PWA-vindu avslutter Auth-sesjonen for HELE enheten (samme
    // localStorage), men andre åpne faner/vinduer visste ikke om det (funnet i sikkerhets-
    // gjennomgangen 29.10, s00-022 punkt 4) - PIN-bytte hadde allerede sin egen varsling via
    // innstillinger-sanntid over, men en vanlig utlogging hadde ingen tilsvarende. Supabase sin
    // egen onAuthStateChange fanger SIGNED_OUT på tvers av faner (via localStorage-hendelsen
    // supabase-js lytter på). `me` er allerede null i fanen som selv logget ut (se utforLogout,
    // som nuller den FØR selve signOut-kallet) - denne håndteringen rammer derfor kun de ANDRE.
    // typeof-vakt: den falske test-klienten (vm-testmiljøet) har ikke onAuthStateChange.
    if (typeof db.auth.onAuthStateChange === 'function') {
      db.auth.onAuthStateChange((event) => {
        // Kaller IKKE doLogout()/avsluttSesjon() her - sesjonen er allerede avsluttet et
        // annet sted (derav SIGNED_OUT), så et nytt logg_ut/signOut-kall herfra ville bare
        // vært et virkningsløst, forvirrende dobbelt-kall mot en allerede død sesjon.
        if (event === 'SIGNED_OUT' && me) {
          visToast('Du ble logget ut i en annen fane/økt på denne enheten');
          nullstillLokalOkt();
          sikkerReload();
        }
      });
    }
    // Anonym Auth-sesjon kreves for at databasen (RLS + Realtime) skal vite
    // hvem som spør. Selve identiteten (hvilken ansatt) knyttes først etter
    // riktig PIN i tryLogin() - uten en PIN er denne sesjonen ikke koblet
    // til noen ansatt og RLS slipper den ikke til noe som helst.
    await sikreAnonymSesjon();
    // Har denne sesjonen FRA FØR en gyldig PIN-innlogging (se funksjonen for hvorfor
    // dette er trygt), gjenopprettes den stille her - uten dette viste appen
    // PIN-skjermen på nytt ved ENHVER sideinnlasting, selv med en fortsatt gyldig
    // sesjon (se "vi blir logget ut hele tiden" i CLAUDE.md, 2026-11-12). Returnerer
    // uten å gjøre noe hvis det ikke finnes en gjenopprettbar sesjon - loginScreen
    // vises da som før.
    await gjenopprettOktFraEksisterendeSesjon();
  } catch(e) {
    console.warn('Supabase feil, bruker lokal data:', e.message);
    try { const c = localStorage.getItem(STORE); if(c) S = JSON.parse(c); else S = defaultData(); }
    catch(_){ S = defaultData(); }
    // Sikre at alle felt finnes etter localStorage-lasting
    S.utstyrMaler      = S.utstyrMaler      || [];
    S.drivstoffSatser  = S.drivstoffSatser  || [];
    S.biltilsynReisetider = S.biltilsynReisetider || [];
    S.beskjeder        = S.beskjeder        || [];
    S.kontakter        = S.kontakter        || [];
    S.monteringsveiledninger = S.monteringsveiledninger || [];
    S.standardtider    = S.standardtider    || {};
    S.timesatsKr       = S.timesatsKr       ?? null;
    S.lagerForslagAktiv = !!S.lagerForslagAktiv;
    S.hmsAvvik             = S.hmsAvvik             || [];
    S.hmsRisikovurderinger = S.hmsRisikovurderinger || [];
    S.hmsStoffkartotek     = S.hmsStoffkartotek     || [];
    S.fikenKundeAlias      = S.fikenKundeAlias      || [];
    S.fikenKundeRabatt     = S.fikenKundeRabatt     || [];
    S.portalKundeRabatt    = S.portalKundeRabatt    || [];
    S.hmsVernerunder      = S.hmsVernerunder       || [];
    S.hmsVernerundeMal     = S.hmsVernerundeMal     || null;
    S.hmsHandbok           = S.hmsHandbok           || null;
    S.flater           = S.flater           || [];
    S.lagervarer       = S.lagervarer       || [];
    S.lagerHyller      = S.lagerHyller      || [];
    S.lagerBestillinger = S.lagerBestillinger || [];
    S.lagerhistorikk   = S.lagerhistorikk   || [];
    S.lagerOppskrifter = S.lagerOppskrifter || [];
    S.adminArk         = S.adminArk         || [];
    S.moter            = S.moter            || [];
    S.godkjennerMeldinger = S.godkjennerMeldinger || [];
    S.ordrer = (S.ordrer||[]).map(o => ({
      ...o,
      utstyrSjekkliste:   o.utstyrSjekkliste   || [],
      utstyrMalNavn:      o.utstyrMalNavn       || '',
      visningsSjekkliste: o.visningsSjekkliste  || [],
      visningsMalNavn:    o.visningsMalNavn      || '',
      bilderAnkomst:      o.bilderAnkomst        || [null,null,null,null,null,null],
      bilderLevering:     o.bilderLevering       || [null,null,null,null,null,null],
      bilderAvstandSkader: o.bilderAvstandSkader || [null,null,null],
      bilderManglendeDeler: o.bilderManglendeDeler || [],
      ansatteSignert:     o.ansatteSignert       || [],
      endringer:          o.endringer            || [],
    }));
  }
  document.getElementById('loadingOverlay').style.display = 'none';
});

// Henter ALLE rader i sider. Supabase/PostgREST kutter STILLE ved serverens max-rows (1000), og klienten brukte i tillegg
// .limit(300) på timer_entries og .limit(500) på lagerhistorikk: med 351 timeføringer (2026-11-02) manglet de eldste i hver klient,
// så Månedsoversikt, Årsstatistikk og årstotaler per ansatt regnet på ufullstendige data uten feilmelding, og det ble verre for hver
// måned. lagSporring() må gi en NY spørring hver gang (ferdig sortert med en entydig sekundærnøkkel, ellers kan rader med lik
// created_at hoppe over eller dobles mellom sidene). Svaret har samme form som en vanlig spørring: { data, error }.
async function hentAlleRader(lagSporring, sideStorrelse = 1000) {
  let alle = [];
  for (let fra = 0; ; fra += sideStorrelse) {
    const r = await lagSporring().range(fra, fra + sideStorrelse - 1);
    if (r.error) return { data: null, error: r.error };
    const side = r.data || [];
    alle = alle.concat(side);
    if (side.length < sideStorrelse) return { data: alle, error: null };
  }
}

// Beregner S.nextId (det delte, rent lokale telleverket for nye ID-er - ansatt.id, 't'/'u'/'k'/
// 'ds'/'br'-prefikser) ut fra høyeste kjente ID blant ansatte/timer/utstyrMaler. Timer-ID-er finnes
// i to helt ulike former: det gamle, delte telleverket ('t'+tall, fortsatt brukt av
// adminLagreTimer) og det uavhengige skjemaet fra nyTimerId() ('t'+Date.now()+'_'+tilfeldig,
// timer.js). Å strippe bort ALT som ikke er siffer (den gamle måten) limer for sistnevnte sammen
// tidsstempelet og sifrene i den tilfeldige suffiksen til ett meningsløst, astronomisk tall -
// funnet i produksjon 2026-11-18: en ekte sykmelding (ansatt 347) fikk id "t17938042281525372"
// slik, og det tallet ble deretter S.nextId og dermed forsøkt brukt som ny ansatt.id (en ekte
// Postgres 'integer'-kolonne, som overflower langt under det - og blokkerte all oppretting av
// nye ansatte). Derfor: bare rene 't<tall>'-ID-er (det gamle telleverket) teller med, og
// resultatet kappes uansett til et fornuftig tak som vern mot enhver fremtidig tilsvarende
// forgiftning.
function tallEtterPrefiks(prefiks, id) {
  const m = new RegExp('^' + prefiks + '(\\d+)$').exec(String(id));
  return m ? Number(m[1]) : 0;
}
const NEXTID_TAK = 10000000; // godt over høyeste ekte ID (990033), godt under Postgres sin 'integer'-grense
function beregnNextId(ansatte, timer, utstyrMaler, monteringsveiledninger) {
  const alleIds = [
    ...(ansatte||[]).map(a=>Number(a.id)||0),
    ...(timer||[]).map(t=>tallEtterPrefiks('t', t.id)),
    ...(utstyrMaler||[]).map(m=>tallEtterPrefiks('u', m.id)),
    ...(monteringsveiledninger||[]).map(m=>tallEtterPrefiks('mv', m.id))
  ].filter(n => n <= NEXTID_TAK);
  return Math.max(100, ...alleIds) + 1;
}

// «Ingen rabatt» per modell fra Forhandlerportalen (portal_produkter.ingen_rabatt, migrasjon 20261209100000, Henrik 2026-12-09): bare
// id-ene til radene som er merket. Egen, IKKE-kritisk spørring (ikke en kolonne i hovedspørringen over portal_produkter): kjører en ny
// klient mot en database uten kolonnen, feiler bare denne, og «Skal på bilen»/ombyggingsnumrene virker som før. Brukes av fakturaSjekk
// (portalIngenRabattRader i ordre-detalj.js). Rabattspørsmålet før fakturering leser selv ferske rader fra databasen.
async function hentPortalIngenRabattIder() {
  try { return await db.from('portal_produkter').select('portal_id').eq('ingen_rabatt', true); }
  catch (e) { return { data: null, error: e }; }
}
function settPortalIngenRabattIder(res) {
  if (res && res.error) console.error('Henting av «ingen rabatt»-reglene fra portalen feilet:', res.error.message || res.error);
  S.portalIngenRabattIder = new Set(((res && res.data) || []).map(r => String(r.portal_id)));
}

async function loadFromSupabase() {
  const lastStart = Date.now();
  const [aR,oR,tR,sR,pmkR,fkaR,fkrR,ppR,pkrR,pirR,vtR] = await Promise.all([
    db.from('ansatte').select('*').order('id'),
    hentAlleRader(() => db.from('ordrer').select('*').order('created_at').order('id')),
    hentAlleRader(() => db.from('timer_entries').select('*').order('created_at',{ascending:false}).order('id')),
    db.from('innstillinger').select('*').eq('id',1).maybeSingle(),
    db.rpc('hent_portal_modell_kobling'),
    // Kun lesbare for admin (RLS) - svarer tomt for andre roller, helt greit siden "Klar til
    // fakturering"/fakturaSjekk() (s90-20261104-5 steg 2) uansett bare er relevant for admin,
    // som er de eneste som kan fakturere (TILLATTE_ROLLER i fiken-fakturer).
    db.from('fiken_kunde_alias').select('alias, fiken_contact_id'),
    db.from('fiken_kunde_rabatt').select('fiken_contact_id, rabatt_ombygging, rabatt_ekstra_utstyr'),
    // Trinn 2 «Én produktliste»: ombyggingsnumrene per modell fra Forhandlerportalen (bare radene med en rolle, ca. 20).
    db.from('portal_produkter').select('portal_id, type, modell_slug, variant_portal_id, fiken_nummer, nummer_status, navn, app_rolle, velges_nar, hentet_at'),
    // Forhandlerportalens rabattsatser (s08-063 fase 2): fiken-fakturer bruker dem FØR fiken_kunde_rabatt, og fakturaSjekk() må se det samme. Kun admin (RLS).
    db.from('portal_kunde_rabatt').select('kontakt_id, rabatt_standard, rabatt_ekstrautstyr, rabatt_modulsystem'),
    hentPortalIngenRabattIder(),
    // Vegvesen-tekst-overstyringer (2026-12-18): sparsom nøkkel->tekst-tabell, lesbar for alle
    // innloggede (document-generering kjører for enhver rolle, ikke bare admin - se
    // vegvesenAutoGenererHvisKomplett). Mangler tabellen/kallet feiler: alt faller tilbake til
    // den hardkodede standardteksten (vegvesenTekstOverride i js/vegvesen-dokumenter.js) -
    // IKKE kritisk nok til å kaste og blokkere hele innlastingen for det.
    db.from('vegvesen_tekster').select('nokkel, tekst')
  ]);
  // VIKTIG: må sjekkes for ALLE spørringer, ikke bare ansatte - hvis f.eks. ordre-
  // spørringen feiler forbigående (nettverksglipp, sesjonsfornyelse etter lang pause
  // i bakgrunnen) uten at dette kastes, blir oR.data undefined/null og S.ordrer settes
  // stille til [] under - hele ordrelisten "forsvinner" til neste fulle omlasting.
  // (Dette var en reell bug - ordre kunne se ut til å forsvinne "tilfeldig" og kom
  // tilbake ved refresh, nettopp fordi denne sjekken manglet for oR/tR.)
  if (aR.error) throw new Error(aR.error.message);
  if (oR.error) throw new Error(oR.error.message);
  if (tR.error) throw new Error(tR.error.message);
  // Modell-nøkkelen (s09-012 steg 2) - en liten, sjeldent endret oversettelsestabell (14 rader).
  // Feiler kallet (f.eks. en gammel, ikke-oppdatert PWA-cache uten funksjonen ennå), faller
  // kanoniskMerkeModell() i ordre-detalj.js automatisk tilbake til fritekst-matching som før -
  // ikke kritisk nok til å kaste og blokkere hele innlastingen for det.
  if (pmkR.error) console.error('Henting av portal-modellkobling feilet:', pmkR.error.message);
  S.portalModellKobling = pmkR.data || [];
  // Ikke-kritisk: feiler lesingen (gammel PWA uten tabellen, nettfeil), brukes den hardkodede lista i ordre-detalj.js som før.
  if (ppR.error) console.error('Henting av produktlista fra portalen feilet:', ppR.error.message);
  S.portalProdukter = ppR.data || [];
  // Trinn 2: rollene (ombygging/personbil/lafinto) per modell, som finnFikenOmbyggingModell bruker.
  S.portalProduktRoller = S.portalProdukter.filter(r => r.app_rolle);
  settPortalIngenRabattIder(pirR);
  // Ikke-kritisk (bare admin-tilgjengelig, RLS) - en feilende lesing (gammel PWA-cache uten
  // disse spørringene, forbigående nettfeil) skal bare gi en tom liste, ikke kaste og blokkere
  // hele innlastingen for det (samme prinsipp som portalModellKobling over).
  if (fkaR.error) console.error('Henting av fiken_kunde_alias feilet:', fkaR.error.message);
  S.fikenKundeAlias = fkaR.data || [];
  if (fkrR.error) console.error('Henting av fiken_kunde_rabatt feilet:', fkrR.error.message);
  S.fikenKundeRabatt = fkrR.data || [];
  if (pkrR.error) console.error('Henting av portal_kunde_rabatt feilet:', pkrR.error.message);
  S.portalKundeRabatt = pkrR.data || [];
  if (vtR.error) console.error('Henting av Vegvesen-tekstoverstyringer feilet:', vtR.error.message);
  S.vegvesenTekster = Object.fromEntries((vtR.data || []).map(r => [r.nokkel, r.tekst]));
  S.ansatte   = (aR.data||[]).map(a=>({...a, kanForeLonn: a.kan_fore_lonn !== false, stempletInnSiden: a.stemplet_inn_siden||null}));
  const prevOrdrer = S.ordrer ? [...S.ordrer] : [];
  const prevTimer  = S.timer  ? [...S.timer]  : [];
  const now = Date.now();
  const LOCAL_TTL = 15000; // ms — behold lokale rader inntil Supabase bekrefter dem

  const prevAktiv = activeOrdreId ? prevOrdrer.find(o => String(o.id) === String(activeOrdreId)) : null;
  const prevPerId = new Map(prevOrdrer.map(o => [String(o.id), o]));
  S.ordrer = (oR.data||[]).map(row => {
    // Ordren er endret på denne enheten mens (eller rett før) innlastingen pågikk: behold det lokale objektet, se ordreLokaltEndretAt.
    const lokal = prevPerId.get(String(row.id));
    if (lokal && ordreLokaltEndretEtter(row.id, lastStart - LOKAL_ENDRING_MARGIN_MS)) {
      dokLogg('full_innlasting_beholdt_lokal', {id:row.id, lokalt:(lokal.dokumenter||[]).length, database:(row.dokumenter||[]).length});
      return lokal;
    }
    const fresh = dbToOrdre(row);
    if (prevAktiv && String(row.id) === String(activeOrdreId)) dokLogg('full_innlasting', {id:row.id, fra:(prevAktiv.dokumenter||[]).length, til:fresh.dokumenter.length});
    if (ignorerRealtimeFor.has(String(row.id))) {
      const prev = prevOrdrer.find(o=>String(o.id)===String(row.id));
      if (prev) fresh.ordreStatus = prev.ordreStatus;
    }
    return fresh;
  });
  // Ekstra sikkerhetsnett utover feilsjekken over: en spørring kan "lykkes" (ingen
  // oR.error) men likevel returnere 0 rader hvis sesjonen/RLS-tilgangen akkurat da var
  // ugyldig et lite øyeblikk (f.eks. rett før en token-fornyelse rekker å fullføre) -
  // PostgREST rapporterer ikke det som en feil, bare et tomt resultat. En ekte bedrift
  // mister ikke ALLE sine ordre mellom to innlastinger, så en brå tom liste der vi FØR
  // hadde ordre er mer sannsynlig denne racen enn en faktisk tømt database - behold da
  // det vi allerede hadde i minnet i stedet for å stille godta den mistenkelige tomme
  // listen (samme klasse bug som ble fikset for oR.error, bare uten en ekte feil å fange).
  if (!S.ordrer.length && prevOrdrer.length) {
    console.warn('loadFromSupabase: ordre-spørringen ga 0 rader mens vi hadde ' + prevOrdrer.length + ' fra før - beholder gammel liste, mistenker forbigående sesjonsfeil.');
    S.ordrer = prevOrdrer;
  }
  // Re-appliser bilder som er i minnet men ikke bekreftet i Supabase ennå
  Object.entries(inFlightFotos).forEach(([ordreId, fotos]) => {
    const o = S.ordrer.find(x=>String(x.id)===String(ordreId));
    if (!o) { delete inFlightFotos[ordreId]; return; }
    const tomme = [];
    Object.entries(fotos).forEach(([key, url]) => {
      const [side, idxStr] = key.split('_');
      const idx = parseInt(idxStr);
      const sideInfo = FOTO_SIDER[side];
      if (!sideInfo) { tomme.push(key); return; } // ukjent side-nøkkel - dropp i stedet for å krasje
      const felt = sideInfo.felt;
      if (o[felt][idx] === url) { tomme.push(key); }
      else o[felt][idx] = url;
    });
    tomme.forEach(k => delete fotos[k]);
    if (!Object.keys(fotos).length) delete inFlightFotos[ordreId];
  });
  // Behold nye ordrer som ikke er bekreftet i Supabase ennå
  const freshOrdreIds = new Set(S.ordrer.map(o => String(o.id)));
  prevOrdrer.forEach(o => {
    if (!freshOrdreIds.has(String(o.id)) && o._localAt && (now - o._localAt) < LOCAL_TTL)
      S.ordrer.push(o);
  });

  S.timer = (tR.data||[]).map(dbToTimer);
  // Samme sikkerhetsnett som for S.ordrer over - se kommentaren der.
  if (!S.timer.length && prevTimer.length) {
    console.warn('loadFromSupabase: timer-spørringen ga 0 rader mens vi hadde ' + prevTimer.length + ' fra før - beholder gammel liste.');
    S.timer = prevTimer;
  }
  // Behold nye timer-oppføringer som ikke er bekreftet i Supabase ennå
  const freshTimerIds = new Set(S.timer.map(t => String(t.id)));
  prevTimer.forEach(t => {
    if (!freshTimerIds.has(String(t.id)) && t._localAt && (now - t._localAt) < LOCAL_TTL)
      S.timer.unshift(t);
  });
  // VIKTIG: hvis denne lesingen feiler (f.eks. midlertidig RLS/nett-trøbbel),
  // MÅ vi la S.utstyrMaler/drivstoffSatser/osv. stå urørt i stedet for å
  // tolke feilen som "tom liste" - ellers kan koden under (som fyller inn
  // og LAGRER standardverdier når listen er tom) stille overskrive ekte
  // data i databasen med en tom liste. (Dette skjedde faktisk én gang.)
  if (sR.error) {
    console.warn('Innstillinger-lesing feilet, beholder eksisterende data i minnet:', sR.error.message);
  } else if (ignorerRealtimeInnstillinger) {
    // Vi har nettopp lagret innstillinger selv (saveUtstyrMaler() o.l. satte dette flagget
    // i 10 sek) - denne innlastingen kan ha startet FØR vår egen skriving rakk å committe,
    // og ville da stille overskrevet f.eks. en nettopp endret GPS-radius med den gamle
    // verdien. Samme beskyttelse som realtime-abonnementet på 'innstillinger' allerede
    // har (se .on('postgres_changes',...,'innstillinger') lenger ned) - utvidet hit fordi
    // den ikke dekket vanlig gjeninnlasting (f.eks. sanntids-gjenoppkobling).
  } else {
    S.dagensPIN      = sR.data?.dagens_pin || '1234';
    S.gps            = {lat: sR.data?.gps_lat||null, lng: sR.data?.gps_lng||null, radius: sR.data?.gps_radius||300};
    S.utstyrMaler    = sR.data?.utstyr_maler    || [];
    S.drivstoffSatser= sR.data?.drivstoff_satser|| [];
    S.biltilsynReisetider = sR.data?.biltilsyn_reisetider || [];
    S.beskjeder      = sR.data?.beskjeder       || [];
    S.kontakter      = sR.data?.kontakter       || [];
    S.monteringsveiledninger = sR.data?.monteringsveiledninger || [];
    S.standardtider  = sR.data?.standardtider   || {};
    S.timesatsKr     = sR.data?.timesats_kr     ?? null;
    S.lagerForslagAktiv = !!sR.data?.lager_forslag_aktiv;
  }
  // Sett nextId til høyere enn alle eksisterende ID-er (se beregnNextId() over).
  S.nextId = beregnNextId(S.ansatte, S.timer, S.utstyrMaler, S.monteringsveiledninger);
  if (!sR.error) {
    // Fiks duplikat-ID-er i utstyrMaler
    let malIdFikset = false;
    const seenMalIds = new Set();
    (S.utstyrMaler||[]).forEach(m => {
      if (!m.id || seenMalIds.has(String(m.id))) {
        m.id = 'u' + (++S.nextId);
        malIdFikset = true;
      }
      seenMalIds.add(String(m.id));
    });
    if (malIdFikset) saveUtstyrMaler();
    // Pre-populate standard satser hvis ingen finnes
    if (!S.drivstoffSatser.length) {
      S.drivstoffSatser = [
        {id:'ds_uten_mva', navn:'Uten Mva', type:'uten_mva', verdi:0},
        {id:'ds_bos',      navn:'BOS',      type:'bos',      verdi:0}
      ];
      saveDrivstoffSatser();
    }
  }
  // Flåter hentes for seg selv - tabellen finnes kanskje ikke ennå (krever eget SQL-oppsett).
  // Feil logges (men sluker ikke unntaket) - disse tabellene finnes i produksjon nå, så en
  // feil her er ikke lenger "forventet", og ble tidligere helt usynlig (rapportert av
  // Henrik 2026-10-01: Admin-ark tomt for én spesifikk admin, ingen feil å se noe sted).
  try {
    const fR = await db.from('flater').select('*').order('created_at');
    if (!fR.error) S.flater = (fR.data||[]).map(dbToFlate);
    else console.error('Feil ved henting av flater:', fR.error);
  } catch(e) { console.error('Feil ved henting av flater:', e); }
  // Varelager hentes for seg selv - tabellene finnes kanskje ikke ennå (krever eget SQL-oppsett)
  try {
    const [lvR, lhR, loR, hyR, beR] = await Promise.all([
      db.from('lagervarer').select('*').order('navn'),
      hentAlleRader(() => db.from('lagerhistorikk').select('*').order('created_at', {ascending:false}).order('id')),
      db.from('lager_oppskrifter').select('*').order('navn'),
      db.from('lager_hyller').select('*').order('rekkefolge').order('kode'),
      hentAlleRader(() => db.from('lager_bestillinger').select('*').order('created_at', {ascending:false}).order('id'))
    ]);
    if (!lvR.error) S.lagervarer = (lvR.data||[]).map(dbToLagervare);
    else console.error('Feil ved henting av lagervarer:', lvR.error);
    if (!hyR.error) S.lagerHyller = (hyR.data||[]).map(dbToLagerHylle);
    else console.error('Feil ved henting av lager_hyller:', hyR.error);
    if (!beR.error) S.lagerBestillinger = (beR.data||[]).map(dbToLagerBestilling);
    else console.error('Feil ved henting av lager_bestillinger:', beR.error);
    if (!lhR.error) S.lagerhistorikk = (lhR.data||[]).map(dbToLagerhistorikk);
    else console.error('Feil ved henting av lagerhistorikk:', lhR.error);
    if (!loR.error) S.lagerOppskrifter = (loR.data||[]).map(dbToLagerOppskrift);
    else console.error('Feil ved henting av lager_oppskrifter:', loR.error);
  } catch(e) { console.error('Feil ved henting av varelager:', e); }
  // Admin-ark hentes for seg selv - tabellen finnes kanskje ikke ennå (krever eget SQL-oppsett)
  try {
    const aaR = await hentAlleRader(() => db.from('admin_ark').select('*').order('id'));
    if (!aaR.error) S.adminArk = (aaR.data||[]).map(dbToAdminArkRad);
    else console.error('Feil ved henting av admin_ark:', aaR.error);
  } catch(e) { console.error('Feil ved henting av admin_ark:', e); }
  // Møter hentes for seg selv - tabellen finnes kanskje ikke ennå (krever eget SQL-oppsett)
  try {
    const mR = await db.from('moter').select('*').order('dato').order('tid');
    if (!mR.error) S.moter = (mR.data||[]).map(dbToMote);
    else console.error('Feil ved henting av moter:', mR.error);
  } catch(e) { console.error('Feil ved henting av moter:', e); }
  // Chat mellom admin/godkjennere - RLS skjuler raden helt for andre roller, så et
  // avslag her er normalt (ikke logges som feil) hvis innlogget ansatt er vanlig ansatt.
  try {
    const gR = await db.from('godkjenner_meldinger').select('*').order('created_at');
    if (!gR.error) S.godkjennerMeldinger = (gR.data||[]).map(dbToGodkjennerMelding);
  } catch(_) {}
  // HMS - tabellene finnes kanskje ikke ennå (krever eget SQL-oppsett, se migrasjon 20261030150000)
  try {
    const [havR, hriR, hstR, hvmR, hvgR, hhbR] = await Promise.all([
      db.from('hms_avvik').select('*').order('created_at', {ascending:false}),
      db.from('hms_risikovurdering').select('*').order('created_at', {ascending:false}),
      db.from('hms_stoffkartotek').select('*').order('produktnavn'),
      db.from('hms_vernerunde_mal').select('*').eq('id', 1).maybeSingle(),
      db.from('hms_vernerunde_gjennomforing').select('*').order('dato', {ascending:false}),
      db.from('hms_handbok').select('*').eq('id', 1).maybeSingle()
    ]);
    if (!havR.error) S.hmsAvvik = (havR.data||[]).map(dbToHmsAvvik);
    else console.error('Feil ved henting av hms_avvik:', havR.error);
    if (!hriR.error) S.hmsRisikovurderinger = (hriR.data||[]).map(dbToHmsRisiko);
    else console.error('Feil ved henting av hms_risikovurdering:', hriR.error);
    if (!hstR.error) S.hmsStoffkartotek = (hstR.data||[]).map(dbToHmsStoff);
    else console.error('Feil ved henting av hms_stoffkartotek:', hstR.error);
    if (!hvmR.error) S.hmsVernerundeMal = hvmR.data ? dbToHmsVernerundeMal(hvmR.data) : null;
    else console.error('Feil ved henting av hms_vernerunde_mal:', hvmR.error);
    if (!hvgR.error) S.hmsVernerunder = (hvgR.data||[]).map(dbToHmsVernerundeGjennomforing);
    else console.error('Feil ved henting av hms_vernerunde_gjennomforing:', hvgR.error);
    if (!hhbR.error) S.hmsHandbok = hhbR.data ? dbToHmsHandbok(hhbR.data) : null;
    else console.error('Feil ved henting av hms_handbok:', hhbR.error);
  } catch(e) { console.error('Feil ved henting av HMS-data:', e); }
}

// vekter kommer fra databasen som {} eller med manglende delfelt, ikke bare som et fullt objekt: en NY ordre
// får kolonnens default '{}', fordi save() ikke lenger skriver vekter (s09-005, 2026-10-30; vekter eies av
// de atomiske RPC-ene). Den gamle koden (`r.vekter||dv`) beholdt det tomme objektet, så tvangsflyt() kastet
// «Cannot read properties of undefined (reading 'a')» og HELE Ordre-siden ble tom for alle da den første nye
// ordren siden 30.10 ble opprettet (2026-11-02). Fyller nå inn manglende vektfelt (a/e/v) og beholder alt som finnes.
// Bildelistene har faste plasser (6 ankomst, 6 levering, 3 avstand/skade). Databasens default er '[]' (ikke seks null), og
// `r.x||[null x6]` beskytter ikke mot [] (truthy): en ordre opprettet utenom appen (SQL/migrasjon/edge) fikk en TOM liste, og
// tvangsflyt() sin `.every(Boolean)` er sann for [] - «6 bilder ankomst» så ut som oppfylt uten ett eneste bilde. Fyller derfor
// alltid opp til fast antall plasser (null), beholder det som finnes (også ekstra), og tåler {} / feil type.
// Lister som koden itererer over (.find/.filter/.some/.map) må være lister. En kolonne med feil type ({} i stedet for []) ga «x.find is not a function» i ordredetaljen.
function normaliserListe(v) { return Array.isArray(v) ? v : []; }
function normaliserBilder(v, antall) {
  const kilde = Array.isArray(v) ? v : [];
  return Array.from({ length: Math.max(antall, kilde.length) }, (_, i) => kilde[i] || null);
}
// ═══ LEVERANSE (ordre uten bil, Henrik 2026-11-02) ═══
// En leveranse er en rad i ordrer med ordretype = 'leveranse' (bil-ordrer har 'bil'). Egne felt ligger i jsonb-kolonnen `leveranse`; fraktbestillingens tidspunkt/mottaker
// (frakt_bestilt_*) settes BARE av edge-funksjonen send-frakt-epost og LESES bare her (står ikke i ordreToDb), som portal_*-kolonnene. Lærdommen fra 2026-11-02 (en ordre i
// uventet form blanket Ordre-lista for alle): kolonnen kan være {} eller mangle delfelt, så ALT går gjennom normaliserLeveranse() og ingen kode leser leveranse-feltene rått.
const LEVERANSE_TEKSTFELT = ['merking','adresse','postnr','sted','kontaktTlf','fraktselskap','kolli','onsketHentedato','sporing','sendtDato'];
// Pakker (vekt og mål) og fraktpris (Henrik 2026-11-03): tall lagres som tall («1,5» og «1.5» tolkes likt), alt annet blir tomt. Aldri negative, aldri NaN/Infinity.
function leveranseTall(x) {
  if (x === '' || x == null || typeof x === 'boolean' || typeof x === 'object') return '';
  const n = typeof x === 'number' ? x : Number(String(x).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : '';
}
const LEVERANSE_MAKS_PAKKER = 50;
function normaliserKolliListe(v) {
  if (!Array.isArray(v)) return [];
  return v.filter(p => p && typeof p === 'object' && !Array.isArray(p)).slice(0, LEVERANSE_MAKS_PAKKER).map(p => {
    const antall = leveranseTall(p.antall);
    return { antall: antall === '' || antall < 1 ? 1 : Math.floor(antall), vekt: leveranseTall(p.vekt), lengde: leveranseTall(p.lengde), bredde: leveranseTall(p.bredde), hoyde: leveranseTall(p.hoyde) };
  });
}
function normaliserLeveranse(v) {
  const kilde = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const ut = { ...kilde };
  LEVERANSE_TEKSTFELT.forEach(k => { const x = kilde[k]; ut[k] = (typeof x === 'string' || typeof x === 'number') ? String(x) : ''; });
  ut.fraktAuto = kilde.fraktAuto !== false; // automatisk fraktbestilling er PÅ som standard (Henrik), kan slås av per leveranse
  ut.kolliListe = normaliserKolliListe(kilde.kolliListe);   // pakkene: antall, vekt (kg per pakke), lengde/bredde/høyde (cm)
  ut.fraktPris = leveranseTall(kilde.fraktPris);              // fraktprisen i kr eks. mva (det kunden skal belastes), '' = ikke satt
  ut.fraktProduktnr = (typeof kilde.fraktProduktnr === 'string' || typeof kilde.fraktProduktnr === 'number') ? String(kilde.fraktProduktnr).trim().slice(0, 30) : '';
  return ut;
}
// Sum av pakkene: antall pakker, total vekt (kg) og antall pakker som mangler vekt (de teller ikke med i totalvekten).
function leveranseKolliSum(l) {
  const liste = normaliserKolliListe(l && l.kolliListe);
  let antall = 0, vekt = 0, utenVekt = 0;
  liste.forEach(p => { antall += p.antall; if (p.vekt === '') utenVekt += p.antall; else vekt += p.antall * p.vekt; });
  return { antall, vekt: Math.round(vekt * 100) / 100, utenVekt };
}
function erLeveranse(o) { return !!o && o.ordretype === 'leveranse'; }
// «Kun ekstrautstyr (ingen ombygging)» (2026-11-17, Henrik): en vanlig bil-ordre for en bil som bare skal ha montert litt ekstrautstyr (gummimatte, kasse),
// ikke en ny ombygging. Ingen tvangsflyt, ingen automatisk utstyrsmal, «Skal på bilen» uten ombyggingsrad (eldre ordrer: «Varer fra lager» med bare «Ekstra utstyr»), ikke i Admin-ark, og kalenderen skrives
// målrettet som for en leveranse (rører aldri Admin-ark). Telles ikke i portalen (portal_import_fakta / portal_timer_fakta). Får ordre-lapp som vanlig.
function erKunEkstrautstyr(o) { return !!o && !erLeveranse(o) && o.kunEkstrautstyr === true; }
// Kalenderplasseringen skrives målrettet (leveranseSettKalender) og aldri via Admin-ark/Time på biltilsynet: leveranser og kun-ekstrautstyr-ordrer.
function kalenderUtenAdminArk(o) { return erLeveranse(o) || erKunEkstrautstyr(o); }
// «Kun ekstrautstyr» har bare fem statuser (Henrik 2026-11-19): På vei, Ikke påbegynt, Påbegynt, Klar for henting og Hentet (rekkefølgen er STATUSER sin). Ingen Ikke veid, visning
// eller biltilsyn. «Hentet» ble lagt til samme dag, da Henrik ba om at ordren må være Hentet før den kan lukkes (tvangsflyt() har det som eneste krav). statusDropdown() viser bare disse
// (pluss en eventuell annen nåværende status, ikke valgbar), og endreStatus() avviser alt annet (se statusTillattForOrdre).
const KUN_EKSTRAUTSTYR_STATUSER = ['paa_vei', 'ikke_paabegynt', 'paabegynt', 'klar_henting', 'hentet'];
function statusTillattForOrdre(o, status) { return !erKunEkstrautstyr(o) || KUN_EKSTRAUTSTYR_STATUSER.includes(status); }
function kunEkstrautstyrBadgeHTML(o) {
  if (!erKunEkstrautstyr(o)) return '';
  return statusPill('KUN EKSTRAUTSTYR', 'special', { title: 'Kun ekstrautstyr - ingen ombygging' });
}
// Tittelen en leveranse vises med i lister og detalj: merkingen, ellers reg.nr, ellers chassis (minst ett av dem kreves ved opprettelse). Rå tekst: kall esc() ved visning.
function leveranseTittel(o) {
  const l = (o && o.leveranse) || {};
  return String(l.merking || '').trim() || (o && o.regnr) || (o && o.chassis) || 'Uten merking';
}
const VEKT_FELT = ['totalvekt','vogntog','foraksel','bakaksel'];
function normaliserVekter(v) {
  const er = x => x && typeof x === 'object' && !Array.isArray(x);
  const kilde = er(v) ? v : {};
  const ut = { ...kilde };
  VEKT_FELT.forEach(k => { ut[k] = { a:'', e:'', v:'', ...(er(kilde[k]) ? kilde[k] : {}) }; });
  return ut;
}
function dbToOrdre(r) {
  return {
    id:r.id, regnr:r.regnr, kunde:r.kunde||'', eier:r.eier||'',
    ombygging:r.ombygging||{nyttKjoretoy:false,bruktKjoretoy:false,lafinto:false,personbil:false},
    merke:r.merke||'', type:r.type||'', modell:r.modell||'', variant:r.variant||'', versjon:r.versjon||'', chassis:r.chassis||'', farge:r.farge||'',
    ankomstdato:r.ankomstdato||'', status:r.status||'aktiv',
    ordreStatus:r.ordre_status||'ikke_paabegynt',
    kalenderDato:r.kalender_dato||'', kalenderTid:r.kalender_tid||'',
    vekter:normaliserVekter(r.vekter), drivstoff:r.drivstoff||{totalpris:'',satsId:''},
    utstyr:r.utstyr||{har:'',skalHa:'',hengerfeste:'ikke_hengerfeste',hengerfesteMontert:'ikke_montert',hengerfesteBestilt:'ikke_bestilt',skalHaBekreftet:false},
    bilderAnkomst:normaliserBilder(r.bilder_ankomst,6),
    bilderLevering:normaliserBilder(r.bilder_levering,6),
    bilderAvstandSkader:normaliserBilder(r.bilder_avstand_skader,3),
    bilderManglendeDeler:Array.isArray(r.bilder_manglende_deler)?r.bilder_manglende_deler:[],
    ansatteSignert:normaliserListe(r.ansatte_signert), signatur:r.signatur||null,
    godkjent:r.godkjent||false, godkjennerNavn:r.godkjenner_navn||'',
    diagnose:r.diagnose||false, diagnoseAv:r.diagnose_av||'',
    fakturert:r.fakturert||false, fakturertAv:r.fakturert_av||'',
    ordreStart:r.ordre_start||null, ordreStopp:r.ordre_stopp||null,
    ordreTimerSessions:normaliserListe(r.ordre_timer_sessions), klargjoringTimerSessions:normaliserListe(r.klargjoring_timer_sessions),
    fikenLinjer:normaliserListe(r.fiken_linjer),
    notater:r.notater||'', endringer:normaliserListe(r.endringer),
    utstyrSjekkliste:normaliserListe(r.utstyr_sjekkliste), utstyrMalNavn:r.utstyr_mal_navn||'',
    visningsSjekkliste:normaliserListe(r.visnings_sjekkliste), visningsMalNavn:r.visnings_mal_navn||'',
    flateId:r.flate_id||null, prioritert:!!r.prioritert, dokumenter:normaliserListe(r.dokumenter),
    coc:r.coc||'har_ikke', fullmakt:r.fullmakt||'har_ikke', godkjentBiltilsyn:!!r.godkjent_biltilsyn,
    tidBiltilsynet:r.tid_biltilsynet||'', tidBiltilsynetTid:r.tid_biltilsynet_tid||'', tidBiltilsynetSted:r.tid_biltilsynet_sted||'',
    datoKlarHenting:r.dato_klar_henting||'',
    typegodkjenning:r.typegodkjenning||'', egenvektCoc:r.egenvekt_coc||'', forhandlerOrgnr:r.forhandler_orgnr||'',
    vegvesenFingerprint:r.vegvesen_fingerprint||null,
    bestiltFrakt:!!r.bestilt_frakt, henteKlarDato:r.hente_klar_dato||'',
    kjoreseddelSkilt:r.kjoreseddel_skilt||'',
    fikenKladdUrl:r.fiken_kladd_url||'',
    // Bestilling fra Forhandlerportalen (se supabase/migrations/20261030200000_portal_bestilling_grunnlag.sql). Disse fire kolonnene LESES bare her og står
    // bevisst IKKE i ordreToDb(): en ansatt som lagrer et annet felt kan aldri nullstille bekreftelsen eller modell-nøkkelen. De settes bare av
    // koblingsfunksjonen i databasen (portal_koble_bestilling) og av portal_bekreft_ordre / portal_avvis_ordre.
    portalBestillingId:r.portal_bestilling_id||null, portalBekreftetAt:r.portal_bekreftet_at||null, portalBekreftetAv:r.portal_bekreftet_av||'',
    // Modell-nøkkelen fra portal_modell_kobling (s09-012 steg 2) - brukes av kanoniskMerkeModell() i ordre-detalj.js til å gi stabil Fiken-matching
    // uavhengig av om noen retter fritekst-feltene Merke/Modell i etterkant. null for alle ordre uten portal-opprinnelse.
    portalModellSlug:r.portal_modell_slug||null,
    // Produktlinjer fra bestillingen (s08-048, migrasjon 20261031170000) - produktnummer/navn/
    // rabatt_prosent fra portalen, brukt av leggTilPortalUtstyrLinjer() (js/lager.js) ved
    // Bekreft. Samme regel som de fire over: LESES her, skrives ALDRI av ordreToDb/save().
    portalLinjer:r.portal_linjer||null,
    // Trinn 5 (bestilling på e-post, migrasjon 20261118200000): en ordre LAGET av en e-post står som ikke bekreftet til en ansatt trykker Bekreft.
    // Settes bare av databasefunksjonene (epost_bestilling_lagre / epost_bekreft_ordre); LESES her, skrives ALDRI av ordreToDb/save().
    epostBestillingId:r.epost_bestilling_id||null, epostBekreftetAt:r.epost_bekreftet_at||null, epostBekreftetAv:r.epost_bekreftet_av||'',
    // Trinn 3 «Skal på bilen»: når ordren ble opprettet (styrer om den nye lista gjelder), og rettelsene (skrives bare av
    // legg_til_ordre_produkt_rettelse, aldri av save()/ordreToDb).
    createdAt:r.created_at||'',
    produktRettelser:Array.isArray(r.produkt_rettelser) ? r.produkt_rettelser : [],
    // Leveranse (ordre uten bil, 2026-11-03): ordretype/leveranse skrives av ordreToDb BARE for leveranser (så en bil-ordre kan lagres også mot en database uten kolonnene), frakt_bestilt_* aldri.
    ordretype:r.ordretype==='leveranse'?'leveranse':'bil', leveranse:normaliserLeveranse(r.leveranse),
    // «Kun ekstrautstyr» (2026-11-17): skrives ALDRI av ordreToDb/save() (bare ved opprettelsen og av settKunEkstrautstyr(), målrettet), så en
    // bil-ordre kan lagres også mot en database uten kolonnen, og en gammel lokal kopi aldri skriver avkrysningen tilbake.
    kunEkstrautstyr:!!r.kun_ekstrautstyr,
    fraktBestiltAt:r.frakt_bestilt_at||null, fraktBestiltAv:r.frakt_bestilt_av||'', fraktBestiltTil:r.frakt_bestilt_til||'',
    // Frossen effektiv tid (s09-020, bedt om av Henrik 2026-11-04): satt KUN av endreStatus()
    // (js/oversikt-kalender.js) når ordren settes til "Hentet" - LESES bare her, skrives ALDRI
    // av ordreToDb/save(), samme mønster som portal_bestilling_id m.fl. over.
    effektivTidFrossen:r.effektiv_tid_frossen||null,
    // Hvilken SPESIFIKKE Kontakter-rad (avdeling) ordren hører til (s08-004, 2026-11-13) - org.nr
    // alene skiller ikke avdelinger som deler org.nr (f.eks. Bertel O. Steen Innlandet AS har
    // flere). Satt av synkroniserForhandlerKontaktId() (js/ordre-detalj.js) - LESES bare her,
    // skrives ALDRI av ordreToDb/save(), samme mønster som over.
    forhandlerKontaktId:r.forhandler_kontakt_id||null
  };
}
// Supabase Realtime utelater STORE, UENDREDE, eksternt lagrede (TOAST) kolonner fra `new` i en
// UPDATE-hendelse. Målt mot ekte `ordrer` 2026-11-02 (TEST-ordre, urelatert kolonne endret):
// en 160 KB `bilder_levering` manglet i hendelsen (69 av 70 felter), mens små eksterne
// kolonner (`endringer` og `dokumenter`, under ca. 2 KB) alltid kom med. Det som kan mangle i
// praksis er derfor bilder_* og signatur på ordrer med bilder/signatur. Å bygge ordren på
// nytt med dbToOrdre(p.new) ga da en tom bildeliste/signatur i den lokale kopien, og en
// senere save() (som fortsatt skriver bilder_*/signatur fra den lokale kopien) kunne skrive
// det tomme tilbake til databasen. NB: dette forklarer IKKE at Vegvesen-dokumenter
// "forsvinner" - `dokumenter` kom med i alle målinger.
// Kolonne -> ordre-egenskaper utledes av dbToOrdre selv (Proxy registrerer hvilke kolonner
// den leser), så en ny kolonne i dbToOrdre følger automatisk med uten at en liste her
// må holdes à jour.
let _ordreKolonneKart = null;
function ordreKolonneKart() {
  if (_ordreKolonneKart) return _ordreKolonneKart;
  const kolonner = new Set();
  dbToOrdre(new Proxy({id:'_'}, { get:(m, k) => { if (typeof k === 'string' && k !== 'id') kolonner.add(k); return m[k]; } }));
  const basis = dbToOrdre({id:'_'});
  const kart = {};
  // To prøveverdier: et objekt og en liste. Normaliserere (normaliserVekter/normaliserBilder) tar bare imot «sin» type og ignorerer
  // den andre, så en enkelt prøveverdi ville gjort at en kolonne ikke ble koblet til noen egenskap (og Realtime ville tømt den).
  const prover = [{__prove:true}, ['__prove'], 'leveranse'];
  kolonner.forEach(kol => {
    const egenskaper = new Set();
    prover.forEach(verdi => {
      let ny = null;
      try { ny = dbToOrdre({id:'_', [kol]:verdi}); } catch(_) {}
      if (ny) Object.keys(ny).filter(p => JSON.stringify(ny[p]) !== JSON.stringify(basis[p])).forEach(p => egenskaper.add(p));
    });
    kart[kol] = [...egenskaper];
  });
  return (_ordreKolonneKart = kart);
}
// Bygger ordren fra en Realtime-rad, men beholder den lokale verdien for hver kolonne som
// MANGLER i raden (nøkkelen finnes ikke - en kolonne som er med, selv som null/tom, brukes).
function dbToOrdreFraRealtime(gammel, rad) {
  const ny = dbToOrdre(rad);
  if (!gammel) return ny;
  const kart = ordreKolonneKart();
  Object.keys(kart).forEach(kol => {
    if (kol in rad) return;
    kart[kol].forEach(p => { ny[p] = gammel[p]; });
  });
  return ny;
}
// ════════════════════════════════════════════════════
// DIAGNOSTIKK: dokumentlista som krymper på SKJERMEN (2026-11-02)
// ════════════════════════════════════════════════════
// Meldt av de ansatte: genererte dokumenter "forsvinner", og å slette ett "tar alle" - men de
// er tilbake etter F5, så databasen har dem (kun visningen i appen blir tom). Årsaken er IKKE
// funnet (se CLAUDE.md: Realtime-utelatelse av `dokumenter` er målt og utelukket, og sletting
// i en åpen app fjernet bare det valgte). Denne koden observerer derfor SYMPTOMET uten å
// gjette på årsak: dokumenterListeHTML() (ordre-diverse.js) kaller dokumentKrympingSjekk() ved
// hver tegning av lista. Krymper den med minst 2 uten at appen selv nettopp fjernet så mange
// (dokumentTapBevisst), spør vi databasen om FASIT-antallet. Bare hvis databasen har FLERE enn
// skjermen viser, sendes én melding til Sentry (ingen navn, URL-er eller chassis - kun
// ordre-id, antall og de siste hendelsene i dokLogg under). Er databasen enig i krympingen
// (en kollega slettet/genererte på nytt) skjer ingenting utover console.info.
const DOK_LOGG_MAKS = 40;
const dokLoggListe = [];
function dokLogg(type, data) {
  dokLoggListe.push({ t: new Date().toISOString().slice(11, 23), type, ...(data || {}) });
  if (dokLoggListe.length > DOK_LOGG_MAKS) dokLoggListe.shift();
}
// Én hendelse som én tekstlinje: «10:51:49.512 full_innlasting id=ord_1 fra=4 til=2».
function dokLoggTekst(e) {
  return e.t + ' ' + e.type + Object.keys(e).filter(k => k !== 't' && k !== 'type').map(k => ' ' + k + '=' + e[k]).join('');
}
const dokSisteAntall = {};     // ordre-id -> antall dokumenter da lista sist ble tegnet
const dokBevisstTap = {};       // ordre-id -> {til, maks}: appen fjerner selv inntil `maks` dokumenter før tidspunktet `til`
const dokKrympingRapportert = {}; // ordre-id -> tidspunkt for siste rapport (maks én per minutt per ordre)
function dokumentTapBevisst(ordreIder, maks, sekunder = 20) {
  const til = Date.now() + sekunder * 1000;
  (ordreIder || []).forEach(id => { dokBevisstTap[id] = { til, maks }; });
}
async function dokumentKrympingSjekk(o) {
  try {
    const n = (o.dokumenter || []).length;
    const forrige = dokSisteAntall[o.id];
    dokSisteAntall[o.id] = n;
    if (forrige === undefined || forrige - n < 2) return;
    const b = dokBevisstTap[o.id];
    if (b && Date.now() < b.til && forrige - n <= b.maks) return;
    if (Date.now() - (dokKrympingRapportert[o.id] || 0) < 60000) return;
    dokKrympingRapportert[o.id] = Date.now();
    if (!db) return;
    const { data, error } = await db.from('ordrer').select('dokumenter').eq('id', o.id).maybeSingle();
    if (error || !data) { console.warn('Dokumentliste krympet; kunne ikke bekrefte mot databasen:', error?.message); return; }
    const iDatabasen = (data.dokumenter || []).length;
    if (iDatabasen <= n) { console.info('Dokumentlista krympet (' + forrige + ' til ' + n + ') og databasen bekrefter det (' + iDatabasen + ').'); return; }
    const detaljer = {
      ordreId: o.id, antallForrige: forrige, antallPaaSkjerm: n, antallIDatabasen: iDatabasen,
      objektUtskiftet: S.ordrer.find(x => x.id === o.id) !== o,
      ignorertRealtime: ignorerRealtimeFor.has(o.id), aktivOrdre: activeOrdreId === o.id,
      synlig: document.visibilityState, online: navigator.onLine, rolle: me?.rolle || null,
      // Tekstlinjer, ikke objekter: 16.11 kom loggen frem i Sentry som uleselige «[VueViewModel]»-linjer.
      logg: dokLoggListe.map(dokLoggTekst)
    };
    console.error('Dokumentlista ble tom/kortere på skjermen, men databasen har dem:', detaljer);
    if (window.Sentry) {
      window.Sentry.captureMessage('Dokumentliste krympet på skjermen, men databasen har dokumentene', {
        level: 'error', tags: { omraade: 'dokumentliste' }, extra: detaljer,
        fingerprint: ['dokumentliste-krympet-paa-skjermen']
      });
    }
  } catch (e) { console.warn('dokumentKrympingSjekk feilet:', e); }
}
function ordreToDb(o) {
  return {
    id:o.id, regnr:o.regnr, kunde:o.kunde, eier:o.eier,
    ombygging:o.ombygging||{nyttKjoretoy:false,bruktKjoretoy:false,lafinto:false,personbil:false},
    merke:o.merke||'', type:o.type||'', modell:o.modell||'', variant:o.variant||'', versjon:o.versjon||'', chassis:o.chassis, farge:o.farge||'', ankomstdato:o.ankomstdato||null,
    status:o.status, ordre_status:o.ordreStatus||'ikke_paabegynt',
    kalender_dato:o.kalenderDato||null, kalender_tid:o.kalenderTid,
    vekter:o.vekter, drivstoff:o.drivstoff, utstyr:o.utstyr,
    bilder_ankomst:o.bilderAnkomst, bilder_levering:o.bilderLevering, bilder_avstand_skader:o.bilderAvstandSkader,
    bilder_manglende_deler:o.bilderManglendeDeler,
    ansatte_signert:o.ansatteSignert, signatur:o.signatur||null,
    godkjent:o.godkjent, godkjenner_navn:o.godkjennerNavn,
    diagnose:o.diagnose||false, diagnose_av:o.diagnoseAv||'',
    fakturert:o.fakturert, fakturert_av:o.fakturertAv,
    ordre_start:o.ordreStart, ordre_stopp:o.ordreStopp,
    ordre_timer_sessions:o.ordreTimerSessions||[], klargjoring_timer_sessions:o.klargjoringTimerSessions||[],
    fiken_linjer:o.fikenLinjer||[],
    notater:o.notater, endringer:o.endringer,
    utstyr_sjekkliste:o.utstyrSjekkliste||[], utstyr_mal_navn:o.utstyrMalNavn||'',
    visnings_sjekkliste:o.visningsSjekkliste||[], visnings_mal_navn:o.visningsMalNavn||'',
    flate_id:o.flateId||null,
    coc:o.coc||'har_ikke', fullmakt:o.fullmakt||'har_ikke',
    typegodkjenning:o.typegodkjenning||'', egenvekt_coc:o.egenvektCoc||'', forhandler_orgnr:o.forhandlerOrgnr||'',
    kjoreseddel_skilt:o.kjoreseddelSkilt||null,
    ...(o.ordretype==='leveranse' ? { ordretype:'leveranse', leveranse:o.leveranse||{} } : {}),
    updated_at:new Date().toISOString()
  };
}
function dbToFlate(r) {
  return { id:r.id, flatenummer:r.flatenummer||'', kunde:r.kunde||'', status:r.status||'aktiv', primaerOrdreId:r.primaer_ordre_id||null, createdAt:r.created_at||'', vegvesenFingerprint:r.vegvesen_fingerprint||null };
}
function dbToLagervare(r) {
  return { id:r.id, navn:r.navn||'', kategori:r.kategori||'', modell:r.modell||'', tegningsnummer:r.tegningsnummer||'', leverandor:r.leverandor||'', kostpris:r.kostpris==null?null:Number(r.kostpris), antall:Number(r.antall)||0, enhet:r.enhet||'stk', minAntall:Number(r.min_antall)||0, notat:r.notat||'', bestilt:!!r.bestilt, hylleId:r.hylle_id||null, rekkefolge:Number(r.rekkefolge)||0, createdAt:r.created_at||'' };
}
function dbToLagerHylle(r) {
  return { id:r.id, kode:r.kode||'', navn:r.navn||'', rekkefolge:Number(r.rekkefolge)||0, createdAt:r.created_at||'' };
}
function dbToLagerBestilling(r) {
  return { id:r.id, vareId:r.vare_id, antall:Number(r.antall)||0, ukjentAntall:!!r.ukjent_antall, mottattAntall:Number(r.mottatt_antall)||0, leverandor:r.leverandor||'', bestiltDato:r.bestilt_dato||null, forventetDato:r.forventet_dato||null,
    status:r.status||'apen', bestiltAv:r.bestilt_av||'', kommentar:r.kommentar||'', mottattAt:r.mottatt_at||null, mottattAv:r.mottatt_av||'', createdAt:r.created_at||'' };
}
function dbToLagerhistorikk(r) {
  return { id:r.id, vareId:r.vare_id, vareNavn:r.vare_navn||'', endring:Number(r.endring)||0, type:r.type||'justering', ordreId:r.ordre_id||null, batchId:r.batch_id||null, oppskriftId:r.oppskrift_id||null, ansattNavn:r.ansatt_navn||'', kommentar:r.kommentar||'', createdAt:r.created_at||'' };
}
function dbToLagerOppskrift(r) {
  return { id:r.id, navn:r.navn||'', biltype:r.biltype||'', type:r.type||'ombygging', ingredienser:r.ingredienser||[], fikenProduktnummer:r.fiken_produktnummer||'', kostpris:r.kostpris||0, createdAt:r.created_at||'', portalVariantId:r.portal_variant_id||null, portalTilleggId:r.portal_tillegg_id||null };
}
function dbToAdminArkRad(r) {
  return { id:r.id, chassisNr:r.chassis_nr||'', aar:Number(r.aar)||0, rekkefolge:Number(r.rekkefolge)||0,
    forhandler:r.forhandler||'', kontaktperson:r.kontaktperson||'',
    serienummer:r.serienummer||'', mottatt:!!r.mottatt, papirer:r.papirer||'', dokumenter:!!r.dokumenter, fraktselskap:r.fraktselskap||'',
    bestiltFrakt:!!r.bestilt_frakt, fraktForberedtAt:r.frakt_forberedt_at||null, hentetVarslet:!!r.hentet_varslet, utstyr:r.utstyr||'',
    merknader:r.merknader||'', flateHypotetisk:r.flate_hypotetisk||'', timeBekreftet:r.time_bekreftet||'', timeBekreftetTid:r.time_bekreftet_tid||'', timeBekreftetSted:r.time_bekreftet_sted||'', ventendeTimer:r.ventende_timer||'', arkivert:!!r.arkivert,
    // Fri fargevelger på cellenes tekst (Henrik 2026-12-28) - {felt: '#hex'}, tomt objekt = ingen overstyring.
    tekstFarger: r.tekst_farger||{},
    // _db: raden FAKTISK finnes i databasen (brukt av admin-ark.js til å skille en ekte
    // rad fra en tom reserverad som bare ligger i S.adminArk i minnet til noen skriver i
    // den - se "Blank reserverad" i CLAUDE.md). Alt som kommer herfra (første innlasting
    // OG Realtime) er per definisjon allerede lagret.
    _db: true };
}
function dbToMote(r) {
  return { id:r.id, tittel:r.tittel||'', dato:r.dato||'', tid:r.tid||'', opprettetAv:r.opprettet_av||'', varslet:!!r.varslet, deltakerIder:r.deltaker_ider||[], type:r.type||'møte' };
}
function dbToGodkjennerMelding(r) {
  return { id:r.id, avsenderId:r.avsender_id, avsenderNavn:r.avsender_navn||'', tekst:r.tekst||'', createdAt:r.created_at||'' };
}
function dbToTimer(r) {
  return {id:r.id,ansattId:r.ansatt_id,ansatt:r.ansatt,dato:r.dato,
    type:r.type,start:r.start||r.start_tid||'',stopp:r.stopp||r.stopp_tid||'',mins:r.mins||r.minutter||0,
    betalt:r.betalt!==false,egenmeldingPeriodeId:r.egenmelding_periode_id||null,
    sykemeldingLevert:!!r.sykemelding_levert};
}

let realtimeChannel = null;
// Egen kanal for sikkerhet_tilstand (nødbrems), så en feil med den (f.eks. tabellen finnes ikke ennå) aldri kan
// velte hovedkanalen og dens gjenoppkobling. Den periodiske sjekken (sjekkOktFortsattGyldig) er reserven.
let sikkerhetChannel = null;
let realtimeReconnectTimer = null;
// Persisteres i localStorage (ikke bare denne JS-øktens levetid) - en enhet som
// restarter/laster appen på nytt midt i en gjenoppkoblings-runde (f.eks. en tablet med
// ustabil WiFi som restarter seg selv, eller en PWA OS-en dreper og relanserer i
// bakgrunnen) startet ellers ALLTID tilbake på det RASKESTE forsøket (1 sek) igjen og
// igjen, i stedet for å faktisk nå frem til et rolig nivå - bekreftet reell hendelse
// 2026-10-22: ca. 2,7 MILLIONER gjenoppkoblinger (hver med en full nedlasting av hele
// datasettet) over 43 dager, et snitt på under 1,5 sekund mellom hver - mye raskere enn
// den tiltenkte backoff-en alene skulle tillate selv i verste fall. Resulterte i en
// egress-regning på over 1,9 PETABYTE på et datasett som til sammen er noen få MB.
// Verdien forfaller (nullstilles) av seg selv etter 10 minutter uten noen ny feil - en
// ekte, varig gjenopprettet forbindelse skal ikke holde enheten tilbake for alltid.
//
// OPPDATERT 2026-10-28: 5-minutters-taket over var IKKE nok til å stoppe kostnaden helt -
// Supabase bekreftet fortsatt ~54 GB egress/døgn to dager senere. En enhet som ALDRI klarer
// å holde en stabil forbindelse (ikke bare midlertidig ustabil) fortsatte å gjøre en full
// nedlasting hvert eneste 5. minutt i det UENDELIGE (288 ganger/døgn × ~188 MB ≈ nøyaktig de
// 54 GB-ene Supabase målte). Lagrer derfor nå også tidspunktet for FØRSTE feil i en
// sammenhengende feil-rekke - har den vart over 60 minutter, gir vi opp den automatiske
// bakgrunns-gjenoppkoblingen helt (REALTIME_GIVE_UP_MS under). Enheten faller da tilbake på
// den vanlige "oppdater når fanen kommer i forgrunnen"-logikken (se visibilitychange under),
// som uansett kun trigges av faktisk bruk - ikke en enhet som flapper alene i bakgrunnen uten
// noen bruker til stede.
const REALTIME_BACKOFF_KEY = 'realtimeBackoff_v1';
const REALTIME_GIVE_UP_MS = 60 * 60 * 1000;
function lesRealtimeBackoff() {
  try {
    const raw = localStorage.getItem(REALTIME_BACKOFF_KEY);
    if (!raw) return { forsok: 0, forsteFeil: 0 };
    const { forsok, tid, forsteFeil } = JSON.parse(raw);
    if (!forsok || Date.now() - tid > 10 * 60 * 1000) return { forsok: 0, forsteFeil: 0 };
    return { forsok, forsteFeil: forsteFeil || tid };
  } catch(e) { return { forsok: 0, forsteFeil: 0 }; }
}
function lagreRealtimeBackoff(forsok, forsteFeil) {
  try {
    if (!forsok) { localStorage.removeItem(REALTIME_BACKOFF_KEY); return; }
    localStorage.setItem(REALTIME_BACKOFF_KEY, JSON.stringify({ forsok, tid: Date.now(), forsteFeil }));
  } catch(e) {}
}
let { forsok: realtimeReconnectForsok, forsteFeil: realtimeForsteFeil } = lesRealtimeBackoff();
// Nullstilles kun etter at forbindelsen har stått STABIL en liten stund (se
// subscribeRealtime() sin 'SUBSCRIBED'-håndtering under) - en forbindelse som lykkes helt
// kort og så umiddelbart feiler igjen ("flapper") skal IKKE få lov til å nullstille
// backoff-nivået og dermed starte helt forfra på 1 sek, som i praksis opphevet hele
// backoff-mekanismen ved akkurat denne typen ustabil tilkobling.
let realtimeStabilTimer = null;

// Flere Realtime-hendelser (f.eks. et flerrads-lagre et annet sted gjør, som sender én
// hendelse PER rad selv om skrivingen var samlet i ett databasekall) kom tidligere rett
// etter hverandre og trigget et fullt renderAll()/renderAdminArk() PER hendelse - fem
// fulle sider tegnet på nytt fem ganger på rad for fem rader endret i samme handling.
// Disse samler i stedet en kort byge med hendelser til ÉN rendering etterpå - selve
// tilstands-oppdateringen (S.ordrer[i]=... osv.) skjer fortsatt umiddelbart og synkront
// for hver hendelse, kun selve den kostbare tegningen er utsatt. Funnet i gjennomgang av
// "appen føles treig" 2026-10-08.
let _renderAllTimer = null;
function planleggRenderAll() {
  clearTimeout(_renderAllTimer);
  _renderAllTimer = setTimeout(renderAll, 150);
}
let _renderAdminArkTimer = null;
function planleggRenderAdminArk() {
  clearTimeout(_renderAdminArkTimer);
  _renderAdminArkTimer = setTimeout(() => renderAdminArk(), 150);
}

function subscribeRealtime() {
  if (!db) return;
  if (realtimeReconnectTimer) { clearTimeout(realtimeReconnectTimer); realtimeReconnectTimer = null; }
  clearTimeout(realtimeStabilTimer);
  if (realtimeChannel) { try { db.removeChannel(realtimeChannel); } catch(_){} realtimeChannel = null; }
  if (sikkerhetChannel) { try { db.removeChannel(sikkerhetChannel); } catch(_){} sikkerhetChannel = null; }

  // Nødbrems (samlet PIN-sperre, migrasjon 20261125200000_pin_nodbrems.sql): når en admin trekker den, avviser
  // databasen alle andre økter med en gang. Her får de det med seg uten å vente på neste handling: hendelsen
  // utløser en sjekk mot databasen (sjekkOktFortsattGyldig), og appen logger ut bare hvis databasen faktisk sier
  // at økta ikke gjelder lenger (den som trakk, eller en admin som har logget inn og byttet PIN, blir værende).
  try {
    sikkerhetChannel = db.channel('salmakern_sikkerhet')
      .on('postgres_changes',{event:'*',schema:'public',table:'sikkerhet_tilstand'}, p => {
        const row = p.new;
        if (!row || !('nodbrems_aktiv' in row)) return;
        if (typeof settSikkerhetTilstand === 'function') { try { settSikkerhetTilstand(row); } catch (e) { console.warn('settSikkerhetTilstand:', e && e.message); } }
        if (row.nodbrems_aktiv && me) sjekkOktFortsattGyldig('nodbrems');
      })
      .subscribe((status) => { if (status !== 'SUBSCRIBED') console.warn('Sanntid (sikkerhet):', status); });
  } catch (e) { console.warn('Sanntid (sikkerhet) feilet:', e && e.message); sikkerhetChannel = null; }

  realtimeChannel = db.channel('salmakern_live')
    .on('postgres_changes',{event:'*',schema:'public',table:'ordrer'}, p => {
      if (p.eventType==='INSERT') {
        if (!S.ordrer.find(o=>o.id===p.new.id)) { S.ordrer.push(dbToOrdre(p.new)); planleggRenderAll(); }
        // Utskriftsstasjon for ordre-lapper (js/ordre-lapp.js): også ordrer denne enheten selv opprettet. Feil her skal aldri stoppe Realtime.
        if (typeof ordreLappNyOrdre === 'function') { try { ordreLappNyOrdre(S.ordrer.find(o=>o.id===p.new.id)); } catch (e) { console.warn('ordreLappNyOrdre:', e && e.message); } }
      } else if (p.eventType==='UPDATE') {
        if (ignorerRealtimeFor.has(p.new.id)) { if (activeOrdreId===p.new.id) dokLogg('rt_ignorert', {id:p.new.id}); return; }
        const i=S.ordrer.findIndex(o=>o.id===p.new.id);
        if(i>=0){
          const dokFra = (S.ordrer[i].dokumenter||[]).length;
          S.ordrer[i]=dbToOrdreFraRealtime(S.ordrer[i], p.new);
          const dokTil = S.ordrer[i].dokumenter.length;
          if (activeOrdreId===p.new.id || dokFra!==dokTil) dokLogg('rt_update', {id:p.new.id, fra:dokFra, til:dokTil, harDok:'dokumenter' in p.new});
          planleggRenderAll();
          if(activeOrdreId===p.new.id) buildOrdreDetail();
        }
      } else if (p.eventType==='DELETE') {
        S.ordrer = S.ordrer.filter(o=>o.id!==p.old.id);
        if (activeOrdreId===p.old.id) tilbakeOrdreList();
        planleggRenderAll();
      }
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'ansatte'}, p => {
      const mapA = a => ({...a, kanForeLonn: a.kan_fore_lonn !== false, stempletInnSiden: a.stemplet_inn_siden||null});
      if (p.eventType==='INSERT') {
        if (!S.ansatte.find(a=>a.id===p.new.id)) S.ansatte.push(mapA(p.new));
      } else if (p.eventType==='UPDATE') {
        if (ignorerRealtimeAnsatt.has(String(p.new.id))) return;
        const i=S.ansatte.findIndex(a=>a.id===p.new.id);
        const varStemplet = i>=0 && !!S.ansatte[i].stempletInnSiden;
        if(i>=0) S.ansatte[i]=mapA(p.new);
        // Min stemplede-inn-tid ble nullstilt av noen andre (admin stemplet meg ut, eller jeg stemplet ut på en annen enhet):
        // klokka som går lokalt hos meg må stoppes, ellers føres samme tid to ganger. Sjekken er forsiktig (se timer.js).
        if (varStemplet && me && p.new.id===me.id && !p.new.stemplet_inn_siden && typeof sjekkAdminUtstempling==='function') {
          sjekkAdminUtstempling().catch(e=>console.warn('sjekkAdminUtstempling:', e && e.message));
        }
      } else if (p.eventType==='DELETE') {
        S.ansatte = S.ansatte.filter(a=>a.id!==p.old.id);
      }
      if(me) { renderMer(); if (typeof renderStempletInnNa==='function') renderStempletInnNa(); }
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'timer_entries'}, p => {
      if (p.eventType==='INSERT') {
        if (!S.timer.find(t=>t.id===p.new.id)) S.timer.unshift(dbToTimer(p.new));
      } else if (p.eventType==='UPDATE') {
        if (ignorerRealtimeTimer.has(String(p.new.id))) return;
        const i=S.timer.findIndex(t=>t.id===p.new.id); if(i>=0) S.timer[i]=dbToTimer(p.new);
      } else if (p.eventType==='DELETE') {
        S.timer = S.timer.filter(t=>t.id!==p.old.id);
      }
      planleggRenderAll();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'flater'}, p => {
      S.flater = S.flater || [];
      if (p.eventType==='INSERT') {
        if (!S.flater.find(f=>f.id===p.new.id)) S.flater.push(dbToFlate(p.new));
      } else if (p.eventType==='UPDATE') {
        if (ignorerRealtimeFlate.has(String(p.new.id))) return;
        const i=S.flater.findIndex(f=>f.id===p.new.id);
        if(i>=0) {
          const ny = dbToFlate(p.new);
          // Realtime utelater STORE, uendrede kolonner (se «Realtime utelater store kolonner» i CLAUDE.md): mangler fingeravtrykket i raden, beholdes lokal verdi.
          if (!('vegvesen_fingerprint' in p.new)) ny.vegvesenFingerprint = S.flater[i].vegvesenFingerprint;
          S.flater[i] = ny;
        }
      } else if (p.eventType==='DELETE') {
        S.flater = S.flater.filter(f=>f.id!==p.old.id);
      }
      if (document.getElementById('flaterModal')?.classList.contains('show')) {
        aktivFlateId ? renderFlateDetalj() : renderFlaterListe();
      }
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'lagervarer'}, p => {
      S.lagervarer = S.lagervarer || [];
      if (p.eventType==='INSERT') {
        if (!S.lagervarer.find(v=>v.id===p.new.id)) S.lagervarer.push(dbToLagervare(p.new));
      } else if (p.eventType==='UPDATE') {
        const i=S.lagervarer.findIndex(v=>v.id===p.new.id); if(i>=0) S.lagervarer[i]=dbToLagervare(p.new);
      } else if (p.eventType==='DELETE') {
        S.lagervarer = S.lagervarer.filter(v=>v.id!==p.old.id);
      }
      oppdaterLagerVarselBadge();
      renderGlobalLavLagerVarsel();
      if (document.getElementById('lager')?.classList.contains('active')) {
        aktivVareId ? renderVareDetalj() : renderLagerListe();
      }
      if (activeOrdreId) renderOrdreLagerbruk();
      if (typeof oppdaterLagerHylleModaler === 'function') oppdaterLagerHylleModaler();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'lager_hyller'}, p => {
      S.lagerHyller = S.lagerHyller || [];
      if (p.eventType==='INSERT') {
        if (!S.lagerHyller.find(h=>h.id===p.new.id)) S.lagerHyller.push(dbToLagerHylle(p.new));
      } else if (p.eventType==='UPDATE') {
        const i=S.lagerHyller.findIndex(h=>h.id===p.new.id); if(i>=0) S.lagerHyller[i]=dbToLagerHylle(p.new); else S.lagerHyller.push(dbToLagerHylle(p.new));
      } else if (p.eventType==='DELETE') {
        S.lagerHyller = S.lagerHyller.filter(h=>h.id!==p.old.id);
      }
      if (typeof oppdaterLagerHylleModaler === 'function') oppdaterLagerHylleModaler();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'lager_bestillinger'}, p => {
      S.lagerBestillinger = S.lagerBestillinger || [];
      if (p.eventType==='INSERT') {
        if (!S.lagerBestillinger.find(b=>b.id===p.new.id)) S.lagerBestillinger.unshift(dbToLagerBestilling(p.new));
      } else if (p.eventType==='UPDATE') {
        const i=S.lagerBestillinger.findIndex(b=>b.id===p.new.id); if(i>=0) S.lagerBestillinger[i]=dbToLagerBestilling(p.new); else S.lagerBestillinger.unshift(dbToLagerBestilling(p.new));
      } else if (p.eventType==='DELETE') {
        S.lagerBestillinger = S.lagerBestillinger.filter(b=>b.id!==p.old.id);
      }
      if (typeof oppdaterLagerHylleModaler === 'function') oppdaterLagerHylleModaler();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'lagerhistorikk'}, p => {
      S.lagerhistorikk = S.lagerhistorikk || [];
      if (p.eventType==='INSERT') {
        if (!S.lagerhistorikk.find(h=>h.id===p.new.id)) S.lagerhistorikk.unshift(dbToLagerhistorikk(p.new));
      } else if (p.eventType==='DELETE') {
        S.lagerhistorikk = S.lagerhistorikk.filter(h=>h.id!==p.old.id);
      }
      if (document.getElementById('lager')?.classList.contains('active') && aktivVareId) renderVareDetalj();
      if (activeOrdreId) renderOrdreLagerbruk();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'lager_oppskrifter'}, p => {
      S.lagerOppskrifter = S.lagerOppskrifter || [];
      if (p.eventType==='INSERT') {
        if (!S.lagerOppskrifter.find(o=>o.id===p.new.id)) S.lagerOppskrifter.push(dbToLagerOppskrift(p.new));
      } else if (p.eventType==='UPDATE') {
        const i=S.lagerOppskrifter.findIndex(o=>o.id===p.new.id);
        if(i>=0) {
          const ny = dbToLagerOppskrift(p.new);
          // Samme som for flater: en stor, uendret ingredienser-kolonne kan mangle i hendelsen, og skal ikke tømmes lokalt.
          if (!('ingredienser' in p.new)) ny.ingredienser = S.lagerOppskrifter[i].ingredienser;
          S.lagerOppskrifter[i] = ny;
        }
      } else if (p.eventType==='DELETE') {
        S.lagerOppskrifter = S.lagerOppskrifter.filter(o=>o.id!==p.old.id);
      }
      if (document.getElementById('lager')?.classList.contains('active')) refreshOppskriftVisning();
      if (activeOrdreId) renderOrdreLagerbruk();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'admin_ark'}, p => {
      S.adminArk = S.adminArk || [];
      if (p.eventType==='INSERT') {
        if (!S.adminArk.find(r=>r.id===p.new.id)) S.adminArk.push(dbToAdminArkRad(p.new));
      } else if (p.eventType==='UPDATE') {
        if (ignorerRealtimeAdminArk.has(p.new.id)) return;
        const i=S.adminArk.findIndex(r=>r.id===p.new.id); if(i>=0) S.adminArk[i]=dbToAdminArkRad(p.new);
      } else if (p.eventType==='DELETE') {
        S.adminArk = S.adminArk.filter(r=>r.id!==p.old.id);
      }
      if (document.getElementById('admin')?.classList.contains('active')) planleggRenderAdminArk();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'moter'}, p => {
      S.moter = S.moter || [];
      if (p.eventType==='INSERT') {
        if (!S.moter.find(m=>m.id===p.new.id)) S.moter.push(dbToMote(p.new));
      } else if (p.eventType==='UPDATE') {
        const i=S.moter.findIndex(m=>m.id===p.new.id); if(i>=0) S.moter[i]=dbToMote(p.new);
      } else if (p.eventType==='DELETE') {
        S.moter = S.moter.filter(m=>m.id!==p.old.id);
      }
      if (me) planleggRenderAll();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'godkjenner_meldinger'}, p => {
      S.godkjennerMeldinger = S.godkjennerMeldinger || [];
      if (p.eventType==='INSERT') {
        if (!S.godkjennerMeldinger.find(m=>m.id===p.new.id)) S.godkjennerMeldinger.push(dbToGodkjennerMelding(p.new));
      } else if (p.eventType==='DELETE') {
        S.godkjennerMeldinger = S.godkjennerMeldinger.filter(m=>m.id!==p.old.id);
      }
      if (me && (me.rolle==='admin'||me.rolle==='godkjenner')) renderGodkjennerChat();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'innstillinger'}, p => {
      if (ignorerRealtimeInnstillinger || !p.new) return;
      const row = p.new;
      // Dagens PIN har byttet (enten admin sitt "Ny PIN"-trykk, eller den daglige
      // automatiske rotasjonen ved midnatt) - da skal ALLE andre innloggede logges ut med
      // en gang, ikke bare se en oppdatert PIN de aldri fikk vite om (bedt om av Henrik
      // 2026-09-16: "alle brukerne skal også logge ut automatisk"). Klienten som selv
      // gjorde endringen har allerede ignorerRealtimeInnstillinger satt over, så den
      // rammes ikke av dette - kun alle ANDRE åpne økter.
      const pinByttet = S.dagensPIN && row.dagens_pin && S.dagensPIN !== row.dagens_pin;
      S.dagensPIN = row.dagens_pin || '1234';
      if (pinByttet && me) { visToast('Dagens PIN er byttet - logger ut'); doLogout(true); return; }
      S.gps = {lat: row.gps_lat||null, lng: row.gps_lng||null, radius: row.gps_radius||300};
      // En kolonne som mangler i hendelsen (uendret, eksternt lagret verdi - se
      // dbToOrdreFraRealtime) beholder den lokale verdien i stedet for å bli tømt; ellers ble
      // f.eks. kontaktlista (19 KB) tom for alle andre økter hver gang noen endret en
      // drivstoffsats eller genererte en ny PIN.
      if ('utstyr_maler' in row) S.utstyrMaler = row.utstyr_maler || [];
      if ('drivstoff_satser' in row) S.drivstoffSatser = row.drivstoff_satser || [];
      if ('biltilsyn_reisetider' in row) S.biltilsynReisetider = row.biltilsyn_reisetider || [];
      if ('beskjeder' in row) S.beskjeder = row.beskjeder || [];
      if ('kontakter' in row) S.kontakter = row.kontakter || [];
      if ('standardtider' in row) S.standardtider = row.standardtider || {};
      if ('timesats_kr' in row) S.timesatsKr = row.timesats_kr ?? null;
      if ('lager_forslag_aktiv' in row) { S.lagerForslagAktiv = !!row.lager_forslag_aktiv; if (typeof oppdaterLagerHylleModaler === 'function') oppdaterLagerHylleModaler(); }
      if ('monteringsveiledninger' in row) S.monteringsveiledninger = row.monteringsveiledninger || [];
      if (me) renderMer();
      if (me && typeof renderMontering === 'function') renderMontering();
    })
    .subscribe(async (status, err) => {
      dokLogg('rt_status', {status});
      if (status === 'SUBSCRIBED') {
        prosesserOfflineKo(); // sanntidskanalen kom opp igjen - sterkt signal om at nettet er tilbake
        // Nullstiller IKKE backoff-nivået med en gang - kun etter at forbindelsen faktisk har
        // stått stabil i 60 sek. En forbindelse som flapper (lykkes kort, feiler igjen med én
        // gang) skal IKKE få lov til å nullstille og dermed starte helt forfra på 1 sek hver
        // gang - se toppkommentaren på REALTIME_BACKOFF_KEY for hvorfor dette er kritisk.
        clearTimeout(realtimeStabilTimer);
        realtimeStabilTimer = setTimeout(() => {
          realtimeReconnectForsok = 0;
          realtimeForsteFeil = 0;
          lagreRealtimeBackoff(0);
        }, 60000);
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('Sanntid frakoblet:', status, err);
        clearTimeout(realtimeStabilTimer);
        if (!realtimeForsteFeil) realtimeForsteFeil = Date.now();
        // Gir opp den automatiske bakgrunns-gjenoppkoblingen etter 60 min sammenhengende
        // feil (se toppkommentaren på REALTIME_BACKOFF_KEY) - en enhet som aldri stabiliserer
        // seg skal ikke fortsette å laste ned hele datasettet hvert 5. minutt i det uendelige.
        // Faner som faktisk brukes tar seg selv opp igjen via visibilitychange-lytteren under.
        if (Date.now() - realtimeForsteFeil > REALTIME_GIVE_UP_MS) {
          console.warn('Sanntid: gir opp automatisk gjenoppkobling etter 60 min sammenhengende feil');
        } else if (!realtimeReconnectTimer && db && me) {
          // Tak økt fra 30 sek til 5 min 2026-10-22 - 30 sek var ikke nok til å hindre en
          // reell løpsk kostnad (se toppkommentaren på REALTIME_BACKOFF_KEY): en enhet som
          // aldri klarer å koble stabilt til bør IKKE prøve på nytt oftere enn hvert 5.
          // minutt, siden hvert forsøk utløser en full nedlasting av hele datasettet.
          const forsinkelse = Math.min(1000 * Math.pow(2, realtimeReconnectForsok), 300000);
          realtimeReconnectForsok++;
          lagreRealtimeBackoff(realtimeReconnectForsok, realtimeForsteFeil);
          realtimeReconnectTimer = setTimeout(async () => {
            realtimeReconnectTimer = null;
            if (db && me) {
              // Egne try/catch for datahenting og rendering - en feil i den ene skal
              // ikke skjule at den andre gikk fint, og uansett hva som feiler her MÅ
              // subscribeRealtime() under kjøre, ellers gir vi opp gjenoppkoblingen stille.
              try {
                await loadFromSupabase();
              } catch(e) { console.warn('Gjenoppkobling: datahenting feilet:', e); }
              try {
                renderAll();
              } catch(e) { console.warn('Gjenoppkobling: rendering feilet:', e); }
              subscribeRealtime();
            }
          }, forsinkelse);
        }
      }
    });
  return realtimeChannel;
}

// Koble til igjen og oppdater data når appen kommer tilbake i forgrunnen
let sisteVarSynlig = Date.now();
let autoRefreshInterval = null;

// Sesjonsgyldighet håndheves nå server-side (current_ansatt() + RLS) -
// ingen egen klientsjekk mot en lokalt lagret session_token lenger.
async function verifiserSession() {
  try { localStorage.removeItem('sessionToken_' + me?.id); } catch(e) {}
}

async function oppdaterApp() {
  if (!me) return;
  try {
    if (!db) db = window.supabase.createClient(SUPA_URL, SUPA_KEY);
    await verifiserSession();
    if (!me) return;
    await loadFromSupabase();
    renderAll();
    if (activeOrdreId) buildOrdreDetail();
    subscribeRealtime();
  } catch(e) {
    console.warn('Oppdatering feilet, reinitaliserer klient:', e);
    try {
      db = window.supabase.createClient(SUPA_URL, SUPA_KEY);
      await loadFromSupabase();
      renderAll();
      if (activeOrdreId) buildOrdreDetail();
      subscribeRealtime();
    } catch(e2) { console.warn('Andre forsøk feilet:', e2); }
  }
}

// Ingen polling-interval — realtime håndterer løpende oppdateringer.
// Full refresh skjer kun ved: første load, realtime-frakobling, og lang pause.

document.addEventListener('visibilitychange', async () => {
  dokLogg('synlighet', {tilstand: document.visibilityState});
  if (document.visibilityState === 'visible') {
    if (me) sjekkOktFortsattGyldig('synlig');
    const pauseMs = Date.now() - sisteVarSynlig;
    if (me && pauseMs > 3 * 60 * 1000) await oppdaterApp(); // refresh bare etter >3 min pause
  } else {
    sisteVarSynlig = Date.now();
  }
});

async function oppdaterAktivOrdre() {
  if (!db || !activeOrdreId) return;
  const knapp = document.getElementById('oppdaterOrdreKnapp');
  if (knapp) { knapp.textContent = '⏳'; knapp.disabled = true; }
  try {
    const {data,error} = await db.from('ordrer').select('*').eq('id', activeOrdreId).maybeSingle();
    if (!error && data) {
      const i = S.ordrer.findIndex(x=>x.id===activeOrdreId);
      dokLogg('oppdater_aktiv', {id:activeOrdreId, fra:i>=0?(S.ordrer[i].dokumenter||[]).length:null, til:(data.dokumenter||[]).length});
      if (i>=0) S.ordrer[i] = dbToOrdre(data);
      else S.ordrer.push(dbToOrdre(data));
      buildOrdreDetail();
    }
  } catch(e) { console.warn('Oppdatering feilet:', e); }
  if (knapp) { knapp.textContent = '🔄'; knapp.disabled = false; }
}

function defaultData() {
  return {
    ansatte: [
      {id:1, navn:'Per Hansen',   pin:'1234', rolle:'ansatt',     aktiv:true},
      {id:2, navn:'Kari Lien',    pin:'5678', rolle:'godkjenner', aktiv:true},
      {id:3, navn:'Admin Bruker', pin:'0000', rolle:'admin',      aktiv:true}
    ],
    ordrer: [
      mkOrdre('ord1','AB12345','Telemark Bygg AS','Ola Nordmann','Toyota HiAce','2022 L2H1','2026-04-20','2026-04-22','09:30','Takstativ','Innredning\nLED lys'),
      mkOrdre('ord2','CD56789','Vestfold Transport','Erik Johansen','VW Crafter','L3H2 2023','2026-04-21','','','','Hyllesystem\nGulvplate')
    ],
    timer: [],
    flater: [],
    lagervarer: [], lagerHyller: [], lagerBestillinger: [], lagerhistorikk: [], lagerOppskrifter: [], adminArk: [],
    nextId: 10,
    dagensPIN: String(Math.floor(1000+Math.random()*9000)),
    gps: {lat:null, lng:null, radius:300},
    timesatsKr: null,
    lagerForslagAktiv: false,
    beskjeder: [], kontakter: [], hms: [], utstyrMaler: [], drivstoffSatser: [], biltilsynReisetider: [], monteringsveiledninger: []
  };
}

function mkOrdre(id,regnr,kunde,eier,type,variant,ankomst,kDato,kTid,har,skalHa,startStatus) {
  return {
    id, regnr, kunde, eier,
    ombygging:{nyttKjoretoy:false,bruktKjoretoy:false,lafinto:false,personbil:false},
    merke:'', type:'', modell:'', variant, versjon:'', chassis:'', farge:'',
    ankomstdato: ankomst, status:'aktiv', ordreStatus: startStatus || 'ikke_paabegynt',
    kalenderDato: kDato, kalenderTid: kTid,
    vekter: {
      totalvekt:{a:'',e:'',v:''}, vogntog:{a:'',e:'',v:''},
      foraksel:{a:'',e:'',v:''}, bakaksel:{a:'',e:'',v:''}
    },
    drivstoff:{totalpris:'',satsId:''},
    utstyr:{har, skalHa, hengerfeste:'ikke_hengerfeste', hengerfesteMontert:'ikke_montert', hengerfesteBestilt:'ikke_bestilt', skalHaBekreftet:false},
    bilderAnkomst:[null,null,null,null,null,null],
    bilderLevering:[null,null,null,null,null,null],
    bilderAvstandSkader:[null,null,null],
    bilderManglendeDeler:[],
    ansatteSignert:[], signatur:null,
    godkjent:false, godkjennerNavn:'',
    diagnose:false, diagnoseAv:'',
    fakturert:false, fakturertAv:'',
    ordreStart:null, ordreStopp:null, ordreTimerSessions:[], klargjoringTimerSessions:[],
    fikenLinjer:[],
    notater:'', endringer:[],
    utstyrSjekkliste:[], utstyrMalNavn:'',
    visningsSjekkliste:[], visningsMalNavn:'', prioritert:false,
    bestiltFrakt:false, henteKlarDato:'', kunEkstrautstyr:false
  };
}

// ════════════════════════════════════════════════════
// OFFLINE-KØ - mislykkede ordre-lagringer (f.eks. dårlig dekning på
// verkstedet) prøves automatisk igjen i stedet for å bare vise en toast og
// stole på at noen husker å prøve på nytt selv. save() skriver alltid hele
// ordrens nåværende tilstand (ikke en diff), så et nytt forsøk er trygt å
// gjøre om igjen uansett hvor mange andre endringer som har skjedd i
// mellomtiden - det er alltid SISTE tilstand som til slutt blir lagret.
// ════════════════════════════════════════════════════
const OFFLINE_KO_STORE = 'salmakern_offline_ko';
let offlineKo = new Set();
try { offlineKo = new Set(JSON.parse(localStorage.getItem(OFFLINE_KO_STORE) || '[]')); } catch(e) {}

function lagreOfflineKo() {
  try { localStorage.setItem(OFFLINE_KO_STORE, JSON.stringify([...offlineKo])); } catch(e) {}
}
function oppdaterLagreStatusBadge() {
  const el = document.getElementById('lagreStatusBadge');
  if (!el) return;
  if (offlineKo.size > 0) {
    el.textContent = `⏳ ${offlineKo.size} endring${offlineKo.size===1?'':'er'} venter`;
    el.className = 'small';
    el.style.color = '#facc15';
  } else {
    el.textContent = '✔ Lagret';
    el.className = 'ok-text small';
    el.style.color = '';
  }
}
let offlineKoKjorer = false;
async function prosesserOfflineKo() {
  if (!db || offlineKo.size === 0 || offlineKoKjorer) return;
  offlineKoKjorer = true;
  for (const id of [...offlineKo]) {
    // Ordren kan ha blitt slettet lokalt (av denne eller en annen enhet) mens den lå i
    // køen - save() returnerer da "suksess" uten å røre køen (ingenting å lagre lenger),
    // som ellers ville latt id-en bli en spøkelses-oppføring som aldri forsvinner.
    if (!S.ordrer.find(o => o.id === id)) { offlineKo.delete(id); lagreOfflineKo(); oppdaterLagreStatusBadge(); continue; }
    const feil = await save(id);
    if (feil) break; // fortsatt offline/feil - vent til neste forsøk i stedet for å hamre løs
  }
  offlineKoKjorer = false;
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', prosesserOfflineKo);
  // Sikkerhetsnett i tilfelle 'online'-eventet ikke trigger pålitelig på alle enheter
  setInterval(prosesserOfflineKo, 30000);
}

// Returnerer et Promise som løses med feilmeldingen (eller null ved suksess) -
// de aller fleste stedene bruker save() uten å vente på det (som før), men
// steder der det er kritisk å faktisk vite om lagringen lyktes (f.eks.
// godkjenning/arkivering) kan gjøre `const feil = await save(id)`.
// localStorage-speilingen av HELE S (alle ordre, arkiv, ansatte, lager, admin-ark osv.) er
// bare en nødløsning for tilfellet der Supabase-oppstarten selv feiler (se catch-blokken i
// init-koden lenger opp, som er eneste sted S noensinne leses TILBAKE fra localStorage) -
// den har ingenting med selve lagringen av ordren å gjøre. Å kjøre JSON.stringify(S) på
// HELE appens datasett synkront på hovedtråden ved HVER ENESTE feltlagring i hele appen
// (60+ kallsteder) var en reell treghetskilde som vokser med mengden data (flere år med
// ordre-arkiv, lagerhistorikk, admin-ark) - uavhengig av hvor liten den ENE ordren som
// faktisk redigeres er. Debounces til 400ms etter siste kall i stedet for å skrive på hvert
// kall - selve Supabase-lagringen under er fortsatt umiddelbar og urørt, kun denne lokale
// nødkopien er utsatt. Funnet i en full gjennomgang av "appen føles treig" 2026-10-08.
let _saveLocalSpeilingTimer = null;
function planleggLocalSpeiling() {
  clearTimeout(_saveLocalSpeilingTimer);
  _saveLocalSpeilingTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify(S)); } catch(e) {}
  }, 400);
}
// LAGRINGER AV SAMME ORDRE GÅR ETTER HVERANDRE (2026-11-03). To save() på samme ordre tett etter hverandre (f.eks. et felt som mister fokus og så «Legg til pakke»)
// ble sendt som to SAMTIDIGE forespørsler, og de kan lande i feil rekkefølge: den ELDSTE sto da igjen i databasen mens skjermen viste den nyeste, uten feilmelding. Målt mot den ekte databasen:
// 2 av 12 par med 0 ms mellomrom endte med den gamle verdien. Nå sendes én lagring om gangen per ordre; kommer det flere mens én pågår, slås de sammen til ÉN oppfølger som leser den SIST lokale
// tilstanden når den starter. (Målrettede RPC-er/oppdateringer er egne kall og berøres ikke.)
// `kall` telles opp ved hvert save() som skal sende noe (også når det legges i kø): synkSkalHaFraProduktliste (skal-paa-bilen.js) bruker det til å se
// om en full lagring av ordren ble startet mens dens målrettede `utstyr`-skriving var på vei (2026-11-27).
const _saveKo = {}; // ordre-id -> { pagar: løftet for lagringen som er på vei, ventende: løftet for oppfølgeren, kall: antall save() }
function save(ordreId) {
  planleggLocalSpeiling();
  if (!db || !ordreId) return Promise.resolve(null);
  if (!S.ordrer.find(x=>x.id===ordreId)) return Promise.resolve(null);
  // Ignorer Realtime-oppdatering for denne ordren i 10 sekunder
  ignorerRealtimeFor.add(ordreId);
  setTimeout(()=>ignorerRealtimeFor.delete(ordreId), 10000);
  const st = _saveKo[ordreId] || (_saveKo[ordreId] = { pagar: null, ventende: null, kall: 0 });
  st.kall = (st.kall || 0) + 1;
  if (!st.pagar) return sendLagring(ordreId, st);
  // Oppfølgeren starter når den pågående er ferdig (også etter en feil), men senest etter 30 s: en forespørsel som henger (mobilnett) skal ikke stoppe alle senere lagringer av ordren for alltid.
  if (!st.ventende) { const neste = () => { st.ventende = null; return sendLagring(ordreId, st); }; st.ventende = Promise.race([st.pagar, new Promise(ok => setTimeout(ok, 30000))]).then(neste, neste); }
  return st.ventende;
}
function sendLagring(ordreId, st) {
  const o = S.ordrer.find(x=>x.id===ordreId);
  if (!o) return Promise.resolve(null);
  // status/ordre_status/godkjent/godkjenner_navn utelates bevisst her - de har
  // egne målrettede oppdateringer (endreStatus/arkiver/bekreftGodkjenn)
  // og skal ALDRI skrives via denne generelle full-rad-lagringen. Grunnen: hvis
  // noen redigerer et vanlig felt (f.eks. merke) mens de har en litt gammel
  // kopi av ordren i minnet, ville denne lagringen ellers kunne skrive den
  // gamle statusen tilbake og "gjenåpne" en nettopp arkivert/godkjent ordre.
  // endringer utelates av samme grunn (lagt til 2026-10-22) - den skrives nå KUN av
  // logChange() sitt eget atomiske RPC-kall (se ordre-detalj.js), ellers kunne denne
  // full-rad-lagringen overskrive en logglinje en ANNEN økt nettopp la til på samme ordre.
  const payload = ordreToDb(o);
  delete payload.status; delete payload.ordre_status;
  delete payload.godkjent; delete payload.godkjenner_navn;
  delete payload.endringer;
  // ansatte_signert/ordre_timer_sessions/klargjoring_timer_sessions/fiken_linjer utelates av
  // samme grunn (lagt til 2026-10-29) - alle fire har sine egne atomiske RPC-kall
  // (oppdater_ordre_ansatt_signert/oppdater_ordre_timer_sesjon/oppdater_ordre_timer_fase/
  // oppdater_ordre_fiken_linje(_ved_id)) som ALLTID brukes for å endre dem (bekreftet - ingen
  // UI-sti muterer disse feltene uten å også kalle riktig RPC). Denne generelle full-rad-
  // lagringen skrev dem likevel med, så en ansatt som lagret et helt urelatert felt (f.eks.
  // farge) fra en litt gammel lokal kopi kunne stille overskrive en fakturalinje, påmelding
  // eller timer-sesjon en ANNEN ansatt nettopp hadde endret via riktig vei - samme rotårsak
  // som status/endringer-kappløpet over.
  delete payload.ansatte_signert; delete payload.ordre_timer_sessions;
  delete payload.klargjoring_timer_sessions; delete payload.fiken_linjer;
  // vekter utelates av samme grunn (lagt til 2026-10-30, s09-005) - har to egne atomiske
  // skrivesteder (oppdater_ordre_vekter_felt() for direkte redigering via sv(), og
  // oppdater_ordre_fra_primaer() for flåte-synkronisering via synkroniserFraPrimaer()) -
  // denne generelle full-rad-lagringen skrev den likevel med fra nettleserens lokale kopi,
  // så en ansatt som lagret et urelatert felt (f.eks. farge) fra en litt gammel kopi kunne
  // stille overskrive en vekt nettopp satt av en av de to atomiske rutene (samme rotårsak
  // som de andre feltene over).
  delete payload.vekter;
  // fiken_kladd_url utelates likeledes (lagt til 2026-10-30, s09-006) - skrives KUN av
  // fiken-fakturer-funksjonen selv, server-side, aldri av klienten.
  delete payload.fiken_kladd_url;
  // Kalenderplasseringen til en LEVERANSE skrives bare av leveranseSettKalender() (målrettet update, leveranse.js): en full-rad-lagring fra en gammel lokal kopi kunne ellers skrive en
  // gammel dato tilbake over en nyere flytting (også en kollegas). Opprettelsen bruker egen insert, så den har fortsatt kalenderen med.
  // Samme for en «kun ekstrautstyr»-ordre (kalenderen skrives målrettet som for en leveranse, se kalenderUtenAdminArk).
  if (kalenderUtenAdminArk(o)) { delete payload.kalender_dato; delete payload.kalender_tid; }
  const lop = db.from('ordrer').upsert(payload)
    .then(r=>{
      if (r.error) {
        console.error('Lagringsfeil:', r.error.message);
        const nyIKo = !offlineKo.has(ordreId);
        offlineKo.add(ordreId); lagreOfflineKo(); oppdaterLagreStatusBadge();
        // Kun toast første gang den havner i køen - unngår gjentatte toaster
        // hvis flere felt endres mens man fortsatt er offline.
        if (nyIKo) visToast('Ingen kontakt med serveren - prøver igjen automatisk');
        return r.error.message;
      }
      if (offlineKo.has(ordreId)) { offlineKo.delete(ordreId); lagreOfflineKo(); }
      oppdaterLagreStatusBadge();
      return null;
    });
  st.pagar = lop;
  const frigi = () => { if (st.pagar === lop) st.pagar = null; }; // registrert FØRE en eventuell oppfølger, så den ser en ledig kø
  lop.then(frigi, frigi);
  return lop;
}

// ════════════════════════════════════════════════════
// PIN LOGIN
// ════════════════════════════════════════════════════
let pinBuf = '';

function pinPress(d) {
  if (pinBuf.length >= 6) return;
  pinBuf += d;
  refreshPinDots();
  if (pinBuf.length === 6) setTimeout(tryLogin, 120);
}
function pinBack() { pinBuf = pinBuf.slice(0,-1); refreshPinDots(); }
function pinClear() { pinBuf = ''; refreshPinDots(); document.getElementById('pinErr').textContent=''; }
function refreshPinDots() {
  document.querySelectorAll('.pin-dot').forEach((dot,i) => {
    dot.style.background = i < pinBuf.length ? '#ef4444' : '#27272a';
  });
  // Overgangsperiode (4- og 6-sifrede PIN-er virker begge for innlogging): auto-innlogging
  // skjer først ved 6 siffer, så noen med en gammel, kortere PIN må kunne sende den manuelt
  // i stedet for å vente på siffer som aldri kommer.
  const btn = document.getElementById('pinLoggInnBtn');
  if (btn) btn.style.display = (pinBuf.length >= 4 && pinBuf.length < 6) ? 'block' : 'none';
}
// Viser appen og laster data for en allerede satt `me` - delt av tryLogin() (etter en
// vellykket PIN) og gjenopprettOktFraEksisterendeSesjon() (etter en gjenopprettet sesjon,
// se der). Lagt til 2026-11-12 under rettelsen av "vi blir logget ut hele tiden": var
// tidligere kun inlinet i tryLogin(), som gjorde at EVERY sideinnlasting - selv med en
// fortsatt helt gyldig sesjon - krevde ny PIN (se kommentaren i DOMContentLoaded).
// Etter en vellykket PIN-innlogging ELLER en gjenopprettet sesjon: viser enten appen direkte,
// eller - for en ansatt med en gammel 4-sifret PIN, FRA OG MED PIN6_KREVES_FRA - en sperreskjerm
// som krever en ny 6-sifret PIN før appen vises i det hele tatt. Selve innloggingen har ALLEREDE
// lyktes når dette kalles (den gamle PIN-en virket) - ingen låses ute, de kan alltid bytte selv
// herfra (se lagreTvungetPinBytte()).
async function fortsettEtterInnlogging() {
  // Etter en nødbrems (migrasjon 20261125200000_pin_nodbrems.sql) må ALLE, også admin, sette ny PIN første gang de
  // logger inn med den gamle. Databasen håndhever det (current_ansatt() avviser økta til PIN-en er byttet), så
  // skjermen kan ikke hoppes over; den er bare veien videre. Ingen rolleunntak her.
  if (me && me.ny_pin_kreves) {
    visPinByttSkjerm('nodbrems');
    return;
  }
  if (me && me.pin_kort && Date.now() >= PIN6_KREVES_FRA) {
    visPinByttSkjerm();
    return;
  }
  await aktiverInnloggetApp();
}
function visPinByttSkjerm(grunn) {
  const tittel = document.getElementById('pinByttTittel');
  const tekst = document.getElementById('pinByttTekst');
  if (grunn === 'nodbrems') {
    if (tittel) tittel.textContent = 'Sett ny PIN';
    if (tekst) tekst.textContent = 'Admin har stengt og åpnet innloggingen igjen av sikkerhetshensyn. Alle må sette en ny PIN (6 siffer, ikke den samme som før) for å fortsette.';
  } else {
    if (tittel) tittel.textContent = 'PIN-koden må oppdateres';
    if (tekst) tekst.textContent = 'Av sikkerhetshensyn bruker vi nå 6-sifrede PIN-koder i stedet for 4. Sett en ny PIN for å fortsette - du bruker den neste gang du logger inn.';
  }
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('appScreen').style.display = 'none';
  document.getElementById('loadingOverlay').style.display = 'none';
  document.getElementById('pinByttSkjerm').style.display = 'flex';
  const felt = document.getElementById('pinByttNy');
  if (felt) { felt.value = ''; felt.focus(); }
}
async function lagreTvungetPinBytte() {
  const felt = document.getElementById('pinByttNy');
  const feilEl = document.getElementById('pinByttErr');
  const pin = (felt?.value || '').trim();
  if (!/^[0-9]{6}$/.test(pin)) { feilEl.textContent = 'PIN må være nøyaktig 6 siffer'; return; }
  if (!db) return;
  // Etter nødbrems avviser current_ansatt() økta til PIN-en er byttet, så endre_egen_pin virker ikke da: egen RPC.
  const etterNodbrems = !!(me && me.ny_pin_kreves);
  const { data, error } = etterNodbrems
    ? await db.rpc('endre_pin_etter_nodbrems', { p_ny_pin: pin })
    : await db.rpc('endre_egen_pin', { p_ny_pin: pin });
  if (error) {
    feilEl.textContent = error.message?.includes('FOR_MANGE_FORSOK')
      ? 'For mange forsøk på kort tid - vent noen minutter og prøv igjen'
      : error.message?.includes('IKKE_INNLOGGET')
        ? 'Innloggingen er ikke gyldig lenger - logg inn på nytt'
        : 'Feil ved lagring: ' + error.message;
    return;
  }
  if (data === 'PIN_I_BRUK') { feilEl.textContent = 'Denne PIN-en er allerede i bruk av en annen ansatt'; return; }
  if (data === 'SAMME_PIN') { feilEl.textContent = 'Velg en annen PIN enn den du hadde'; return; }
  feilEl.textContent = '';
  me.pin_kort = false;
  me.ny_pin_kreves = false;
  document.getElementById('loadingOverlay').style.display = 'flex';
  await aktiverInnloggetApp();
}
async function aktiverInnloggetApp() {
  // Personlige kontoer: husk at økten skal fortsette gjennom en vanlig sideoppdatering (se
  // gjenopprettOktFraEksisterendeSesjon) - men IKKE etter at fanen/appen faktisk lukkes
  // (sessionStorage, ulikt localStorage, tømmes da). Delte stasjoner (er_delt_stasjon) trenger
  // ikke dette - de har ingen lukk-sperre, kun den server-håndhevede 2-timersgrensen under.
  if (!me.er_delt_stasjon) { try { sessionStorage.setItem(OKT_FORTSETTER_NOKKEL, '1'); } catch(e) {} }
  // Automatisk utlogging etter ansatte.okt_maks_minutter. Håndheves UANSETT server-side
  // (current_ansatt()/hent_innlogget_ansatt() nekter tilgang etter fristen selv om denne
  // timeren av en eller annen grunn ikke skulle kjøre) - denne timeren gir bare en ryddig
  // opplevelse (tydelig varsel + retur til PIN-skjermen) i stedet for at neste handling bare
  // stille feiler. logget_inn_at er øktens FAKTISKE starttidspunkt fra serveren (ikke "nå"),
  // så en gjenopprettet sesjon etter en reload teller fra riktig start, ikke fra null igjen.
  if (me.logget_inn_at && me.okt_maks_minutter) {
    clearTimeout(_oktUtlopTimer);
    const msIgjen = new Date(me.logget_inn_at).getTime() + me.okt_maks_minutter * 60000 - Date.now();
    _oktUtlopTimer = setTimeout(() => {
      if (!me) return;
      visToast('Økten er utløpt - logg inn på nytt');
      doLogout();
    }, Math.max(0, msIgjen));
  }
  // Reserve for nødbremsen hvis Realtime-hendelsen ikke kommer frem: sjekk økta mot databasen ca. hvert 2. minutt.
  clearInterval(_oktSjekkTimer);
  _oktSjekkTimer = setInterval(() => {
    if (me && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) sjekkOktFortsattGyldig('periodisk');
  }, OKT_SJEKK_INTERVALL_MS);
  document.getElementById('loginScreen').style.display='none';
  // pinByttSkjerm kan mangle i en side der HTML-en er eldre enn skriptene (JAVASCRIPT-H):
  // da skal innloggingen likevel fullføres, ikke stoppe med en blank skjerm.
  const _pinBytt = document.getElementById('pinByttSkjerm');
  if (_pinBytt) _pinBytt.style.display='none';
  document.getElementById('appScreen').style.display='block';
  document.getElementById('headerUser').textContent = me.navn + ' · ' + rolleVis(me.rolle);
  oppdaterLagreStatusBadge();
  // Vis/skjul Timer-fanen basert på tilgang
  const timerTab = document.getElementById('timerTab');
  if (timerTab) timerTab.style.display = (me.kanForeLonn === false) ? 'none' : '';
  const adminTab = document.getElementById('adminTab');
  if (adminTab) adminTab.style.display = (me.rolle === 'admin') ? '' : 'none';
  const faktureringTab = document.getElementById('faktureringTab');
  if (faktureringTab) faktureringTab.style.display = (me.rolle === 'admin') ? '' : 'none';
  // En feil i Timer-oppsettet (f.eks. blokkert lagring) skal aldri hindre selve innloggingen.
  try { initTimerPage(); } catch (e) { console.error('initTimerPage feilet, innloggingen fortsetter:', e); }
  // Data kunne ikke leses før vi hadde en gyldig sesjon - hentes nå.
  // Viser samme lasteskjerm som ved oppstart, så det korte gapet ikke
  // ser ut som appen henger.
  document.getElementById('loadingOverlay').style.display = 'flex';
  try {
    await loadFromSupabase();
    subscribeRealtime();
    renderAll();
    // Innstemplingen kom ikke frem forrige gang og ble reparert ved oppstart (før ordrene var lastet): gjenoppta Ombygging-klokkene på ordrene jeg er meldt på nå (js/timer.js). Feil her skal aldri hindre innloggingen.
    if (typeof gjenopptaMineEtterInnlasting === 'function') gjenopptaMineEtterInnlasting().catch(e => console.warn('gjenopptaMineEtterInnlasting:', e && e.message));
    prosesserOfflineKo(); // send inn evt. lagringer som ble liggende i køen forrige økt
    // Trinn 2 «Én produktliste»: admin henter produktlista fra portalen i bakgrunnen når den er eldre enn 6 timer (js/ansatte-utstyr.js).
    if (typeof hentProdukterHvisGamle === 'function') { try { hentProdukterHvisGamle(); } catch (e) { console.warn('hentProdukterHvisGamle:', e && e.message); } }
    // Åpnet via ?ordre=<id> i url-en (et push-varsel som måtte åpne et helt nytt
    // vindu/fane, se notificationclick i sw.js) - hopp rett til den ordren, og
    // fjern parameteret så en vanlig omlasting ikke havner der på nytt.
    const varselOrdreId = new URLSearchParams(location.search).get('ordre');
    if (varselOrdreId) {
      pendingDeepLinkOrdreId = varselOrdreId;
      history.replaceState(null, '', location.pathname);
    }
    apneOrdreFraVarselHvisKlar();
    // Åpnet via ?h=<hyllekode> (QR-etiketten på en lagerhylle, js/lager-hylle.js): hopp rett til hylla.
    if (typeof apneHylleFraUrlHvisKlar === 'function') {
      const hylleKode = new URLSearchParams(location.search).get('h');
      if (hylleKode) {
        pendingHylleKode = hylleKode;
        history.replaceState(null, '', location.pathname);
      }
      apneHylleFraUrlHvisKlar();
    }
  } catch(e) {
    console.warn('Datahenting etter innlogging feilet:', e);
    visToast('Klarte ikke å hente data. Trykk 🔄 øverst for å prøve igjen.');
  }
  document.getElementById('loadingOverlay').style.display = 'none';
}

// Gjenoppretter en tidligere PIN-innlogging ved sideinnlasting, UTEN å be om PIN på nytt -
// lagt til 2026-11-12 (se "vi blir logget ut hele tiden" i CLAUDE.md). Kalles fra
// DOMContentLoaded rett etter sikreAnonymSesjon(). Leser INGEN PIN og lagrer ingen PIN noe
// sted - den anonyme Auth-sesjonen (persistert av supabase-js i localStorage som før, helt
// uendret) kan allerede, fra en TIDLIGERE vellykket PIN-innlogging, ha ansatt_id/rolle/
// session_token-claims i JWT-en (satt av logg_inn_med_pin + custom_access_token_hook). RPC-en
// hent_innlogget_ansatt() gjør NØYAKTIG samme server-side sjekk som current_ansatt() (samme
// WHERE-betingelse: aktiv ansatt, matchende ansatt_id, og enten flere_enheter eller matchende
// session_token) og returnerer da ansatt-dataene - ellers ingenting. Så lenge raden er tom
// (fersk anonym sesjon uten noen PIN-historikk ennå, utlogget, deaktivert ansatt, ELLER
// session_token er ugyldiggjort fordi noen har logget inn med samme PIN et annet sted siden)
// skjer ingenting her, og loginScreen vises som før - ingen endring i sikkerhetsmodellen,
// bare at et GYLDIG eksisterende innlogging ikke lenger kastes bort ved hver reload.
async function gjenopprettOktFraEksisterendeSesjon() {
  if (!db) return;
  try {
    const { data, error } = await db.rpc('hent_innlogget_ansatt');
    if (error) { console.warn('Gjenoppretting av økt feilet, viser PIN-skjerm:', error.message); return; }
    if (!data || !data.length) return;
    const rad = data[0];
    // Personlige kontoer (ikke delte stasjoner) skal IKKE gjenopprettes etter at appen/fanen
    // faktisk er LUKKET og åpnet igjen (bare etter en vanlig sideoppdatering av SAMME fane) -
    // se OKT_FORTSETTER_NOKKEL-kommentaren øverst i filen.
    if (!rad.er_delt_stasjon) {
      let fortsetter = null;
      try { fortsetter = sessionStorage.getItem(OKT_FORTSETTER_NOKKEL); } catch(e) {}
      if (fortsetter !== '1') return; // fersk åpning - vis PIN-skjermen som vanlig
    }
    me = { ...rad, kanForeLonn: rad.kan_fore_lonn !== false };
    await fortsettEtterInnlogging();
  } catch(e) {
    console.warn('Gjenoppretting av økt feilet, viser PIN-skjerm:', e);
  }
}

// ────────────────────────────────────────────────────────────
// GPS-SPERRE FOR DEN DELTE STASJON-KONTOEN (er_delt_stasjon, 2026-11-20)
// ────────────────────────────────────────────────────────────
// Henrik: PIN-en for den delte verksted-stasjonen ("Booking Salmaker", id 114 - se CLAUDE.md
// "PIN til 6 sifre, øktgrense og delt verksted-stasjon") er kjent av hele verkstedet og skal
// derfor bare virke FRA verkstedet. Henrik ga koordinatene 59.18397, 9.60635 direkte.
//
// Gjenbruker den EKSISTERENDE GPS-innstillingen (S.gps, satt under Mer → «Sett
// arbeidsplasslokasjon» - se saveGPS()/haversine()/startTimer() i timer.js, som bruker den til å
// sjekke posisjon før timeklokka startes): målt direkte mot produksjonsdatabasen 2026-11-20,
// S.gps.lat/lng er ALLEREDE nøyaktig disse koordinatene (radius 100 m) - ingen ny innstilling å
// holde synkron med denne. Er den IKKE satt opp (f.eks. et annet/ferskt miljø), faller sjekken
// tilbake på Henriks koordinater DIREKTE (konstantene under) - denne sperren skal gjelde uansett
// om den andre innstillingen finnes, aldri falle bort fordi en urelatert innstilling mangler.
// NB: innstillingen leses her, men ALDRI skrevet til av denne funksjonaliteten - den kan i
// prinsippet endres senere for timeklokkens formål (f.eks. en annen radius), og denne sperren
// ville da (bevisst) følge med. Hvis den noensinne pekes til et HELT annet sted for et annet
// formål, må denne sperren revurderes - ikke forsøkt løst her (ingen tegn til at det er planlagt).
const DELT_STASJON_GPS_LAT = 59.18397;
const DELT_STASJON_GPS_LNG = 9.60635;
const DELT_STASJON_GPS_RADIUS_M = 100;

function deltStasjonGpsMaal() {
  if (S.gps && S.gps.lat != null && S.gps.lng != null) {
    return { lat: S.gps.lat, lng: S.gps.lng, radius: S.gps.radius || DELT_STASJON_GPS_RADIUS_M };
  }
  return { lat: DELT_STASJON_GPS_LAT, lng: DELT_STASJON_GPS_LNG, radius: DELT_STASJON_GPS_RADIUS_M };
}

// Egen, lokal kopi av avstandsformelen i haversine() (js/timer.js, samme formel) - core.js kjøres
// også alene i enkelte tester (se test/edge-fetch-og-utlogging.test.js) og skal ikke avhenge av
// at timer.js faktisk er lastet inn i samme context.
function _deltStasjonAvstandMeter(lat1, lng1, lat2, lng2) {
  const R = 6371000, dL = (lat2-lat1)*Math.PI/180, dG = (lng2-lng1)*Math.PI/180;
  const a = Math.sin(dL/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dG/2)**2;
  return R*2*Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// Sjekker enhetens posisjon mot verkstedet FØR en delt-stasjon-PIN slipper gjennom. I motsetning
// til timerens GPS-sjekk (som faller tilbake på en manuell PIN-overstyring ved avvik) finnes det
// her INGEN overstyring - det ER selve PIN-innloggingen vi sperrer, så en posisjon vi ikke kan
// bekrefte (avvist tilgang, utilgjengelig, tidsavbrudd, ikke støttet) skal ALDRI telle som
// "innenfor" (fail-closed), ellers kan hele sperren trivielt omgås ved bare å avslå posisjonstilgang.
function sjekkDeltStasjonGPS() {
  return new Promise(resolve => {
    if (!navigator.geolocation) {
      resolve({ ok: false, melding: 'Denne kontoen krever posisjonstilgang, som ikke støttes på denne enheten/nettleseren.' });
      return;
    }
    const maal = deltStasjonGpsMaal();
    navigator.geolocation.getCurrentPosition(pos => {
      const dist = _deltStasjonAvstandMeter(pos.coords.latitude, pos.coords.longitude, maal.lat, maal.lng);
      if (dist <= maal.radius) resolve({ ok: true });
      else resolve({ ok: false, melding: `Denne kontoen kan bare brukes fra verkstedet. Du er ca. ${Math.round(dist)} m unna (maks ${maal.radius} m).` });
    }, err => {
      let melding = 'Kunne ikke bekrefte posisjonen din. Prøv igjen.';
      if (err && err.code === 1) melding = 'Denne kontoen krever posisjonstilgang. Tillat posisjon for denne siden i nettleserinnstillingene, og prøv igjen.';
      else if (err && err.code === 2) melding = 'Posisjon ikke tilgjengelig akkurat nå. Sjekk at Stedstjenester/GPS er skrudd på, og prøv igjen.';
      else if (err && err.code === 3) melding = 'Tidsavbrudd - fant ikke posisjonen din innen 10 sekunder. Prøv igjen, gjerne utendørs eller nær et vindu.';
      resolve({ ok: false, melding });
    }, { timeout: 10000, maximumAge: 30000 });
  });
}

async function tryLogin() {
  // PIN-sjekken skjer i databasen (logg_inn_med_pin), ikke lokalt mot
  // S.ansatte - PIN-koder lastes ikke ned til nettleseren i det hele tatt.
  // Funksjonen kobler i tillegg vår anonyme Auth-sesjon til ansatt-raden
  // (via auth.uid()), slik at RLS og Realtime vet hvem som spør etterpå.
  let user = null;
  let forMangeForsok = false;
  let ingenSesjon = false;
  let deltStasjonGpsFeil = null;
  if (db) {
    try {
      // doLogout() avslutter Auth-sesjonen (se utforLogout) - vent til den er ferdig, ellers
      // kunne PIN-en kobles til en sesjon som akkurat da blir slettet, og så startes en NY
      // anonym sesjon her (logg_inn_med_pin krever auth.uid(), se migrasjon 20261029140000).
      if (utloggingPagar) await utloggingPagar;
      if (!(await sikreAnonymSesjon())) {
        ingenSesjon = true;
      } else {
        const { data, error } = await db.rpc('logg_inn_med_pin', { kandidat_pin: pinBuf });
        if (error) {
          console.warn('PIN-sjekk feilet:', error.message);
          if (error.message?.includes('FOR_MANGE_FORSOK')) forMangeForsok = true;
          else if (error.message?.includes('IKKE_INNLOGGET')) ingenSesjon = true;
        }
        else if (data && data.length) {
          const kandidat = { ...data[0], kanForeLonn: data[0].kan_fore_lonn !== false };
          if (kandidat.er_delt_stasjon) {
            // logg_inn_med_pin har ALLEREDE skrevet ansatt_id/rolle/session_token i
            // raw_app_meta_data på denne enhetens anonyme Auth-bruker (server-side) - men
            // tokenet i nettleseren er ikke fornyet ennå (det skjer først lenger ned, KUN ved
            // en vellykket innlogging), så ingenting er synlig lokalt ennå. Består GPS-sjekken
            // ikke, rulles den server-side skrivingen tilbake med logg_ut() FØR "me" settes og
            // FØR en ev. senere, naturlig token-fornyelse kunne plukket opp ansatt-rettigheter
            // uten at noen noensinne besto denne sjekken.
            const feilEl = document.getElementById('pinErr');
            if (feilEl) feilEl.textContent = 'Sjekker posisjon …';
            const gps = await sjekkDeltStasjonGPS();
            if (gps.ok) {
              user = kandidat;
            } else {
              deltStasjonGpsFeil = gps.melding;
              try { await db.rpc('logg_ut'); } catch(e) { console.warn('Tilbakerulling av delt-stasjon-innlogging (GPS avvist) feilet:', e); }
            }
          } else {
            user = kandidat;
          }
        }
      }
    } catch(e) { console.warn('PIN-sjekk feilet:', e); }
  } else {
    // Uten tilkobling: fall tilbake på ev. lokalt bufret data (dev/offline) - ingen produksjonsflyt
    // bruker denne grenen (se kommentaren over sikreAnonymSesjon()), så GPS-sperren er bevisst ikke lagt til her.
    user = S.ansatte.find(a => a.pin===pinBuf && a.aktiv) || null;
  }
  if (user) {
    me = user;
    pinBuf = '';
    refreshPinDots();
    // Hent en ny JWT med ansatt_id/rolle-claims med en gang - uten dette
    // ville vi måtte vente til token-en fornyes naturlig av seg selv.
    try { await db.auth.refreshSession(); } catch(e) { console.warn('Sesjonsfornyelse feilet:', e); }
    await fortsettEtterInnlogging();
  } else {
    // Nødbrems: databasen svarer som ved feil PIN (bevisst, se migrasjonen), så her spør vi om den er aktiv.
    if (!deltStasjonGpsFeil && !forMangeForsok && !ingenSesjon && db && await nodbremsErAktiv()) {
      document.getElementById('pinErr').textContent = 'Innlogging er midlertidig stengt av admin';
      pinBuf = '';
      refreshPinDots();
      return;
    }
    document.getElementById('pinErr').textContent = deltStasjonGpsFeil || (forMangeForsok
      ? 'For mange feilforsøk – vent noen minutter og prøv igjen'
      : ingenSesjon
        ? 'Kunne ikke starte innlogging – sjekk nettet og prøv igjen'
        : 'Feil PIN – prøv igjen');
    pinBuf = '';
    refreshPinDots();
  }
}
// Sørger for at det finnes en Auth-sesjon (anonym). Brukes ved oppstart og rett før PIN-sjekken
// i tryLogin(): logg_inn_med_pin krever auth.uid(), og etter utlogging finnes det bevisst INGEN
// sesjon før neste innlogging - den startes først når noen faktisk taster PIN (ikke ved
// utlogging, så en enhet som står ulogget ikke bruker opp Supabase sin grense for anonyme
// innlogginger per IP). Returnerer true hvis det finnes en sesjon etterpå.
async function sikreAnonymSesjon() {
  const { data: { session } } = await db.auth.getSession();
  if (session) return true;
  const { data, error } = await db.auth.signInAnonymously();
  if (error) { console.warn('Anonym innlogging feilet:', error.message); return false; }
  return !!data?.session;
}

// Løser med 'tidsavbrudd' hvis løftet ikke er ferdig innen ms - brukes slik at en treg
// forbindelse ikke kan henge utloggingen (og dermed neste innlogging) i det uendelige.
function medTidsgrense(lofte, ms) {
  let tid;
  const frist = new Promise(r => { tid = setTimeout(() => r('tidsavbrudd'), ms); });
  return Promise.race([lofte, frist]).finally(() => clearTimeout(tid));
}

// Avslutter innloggingen ordentlig, ikke bare på skjermen. Før dette satt me = null og ingenting
// mer: ansatt-token og refresh-token ble liggende i nettleseren og gjaldt videre (for kontoen med
// flere_enheter ble de aldri ugyldiggjort av en ny innlogging heller). Nå:
//  1. logg_ut() (migrasjon 20261029150000) fjerner ansatt_id/rolle/session_token fra DENNE Auth-
//     brukeren - kun denne enhetens anonyme bruker, aldri ansatte-raden, så andre enheter (og
//     flere_enheter-kontoen) berøres ikke. Også en refresh-token som skulle ha lekket gir da et
//     token uten ansattrettigheter.
//  2. signOut({scope:'local'}) sletter sesjonen og refresh-token på serveren og fjerner den fra
//     nettleseren. Access-token som allerede er utstedt gjelder ut sin levetid (maks 1 time) -
//     det kan ikke trekkes tilbake, men det ligger ikke lenger noe sted i nettleseren.
async function avsluttSesjon() {
  if (!db) return;
  try {
    const r = await medTidsgrense(db.rpc('logg_ut'), 5000);
    if (r === 'tidsavbrudd' || r?.error) console.warn('logg_ut feilet:', r === 'tidsavbrudd' ? 'tidsavbrudd' : r.error.message);
  } catch(e) { console.warn('logg_ut feilet:', e); }
  let feil = null;
  try {
    const r = await medTidsgrense(db.auth.signOut({ scope: 'local' }), 5000);
    feil = r === 'tidsavbrudd' ? 'tidsavbrudd' : r?.error;
  } catch(e) { feil = e; }
  if (feil) {
    // supabase-js beholder sesjonen i nettleseren hvis selve utloggingskallet feiler (f.eks.
    // uten nett) - da fjerner vi den selv, ellers ville en "utlogget" enhet fortsatt ha token-et.
    console.warn('signOut feilet, fjerner sesjonen lokalt:', feil);
    try { localStorage.removeItem('sb-' + new URL(SUPA_URL).hostname.split('.')[0] + '-auth-token'); } catch(e) {}
  }
}

// Nullstiller all lokal tilstand knyttet til den innloggede ansatte og laster siden på nytt -
// delt av den vanlige utloggingsflyten (utforLogout, som i tillegg selv avslutter Auth-
// sesjonen) og onAuthStateChange sin SIGNED_OUT-håndtering (der sesjonen allerede ER
// avsluttet et annet sted, så den skal IKKE kalle logg_ut/signOut en gang til).
function nullstillLokalOkt() {
  if (timerTick) clearInterval(timerTick);
  timerTick = null; timerStart = null;
  clearTimeout(_oktUtlopTimer); _oktUtlopTimer = null;
  clearInterval(_oktSjekkTimer); _oktSjekkTimer = null;
  try { sessionStorage.removeItem(OKT_FORTSETTER_NOKKEL); } catch(e) {}
  me = null;
  document.getElementById('appScreen').style.display='none';
  const _pinBytt = document.getElementById('pinByttSkjerm');
  if (_pinBytt) _pinBytt.style.display='none';
  document.getElementById('loginScreen').style.display='flex';
  // Stopp sanntid: kanalen er knyttet til den innloggede ansatte og skal ikke bli stående
  // (en ny innlogging starter den på nytt, se tryLogin()).
  if (realtimeReconnectTimer) { clearTimeout(realtimeReconnectTimer); realtimeReconnectTimer = null; }
  clearTimeout(realtimeStabilTimer);
  if (realtimeChannel && db) { try { db.removeChannel(realtimeChannel); } catch(_){} }
  realtimeChannel = null;
  if (sikkerhetChannel && db) { try { db.removeChannel(sikkerhetChannel); } catch(_){} }
  sikkerhetChannel = null;
  // Nullstill backoff-telleren for DENNE sideøkten (s00-022 punkt 2) - uten dette kunne en
  // ansatt som logget ut og inn igjen uten å laste siden på nytt arve en gammel
  // realtimeForsteFeil fra FORRIGE innlogging, og sanntiden kunne da feilaktig tro den
  // allerede hadde stått frakoblet lenge og gi opp den automatiske gjenoppkoblingen med en
  // gang ved første feil i den nye økten.
  realtimeReconnectForsok = 0;
  realtimeForsteFeil = 0;
}
// Fullstendig omlasting i stedet for bare å bytte skjerm (s00-022 punkt 6) - uten dette kunne
// forrige ansatts åpne modaler/skjermtilstand bli stående synlig til neste ansatt logget inn.
// En frisk side garanterer at ingenting av forrige økt henger igjen. Kalles ETTER at
// avsluttSesjon() (nettverkskall) er ferdig, ellers kan omlastingen avbryte dem midt i.
// typeof-vakt: location.reload finnes ikke i de isolerte vm-testmiljøene.
function sikkerReload() {
  if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
}

// Pågående utlogging (null ellers) - tryLogin() venter på den, se kommentaren der.
let utloggingPagar = null;
// tvungen = true når appen selv logger ut (dagens PIN byttet): ingen spørsmål om ulagrede endringer.
function doLogout(tvungen) {
  if (!utloggingPagar) utloggingPagar = utforLogout(!!tvungen).finally(() => { utloggingPagar = null; });
  return utloggingPagar;
}
async function utforLogout(tvungen) {
  // Endringer som ligger i offline-køen (mislykkede lagringer) får en siste sjanse nå, mens
  // sesjonen ennå er gyldig - uten sesjon kan de ikke lagres før neste innlogging, og da
  // erstattes S av det som ligger i databasen (loadFromSupabase), så de ulagrede endringene
  // ville gått tapt. Lykkes det ikke, spør vi (ved vanlig utlogging) før vi logger ut.
  await medTidsgrense(prosesserOfflineKo(), 3000);
  if (!tvungen && offlineKo.size > 0) {
    const n = offlineKo.size;
    if (!confirm(`${n} endring${n===1?'':'er'} er ikke lagret ennå (ingen kontakt med serveren). Logger du ut nå kan ${n===1?'den':'de'} gå tapt. Logg ut likevel?`)) return;
  }
  // Vent på pågående Fiken-/frakt-kall (s00-022 punkt 5) - signOut midt i et slikt kall kan gi
  // at edge-funksjonens EGET oppfølgende databasekall (f.eks. å lagre fiken_kladd_url) feiler
  // fordi RLS-sesjonen er død. 10 sek er god margin for et enkelt edge-kall; venter vi forgjeves
  // logger vi ut likevel i stedet for å låse brukeren fast.
  if (edgeFetchAktive > 0) {
    await medTidsgrense(new Promise(r => {
      const sjekk = setInterval(() => { if (edgeFetchAktive <= 0) { clearInterval(sjekk); r(); } }, 200);
    }), 10000);
  }
  nullstillLokalOkt();
  await avsluttSesjon();
  sikkerReload();
}

// ════════════════════════════════════════════════════
// PUSH-VARSLER
// ════════════════════════════════════════════════════
// localStorage husker forrige endpoint denne enheten var registrert med.
// iOS/Safari roterer av og til push-endepunktet i bakgrunnen (f.eks. etter
// OS-oppdatering eller at PWA-en legges til på nytt) uten at brukeren gjør
// noe i appen. Uten opprydding blir den gamle raden i push_abonnement
// liggende igjen som gyldig, og enheten mottar da samme varsel to ganger.
const PUSH_ENDPOINT_LS_KEY = 'salmakern_push_endpoint';

async function lagrePushAbonnement(sub) {
  if (!db || !me || !sub) return;
  const j = sub.toJSON();
  const forrigeEndpoint = localStorage.getItem(PUSH_ENDPOINT_LS_KEY);
  if (forrigeEndpoint && forrigeEndpoint !== j.endpoint) {
    await db.from('push_abonnement').delete().eq('endpoint', forrigeEndpoint);
  }
  await db.from('push_abonnement').upsert({
    ansatt_id: me.id,
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth
  }, { onConflict: 'endpoint' });
  localStorage.setItem(PUSH_ENDPOINT_LS_KEY, j.endpoint);
}

// headerKnapp er en kompakt 🔔/🔕-ikonknapp i selve toppmenyen (bedt om av Henrik
// 2026-09-27: "det må være i toppen ved siden av meldinger og logg ut"). Erstattet det
// tidligere Varsler-kortet i Daglig-seksjonen på Mer-siden, som ble fjernet samme dag etter
// ønske fra Henrik siden knappen her dekker det samme.
async function oppdaterVarselKnapp() {
  const headerKnapp = document.getElementById('varselHeaderBtn');
  if (!headerKnapp) return;
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    headerKnapp.disabled = true; headerKnapp.title = 'Varsler støttes ikke på denne enheten';
    return;
  }
  const perm = Notification.permission;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (perm === 'denied') {
    headerKnapp.textContent = '🔕'; headerKnapp.disabled = true; headerKnapp.title = 'Varsler er blokkert - åpne telefoninnstillinger for å tillate';
  } else if (sub) {
    // Sjekk om endepunktet har rotert siden sist (f.eks. iOS i bakgrunnen)
    // og rydd opp den gamle raden hvis så, slik at vi ikke får dupliserte varsler.
    if (sub.endpoint !== localStorage.getItem(PUSH_ENDPOINT_LS_KEY)) {
      await lagrePushAbonnement(sub);
    }
    headerKnapp.textContent = '🔔'; headerKnapp.disabled = false; headerKnapp.title = 'Varsler er på - trykk for å skru av';
  } else {
    headerKnapp.textContent = '🔕'; headerKnapp.disabled = false; headerKnapp.title = 'Varsler er av - trykk for å skru på';
  }
}

async function togglePushVarsler() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await sub.unsubscribe();
    if (db && me) await db.from('push_abonnement').delete().eq('endpoint', sub.endpoint);
    localStorage.removeItem(PUSH_ENDPOINT_LS_KEY);
    oppdaterVarselKnapp();
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { oppdaterVarselKnapp(); return; }
    const nySub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC)
    });
    await lagrePushAbonnement(nySub);
    oppdaterVarselKnapp();
  } catch(e) {
    console.warn('Push feilet:', e);
    oppdaterVarselKnapp();
  }
}

