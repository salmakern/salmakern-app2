// ════════════════════════════════════════════════════
// ADMIN-ARK — excel-lignende oversikt over ordre, admin-only
// ════════════════════════════════════════════════════
let adminArkAar = new Date().getFullYear();
let adminArkTable = null;
let adminArkSokTekst = '';

// "Skjul fakturerte/hentede" (Henrik 2026-12-28, "vi må ordne opp i admin arket" / "det er
// uoversiktlig") - arket har ALDRI blitt arkivert siden det ble tatt i bruk (437 rader, 322
// over 90 dager gamle, 0 arkivert), og eneste arkiveringsvei er å låse HELE årets ark på én
// gang (arkiverAdminArk()). Denne bryteren sletter/arkiverer ingenting - den er et rent
// VISNINGSFILTER (som adminArkSokFilter), på som standard, husket per enhet i localStorage.
// En rad regnes som "ferdig" når bilen er fakturert ELLER hentet - løse rader (_erOrdre:false,
// fakturertVis alltid '') og rader uten noen av delene vises uansett.
let adminArkSkjulFerdige = true;
try { const lagret = localStorage.getItem('adminArkSkjulFerdige'); if (lagret != null) adminArkSkjulFerdige = lagret !== '0'; } catch(e) {}
function adminArkErFerdigRad(rad) {
  return rad.fakturertVis === '✓' || rad._ordreStatus === 'hentet';
}
// Kombinerer søket (adminArkSokFilter) og "skjul ferdige" i ÉN filterfunksjon - Tabulators
// setFilter() ERSTATTER filteret ved hvert kall, så de to kan ikke legges på hver for seg
// uten å oppheve hverandre.
function adminArkKombinertFilter(data, params) {
  if (params.skjulFerdige && adminArkErFerdigRad(data)) return false;
  if (params.ord && params.ord.length && !params.ord.every(o => params.felt(data).some(f => f.includes(o)))) return false;
  return true;
}
function adminArkOppdaterFilter() {
  if (!adminArkTable) return;
  const ord = adminArkSokTekst ? adminArkSokTekst.toLowerCase().split(/\s+/).filter(Boolean) : [];
  if (adminArkSkjulFerdige || ord.length) {
    adminArkTable.setFilter(adminArkKombinertFilter, {skjulFerdige: adminArkSkjulFerdige, ord, felt: adminArkSokFelt});
  } else {
    adminArkTable.clearFilter();
  }
  adminArkOppdaterSkjultAntall();
}
function adminArkOppdaterSkjultAntall() {
  const el = document.getElementById('adminArkSkjultAntall');
  if (!el || !adminArkTable) return;
  const antall = adminArkByggRader().filter(adminArkErFerdigRad).length;
  el.textContent = adminArkSkjulFerdige && antall ? `(${antall} ferdige skjult)` : '';
}
function adminArkToggleSkjulFerdige(val) {
  adminArkSkjulFerdige = !!val;
  try { localStorage.setItem('adminArkSkjulFerdige', adminArkSkjulFerdige ? '1' : '0'); } catch(e) {}
  adminArkOppdaterFilter();
}

// "Sorterer sist"-verdi for tomme rader (Ny rad-knappen og de auto-genererte reserve-
// radene). MÅ holde seg innenfor Postgres sin "integer"-kolonne (rekkefolge) - maks er
// 2147483647. Number.MAX_SAFE_INTEGER (9007199254740991) er for stor og ville feilet med
// en databasefeil ved lagring første gang noen skrev i en slik rad.
const ADMIN_ARK_REKKEFOLGE_BUNN = 2147483647;

// Filtrerer tabellen live på Chassis.nr/Forhandler/Merknader/Flåte mens man skriver
// (som Ctrl+F i Excel). Flere ord adskilt med mellomrom kombineres med OG - hvert
// ord kan stå i et hvilket som helst av de fire feltene (ikke nødvendigvis samme),
// slik at f.eks. "gromstad 2026" finner en rad der forhandleren er Gromstad OG et
// annet felt inneholder 2026. Filteret lagres i en modulvariabel og gjenopprettes i
// renderAdminArk() etter hver re-rendring (f.eks. utløst av en annen ansatts
// sanntids-redigering), siden tabellen der destroy()es og bygges helt på nytt -
// uten dette ville søket stille falle bort igjen mens søkefeltet fortsatt viste teksten.
// Egen funksjon (ikke inline i filteret) - gjenbrukt av adminArkKombinertFilter over.
function adminArkSokFelt(data) {
  return [data.chassisNr, data.forhandler, data.merknader, data.flateVis].map(v => (v||'').toLowerCase());
}
function adminArkSok(tekst) {
  adminArkSokTekst = tekst || '';
  adminArkOppdaterFilter();
}

// Chassis-nummer skal matche uansett store/små bokstaver - en admin_ark-rad skrevet inn
// som "test123" må fortsatt finne/kobles til en ordre lagret som "TEST123". Ren "==="
// sammenligning brøt sammen for slikt (Time bekreftet synket da aldri til ordren/kalenderen).
/**
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 * @returns {boolean}
 */
function samsvarerChassis(a, b) {
  return !!a && !!b && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
}

// Brukeren kan dra i det innebygde endre-størrelse-håndtaket nederst til høyre på
// tabellboksen (CSS resize:both) for å gjøre arket høyere/bredere enn det som
// automatisk tilpasses vinduet/innholdet - siden/tabellen får da scrolle for å vise
// resten. Så snart brukeren har gjort det manuelt, skal ikke den automatiske
// tilpasningen overskrive valget deres igjen.
let adminArkManuellHoyde = null;
let adminArkManuellBredde = null;
if (!window._adminArkManuellHoydeLytterBundet) {
  window._adminArkManuellHoydeLytterBundet = true;
  // Den automatiske bredde-/høyde-tilpasningen setter OGSÅ el.style.width/height selv -
  // et enkelt "har elementet en inline style?"-sjekk på mouseup fanget derfor OPP ETHVERT
  // klikk hvor som helst på siden (ikke bare et faktisk dra i endre-størrelse-håndtaket),
  // og låste boksen permanent til hva bredden/høyden TILFELDIGVIS var i det øyeblikket -
  // det gjorde at "tilpass selv"-oppførselen sluttet å virke etter første klikk noe sted.
  // Fikset ved kun å fange opp mouseup som faktisk startet med et mousedown i selve det
  // ~16px store endre-størrelse-hjørnet nederst til høyre på boksen.
  let resizeDragStartet = false;
  document.addEventListener('mousedown', e => {
    const el = document.getElementById('adminArkTabell');
    if (!el) return;
    const r = el.getBoundingClientRect();
    resizeDragStartet = e.clientX >= r.right - 16 && e.clientX <= r.right
      && e.clientY >= r.bottom - 16 && e.clientY <= r.bottom;
  });
  document.addEventListener('mouseup', () => {
    if (!resizeDragStartet) return;
    resizeDragStartet = false;
    const el = document.getElementById('adminArkTabell');
    if (!el) return;
    if (el.style.height) adminArkManuellHoyde = el.style.height;
    if (el.style.width) adminArkManuellBredde = el.style.width;
  });
}

// Som i Excel: Enter mens man redigerer en celle skal hoppe til samme kolonne på
// raden under. Fanges opp i CAPTURE-fasen på document - det garanterer at flagget
// rekker å settes FØR Tabulators egen (bubble-fase) Enter-håndtering på selve inputen
// rekker å fullføre redigeringen og fyre cellEdited, uansett rekkefølge ellers.
let adminArkSisteTastVarEnter = false;

// Ventende timer skal høre til RADPLASSEN i lista, ikke til bilen - når en rad dras til
// ny posisjon skal IKKE Ventende timer-verdien flytte seg med den (i motsetning til
// alt annet på raden, som følger bilen som vanlig). Derfor tar vi vare på hvilken
// Ventende timer-verdi som lå på hver posisjon FØR hvert dra, og legger den tilbake
// på samme posisjon etterpå, uansett hvilken bil som nå havnet der.
let adminArkVentendeTimerPerPosisjon = [];
function adminArkOppdaterVentendeTimerSnapshot() {
  if (!adminArkTable) return;
  adminArkVentendeTimerPerPosisjon = adminArkTable.getRows()
    .sort((a, b) => a.getPosition() - b.getPosition())
    .map(r => r.getData().ventendeTimer || '');
}

// Lagrer ny rekkefølge for ALLE rader etter en rad-flytting (enten native
// enkelt-rad-dra via rowMoved, eller egen flere-rader-dra via radFlyttFlereRader) -
// setter rekkefolge fortløpende, legger posisjonsbasert Ventende timer (fra
// snapshotet TATT FØR draget) tilbake på riktig plass, og batch-upserter alt i ett kall.
async function adminArkPersisterRekkefolge(ventendeTimerSnapshot) {
  const rader = adminArkTable.getData();
  // Minimal felt-sett (id/rekkefolge/ventende_timer) for EKSISTERENDE rader - tidligere
  // sendte denne hele radens daværende lokale tilstand (alle ~16 felt) for SAMTLIGE rader i
  // tabellen ved HVER rad-flytting, selv om det bare er rekkefølgen som faktisk skal endre
  // seg. En annen ansatts nylige endring på en av de ANDRE radene (som ennå ikke hadde
  // synkronisert seg inn lokalt) kunne dermed bli overskrevet av denne batchen (funnet
  // 2026-10-22, samme rotårsak som admin-ark-kappløpet i adminArkLagreFelter()). Postgres
  // håndterer konkurrerende UPDATE på ULIKE kolonner på samme rad trygt av seg selv, så
  // lenge vi faktisk bare sender de kolonnene som endret seg. Nye rader (løse rader som
  // nettopp fikk sin første admin_ark-oppføring) sendes fortsatt med fullt feltsett i et
  // eget kall, siden det er en insert uten noen eksisterende rad å kollidere med.
  const rekkefolgeOppdateringer = [];
  const nyeRader = [];
  const nyeArkObjekter = [];
  rader.forEach((rad, idx) => {
    const posisjonsbasertVentendeTimer = ventendeTimerSnapshot[idx] ?? '';
    let ark = rad._arkId ? (S.adminArk||[]).find(r => r.id === rad._arkId) : null;
    if (!ark && rad.chassisNr) ark = (S.adminArk||[]).find(r => samsvarerChassis(r.chassisNr, rad.chassisNr) && !r.arkivert);
    // Samme _db-sjekk som adminArkLagreFelter() (se der): en tom reserverad finnes i
    // S.adminArk rent i minnet, aldri i databasen, til noen faktisk skriver i den. Uten
    // dette ville en reserverad som flyttes (dra-og-slipp) FØR noe annet felt er skrevet i
    // den, gått i rekkefolgeOppdateringer under - som bare sender {id, rekkefolge,
    // ventende_timer} - og upsert-et en ufullstendig rad (tomme/NULL-kolonner for resten).
    if (!ark || !ark._db) {
      if (!rad.chassisNr) return;
      if (!ark) {
        ark = { id: 'ark_' + Date.now() + '_' + idx, chassisNr: rad.chassisNr, aar: adminArkAar, rekkefolge: idx,
          forhandler: rad._erOrdre ? '' : (rad.forhandler||''), kontaktperson: rad._erOrdre ? '' : (rad.kontaktperson||''),
          serienummer:'', mottatt:false, papirer:'', dokumenter:false, fraktselskap:'', bestiltFrakt:false, hentetVarslet:false, utstyr:'', merknader:'', flateHypotetisk:'', timeBekreftet:'', timeBekreftetTid:'', timeBekreftetSted:'', ventendeTimer: posisjonsbasertVentendeTimer, arkivert:false };
        S.adminArk = [...(S.adminArk||[]), ark];
      } else {
        ark.rekkefolge = idx;
        ark.ventendeTimer = posisjonsbasertVentendeTimer;
      }
      nyeArkObjekter.push(ark);
      nyeRader.push({ id: ark.id, chassis_nr: ark.chassisNr||'', aar: ark.aar, rekkefolge: idx,
        forhandler: ark.forhandler||'', kontaktperson: ark.kontaktperson||'',
        serienummer: ark.serienummer||'', mottatt: !!ark.mottatt, papirer: ark.papirer||'', dokumenter: !!ark.dokumenter,
        fraktselskap: ark.fraktselskap||'', bestilt_frakt: !!ark.bestiltFrakt, hentet_varslet: !!ark.hentetVarslet, utstyr: ark.utstyr||'',
        merknader: ark.merknader||'', flate_hypotetisk: ark.flateHypotetisk||'', time_bekreftet: ark.timeBekreftet||null,
        time_bekreftet_tid: ark.timeBekreftetTid||'', time_bekreftet_sted: ark.timeBekreftetSted||'', ventende_timer: ark.ventendeTimer||'', arkivert: ark.arkivert });
    } else {
      ark.rekkefolge = idx;
      ark.ventendeTimer = posisjonsbasertVentendeTimer;
      rekkefolgeOppdateringer.push({ id: ark.id, rekkefolge: idx, ventende_timer: ark.ventendeTimer||'' });
    }
  });
  // Oppdaterer selve tabellvisningen slik at Ventende timer-kolonnen faktisk viser
  // den posisjonsbaserte verdien med en gang, ikke verdien som fulgte bilen(e).
  adminArkTable.getRows().forEach((r, idx) => r.update({ ventendeTimer: ventendeTimerSnapshot[idx] ?? '' }));
  adminArkOppdaterVentendeTimerSnapshot();
  // Samme echo-unngåelse som adminArkLagreFelter() - uten denne vil hver
  // rekkefølge-endring (drag/flytt rad) trigge en full re-rendering av tabellen.
  [...rekkefolgeOppdateringer, ...nyeRader].forEach(o => {
    ignorerRealtimeAdminArk.add(o.id);
    setTimeout(()=>ignorerRealtimeAdminArk.delete(o.id), 10000);
  });
  if (rekkefolgeOppdateringer.length) {
    const { error } = await db.from('admin_ark').upsert(rekkefolgeOppdateringer, {onConflict:'id'});
    if (error) console.error('Rekkefølge-lagring feilet:', error.message);
  }
  if (nyeRader.length) {
    const { error } = await db.from('admin_ark').upsert(nyeRader, {onConflict:'id'});
    if (error) console.error('Rekkefølge-lagring (nye rader) feilet:', error.message);
    else nyeArkObjekter.forEach(a => { a._db = true; });
  }
}
if (!window._adminArkEnterLytterBundet) {
  window._adminArkEnterLytterBundet = true;
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && document.getElementById('adminArkTabell')?.contains(document.activeElement)) {
      adminArkSisteTastVarEnter = true;
    }
  }, true);
}

function adminArkNaviger(dir) {
  adminArkAar += dir;
  renderAdminArk();
}

// Brukes ved VISNING - skal vise raden uansett arkivert-status, ellers forsvinner
// låst innhold sporløst fra visningen etter arkivering.
function adminArkFinnRadForVisning(chassisNr) {
  if (!chassisNr) return null;
  return (S.adminArk||[]).find(r => samsvarerChassis(r.chassisNr, chassisNr)) || null;
}

function adminArkFlateNavn(o) {
  if (!o.flateId) return '';
  const f = (S.flater||[]).find(x => x.id === o.flateId);
  return f ? (f.flatenummer || f.kunde || '') : '';
}

// ── Fraktselskap: nedtrekksliste hentet fra Kontakter (Type=Fraktselskap) i stedet for
// en fast liste - lar hvert fraktselskap ha e-post registrert ett sted, gjenbrukt her og
// av fraktEpostSendKnapp() (se lenger ned) for å bestille frakt på e-post. "Hente selv" og
// "Levering av oss" er ikke ekte fraktselskap (henholdsvis forhandleren henter selv, og
// Salmakern kjører den selv) og er derfor ikke i Kontakter, men holdt som faste
// tilleggsvalg. Beholder en eksisterende verdi som ikke matcher noen av delene (f.eks.
// gammel fritekst fra før dette) som eget valg - samme mønster som fargeSelectOptions().
const FRAKTSELSKAP_HENTE_SELV = 'Hente selv';
const FRAKTSELSKAP_LEVERING_AV_OSS = 'Levering av oss';
// Noen fraktselskap bytter navn/merkevare uten at selve Kontakter-oppføringen (og dermed
// alle allerede lagrede admin-ark-rader med det gamle navnet) oppdateres - dette oversetter
// KUN visningsnavnet i selve e-postteksten til kontaktpersonen, aldri oppslaget mot Kontakter
// sin registrerte e-postadresse (BOS sin e-post er fortsatt @bos.no - kun teksten "av BOS" i
// hentet-varselet skal si "av Axess", bedt om av Henrik 2026-10-28: BOS byttet navn til
// Axess). Dekker også de 150+ allerede lagrede admin-ark-radene som fortsatt har "BOS"
// lagret fra før navnebyttet, uten å måtte rette opp hver enkelt rad.
const FRAKTSELSKAP_VISNINGSNAVN = { 'BOS': 'Axess' };
function fraktselskapVisningsnavn(navn) { return FRAKTSELSKAP_VISNINGSNAVN[navn] || navn; }
function adminArkFraktselskapListe() {
  return (S.kontakter||[]).filter(k => k.type === 'Fraktselskap').map(k => k.navn).concat(FRAKTSELSKAP_HENTE_SELV, FRAKTSELSKAP_LEVERING_AV_OSS);
}
function adminArkFraktselskapVerdier(gjeldende) {
  const liste = adminArkFraktselskapListe();
  const verdier = {'':'– Velg –'};
  liste.forEach(f => verdier[f] = f);
  if (gjeldende && !liste.includes(gjeldende)) verdier[gjeldende] = gjeldende + ' (gammel verdi)';
  return verdier;
}

// ── Frakt-e-post ─────────────────────────────────────────────────────────────
// Finner e-post for et navn i Kontakter - valgfritt begrenset til én type (fraktselskap
// skal alltid være nøyaktig den fraktselskap-kontakten dropdownen tilbød, mens
// kontaktperson kan stå under hvilken som helst type Henrik har lagt dem inn som, så det
// søket er ikke type-begrenset).
// Kontaktpersoner flyttet til å ligge nøstet under sin forhandler 2026-09-23 (se
// ansatte-utstyr.js/lagreKontaktperson og ordre-detalj.js/kontaktpersonKontakterForslag)
// - uten fallback-søket under ville frakt-e-post og hentet-varsel ikke funnet e-posten
// til en kontaktperson lagt inn via den nye "+ Legg til kontaktperson"-flyten, siden de
// ikke lenger finnes som egne toppnivå-rader i S.kontakter. Kun relevant for det
// type-uavhengige kontaktperson-søket - et type-begrenset søk (Fraktselskap) er alltid
// toppnivå og trenger ingen nøstet fallback.
function adminArkFinnKontaktEpost(navn, type) {
  if (!navn) return '';
  const treff = (S.kontakter||[]).find(k =>
    (k.navn||'').trim().toLowerCase() === navn.trim().toLowerCase() && (!type || k.type === type));
  if (treff) return treff.epost || '';
  if (type) return '';
  const nostetTreff = (S.kontakter||[])
    .filter(k => k.type === 'Forhandler')
    .flatMap(k => k.kontaktpersoner||[])
    .find(p => (p.navn||'').trim().toLowerCase() === navn.trim().toLowerCase());
  return nostetTreff?.epost || '';
}

// Henter friske forhandler/kontaktperson/fraktselskap-verdier for et chassisnummer rett
// fra kilden (ordre hvis raden tilhører en ekte ordre, ellers admin_ark-raden) i stedet
// for å stole på en Tabulator-cellesnapshot tatt ved forrige rendering.
function adminArkHentRadData(chassisNr) {
  const o = S.ordrer.find(x => !erLeveranse(x) && !erKunEkstrautstyr(x) && samsvarerChassis(x.chassis, chassisNr));
  if (o) return { forhandler: o.kunde||'', kontaktperson: o.eier||'', fraktselskap: adminArkFinnRadForVisning(chassisNr)?.fraktselskap||'', chassisNr };
  const ark = adminArkFinnRadForVisning(chassisNr);
  return { forhandler: ark?.forhandler||'', kontaktperson: ark?.kontaktperson||'', fraktselskap: ark?.fraktselskap||'', chassisNr };
}

async function adminArkKallFraktEpost(payload) {
  const res = await edgeFetch('send-frakt-epost', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(await res.text());
}

// Bestiller frakt: e-post til fraktselskapet (forhandler/kontaktperson/chassis.nr i
// innholdet), kontaktpersonen på kopi. Markerer "Bestilt frakt" automatisk ved suksess -
// det ER det feltet betyr, ingen grunn til et eget trykk til for å huke det av selv.
// Fra 2026-09-30 åpnes alltid en liten dialog først der man (valgfritt for ekte
// fraktselskap, påkrevd for "Hente selv") kan velge en henteklar-dato - se
// adminArkSendFraktBestilling() under for selve sendingen.
//
// Når fraktselskap er satt til "Hente selv" er det ikke noe fraktselskap å bestille hos -
// samme knapp åpner i stedet en liten dialog der man velger hvilken dato bilen er klar
// for henting, og varsler kontaktpersonen med den datoen i e-posten (bekreftet av Henrik
// 2026-09-25: skal trigges ved å trykke "Bestill", ikke automatisk ved valg i
// nedtrekkslisten). Selve sendingen skjer i adminArkSendFraktBestilling() under, når
// dialogens "Send"-knapp trykkes - det trykket ER bekreftelsen, samme mønster som appens
// andre små modaler (f.eks. "Nytt møte"), ingen egen confirm() på toppen av det.
// Speiler bestiltFrakt/henteKlarDato over på selve ordren (finnes den) - dette er det som
// driver kantlinje-merket på ordrekortet i Oversikt/Ordre-lista (se bestiltFraktBadgeHTML()/
// sorterOrdre() i core.js), UAVHENGIG av admin_ark-raden sin egen bestiltFrakt-kolonne som
// fortsatt oppdateres via adminArkLagreFelter() som før (bedt om av Henrik 2026-09-30).
async function adminArkSpeilBestiltFraktPaaOrdre(chassisNr, dato, ikkeVarsleKontakt) {
  const o = S.ordrer.find(x => !erLeveranse(x) && !erKunEkstrautstyr(x) && samsvarerChassis(x.chassis, chassisNr)); if (!o) return;
  o.bestiltFrakt = true;
  o.henteKlarDato = dato || '';
  const tekst = (dato ? `Bestilt frakt, henteklar ${fmtDatoKort(dato)}` : 'Bestilt frakt') + (ikkeVarsleKontakt ? ' (ikke varslet kontaktperson)' : '');
  logChange(o, tekst);
  // Uten denne kan et forsinket Realtime-ekko av DENNE skrivingen stille fjerne
  // "klar for henting"-merket igjen lokalt, selv om frakt faktisk er bestilt i databasen
  // (funnet 2026-10-14, samme mønster som de andre målrettede ordre-oppdateringene).
  ignorerRealtimeFor.add(o.id);
  setTimeout(()=>ignorerRealtimeFor.delete(o.id), 10000);
  if (db) {
    // "endringer" sendes ikke lenger her - logChange() over persisterer logglinjen atomisk
    // selv (fjernet 2026-10-22, samme rotårsak som dokumenter-kappløpet).
    const { error } = await db.from('ordrer').update({ bestilt_frakt: true, hente_klar_dato: dato || null }).eq('id', o.id);
    if (error) console.error('Kunne ikke oppdatere bestilt_frakt/hente_klar_dato på ordre:', error.message);
  }
  renderAll();
}

// Grønn trykkbar bryter i stedet for en vanlig avkrysningsboks (Henrik 2026-11-13: «må være
// mulig å trykke på den sånn den lyser grønt» - en liten nativ checkbox ga for lite/for treg
// visuell tilbakemelding på trykk). Tilstanden ligger i data-paa (ikke .checked), lest av
// adminArkSendFraktBestilling() under - selve fargeendringen skjer synkront her, uavhengig av
// nettleserens egen (noen ganger forsinkede) rendring av en checkbox.
function kfhVeksleIkkeVarsle() {
  const btn = document.getElementById('kfh_ikkeVarsleKontakt');
  const prikk = document.getElementById('kfh_ikkeVarsleKontaktPrikk');
  const paa = btn.dataset.paa !== 'true';
  btn.dataset.paa = paa ? 'true' : 'false';
  btn.style.background = paa ? 'rgba(34,197,94,.14)' : '#0f0f12';
  btn.style.borderColor = paa ? '#22c55e' : '#27272a';
  btn.style.color = paa ? '#4ade80' : '#a1a1aa';
  prikk.style.background = paa ? '#22c55e' : '#3f3f46';
}

// Åpner dialogen for å (valgfritt, for Hente selv PÅKREVD) velge en henteklar-dato FØR
// selve fraktbestillingen/-varselet sendes - bedt om av Henrik 2026-09-30: "det må være
// mulig å bestemme dato når ordren er henteklar når man bestiller frakt via e-post
// knappen". Selve sendingen (og bestiltFrakt-markeringen) skjer i
// adminArkSendFraktBestilling() under, når dialogens "Send"-knapp trykkes.
async function adminArkFraktBestill(chassisNr) {
  const rad = adminArkHentRadData(chassisNr);
  if (!rad.fraktselskap) { visToast('Velg et fraktselskap først'); return; }
  if (rad.fraktselskap === FRAKTSELSKAP_LEVERING_AV_OSS) {
    // Ingen bestilling å sende - Salmakern kjører den selv. Bruk "✔ Hentet"-knappen når
    // bilen faktisk kjøres av gårde, den sender varselet "på vei til dere" i stedet.
    visToast('Salmakern leverer selv - ingen bestilling nødvendig. Trykk "✔ Hentet" når bilen kjøres av gårde.');
    return;
  }
  // Henrik 2026-11-13: «må være mulig å velge» å ikke varsle kontaktpersonen på e-post -
  // kontaktEpost er derfor ikke lenger PÅKREVD for å åpne dialogen (det var den tidligere,
  // noe som blokkerte hele fraktbestillingen hvis kontaktpersonen manglet e-post i Kontakter).
  // Mangler den, kan man fortsatt sende/merke - bare med avkrysningen «ikke send kopi» i
  // praksis tvunget på (håndheves i adminArkSendFraktBestilling under).
  const kontaktEpost = adminArkFinnKontaktEpost(rad.kontaktperson);
  const erHenterSelv = rad.fraktselskap === FRAKTSELSKAP_HENTE_SELV;
  let fraktEpost = '';
  if (!erHenterSelv) {
    fraktEpost = adminArkFinnKontaktEpost(rad.fraktselskap, 'Fraktselskap');
    if (!fraktEpost) { visToast(`Fant ingen e-post for "${rad.fraktselskap}" i Kontakter - legg den til under Mer → Kontakter`); return; }
  }
  adminArkFraktBestillKontekst = { erHenterSelv, fraktEpost, kontaktEpost, forhandler: rad.forhandler, kontaktperson: rad.kontaktperson, fraktselskap: rad.fraktselskap, chassisNr: rad.chassisNr };
  document.getElementById('kfh_chassis').value = rad.chassisNr;
  document.getElementById('kfh_dato').value = erHenterSelv ? new Date().toISOString().split('T')[0] : '';
  document.getElementById('kfh_ikkeVarsleKontakt').dataset.paa = 'false';
  document.getElementById('kfh_ikkeVarsleKontakt').style.background = '#0f0f12';
  document.getElementById('kfh_ikkeVarsleKontakt').style.borderColor = '#27272a';
  document.getElementById('kfh_ikkeVarsleKontakt').style.color = '#a1a1aa';
  document.getElementById('kfh_ikkeVarsleKontaktPrikk').style.background = '#3f3f46';
  document.getElementById('kfh_ikkeVarsleKontaktLabel').textContent = erHenterSelv
    ? 'Ikke send e-post - bare merk klar for henting'
    : 'Ikke send kopi til kontaktperson - bare merk det';
  document.getElementById('klarForHentingTittel').textContent = erHenterSelv ? 'Bilen er klar for henting' : 'Bestill frakt hos ' + rad.fraktselskap;
  document.getElementById('kfh_datoLabel').textContent = erHenterSelv ? 'Klar for henting fra dato' : 'Henteklar dato (valgfritt)';
  document.getElementById('klarForHentingBeskrivelse').textContent = erHenterSelv
    ? 'Sender e-post til kontaktpersonen med denne datoen.'
    : `Sender bestilling til ${rad.fraktselskap} (${fraktEpost})${kontaktEpost?`, med ${rad.kontaktperson} på kopi`:''}. Velger du en dato, står den i bestillingen («Bilen er klar for å bli hentet fra …») og vises på ordrekortet.`;
  openModal('klarForHenting');
}

// Sender selve frakt-bestillingen/hentevarselet fra dialogen åpnet i adminArkFraktBestill()
// over - dekker BÅDE "Hente selv" (krever dato, samme "klar_for_henting"-e-post som før)
// OG ekte fraktselskap (dato valgfri, "bestilling"-e-posten). Fra 2026-11-02 sendes en valgt dato
// MED i bestillingen til fraktselskapet ("Bilen er klar for å bli hentet fra DD.MM.YYYY", bedt om av
// Henrik) i tillegg til å lagres på ordren, se adminArkSpeilBestiltFraktPaaOrdre(). Datoen er
// ikke koblet mot o.datoKlarHenting/ordreStatus - det er en annen, mer omfattende
// statusovergang med egne sideeffekter i endreStatus(), og denne dialogen sier ingenting
// om at HELE ordren skal bytte status.
let adminArkFraktBestillKontekst = null;
async function adminArkSendFraktBestilling() {
  const ctx = adminArkFraktBestillKontekst; if (!ctx) return;
  const chassisNr = document.getElementById('kfh_chassis').value;
  const dato = document.getElementById('kfh_dato').value;
  // Henrik 2026-11-13: «må være mulig å velge» å ikke varsle kontaktpersonen på e-post, i
  // stedet for det tidligere ufravikelige kravet om en registrert kontakt-e-post. Avkrysset
  // (standard av, dvs. uendret oppførsel): for et EKTE fraktselskap droppes bare kopien til
  // kontaktpersonen - selve bestillingen går fortsatt til fraktselskapet. For «Hente selv»
  // finnes ingen annen mottaker i det hele tatt, så da sendes INGEN e-post - bare merkes.
  const ikkeVarsleKontakt = document.getElementById('kfh_ikkeVarsleKontakt').dataset.paa === 'true';
  if (ctx.erHenterSelv && !dato) { visToast('Velg en dato'); return; }
  if (!ikkeVarsleKontakt && !ctx.kontaktEpost) {
    visToast(`Fant ingen e-post for "${ctx.kontaktperson||'kontaktpersonen'}" i Kontakter - legg den til under Mer → Kontakter, eller kryss av for å ikke varsle kontaktpersonen`);
    return;
  }
  try {
    if (ctx.erHenterSelv) {
      if (ikkeVarsleKontakt) {
        visToast('Merket klar for henting (ingen e-post sendt)', 'ok');
      } else {
        await adminArkKallFraktEpost({ type:'klar_for_henting', kontaktpersonEpost:ctx.kontaktEpost, chassisNr, dato, avsenderNavn: me?.navn });
        visToast('Varsel om henting sendt til ' + ctx.kontaktperson, 'ok');
      }
    } else {
      await adminArkKallFraktEpost({ type:'bestilling', fraktselskapEpost:ctx.fraktEpost, kontaktpersonEpost: ikkeVarsleKontakt ? undefined : (ctx.kontaktEpost||undefined),
        forhandler: ctx.forhandler, kontaktperson: ctx.kontaktperson, chassisNr, dato: dato || undefined, avsenderNavn: me?.navn });
      visToast('Fraktbestilling sendt til ' + ctx.fraktselskap + (ikkeVarsleKontakt ? ' (uten kopi til kontaktperson)' : ''), 'ok');
    }
    closeModal('klarForHenting');
    const tabRad = (adminArkTable?.getRows()||[]).find(r => samsvarerChassis(r.getData().chassisNr, chassisNr));
    const radData = tabRad ? tabRad.getData() : { _arkId: null, chassisNr, _erOrdre: !!S.ordrer.find(x=>!erLeveranse(x)&&!erKunEkstrautstyr(x)&&samsvarerChassis(x.chassis,chassisNr)) };
    await adminArkLagreFelter(radData, { bestiltFrakt: true });
    if (tabRad) tabRad.update({ bestiltFrakt: true });
    await adminArkSpeilBestiltFraktPaaOrdre(chassisNr, dato, ikkeVarsleKontakt);
  } catch (e) {
    visToast('Kunne ikke sende: ' + e.message);
  }
  adminArkFraktBestillKontekst = null;
}

// Varsler kontaktpersonen om at bilen er hentet - kun chassis.nr i innholdet (bekreftet
// av Henrik 2026-09-18: "til at bilen er hentet til kontaktpersonen så er det kun
// chassis. nr"). Når fraktselskap er "Levering av oss" sendes i stedet et "på vei til
// dere"-varsel (bedt om av Henrik 2026-09-27) - samme knapp/trigger-punkt (henting), bare
// annen ordlyd siden Salmakern selv kjører bilen ut i stedet for at et fraktselskap henter.
// Markerer hentetVarslet ved suksess (bedt om av Henrik 2026-09-30) - det ER det feltet
// betyr. Driver den røde/grønne «Hentet varslet»-haken i Admin-ark.
//
// AUTOMATISK fra 2026-11-17 (Henger igjen, Henrik: «når en ordre endrer status til hentet
// så skal det automatisk sendes ut en mail ... så da skal den knappen som sender ut denne i
// admin skal bli fjernet»): kalles av endreStatus() (js/oversikt-kalender.js) når en
// BIL-ordre settes til «Hentet», ikke lenger fra en knapp. Innholdet er det samme som
// knappen sendte: chassis.nr og hvem som hentet (fraktselskapet). Ingen bekreftelsesdialog.
// - Sendes bare én gang per Admin-ark-rad: står hentetVarslet allerede, sendes ingenting
//   (statusen kan flippe frem og tilbake uten at kontaktpersonen får flere e-poster).
// - hentetVarslet settes BARE etter vellykket sending (før 17.11 ble den satt grønn ved
//   statusendringen uten e-post). Rød betyr altså igjen «kontaktpersonen er ikke varslet».
// - «Hente selv»: «hentet av Hente selv» ga ingen mening, så fraktselskapet utelates der.
// - Feiler noe (ingen e-post i Kontakter, nettverk, rolle), blir statusendringen stående og
//   det vises en beskjed; e-posten sendes ikke på nytt av seg selv.
//
// RESERVEKNAPP FOR ADMIN (Henrik 2026-11-25, alternativ C): send-frakt-epost slipper bare
// admin gjennom, og nesten 4 av 10 Hentet-endringer gjøres av vanlige ansatte/godkjennere.
// For dem feiler den automatiske e-posten på serveren. Automatikken prøver likevel alltid
// først (uansett rolle); står raden «ikke varslet» etterpå, ser admin knappen
// «📧 Send hentet-varsel» i Admin-ark (adminArkVarsleHentetManuelt under).
// En «kun ekstrautstyr»-ordre er ikke i Admin-ark og får ingen e-post (som før 25.11 der den
// heller ikke ble merket).
async function adminArkVarsleHentetAuto(o) {
  if (!o || erLeveranse(o) || erKunEkstrautstyr(o) || !o.chassis) return false;
  const ark = (S.adminArk||[]).find(r => samsvarerChassis(r.chassisNr, o.chassis) && !r.arkivert);
  if (ark?.hentetVarslet) return false;
  const rad = adminArkHentRadData(o.chassis);
  const kontaktEpost = adminArkFinnKontaktEpost(rad.kontaktperson);
  const reserve = me?.rolle === 'admin' ? ' Send den med «📧 Send hentet-varsel» i Admin-ark.' : ' En administrator kan sende den fra Admin-ark.';
  if (!kontaktEpost) {
    visToast(`Hentet-varsel ikke sendt: fant ingen e-post for "${rad.kontaktperson||'kontaktpersonen'}" i Kontakter.` + reserve);
    return false;
  }
  try {
    await adminArkSendHentetEpost(rad, kontaktEpost);
  } catch (e) {
    visToast('Hentet-varsel ikke sendt: ' + e.message + '.' + reserve);
    return false;
  }
  visToast('Hentet-varsel sendt til ' + rad.kontaktperson, 'ok');
  await adminArkLagreFelter({ _arkId: ark?.id||null, chassisNr: o.chassis, _erOrdre: true }, { hentetVarslet: true });
  const tabRad = (typeof adminArkTable!=='undefined' && adminArkTable?.getRows()||[]).find(r => samsvarerChassis(r.getData().chassisNr, o.chassis));
  if (tabRad) tabRad.update({ hentetVarslet: true });
  return true;
}

// Selve e-postkallet, felles for automatikken og reserveknappen (samme innhold begge veier:
// chassis.nr og hvem som hentet; «Levering av oss» gir fortsatt «på vei til dere»).
// avsenderNavn er FAST «Jan Børre Sigurdsen» (Henrik 2026-11-25), ulikt de andre frakt-e-postene
// (adminArkFraktBestill m.fl.) som fortsatt signeres av den innloggede ansatte (me.navn) - denne
// sendes nå automatisk ved statusendring, uansett hvem som satte bilen til Hentet, så den skal
// ikke se ut som om en tilfeldig ansatt personlig skrev/sendte den. Samme signatur som Vegvesen-
// dokumentene (se js/vegvesen-dokumenter.js), som av samme grunn alltid er Jan Børre.
const HENTET_EPOST_AVSENDER = 'Jan Børre Sigurdsen';
async function adminArkSendHentetEpost(rad, kontaktEpost) {
  const erLeveringAvOss = rad.fraktselskap === FRAKTSELSKAP_LEVERING_AV_OSS;
  const utenFraktselskap = erLeveringAvOss || rad.fraktselskap === FRAKTSELSKAP_HENTE_SELV;
  await adminArkKallFraktEpost({ type: erLeveringAvOss ? 'paa_vei' : 'hentet', kontaktpersonEpost:kontaktEpost, chassisNr: rad.chassisNr,
    fraktselskap: utenFraktselskap ? '' : fraktselskapVisningsnavn(rad.fraktselskap||''), avsenderNavn: HENTET_EPOST_AVSENDER });
}

// Når skal reserveknappen vises? Bare for admin, bare med chassis.nr, bare når raden ikke er
// varslet, og bare når bilen faktisk er hentet: en rad koblet til en bil-ordre må ha status
// Hentet (før det sender automatikken selv). En løs rad uten ordre har ingen status og ingen
// automatikk, så der vises knappen alltid når den ikke er varslet (som den gamle knappen).
function adminArkVisHentetReserveknapp(rad) {
  if (!(me && me.rolle === 'admin') || !rad || !rad.chassisNr || rad.hentetVarslet) return false;
  return !rad._erOrdre || rad._ordreStatus === 'hentet';
}

// Reserveknappen (admin): sender hentet-varselet manuelt i etterkant, med bekreftelse, og
// merker raden varslet BARE etter vellykket sending (samme regel som automatikken).
let _adminArkHentetSender = false;
async function adminArkVarsleHentetManuelt(chassisNr) {
  if (!(me && me.rolle === 'admin')) { visToast('Bare administrator kan sende hentet-varselet'); return false; }
  if (!chassisNr || _adminArkHentetSender) return false;
  const ark = (S.adminArk||[]).find(r => samsvarerChassis(r.chassisNr, chassisNr) && !r.arkivert);
  if (ark?.hentetVarslet) { visToast('Kontaktpersonen er allerede varslet'); return false; }
  const rad = adminArkHentRadData(chassisNr);
  const kontaktEpost = adminArkFinnKontaktEpost(rad.kontaktperson);
  if (!kontaktEpost) { visToast(`Fant ingen e-post for "${rad.kontaktperson||'kontaktpersonen'}" i Kontakter - legg den til under Mer → Kontakter`); return false; }
  const sporsmal = rad.fraktselskap === FRAKTSELSKAP_LEVERING_AV_OSS ? 'at bilen er på vei til dere' : 'at bilen er hentet';
  if (!confirm(`Varsle ${rad.kontaktperson} (${kontaktEpost}) om ${sporsmal}?`)) return false;
  _adminArkHentetSender = true;
  try {
    try {
      await adminArkSendHentetEpost(rad, kontaktEpost);
    } catch (e) {
      visToast('Kunne ikke sende varsel: ' + e.message);
      return false;
    }
    visToast('Hentet-varsel sendt til ' + rad.kontaktperson, 'ok');
    const tabRad = (typeof adminArkTable!=='undefined' && adminArkTable?.getRows()||[]).find(r => samsvarerChassis(r.getData().chassisNr, chassisNr));
    const radData = tabRad ? tabRad.getData() : { _arkId: ark?.id||null, chassisNr, _erOrdre: !!S.ordrer.find(x=>!erLeveranse(x)&&!erKunEkstrautstyr(x)&&samsvarerChassis(x.chassis,chassisNr)) };
    await adminArkLagreFelter(radData, { hentetVarslet: true });
    if (tabRad) tabRad.update({ hentetVarslet: true });
    return true;
  } finally {
    _adminArkHentetSender = false;
  }
}

// ── Felles hake-formattering (Papirer: tom/gul/grønn, Fullmakt: samme via
// FULLMAKT_TIL_HAKE, Vedtak: rød/grønn) - viser en fargelagt ✓, eller ingenting for
// tomt/ukoblet felt. Skriftstørrelsen MÅ matche vanlig celletekst (12px, satt i
// salmakern.html sin #adminArkTabell .tabulator-cell-regel) - en større hake ga cellen
// (og dermed HELE raden) en høyere linjehøyde enn tomme celler/rader, som gjorde radene
// synlig ujevne (rapportert av Henrik 2026-09-15, skjermbilde viste rader med hake
// tydelig høyere enn tomme rader).
const ADMIN_ARK_HAKE_FARGE = { gul:'#facc15', gronn:'#22c55e', rod:'#ef4444' };
function adminArkHakeFormatter(cell) {
  const v = cell.getValue() || '';
  const farge = ADMIN_ARK_HAKE_FARGE[v];
  return farge ? `<span style="color:${farge};font-size:12px;font-weight:900">✓</span>` : '';
}
const ADMIN_ARK_HAKE_VERDIER = {'':'– Ingen –', gul:'🟡 Gul hake', gronn:'🟢 Grønn hake'};

// Samme visuelle hake-symbol som adminArkHakeFormatter, brukt på de rene av/på-feltene
// (Mottatt/Dokumenter/Bestilt frakt/Fakturert/Henteklar) i stedet for Tabulators eget
// tickCross-ikon eller en ustylet rå "✓"-tekst - alle boksene i arket skal se like ut
// (bedt om av Henrik 2026-09-14). Henteklar kan også vise en dato i stedet for haken -
// den passerer uendret gjennom.
function adminArkTickFormatter(cell) {
  const v = cell.getValue();
  if (v === true || v === '✓') return `<span style="color:${ADMIN_ARK_HAKE_FARGE.gronn};font-size:12px;font-weight:900">✓</span>`;
  return v || '';
}

// ── Fri fargevelger på cellenes tekst (Henrik 2026-12-28, "det må være mulig å kunne
// velge mellom fargen på skriften" - etter mønster fra deres Excel-ark, der ansatte fritt
// fargelegger celler for å flagge/markere rader). Høyreklikk på en celle åpner en liten
// boks med en ekte nettleser-fargevelger (<input type="color"> - gir ALLE farger, ikke
// bare noen faste, bedt om eksplisitt) og en «Fjern farge»-knapp. Lagres per rad+felt i
// den nye kolonnen admin_ark.tekst_farger (sparsom jsonb, se migrasjonen 20261228120000).
// Tabulator 6.3.1 har IKKE en "cellContextMenu"-kolonneopsjon (prøvd og forkastet - gir bare
// en konsollvarsel «Invalid column definition option», ingen effekt). I stedet: ÉN delegert
// "contextmenu"-lytter på selve tabell-containeren (koblet ÉN gang, overlever at Tabulator
// selv ødelegger/gjenoppbygger radene sine ved hver renderAdminArk() - containeren rører vi
// aldri). Cellens FELTNAVN finnes ikke som et DOM-attributt, så den slås opp via celle-
// INDEKSEN i raden (samme rekkefølge som kolonnedefinisjonene, frosne kolonner inkludert -
// bekreftet i nettleser 2026-12-28) mot row.getCells() - det gir den ekte Tabulator-
// Cell-komponenten (getField/getRow/getElement), ikke bare DOM-elementet.
let adminArkKontekstmenyListenerLagt = false;
function adminArkKobleFargevalgKontekstmeny() {
  if (adminArkKontekstmenyListenerLagt) return;
  const container = document.getElementById('adminArkTabell');
  if (!container) return;
  container.addEventListener('contextmenu', e => {
    const cellEl = e.target.closest('.tabulator-cell');
    if (!cellEl || !adminArkTable) return;
    const rowEl = cellEl.closest('.tabulator-row');
    if (!rowEl) return;
    const row = adminArkTable.getRows().find(r => r.getElement() === rowEl);
    if (!row) return;
    const cellerIRaden = Array.from(rowEl.children).filter(el => el.classList.contains('tabulator-cell'));
    const idx = cellerIRaden.indexOf(cellEl);
    const cell = idx === -1 ? null : row.getCells()[idx];
    if (cell) adminArkApneFargevalg(e, cell);
  });
  adminArkKontekstmenyListenerLagt = true;
}

let adminArkFargePopup = null;
function adminArkLukkFargePopup() {
  if (adminArkFargePopup) { adminArkFargePopup.remove(); adminArkFargePopup = null; }
  document.removeEventListener('mousedown', adminArkFargePopupUtenfor, true);
}
function adminArkFargePopupUtenfor(e) {
  if (adminArkFargePopup && !adminArkFargePopup.contains(e.target)) adminArkLukkFargePopup();
}
function adminArkApneFargevalg(e, cell) {
  e.preventDefault();
  adminArkLukkFargePopup();
  const felt = cell.getField ? cell.getField() : null;
  if (!felt) return;
  const rad = cell.getRow().getData();
  const gjeldendeFarge = (rad.tekstFarger || {})[felt];
  const popup = document.createElement('div');
  popup.style.cssText = 'position:fixed;z-index:9999;background:#18181b;border:1px solid #3f3f46;border-radius:10px;padding:8px;display:flex;gap:6px;align-items:center;box-shadow:0 4px 16px #00000066';
  const maksX = window.innerWidth - 150, maksY = window.innerHeight - 50;
  popup.style.left = Math.min(e.clientX, maksX) + 'px';
  popup.style.top = Math.min(e.clientY, maksY) + 'px';
  const input = document.createElement('input');
  input.type = 'color';
  input.value = /^#[0-9a-f]{6}$/i.test(gjeldendeFarge||'') ? gjeldendeFarge : '#f4f4f5';
  input.style.cssText = 'width:36px;height:30px;border:none;background:none;cursor:pointer;padding:0';
  input.title = 'Velg farge på teksten i denne cellen';
  input.oninput = () => adminArkSettTekstfarge(rad, felt, input.value);
  const fjernBtn = document.createElement('button');
  fjernBtn.type = 'button';
  fjernBtn.className = 'btn sm';
  fjernBtn.textContent = 'Fjern farge';
  fjernBtn.onclick = () => { adminArkSettTekstfarge(rad, felt, null); adminArkLukkFargePopup(); };
  popup.appendChild(input);
  popup.appendChild(fjernBtn);
  document.body.appendChild(popup);
  adminArkFargePopup = popup;
  // Neste "mousedown" (ikke denne - det er selve høyreklikket som åpnet boksen) lukker den
  // igjen hvis man klikker utenfor. capture:true + setTimeout(0) unngår at ÅPNINGS-klikket
  // (contextmenu-eventet fyrer før mousedown rekker unna) lukker boksen med en gang.
  setTimeout(() => document.addEventListener('mousedown', adminArkFargePopupUtenfor, true), 0);
}
// farge=null fjerner overstyringen igjen (tilbake til normal temafarge).
async function adminArkSettTekstfarge(rad, felt, farge) {
  const nyeFarger = { ...(rad.tekstFarger || {}) };
  if (farge) nyeFarger[felt] = farge; else delete nyeFarger[felt];
  rad.tekstFarger = nyeFarger;
  // Umiddelbar visuell tilbakemelding - venter ikke på en full re-rendring av arket.
  const rowEl = cellElForFelt(rad, felt);
  if (rowEl) rowEl.style.color = farge || '';
  const ok = await adminArkLagreFelter(rad, { tekstFarger: nyeFarger });
  if (!ok) renderAdminArk();
}
function cellElForFelt(rad, felt) {
  if (!adminArkTable) return null;
  const row = adminArkTable.getRows().find(r => r.getData() === rad);
  const cell = row && row.getCell(felt);
  return cell ? cell.getElement() : null;
}

// Tabulators layout:'fitData' bredde-tilpasning måler kun celler som faktisk er malt til
// DOM-en - med virtuell rad-rendering (brukt for ytelse ved mange rader) er det kun
// radene rundt synlig scroll-posisjon. Lange navn lenger ned i arket (utenfor det som var
// synlig da bredden ble regnet ut) ble derfor aldri tatt med, og kolonnen forble for smal
// - teksten ble kuttet av med "..." selv med minWidth (rapportert av Henrik 2026-09-15,
// skjermbilde viste "Alexander Klop..." og "Freddy Andre P..." avkuttet lenger ned i
// arket). Måler i stedet selv, med canvas, over HELE datasettet uansett scroll-posisjon.
let adminArkMaaleCtx = null;
function adminArkMaalBredde(data, felt, tittel, minBredde) {
  if (!adminArkMaaleCtx) adminArkMaaleCtx = document.createElement('canvas').getContext('2d');
  adminArkMaaleCtx.font = 'bold 12px Arial, sans-serif';
  let maks = adminArkMaaleCtx.measureText(tittel).width;
  adminArkMaaleCtx.font = '12px Arial, sans-serif';
  for (const rad of data) {
    const tekst = String(rad[felt] || '');
    if (!tekst) continue;
    const bredde = adminArkMaaleCtx.measureText(tekst).width;
    if (bredde > maks) maks = bredde;
  }
  return Math.max(minBredde, Math.ceil(maks) + 30);
}

// Fullmakt-kolonnen i Admin-ark speiler o.fullmakt direkte (samme 3 tilstander som
// dokStatusDropdown bruker på selve ordresiden - har_ikke/etterspurt/har), bare vist som
// hake i stedet for tekst her. Ingen egen admin_ark-kolonne for dette - se cellEdited.
const FULLMAKT_TIL_HAKE = { har_ikke:'', etterspurt:'gul', har:'gronn' };
const ADMIN_ARK_FULLMAKT_VERDIER = {har_ikke:'– Ingen –', etterspurt:'🟡 Gul hake', har:'🟢 Grønn hake'};

// Vedtak-kolonnen speiler o.godkjentBiltilsyn direkte (rød/grønn, ingen tredje "tom"-
// tilstand) - løse rader uten ordre har vedtakVis=null og vises/redigeres ikke.
const ADMIN_ARK_VEDTAK_VERDIER = {rod:'🔴 Rød hake', gronn:'🟢 Grønn hake'};

// Bytter ut ADMIN-ARKETS forrige Utstyr-linje (gammelVerdi) med den nye i ordrens "Utstyr -
// Skal ha etter visning", uten å røre annen fritekst som står der fra før - samme prinsipp
// som oppdaterSkalHaForOppskrift() i lager.js bruker for Ekstra utstyr-oppskrifter.
function adminArkSyncUtstyr(o, gammelVerdi, nyVerdi) {
  let linjer = (o.utstyr?.skalHa||'').split('\n').map(l=>l.trim()).filter(Boolean);
  if (gammelVerdi) linjer = linjer.filter(l=>l!==gammelVerdi);
  if (nyVerdi && !linjer.includes(nyVerdi)) linjer.push(nyVerdi);
  su(o.id, 'skalHa', linjer.join('\n'));
}

// Skrives det inn et chassis-nr på en løs admin-ark-rad (uten ordre ennå), opprettes det
// automatisk en ny ordre for den - status "På vei", siden bilen bare er meldt inn og ikke
// fysisk ankommet ennå (samme regel som opprettOrdre() bruker for på_vei-status manuelt
// opprettede ordre). Finnes det allerede en aktiv ordre på samme chassis, opprettes ingen
// duplikat - raden kobles i stedet naturlig sammen med den ved neste rendring (matches på
// chassis.nr, se adminArkByggRader()).
function adminArkOpprettOrdreForChassis(rad, chassis) {
  if ((S.ordrer||[]).some(o => o.status==='aktiv' && !erLeveranse(o) && samsvarerChassis(o.chassis, chassis))) {
    visToast('Finnes allerede en aktiv ordre på dette chassisnummeret');
    return;
  }
  const id = 'ord_' + Date.now();
  const ny = mkOrdre(id, '', rad.forhandler||'', rad.kontaktperson||'', '', '', '', '', '', '', '', 'paa_vei');
  ny.chassis = chassis;
  ny._localAt = Date.now();
  // Samme auto-vedlegg av forhandlerens fullmakt som "Ny ordre"-modalen (opprettOrdre(),
  // ordre-diverse.js) og Forhandler-feltets onchange (autoFyllForhandlerFullmakt(),
  // ordre-detalj.js) allerede gjør - manglet her, så en ordre opprettet ved å skrive inn et
  // chassisnummer i Admin-ark (i stedet for de to andre veiene å opprette en ordre på) fikk
  // ALDRI forhandlerens fullmakt kopiert inn automatisk, selv om forhandleren hadde en
  // registrert (meldt av Henrik 2026-10-22).
  const fullmakt = finnForhandlerFullmakt(ny.kunde);
  S.ordrer.push(ny);
  if (db) db.from('ordrer').insert(ordreToDb(ny)).then(async r => {
    if (r.error) { console.error(r.error.message); return; }
    if (!fullmakt) return;
    // Dokumenter-feltet kan først skrives ETTER at selve insert-en er bekreftet vellykket
    // (samme begrunnelse som i opprettOrdre()) - bruker nå den atomiske
    // oppdater_ordre_dokument()-funksjonen (se migrasjonen 20261022120000) i stedet for en
    // vanlig update, siden den uansett er like trygg og allerede er standarden appen bruker
    // for dette feltet andre steder.
    const { data, error } = await db.rpc('oppdater_ordre_dokument', {
      p_ordre_id: id, p_navn: fullmakt.navn,
      p_dokument: { navn: fullmakt.navn, url: fullmakt.url, lastetOppAv: 'Automatisk (forhandlerfullmakt)', dato: new Date().toISOString() }
    });
    if (error) { console.error('Fullmakt-auto-vedlegg feilet:', error.message); return; }
    ny.dokumenter = data?.dokumenter || ny.dokumenter;
    if (ny.fullmakt !== 'har') sf(id, 'fullmakt', 'har');
  });
  planleggLocalSpeiling();
  visToast('Ny ordre opprettet (På vei)', 'ok');
}

// s90-20261101-1 (Henrik: «når vi får chassis.nr på bestillingen, lag en ordre på vei og gi den
// status i portalen»): skrives et chassis-nr inn på en løs Admin-ark-rad som kom fra en
// SERIENUMMER/BESTILLINGSNR-bestilling fra Forhandlerportalen, skal ordren kobles til portalen
// (PORTAL-merke, ikke bekreftet, status går til portalen etter Bekreft) i stedet for en vanlig
// ordre uten kobling. portal_koble_chassis_fra_losrad() avgjør om raden faktisk er portal-
// tilknyttet; er den IKKE det (det vanlige, for alle andre Admin-ark-rader), kalles denne
// funksjonen aldri og adminArkOpprettOrdreForChassis() kjører akkurat som før - se cellEdited.
const PORTAL_KOBLING_STATUS_TEKST = {
  ny_ordre: 'Ordre opprettet (På vei) og koblet til portal-bestillingen. Husk å trykke Bekreft på ordren før forhandleren får status i portalen.',
  koblet: 'Chassis.nr fantes alt på en aktiv ordre - koblet til den i stedet for å lage en ny. Ordren selv er IKKE endret: den får ikke PORTAL-merke og forhandleren får ikke status i portalen.',
  bekreftet: 'Portal-bestillingen er allerede bekreftet fra før - ingen endring.',
  avvist: 'Portal-bestillingen er avvist fra før (f.eks. via «Avvis og slett») og kan ikke kobles på nytt automatisk. Ta kontakt om chassis.nr likevel skal kobles.',
  avklaring_chassis: 'Fant en ordre på samme chassis.nr som trenger manuell avklaring (flere aktive, eller hentet men ikke arkivert) - ingen ordre ble opprettet automatisk.',
  avklaring_annen_forhandler: 'Chassis.nr står alt på en aktiv ordre hos en ANNEN forhandler - må avklares manuelt, ingen ordre opprettet.',
  avklaring_tak: 'Forhandleren har alt for mange ubekreftede portal-ordre - ingen ny ordre opprettet. Bekreft eller rydd opp i noen først.',
  venter_forhandler: 'Forhandleren fra portal-bestillingen stemmer ikke lenger med Kontakter - ingen ordre opprettet.',
  venter_modell: 'Modellen fra portal-bestillingen mangler en oversettelse - ingen ordre opprettet.',
  admin_ark: 'Fortsatt ingen chassis.nr registrert hos portalen - prøv igjen.',
};
// "koblet" (chassis fantes alt på en aktiv ordre) er BEVISST ikke i denne lista (F05, funnet
// 2026-11-01): ordren er ikke endret og forhandleren får ikke status - en grønn "ok"-toast ville
// motsagt teksten som nettopp advarte om akkurat det.
const PORTAL_KOBLING_OK_STATUSER = new Set(['ny_ordre', 'bekreftet']);
// Kjente FORRETNINGSFEIL fra selve wrapperen (kastet ETTER at raden er bekreftet portal-
// tilknyttet - se portal_koble_chassis_fra_losrad): disse skal IKKE falle tilbake til vanlig
// oppretting (det ville laget en ikke-koblet ordre med et nummer databasen nettopp avviste,
// uten at noen fikk vite det - F08, funnet av portal-økta 2026-11-01), de skal stoppe og si fra.
const PORTAL_KOBLING_FORRETNINGSFEIL_TEKST = {
  'UGYLDIG_INPUT: chassis': 'Chassis.nr må være 17 tegn, A-Z og 0-9, uten I, O og Q. Ingen ordre er laget - rett nummeret og prøv igjen.',
  KUN_ADMIN: 'Du må være logget inn som administrator for å koble denne raden til portalen. Logg inn på nytt. Ingen ordre er laget.',
};
// Ingen busy-sperre her (fjernet 2026-11-01 etter funn fra portal-økta): i motsetning til
// Bekreft/Avvis (ett brukerinitiert trykk om gangen) kan cellEdited fyres raskt for MANGE
// ULIKE rader samtidig (f.eks. lim inn flere chassisnumre over hverandre). En delt
// busy-boolean ville da latt rad 2..N tro "tilknyttet" og ALDRI få en ordre. SQL-funksjonen
// har sin egen advisory-lock-idempotens per bestilling, så klienten trenger ingen egen sperre.
async function adminArkKobleChassisTilPortalHvisAktuelt(rad, chassis) {
  if (!db || !rad._arkId) return { tilknyttet: false };
  let data, error;
  try {
    ({ data, error } = await db.rpc('portal_koble_chassis_fra_losrad', { p_admin_ark_id: rad._arkId, p_chassis: chassis }));
  } catch (e) {
    error = e;
  }
  if (error) {
    const melding = String(error?.message || '');
    const forretningsfeil = Object.keys(PORTAL_KOBLING_FORRETNINGSFEIL_TEKST).find(k => melding.includes(k));
    if (forretningsfeil) {
      // Raden ER bekreftet portal-tilknyttet (wrapperen fant den FØR den kastet denne feilen) -
      // ikke la fallback-en lage en ikke-koblet ordre på toppen av et kjent, rettbart problem.
      portalLoggFeil('Koble chassis til portal-bestilling avvist:', error);
      visToast(PORTAL_KOBLING_FORRETNINGSFEIL_TEKST[forretningsfeil], 'feil');
      return { tilknyttet: true };
    }
    // Usikkert utfall (nettverksfeil/tidsavbrudd/RPC-en finnes ikke lenger etc.) - vi vet IKKE
    // om raden faktisk er portal-tilknyttet. tilknyttet:false lar den vanlige, uendrede
    // oppretting-veien kjøre i stedet: for det store flertallet av Admin-ark-rader (ikke
    // portal-tilknyttet) er det riktig oppførsel. I det sjeldne tilfellet raden FAKTISK var
    // portal-tilknyttet, lages en vanlig (ikke-koblet) ordre i stedet for ingen ordre - det er
    // et langt mindre problem enn at en helt vanlig chassis-inntasting plutselig ikke gir noen
    // ordre i det hele tatt.
    portalLoggFeil('Koble chassis til portal-bestilling feilet (fortsetter som vanlig rad):', error);
    return { tilknyttet: false };
  }
  if (!data?.tilknyttet) return { tilknyttet: false };
  const status = data.resultat?.status;
  visToast(PORTAL_KOBLING_STATUS_TEKST[status] || 'Portal-bestillingen ble behandlet.', PORTAL_KOBLING_OK_STATUSER.has(status) ? 'ok' : 'feil');
  return { tilknyttet: true };
}

// Time bekreftet skrives inn som fri tekst "DD.MM - HH:MM" (tiden er valgfri), med et
// valgfritt STED til slutt (f.eks. "21.08 - 11:30 Skien") - biltilsyn kan være ulike
// steder. Året hentes automatisk fra året arket står på, siden det uansett er året
// ordren tilhører.
function fmtTimeBekreftetVis(dato, tid, sted) {
  if (!dato) return '';
  const deler = String(dato).split('-');
  if (deler.length !== 3) return dato;
  const [, mnd, dag] = deler;
  return dag + '.' + mnd + (tid ? ' - ' + tid : '') + (sted ? ' ' + sted : '');
}
function parseTimeBekreftetTekst(tekst) {
  const m = tekst.trim().match(/^(\d{1,2})\.(\d{1,2})(?:\s*-?\s*(\d{1,2}):(\d{2}))?\s*(.*)$/);
  if (!m) return null;
  const dag = Number(m[1]), mnd = Number(m[2]);
  if (dag < 1 || dag > 31 || mnd < 1 || mnd > 12) return null;
  let tid = '';
  if (m[3] !== undefined) {
    const time = Number(m[3]), min = Number(m[4]);
    if (time > 23 || min > 59) return null;
    tid = String(time).padStart(2,'0') + ':' + String(min).padStart(2,'0');
  }
  const dato = adminArkAar + '-' + String(mnd).padStart(2,'0') + '-' + String(dag).padStart(2,'0');
  const sted = (m[5] || '').trim();
  return { dato, tid, sted };
}

// Rader kommer fra to kilder: ekte ordre (matchet mot admin_ark via chassis.nr),
// og "løse" admin_ark-rader uten noen matchende ordre ennå (lagt til med "+ Ny rad").
// Så snart en ordre opprettes med samme chassis.nr, plukkes den løse raden opp av
// ordre-grenen under og forsvinner fra de løse radene - de finner hverandre automatisk.
// Gir neste ledige rekkefolge-verdi for inneværende år - én høyere enn det høyeste
// som faktisk er i bruk. Brukes både ved visning av en helt ny, uten en lagret
// admin_ark-rad ennå, og når den raden faktisk lagres for første gang (se
// adminArkLagreFelter) - slik at en ny ordre alltid havner nederst i arket,
// uansett hvor mange rader som totalt finnes (på tvers av år/arkiverte rader).
function adminArkNesteRekkefolge() {
  // Ekskluderer kun rader som faktisk STÅR på bunn-grensen ADMIN_ARK_REKKEFOLGE_BUNN
  // fra maks-utregningen - ellers ville en ny ordre uten admin-ark-kobling regne seg
  // til ETT HØYERE tall enn selve bunn-grensen, som overskrider det Postgres sin
  // "integer"-kolonne tåler ved lagring. Sjekker rekkefolge direkte (ikke om raden ER
  // tom via adminArkErTomRad()) - noen gamle tomme rader fra før reserve-radene alltid
  // fikk bunn-verdien har fortsatt en "normal" rekkefolge, og en tom-rad-sjekk her ville
  // ignorert dem og latt nye rader kollidere med dem (rapportert av Henrik 2026-09-11:
  // "rot i nr. tallene" - to rader delte samme radnummer i visningen).
  const maks = Math.max(0, ...(S.adminArk||[]).filter(r=>r.aar===adminArkAar && Number(r.rekkefolge) !== ADMIN_ARK_REKKEFOLGE_BUNN).map(r=>Number(r.rekkefolge)||0));
  return maks + 1;
}

// Gruppering (Henrik 2026-12-28, "skille mellom aktive ordre ... og når en bil er vist på
// biltilsynet så vil den havne under alle de andre") - speiler akkurat den håndtegnede
// streken i deres eksisterende Excel-ark ("TIMER SKIEN TRAFIKKSTASJON"): alt som ennå ikke
// har vært Vist på biltilsynet øverst, alt som har (Vist på biltilsynet, Klar for henting,
// Hentet) samlet under, i EGEN sortering. Løse rader (_ordreStatus null - ingen matchende
// ordre) har ingen status å vurdere og havner alltid i den øverste, aktive gruppen, siden de
// som regel trenger oppfølging/retting (ikke "ferdige" på noen måte).
const ADMIN_ARK_VIST_STATUSER = new Set(['vist_biltilsyn', 'klar_henting', 'hentet']);
function adminArkErVistGruppe(rad) { return ADMIN_ARK_VIST_STATUSER.has(rad._ordreStatus); }

function adminArkByggRader() {
  const ordre = (S.ordrer||[]).filter(o => {
    if (erLeveranse(o)) return false; // Admin-arket gjelder biler (chassis), ikke leveranser
    if (erKunEkstrautstyr(o)) return false; // «kun ekstrautstyr» (ingen ombygging, Henrik 2026-11-17) står ikke i Admin-ark
    const aar = o.ankomstdato ? Number(String(o.ankomstdato).slice(0,4)) : null;
    return aar === adminArkAar;
  });
  const brukteArkId = new Set();
  // Flere nye ordre uten lagret rad ennå skal likevel havne i riktig innbyrdes
  // rekkefølge (eldst øverst av dem, nyest nederst) - ikke alfabetisk om hverandre.
  let nesteRekkefolge = adminArkNesteRekkefolge();
  const ordreRader = ordre.map(o => {
    const ark = adminArkFinnRadForVisning(o.chassis);
    if (ark) brukteArkId.add(ark.id);
    return {
      _ordreId: o.id,
      _arkId: ark ? ark.id : null,
      _erOrdre: true,
      forhandler: o.kunde || '',
      kontaktperson: o.eier || '',
      chassisNr: o.chassis || '',
      serienummer: ark?.serienummer || '',
      mottatt: ark?.mottatt || false,
      dato: o.ankomstdato || '',
      papirer: ark?.papirer || '',
      dokumenter: ark?.dokumenter || false,
      fakturertVis: o.fakturert ? '✓' : '',
      fraktselskap: ark?.fraktselskap || '',
      fullmaktVis: o.fullmakt || 'har_ikke',
      bestiltFrakt: ark?.bestiltFrakt || false,
      fraktForberedtAt: ark?.fraktForberedtAt || null,
      hentetVarslet: ark?.hentetVarslet || false,
      utstyr: ark?.utstyr || '',
      vedtakVis: o.godkjentBiltilsyn ? 'gronn' : 'rod',
      // Viser datoen ordren ble satt til Klar for henting (satt av endreStatus() i
      // oversikt-kalender.js) - blir stående permanent i arket selv etter at ordren
      // går videre til Hentet eller en annen status, siden dette er en historikk-dato
      // og ikke en live statusindikator. Eldre ordre som allerede sto i denne statusen
      // før dette feltet fantes har ingen lagret dato ennå - faller da tilbake til et
      // kryss, men bare mens ordren fortsatt faktisk STÅR i klar_henting-status.
      // Faller videre tilbake til o.henteKlarDato (datoen valgt i "Bestill frakt"/"Hente
      // selv"-dialogen, se adminArkSpeilBestiltFraktPaaOrdre()) hvis det ikke finnes noen
      // datoKlarHenting ennå - uten dette var datoen man faktisk valgte der usynlig i
      // Admin-ark-arket (meldt av Henrik 2026-10-21), selv om den lå lagret på ordren og
      // vistes på selve ordrekortet i Oversikt/Ordre-lista.
      henteklarVis: o.datoKlarHenting ? fmtDatoKort(o.datoKlarHenting)
        : (o.henteKlarDato ? fmtDatoKort(o.henteKlarDato) : (o.ordreStatus === 'klar_henting' ? '✓' : '')),
      merknader: ark?.merknader || '',
      flateVis: adminArkFlateNavn(o) || ark?.flateHypotetisk || '',
      _flateErEkte: !!adminArkFlateNavn(o),
      timeBekreftet: ark?.timeBekreftet || '',
      timeBekreftetTid: ark?.timeBekreftetTid || '',
      timeBekreftetSted: ark?.timeBekreftetSted || '',
      timeBekreftetVis: fmtTimeBekreftetVis(ark?.timeBekreftet, ark?.timeBekreftetTid, ark?.timeBekreftetSted),
      ventendeTimer: ark?.ventendeTimer || '',
      rekkefolge: ark ? (ark.rekkefolge ?? 999999) : nesteRekkefolge++,
      _arkivert: ark?.arkivert || false,
      _ordreStatus: o.ordreStatus,
      tekstFarger: ark?.tekstFarger || {}
    };
  });
  const loseRader = (S.adminArk||[])
    .filter(r => r.aar === adminArkAar && !brukteArkId.has(r.id))
    .map(r => ({
      _ordreId: null,
      _arkId: r.id,
      _erOrdre: false,
      forhandler: r.forhandler || '',
      kontaktperson: r.kontaktperson || '',
      chassisNr: r.chassisNr || '',
      serienummer: r.serienummer || '',
      mottatt: r.mottatt || false,
      dato: '',
      papirer: r.papirer || '',
      dokumenter: r.dokumenter || false,
      fakturertVis: '',
      fraktselskap: r.fraktselskap || '',
      fullmaktVis: null,
      bestiltFrakt: r.bestiltFrakt || false,
      fraktForberedtAt: r.fraktForberedtAt || null,
      hentetVarslet: r.hentetVarslet || false,
      utstyr: r.utstyr || '',
      vedtakVis: null,
      henteklarVis: '',
      merknader: r.merknader || '',
      flateVis: r.flateHypotetisk || '',
      _flateErEkte: false,
      timeBekreftet: r.timeBekreftet || '',
      timeBekreftetTid: r.timeBekreftetTid || '',
      timeBekreftetSted: r.timeBekreftetSted || '',
      timeBekreftetVis: fmtTimeBekreftetVis(r.timeBekreftet, r.timeBekreftetTid, r.timeBekreftetSted),
      ventendeTimer: r.ventendeTimer || '',
      rekkefolge: r.rekkefolge ?? 999999,
      _arkivert: r.arkivert || false,
      _ordreStatus: null,
      tekstFarger: r.tekstFarger || {}
    }));
  // Sortert FØRST på gruppe (aktive over, Vist på biltilsynet-og-senere under - se
  // adminArkErVistGruppe over), SÅ etter Time bekreftet (dato+tid) innad i hver gruppe,
  // tidligst øverst - IKKE lenger etter manuelt dra-og-slipp-rekkefolge (bedt om av Henrik
  // 2026-09-18, erstatter den forrige rekkefolge-baserte sorteringen fullt ut). timeBekreftet
  // er lagret som "YYYY-MM-DD", så ren strengsammenligning gir riktig kronologisk rekkefølge.
  // Rader uten Time bekreftet ennå (ikke booket time hos Biltilsynet) havner sist i SIN
  // gruppe, sortert seg imellom etter rekkefolge (samme relative rekkefølge som før, siden
  // de ikke har en dato å sortere etter) - deretter chassisNr som siste tie-breaker.
  return [...ordreRader, ...loseRader]
    .sort((a, b) => {
      const gruppeA = adminArkErVistGruppe(a) ? 1 : 0, gruppeB = adminArkErVistGruppe(b) ? 1 : 0;
      if (gruppeA !== gruppeB) return gruppeA - gruppeB;
      const harA = !!a.timeBekreftet, harB = !!b.timeBekreftet;
      if (harA !== harB) return harA ? -1 : 1;
      if (harA && harB) {
        const noekkelA = a.timeBekreftet + ' ' + (a.timeBekreftetTid || '00:00');
        const noekkelB = b.timeBekreftet + ' ' + (b.timeBekreftetTid || '00:00');
        if (noekkelA !== noekkelB) return noekkelA < noekkelB ? -1 : 1;
      }
      return a.rekkefolge - b.rekkefolge || (a.chassisNr||'').localeCompare(b.chassisNr||'','no');
    });
}

const ADMIN_ARK_EDITERBARE_FELT = ['forhandler','kontaktperson','chassisNr','serienummer','mottatt','papirer','dokumenter','fraktselskap','bestiltFrakt','merknader','ventendeTimer'];

// Kolonnenavn (snake_case) + verdi-coercion for hvert admin_ark-felt som kan skrives fra
// adminArkLagreFelter() - delt mellom full insert (ny rad) og målrettet update (eksisterende
// rad, se der).
const ADMIN_ARK_FELT_KOLONNE = {
  chassisNr: { kol: 'chassis_nr', verdi: v => v||'' },
  forhandler: { kol: 'forhandler', verdi: v => v||'' },
  kontaktperson: { kol: 'kontaktperson', verdi: v => v||'' },
  serienummer: { kol: 'serienummer', verdi: v => v||'' },
  mottatt: { kol: 'mottatt', verdi: v => !!v },
  papirer: { kol: 'papirer', verdi: v => v||'' },
  dokumenter: { kol: 'dokumenter', verdi: v => !!v },
  fraktselskap: { kol: 'fraktselskap', verdi: v => v||'' },
  bestiltFrakt: { kol: 'bestilt_frakt', verdi: v => !!v },
  hentetVarslet: { kol: 'hentet_varslet', verdi: v => !!v },
  utstyr: { kol: 'utstyr', verdi: v => v||'' },
  merknader: { kol: 'merknader', verdi: v => v||'' },
  flateHypotetisk: { kol: 'flate_hypotetisk', verdi: v => v||'' },
  timeBekreftet: { kol: 'time_bekreftet', verdi: v => v||null },
  timeBekreftetTid: { kol: 'time_bekreftet_tid', verdi: v => v||'' },
  timeBekreftetSted: { kol: 'time_bekreftet_sted', verdi: v => v||'' },
  ventendeTimer: { kol: 'ventende_timer', verdi: v => v||'' },
  arkivert: { kol: 'arkivert', verdi: v => !!v },
  tekstFarger: { kol: 'tekst_farger', verdi: v => v||{} },
};

// endringer er et objekt med ett eller flere felt->verdi (f.eks. {serienummer:'x'} eller
// {timeBekreftet:'2026-08-07', timeBekreftetTid:'09:00'}) - lagres samlet i ett DB-kall.
async function adminArkLagreFelter(rad, endringer) {
  let ark = rad._arkId ? (S.adminArk||[]).find(r => r.id === rad._arkId) : null;
  if (!ark && rad.chassisNr) ark = (S.adminArk||[]).find(r => samsvarerChassis(r.chassisNr, rad.chassisNr) && !r.arkivert);
  // VIKTIG: "finnes i S.adminArk" er IKKE det samme som "finnes i databasen". Tomme
  // reserverader (adminArkNyTomRadObjekt/adminArkSikreTommeRader) legges inn i S.adminArk
  // RENT I MINNET, for alltid å ha noen klikkbare tomme rader nederst i arket - de blir
  // ALDRI lagret før noen faktisk skriver noe i dem. Uten _db-sjekken under ville den
  // første skrivingen i en slik rad funnet "ark" i S.adminArk, trodd raden alt fantes, og
  // sendt en UPDATE som stille traff 0 rader - ordren kunne bli opprettet, men raden i
  // Admin-ark forsvant sporløst ved neste omlasting (bekreftet i produksjon 1.11, se
  // Henger igjen s08-058). ark._db settes av dbToAdminArkRad() for alt som faktisk kommer
  // fra databasen (første innlasting og Realtime).
  const erNyRad = !ark || !ark._db;
  if (!ark) {
    ark = { id: 'ark_' + Date.now() + '_' + Math.random().toString(36).slice(2,7), chassisNr: rad.chassisNr||'', aar: adminArkAar, rekkefolge: adminArkNesteRekkefolge(),
      forhandler: rad._erOrdre ? '' : (rad.forhandler||''), kontaktperson: rad._erOrdre ? '' : (rad.kontaktperson||''),
      serienummer:'', mottatt:false, papirer:'', dokumenter:false, fraktselskap:'', bestiltFrakt:false, hentetVarslet:false, utstyr:'', merknader:'', flateHypotetisk:'', timeBekreftet:'', timeBekreftetTid:'', timeBekreftetSted:'', ventendeTimer:'', arkivert:false, tekstFarger:{} };
    S.adminArk = [...(S.adminArk||[]), ark];
  }
  Object.assign(ark, endringer);
  // Unngår at sanntids-echo av vår egen skriving trigger en unødvendig re-rendering av
  // hele Admin-ark-tabellen like etterpå (samme mønster som ordre bruker via save()).
  ignorerRealtimeAdminArk.add(ark.id);
  setTimeout(()=>ignorerRealtimeAdminArk.delete(ark.id), 10000);
  let error;
  if (erNyRad) {
    // Ny rad: full insert (via upsert) - unngår racen der en update kan lande på
    // serveren FØR den tilhørende insert-en, som stille treffer 0 rader. Ingen eksisterende
    // rad å kollidere med ennå, så full-rad er trygt her.
    const payload = { id: ark.id, chassis_nr: ark.chassisNr||'', aar: ark.aar, rekkefolge: ark.rekkefolge,
      forhandler: ark.forhandler||'', kontaktperson: ark.kontaktperson||'',
      serienummer: ark.serienummer||'', mottatt: !!ark.mottatt, papirer: ark.papirer||'', dokumenter: !!ark.dokumenter,
      fraktselskap: ark.fraktselskap||'', bestilt_frakt: !!ark.bestiltFrakt, hentet_varslet: !!ark.hentetVarslet, utstyr: ark.utstyr||'',
      merknader: ark.merknader||'', flate_hypotetisk: ark.flateHypotetisk||'', time_bekreftet: ark.timeBekreftet||null,
      time_bekreftet_tid: ark.timeBekreftetTid||'', time_bekreftet_sted: ark.timeBekreftetSted||'', ventende_timer: ark.ventendeTimer||'', arkivert: ark.arkivert, tekst_farger: ark.tekstFarger||{} };
    ({ error } = await db.from('admin_ark').upsert(payload, {onConflict:'id'}));
    if (!error) ark._db = true;
  } else {
    // Eksisterende rad: skriver KUN de faktisk endrede kolonnene i stedet for hele radens
    // nåværende (potensielt utdaterte) lokale tilstand - en full-rad-skriving her kunne
    // overskrive et felt en ANNEN ansatt nettopp endret på SAMME rad (funnet 2026-10-22,
    // samme rotårsak som dokumenter-/endringer-/fikenLinjer-kappløpet). Trenger ingen egen
    // databasefunksjon slik de gjorde - admin_ark-feltene er vanlige kolonner, og Postgres
    // håndterer konkurrerende UPDATE på ULIKE kolonner på samme rad helt trygt av seg selv,
    // så lenge vi faktisk bare sender kolonnene som endret seg.
    const payload = {};
    for (const felt of Object.keys(endringer)) {
      const def = ADMIN_ARK_FELT_KOLONNE[felt];
      if (def) payload[def.kol] = def.verdi(ark[felt]);
    }
    ({ error } = await db.from('admin_ark').update(payload).eq('id', ark.id));
  }
  // Rettet 4.11 (s08-058): kalleren MÅ kunne se at lagringen feilet - uten en returverdi her
  // kjørte limet etter en mislykket chassis-lagring likevel (cellEdited under), og den grønne
  // «Ny ordre opprettet»-meldingen overskrev den røde «Kunne ikke lagre»-toasten, så en ansatt
  // trodde alt var lagret mens admin_ark-raden i virkeligheten manglet chassisnummeret.
  if (error) { visToast('Kunne ikke lagre: ' + error.message); return false; }
  // "Time på biltilsynet" på selve ordren speiler alltid Time bekreftet fra Admin-ark.
  // Verkstedkalenderen (kalender_dato/kalender_tid) skal speile den samme verdien begge
  // veier - settes Time bekreftet, settes kalenderen; fjernes Time bekreftet, fjernes den
  // tilsvarende kalenderplasseringen igjen (ellers blir det stående en "spøkelses-time" i
  // oversikten som ikke lenger stemmer med noe bekreftet).
  if ('timeBekreftet' in endringer || 'timeBekreftetTid' in endringer) {
    const o = S.ordrer.find(x => !erLeveranse(x) && !erKunEkstrautstyr(x) && samsvarerChassis(x.chassis, ark.chassisNr));
    if (o) {
      o.tidBiltilsynet = ark.timeBekreftet||'';
      o.tidBiltilsynetTid = ark.timeBekreftetTid||'';
      o.tidBiltilsynetSted = ark.timeBekreftetSted||'';
      logChange(o, 'Time på biltilsynet satt fra Admin-ark: ' + (o.tidBiltilsynet ? (o.tidBiltilsynet+' '+o.tidBiltilsynetTid+(o.tidBiltilsynetSted?' '+o.tidBiltilsynetSted:'')) : '(fjernet)'));
      // Nullstiller "allerede varslet"-merkene - en flyttet/ny time skal gi et friskt varsel N min før
      // OG et nytt kvelden-før-varsel (biltilsyn_kveld_varslet, 2026-11-30).
      // "endringer" sendes ikke lenger her - logChange() over persisterer logglinjen
      // atomisk selv (fjernet 2026-10-22, samme rotårsak som dokumenter-kappløpet).
      const oppdatering = { tid_biltilsynet: ark.timeBekreftet||null, tid_biltilsynet_tid: ark.timeBekreftetTid||null, tid_biltilsynet_sted: ark.timeBekreftetSted||'', biltilsyn_varslet: false, biltilsyn_kveld_varslet: false };
      o.kalenderDato = ark.timeBekreftet || '';
      o.kalenderTid = ark.timeBekreftet ? (ark.timeBekreftetTid || o.kalenderTid || '09:00') : '';
      oppdatering.kalender_dato = o.kalenderDato || null;
      oppdatering.kalender_tid = o.kalenderTid || null;
      // Denne skrivingen til "ordrer" manglet ignorerRealtimeFor - et forsinket ekko kunne
      // stille sette biltilsyn-timen tilbake til en eldre verdi lokalt, en reell risiko for
      // en glemt time siden feltet også styrer 30-min-varselet (funnet 2026-10-14).
      ignorerRealtimeFor.add(o.id);
      setTimeout(()=>ignorerRealtimeFor.delete(o.id), 10000);
      const { error: oErr } = await db.from('ordrer').update(oppdatering).eq('id', o.id);
      if (oErr) console.error('Kunne ikke oppdatere tid_biltilsynet på ordre:', oErr.message);
    }
  }
  return true;
}

// Kalles når én eller flere Ventende timer-verdier bekreftes over på Time bekreftet -
// hver rad tolkes og lagres i sin EGEN Time bekreftet-celle, og Ventende timer tømmes.
// Oppdaterer kun de berørte radene direkte i tabellen (row.update) istedenfor et fullt
// gjenoppbygg (renderAdminArk) - det siste oppleves som at "hele siden laster på nytt".
async function adminArkBekreftFlereVentendeTid(radTekstListe) {
  // Kjører lagringene parallelt i stedet for sekvensielt (ett nettverkskall om gangen) -
  // hver rad gjelder nesten alltid en annen ordre/chassis, så det er ingen reell grunn til
  // å vente på forrige før neste starter. Funnet i gjennomgang av "appen føles treig"
  // 2026-10-08: å bekrefte flere ventende tider samtidig kunne ta flere sekunder.
  let ok = 0, feilet = 0;
  await Promise.all(radTekstListe.map(async ({ row, rad, tekst }) => {
    const tolket = parseTimeBekreftetTekst(tekst);
    if (!tolket) { feilet++; return; }
    await adminArkLagreFelter(rad, { timeBekreftet: tolket.dato, timeBekreftetTid: tolket.tid, timeBekreftetSted: tolket.sted, ventendeTimer: '' });
    ok++;
    if (row) row.update({ timeBekreftetVis: fmtTimeBekreftetVis(tolket.dato, tolket.tid, tolket.sted), ventendeTimer: '' });
  }));
  if (ok && !feilet) visToast(ok === 1 ? 'Time bekreftet' : `${ok} timer bekreftet`, 'ok');
  else if (ok && feilet) visToast(`${ok} bekreftet, ${feilet} kunne ikke tolkes`, 'ok');
  else visToast('Kan ikke tolkes som dato/tid - skriv f.eks. 07.08 - 09:00 i Ventende timer først');
}

// ── Merking og flytting av flere rader i Ventende timer-kolonnen ──
// Som i Excel: klikk-og-dra nedover markerer en sammenhengende rekke rader (tjukk
// kantlinje). Et NYTT klikk-og-dra som starter INNENFOR den markeringen flytter/
// bekrefter i stedet. Selve flyttingen spores med rene musehendelser (mousemove/
// mouseup på document + elementFromPoint) i stedet for nettleserens native HTML5
// dra-og-slipp, som viste seg upålitelig for korte drag mellom to tilstøtende
// kolonner i denne tabellen.
let vtMerking = { aktiv:false, startIdx:null, rader:new Set(), fikkDrag:false };
let vtFlyttHoverEl = null;

function vtMerkOppdaterVisning() {
  if (!adminArkTable) return;
  adminArkTable.getRows().forEach(r => {
    const el = r.getCell('ventendeTimer')?.getElement();
    if (!el) return;
    const erMarkert = vtMerking.rader.has(r.getPosition());
    el.style.outline = erMarkert ? '3px solid #3b82f6' : '';
    el.style.outlineOffset = '-3px';
    el.style.cursor = erMarkert ? 'grab' : '';
  });
}
function vtMerkNullstill() {
  vtMerking = { aktiv:false, startIdx:null, rader:new Set(), fikkDrag:false };
  vtMerkOppdaterVisning();
}
if (!window._vtMerkGlobaleLyttereBundet) {
  window._vtMerkGlobaleLyttereBundet = true;
  window.addEventListener('mouseup', () => {
    if (vtMerking.aktiv) { vtMerking.aktiv = false; vtMerkOppdaterVisning(); }
  });
  window.addEventListener('mousedown', e => {
    if (vtMerking.rader.size && !e.target.closest('[tabulator-field="ventendeTimer"]')) vtMerkNullstill();
  });
}

// Starter en ren musesporet "flytting" av den nåværende markeringen (kalt fra
// mousedown på en celle som allerede er markert). Følger musepekeren til mouseup,
// og sjekker da hva som ligger under pekeren via elementFromPoint:
//  - slippes det på en Time bekreftet-celle: bekreftes alle markerte rader (som før).
//  - slippes det på en ANNEN Ventende timer-celle: flyttes verdiene dit i samme
//    rekkefølge, kaskadert nedover fra der du slipper (kilde-radene tømmes).
function vtStartFlytting(startEvent) {
  startEvent.preventDefault();
  document.body.style.cursor = 'grabbing';

  function rensHover() {
    if (vtFlyttHoverEl) { vtFlyttHoverEl.style.outline = ''; vtFlyttHoverEl.style.background = ''; vtFlyttHoverEl = null; }
  }
  function finnMaal(e) {
    return document.elementFromPoint(e.clientX, e.clientY)?.closest('.admin-ark-tb-celle, .admin-ark-vt-celle');
  }
  function paMove(e) {
    const el = finnMaal(e);
    if (el === vtFlyttHoverEl) return;
    rensHover();
    if (el) { el.style.outline = '3px dashed #60a5fa'; el.style.outlineOffset = '-3px'; el.style.background = '#60a5fa33'; vtFlyttHoverEl = el; }
  }
  function paUp(e) {
    document.removeEventListener('mousemove', paMove);
    document.removeEventListener('mouseup', paUp);
    document.body.style.cursor = '';
    const maalEl = finnMaal(e);
    rensHover();
    const radIndekser = [...vtMerking.rader].sort((a, b) => a - b);
    vtMerkNullstill();
    if (!maalEl) return;

    if (maalEl.classList.contains('admin-ark-tb-celle')) {
      const radTekstListe = radIndekser.map(idx => {
        const r = adminArkTable.getRows().find(x => x.getPosition() === idx);
        return r && r.getData().ventendeTimer ? { row: r, rad: r.getData(), tekst: r.getData().ventendeTimer } : null;
      }).filter(Boolean);
      if (radTekstListe.length) adminArkBekreftFlereVentendeTid(radTekstListe);
      return;
    }

    const maalRad = adminArkTable.getRows().find(r => r.getCell('ventendeTimer').getElement() === maalEl);
    if (!maalRad || radIndekser.includes(maalRad.getPosition())) return;
    vtFlyttInnadIKolonne(radIndekser, maalRad.getPosition());
  }
  document.addEventListener('mousemove', paMove);
  document.addEventListener('mouseup', paUp);
}

// Flytter de markerte Ventende timer-verdiene (kildePosisjoner, topp til bunn) til å
// starte på startMaalPosisjon og kaskadere nedover derfra - kilde-radene tømmes, og
// mål-radenes eventuelle eksisterende verdi overskrives uten videre.
async function vtFlyttInnadIKolonne(kildePosisjoner, startMaalPosisjon) {
  const alleRader = adminArkTable.getRows();
  const tekster = kildePosisjoner.map(pos => alleRader.find(r => r.getPosition() === pos)?.getData().ventendeTimer || '');

  // Hver rad lagres parallelt i stedet for sekvensielt (ett nettverkskall om gangen) - de
  // berører nesten alltid ulike chassis/ordre, så det er ingen reell grunn til å vente på
  // forrige før neste starter. Selve KILDE-tømmingen fullføres likevel helt FØR skrive-
  // fasen starter (to egne Promise.all, ikke én felles) - rekkefølgen mellom "tøm kilder"
  // og "skriv mål" må bevares for det sjeldne tilfellet der kilde- og mål-området
  // overlapper. Funnet i gjennomgang av "appen føles treig" 2026-10-08.
  await Promise.all(kildePosisjoner.map(async pos => {
    const rad = alleRader.find(r => r.getPosition() === pos);
    if (!rad) return;
    await adminArkLagreFelter(rad.getData(), { ventendeTimer: '' });
    rad.update({ ventendeTimer: '' });
  }));

  const posisjonerSortert = alleRader.map(r => r.getPosition()).sort((a, b) => a - b);
  const startIdx = posisjonerSortert.indexOf(startMaalPosisjon);
  let antallFlyttet = 0;
  const skriveOppgaver = [];
  for (let i = 0; i < tekster.length; i++) {
    const pos = posisjonerSortert[startIdx + i];
    if (pos === undefined || !tekster[i]) continue;
    const rad = alleRader.find(r => r.getPosition() === pos);
    if (!rad) continue;
    antallFlyttet++;
    skriveOppgaver.push((async () => {
      await adminArkLagreFelter(rad.getData(), { ventendeTimer: tekster[i] });
      rad.update({ ventendeTimer: tekster[i] });
    })());
  }
  await Promise.all(skriveOppgaver);
  visToast(antallFlyttet === 1 ? 'Flyttet 1 rad' : `Flyttet ${antallFlyttet} rader`, 'ok');
}

// Motsatt retning: dra en bekreftet Time bekreftet-celle tilbake ned til Ventende
// timer på SAMME rad, for å sette den tilbake til uavklart. Bare én rad om gangen -
// ingen markerings-mekanikk her, siden det å "avbekrefte" er en handling per rad.
function tbStartFlytting(startEvent, kildeCell) {
  document.body.style.cursor = 'grabbing';
  const kildeRadPos = kildeCell.getRow().getPosition();
  let hoverEl = null;

  function rensHover() {
    if (hoverEl) { hoverEl.style.outline = ''; hoverEl.style.background = ''; hoverEl = null; }
  }
  function erSammeRadsVentendeTimerCelle(el) {
    if (!el) return null;
    const rad = adminArkTable.getRows().find(r => r.getCell('ventendeTimer').getElement() === el);
    return rad && rad.getPosition() === kildeRadPos ? rad : null;
  }
  function paMove(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.admin-ark-vt-celle');
    if (el === hoverEl) return;
    rensHover();
    if (erSammeRadsVentendeTimerCelle(el)) { el.style.outline = '3px dashed #60a5fa'; el.style.outlineOffset = '-3px'; el.style.background = '#60a5fa33'; hoverEl = el; }
  }
  function paUp(e) {
    document.removeEventListener('mousemove', paMove);
    document.removeEventListener('mouseup', paUp);
    document.body.style.cursor = '';
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.admin-ark-vt-celle');
    rensHover();
    const maalRad = erSammeRadsVentendeTimerCelle(el);
    if (!maalRad) return;
    const rad = kildeCell.getRow().getData();
    const tekst = rad.timeBekreftetVis;
    if (!tekst) return;
    tbFlyttTilbake(rad, tekst, kildeCell.getRow());
  }
  document.addEventListener('mousemove', paMove);
  document.addEventListener('mouseup', paUp);
}
async function tbFlyttTilbake(rad, tekst, row) {
  await adminArkLagreFelter(rad, { timeBekreftet:'', timeBekreftetTid:'', timeBekreftetSted:'', ventendeTimer: tekst });
  row.update({ timeBekreftetVis:'', ventendeTimer: tekst });
  visToast('Satt tilbake til Ventende timer', 'ok');
}

// ── Merking og flytting av FLERE HELE RADER via '#'-kolonnen ──
// Samme mekanikk som Ventende timer-merkingen: klikk-og-dra nedover på '#' markerer
// en sammenhengende rekke rader (helramme rundt hele raden), et NYTT klikk-og-dra som
// starter INNENFOR markeringen flytter alle de markerte radene samlet dit du slipper -
// hele bil-info følger med (som ved vanlig enkelt-rad-dra), men Ventende timer blir
// IKKE med - den blir værende på sin radplass, akkurat som ved enkelt-rad-dra.
let radMerking = { aktiv:false, startIdx:null, rader:new Set(), fikkDrag:false };

function radMerkOppdaterVisning() {
  if (!adminArkTable) return;
  adminArkTable.getRows().forEach(r => {
    const el = r.getElement();
    if (!el) return;
    const erMarkert = radMerking.rader.has(r.getPosition());
    el.style.outline = erMarkert ? '3px solid #3b82f6' : '';
    el.style.outlineOffset = erMarkert ? '-2px' : '';
  });
}
function radMerkNullstill() {
  radMerking = { aktiv:false, startIdx:null, rader:new Set(), fikkDrag:false };
  radMerkOppdaterVisning();
}
if (!window._radMerkGlobaleLyttereBundet) {
  window._radMerkGlobaleLyttereBundet = true;
  window.addEventListener('mouseup', () => {
    if (radMerking.aktiv) { radMerking.aktiv = false; radMerkOppdaterVisning(); }
  });
  window.addEventListener('mousedown', e => {
    if (radMerking.rader.size && !e.target.closest('.admin-ark-radnr-celle')) radMerkNullstill();
  });
}

function radFraCelle(cellEl) {
  const trEl = cellEl?.closest('.tabulator-row');
  return trEl ? adminArkTable.getRows().find(r => r.getElement() === trEl) : null;
}

// Starter en ren musesporet flytting av HELE den markerte rad-blokken (kalt fra
// mousedown på en '#'-celle som allerede er markert). Slippes det på en annen rad,
// flyttes hele blokken dit (i samme innbyrdes rekkefølge), kaskadert fra der du slipper.
function radStartFlytting(startEvent) {
  startEvent.preventDefault();
  document.body.style.cursor = 'grabbing';
  let hoverRadEl = null;

  function rensHover() {
    if (hoverRadEl) { hoverRadEl.style.outline = ''; hoverRadEl.style.background = ''; hoverRadEl = null; }
  }
  function finnMaalCelle(e) {
    return document.elementFromPoint(e.clientX, e.clientY)?.closest('.admin-ark-radnr-celle');
  }
  function paMove(e) {
    const trEl = finnMaalCelle(e)?.closest('.tabulator-row') || null;
    if (trEl === hoverRadEl) return;
    rensHover();
    if (trEl) { trEl.style.outline = '3px dashed #60a5fa'; trEl.style.outlineOffset = '-2px'; trEl.style.background = '#60a5fa22'; hoverRadEl = trEl; }
  }
  function paUp(e) {
    document.removeEventListener('mousemove', paMove);
    document.removeEventListener('mouseup', paUp);
    document.body.style.cursor = '';
    const maalRad = radFraCelle(finnMaalCelle(e));
    rensHover();
    const radIndekser = [...radMerking.rader].sort((a, b) => a - b);
    radMerkNullstill();
    if (!maalRad || radIndekser.includes(maalRad.getPosition())) return;
    radFlyttFlereRader(radIndekser, maalRad.getPosition());
  }
  document.addEventListener('mousemove', paMove);
  document.addEventListener('mouseup', paUp);
}

// Flytter de markerte radene (kildePosisjoner) samlet til å starte på maalPosisjon,
// i samme innbyrdes rekkefølge de hadde - resten av radene skyves nedover fra der du
// slipper. Ventende timer er IKKE med i flyttingen (adminArkPersisterRekkefolge legger
// posisjonsbasert Ventende timer tilbake etterpå, akkurat som ved enkelt-rad-dra).
async function radFlyttFlereRader(kildePosisjoner, maalPosisjon) {
  const alleRader = adminArkTable.getRows();
  const posisjonerSortert = alleRader.map(r => r.getPosition()).sort((a, b) => a - b);
  const gammelData = adminArkTable.getData();
  const kildeIdxSet = new Set(kildePosisjoner.map(pos => posisjonerSortert.indexOf(pos)));
  const flyttetRaderData = kildePosisjoner.slice().sort((a, b) => a - b)
    .map(pos => gammelData[posisjonerSortert.indexOf(pos)]);
  const maalRadData = gammelData[posisjonerSortert.indexOf(maalPosisjon)];
  const gjenvarende = gammelData.filter((_, idx) => !kildeIdxSet.has(idx));
  const settInnIndeks = gjenvarende.indexOf(maalRadData);
  gjenvarende.splice(settInnIndeks, 0, ...flyttetRaderData);
  const ventendeTimerFor = adminArkVentendeTimerPerPosisjon;
  await adminArkTable.setData(gjenvarende);
  await adminArkPersisterRekkefolge(ventendeTimerFor);
  visToast(kildePosisjoner.length === 1 ? 'Flyttet 1 rad' : `Flyttet ${kildePosisjoner.length} rader`, 'ok');
}

function adminArkOppdaterStatus() {
  const el = document.getElementById('adminArkStatus');
  const btn = document.getElementById('adminArkArkiverBtn');
  document.getElementById('adminArkAarTittel').textContent = adminArkAar;
  const radene = (S.adminArk||[]).filter(r => r.aar === adminArkAar);
  const harAktive = radene.some(r => !r.arkivert);
  const harNoen = radene.length > 0;
  const laast = harNoen && !harAktive;
  if (!harNoen) { el.textContent = ''; btn.style.display = 'none'; return; }
  if (laast) {
    el.innerHTML = '<span style="color:#facc15">🔒 Dette arket er arkivert (skrivebeskyttet)</span>';
    btn.style.display = 'none';
  } else {
    el.textContent = '';
    btn.style.display = '';
  }
}

async function arkiverAdminArk() {
  if (!confirm(`Arkivere hele arket for ${adminArkAar}? Radene låses for redigering, men blir stående for innsyn og kopiering.`)) return;
  const { error } = await db.from('admin_ark').update({ arkivert: true }).eq('aar', adminArkAar).eq('arkivert', false);
  if (error) { visToast('Kunne ikke arkivere: ' + error.message); return; }
  (S.adminArk||[]).forEach(r => { if (r.aar === adminArkAar) r.arkivert = true; });
  visToast('Arket for ' + adminArkAar + ' er arkivert', 'ok');
  renderAdminArk();
}

// Setter tabellhøyden til nøyaktig det som er igjen av vinduet under den, slik
// at hele siden aldri trenger å scrolle - da holder Tabulators egen overskrift
// seg alltid synlig øverst, det er kun radene inni som scroller.
function adminArkTilpassHoyde() {
  const el = document.getElementById('adminArkTabell');
  if (!el) return;
  if (adminArkManuellHoyde) { el.style.height = adminArkManuellHoyde; return; }
  const topp = el.getBoundingClientRect().top;
  el.style.height = Math.max(300, window.innerHeight - topp - 24) + 'px';
}
if (!window._adminArkResizeBundet) {
  window._adminArkResizeBundet = true;
  window.addEventListener('resize', () => {
    if (!document.getElementById('admin')?.classList.contains('active')) return;
    adminArkTilpassHoyde();
    if (adminArkTable) adminArkTable.redraw(true);
  });
}

// En helt tom, ikke-lagret rad - brukt til å telle hvor mange "reserve"-rader
// som allerede ligger klare nederst i arket.
function adminArkErTomRad(r) {
  return !r.chassisNr && !r.forhandler && !r.kontaktperson && !r.serienummer &&
         !r.mottatt && !r.papirer && !r.dokumenter && !r.fraktselskap && !r.bestiltFrakt && !r.hentetVarslet && !r.utstyr && !r.merknader &&
         !r.flateHypotetisk && !r.timeBekreftet && !r.ventendeTimer;
}

// Lager én tom, ikke-lagret admin_ark-rad (S.adminArk-form) for gitt år.
function adminArkNyTomRadObjekt() {
  return { id: 'ark_' + Date.now() + '_' + Math.random().toString(36).slice(2,7), chassisNr:'', aar: adminArkAar, rekkefolge: ADMIN_ARK_REKKEFOLGE_BUNN,
    forhandler:'', kontaktperson:'', serienummer:'', mottatt:false, papirer:'', dokumenter:false, fraktselskap:'', bestiltFrakt:false, hentetVarslet:false, utstyr:'', merknader:'', flateHypotetisk:'', timeBekreftet:'', timeBekreftetTid:'', ventendeTimer:'', arkivert:false, tekstFarger:{} };
}
// Samme rad, men i visnings-formen Tabulator/adminArkByggRader() bruker (se loseRader
// lenger ned) - trengs for å legge raden rett inn i den LEVENDE tabellen (addData) uten
// en full re-rendring, se adminArkLeggTilFlereReserveRader().
function adminArkTomRadTilVisning(r) {
  return { _ordreId:null, _arkId:r.id, _erOrdre:false, forhandler:'', kontaktperson:'', chassisNr:'', serienummer:'',
    mottatt:false, dato:'', papirer:'', dokumenter:false, fakturertVis:'', fraktselskap:'', bestiltFrakt:false, hentetVarslet:false, utstyr:'', fullmaktVis:null, vedtakVis:null, henteklarVis:'',
    merknader:'', flateVis:'', _flateErEkte:false, timeBekreftet:'', timeBekreftetTid:'', timeBekreftetSted:'',
    timeBekreftetVis:'', ventendeTimer:'', rekkefolge:r.rekkefolge, _arkivert:false, _ordreStatus:null, tekstFarger: r.tekstFarger || {} };
}

// Sørger for at det alltid finnes minst `antall` tomme, klikkbare rader nederst i arket
// (som i Excel) - man skal aldri trenge å be om plass til å skrive inn nok en bil. Rent
// i minnet til noen faktisk skriver noe i en av dem - fyller bare på DIFFERANSEN, ikke
// antall*hver-gang. Brukes ved selve sidevisningen (renderAdminArk); se
// adminArkLeggTilFlereReserveRader() for
// påfylling mens man skroller (uten full re-rendring av tabellen).
function adminArkSikreTommeRader(antall) {
  const eksisterendeTomme = (S.adminArk||[]).filter(r => r.aar === adminArkAar && !r.arkivert && adminArkErTomRad(r));
  const mangler = antall - eksisterendeTomme.length;
  if (mangler <= 0) return;
  const nye = [];
  for (let i = 0; i < mangler; i++) nye.push(adminArkNyTomRadObjekt());
  S.adminArk = [...(S.adminArk||[]), ...nye];
}

// Kalles når man skroller nær bunnen av arket - legger til flere tomme rader RETT INN
// i den levende Tabulator-tabellen (addData, ikke en full re-rendring av hele arket),
// slik at man kan bla "uendelig" langt ned uten noensinne å treffe en fast bunn-grense.
let adminArkFyllerPaa = false;
async function adminArkLeggTilFlereReserveRader(antall) {
  if (adminArkFyllerPaa || !adminArkTable) return;
  adminArkFyllerPaa = true;
  try {
    const nye = [];
    for (let i = 0; i < antall; i++) nye.push(adminArkNyTomRadObjekt());
    S.adminArk = [...(S.adminArk||[]), ...nye];
    await adminArkTable.addData(nye.map(adminArkTomRadTilVisning));
  } finally {
    adminArkFyllerPaa = false;
  }
}

function renderAdminArk(scrollTilBunn) {
  vtMerking = { aktiv:false, startIdx:null, rader:new Set(), fikkDrag:false };
  adminArkOppdaterStatus();
  adminArkTilpassHoyde();
  const arkRaderIAarForBygg = (S.adminArk||[]).filter(r => r.aar === adminArkAar);
  const kanRedigereForBygg = arkRaderIAarForBygg.length ? arkRaderIAarForBygg.some(r => !r.arkivert) : true;
  if (kanRedigereForBygg) adminArkSikreTommeRader(10);
  const data = adminArkByggRader();
  const arkRaderIAar = (S.adminArk||[]).filter(r => r.aar === adminArkAar);
  const kanRedigere = arkRaderIAar.length ? arkRaderIAar.some(r => !r.arkivert) : true;
  const kunLose = (cell) => kanRedigere && !cell.getRow().getData()._erOrdre;

  // rowHandle:true betyr at man kan gripe/dra hele raden fra den kolonnen.
  // Satt på alle kolonner til og med Flåte - ikke på Time bekreftet/Ventende
  // timer, slik at drahandtaket ikke kommer i konflikt med de siste feltene.
  const kolonner = [
    {title:'#', hozAlign:'center', width:40, headerSort:false, frozen:true, cssClass:'admin-ark-radnr-celle',
      formatter: (cell, params, onRendered) => {
        const radIdx = cell.getRow().getPosition();
        onRendered(() => {
          const el = cell.getElement();
          if (!kanRedigere) return;
          el.style.cursor = 'grab';
          el.title = 'Klikk og dra nedover for å markere flere rader. Klikk og dra en markert rad for å flytte alle sammen (Ventende timer blir liggende igjen på plassen sin).';
          el.addEventListener('mousedown', e => {
            if (radMerking.rader.has(radIdx)) { radStartFlytting(e); return; }
            e.preventDefault();
            radMerking = { aktiv:true, startIdx:radIdx, rader:new Set([radIdx]), fikkDrag:false };
            radMerkOppdaterVisning();
          });
          el.addEventListener('mouseenter', () => {
            if (!radMerking.aktiv) return;
            radMerking.fikkDrag = true;
            const alleIdx = adminArkTable.getRows().map(r => r.getPosition());
            const fraPos = alleIdx.indexOf(radMerking.startIdx);
            const tilPos = alleIdx.indexOf(radIdx);
            if (fraPos === -1 || tilPos === -1) return;
            const [lav, hoy] = fraPos <= tilPos ? [fraPos, tilPos] : [tilPos, fraPos];
            radMerking.rader = new Set(alleIdx.slice(lav, hoy + 1));
            radMerkOppdaterVisning();
          });
        });
        return cell.getRow().getPosition();
      }
    },
    {title:'Forhandler', field:'forhandler', width: adminArkMaalBredde(data,'forhandler','Forhandler',90), headerSort:false, hozAlign:'left', editor:'input', editable:kunLose, frozen:true, rowHandle:true},
    {title:'Kontaktperson', field:'kontaktperson', width: adminArkMaalBredde(data,'kontaktperson','Kontaktperson',90), headerSort:false, hozAlign:'left', editor:'input', editable:kunLose, frozen:true, rowHandle:true},
    {title:'Chassis.nr', field:'chassisNr', width: adminArkMaalBredde(data,'chassisNr','Chassis.nr',155), headerSort:false, hozAlign:'center', editor:'input', editable:kunLose, frozen:true, rowHandle:true,
      // Cellen får farge automatisk fra ordrens status - kun rader som faktisk matcher en
      // ordre (_ordreStatus er null for løse admin_ark-rader, bl.a. gamle Excel-importerte
      // rader, se adminArkByggRader()). Skal man endre fargen, endrer man ordrens status i
      // selve ordren - ingen egen manuell overstyring her.
      formatter: (cell, params, onRendered) => {
        const rad = cell.getRow().getData();
        const verdi = esc(cell.getValue() || '');
        onRendered(() => {
          const el = cell.getElement();
          const farge = rad._ordreStatus ? statusInfo(rad._ordreStatus).border : '';
          el.style.background = farge ? farge + '2a' : '';
          el.style.boxShadow = farge ? `inset 3px 0 0 ${farge}` : '';
        });
        return verdi;
      }
    },
    {title:'Serienummer', field:'serienummer', width: adminArkMaalBredde(data,'serienummer','Serienummer',95), headerSort:false, hozAlign:'center', editor: kanRedigere ? 'input' : false, rowHandle:true},
    {title:'Mottatt', field:'mottatt', minWidth:75, headerSort:false, hozAlign:'center', formatter: adminArkTickFormatter, editor: kanRedigere ? 'tickCross' : false, editorParams:{crossElement:false}, rowHandle:true},
    {title:'Dato', field:'dato', minWidth:85, headerSort:false, hozAlign:'center', editable:false, formatter: cell => fmtDatoKort(cell.getValue()), rowHandle:true},
    {title:'Papirer', field:'papirer', minWidth:70, headerSort:false, hozAlign:'center', formatter: adminArkHakeFormatter,
      editor: kanRedigere ? 'list' : false, editorParams:{values: ADMIN_ARK_HAKE_VERDIER}, rowHandle:true},
    {title:'Fullmakt', field:'fullmaktVis', minWidth:70, headerSort:false, hozAlign:'center',
      formatter: cell => cell.getValue()==null ? '' : adminArkHakeFormatter({getValue:()=>FULLMAKT_TIL_HAKE[cell.getValue()]}),
      editor: kanRedigere ? 'list' : false,
      editorParams:{values: ADMIN_ARK_FULLMAKT_VERDIER},
      editable: cell => kanRedigere && cell.getRow().getData()._erOrdre, rowHandle:true},
    {title:'Dokumenter', field:'dokumenter', minWidth:80, headerSort:false, hozAlign:'center', formatter: adminArkTickFormatter, editor: kanRedigere ? 'tickCross' : false, editorParams:{crossElement:false}, rowHandle:true},
    {title:'Fakturert', field:'fakturertVis', minWidth:75, headerSort:false, editable:false, hozAlign:'center', formatter: adminArkTickFormatter, rowHandle:true},
    {title:'Fraktselskap', field:'fraktselskap', width: adminArkMaalBredde(data,'fraktselskap','Fraktselskap',90), headerSort:false, hozAlign:'center',
      editor: kanRedigere ? 'list' : false, editorParams: cell => ({values: adminArkFraktselskapVerdier(cell.getValue())}), rowHandle:true},
    {title:'Henteklar', field:'henteklarVis', minWidth:75, headerSort:false, editable:false, hozAlign:'center', formatter: adminArkTickFormatter, rowHandle:true},
    {title:'Bestilt frakt', field:'bestiltFrakt', minWidth:85, headerSort:false, hozAlign:'center', formatter: adminArkTickFormatter, editor: kanRedigere ? 'tickCross' : false, editorParams:{crossElement:false}, rowHandle:true},
    // Sender ekte e-post til eksterne mottakere (fraktselskap/kontaktperson) - kun
    // admin kan trykke disse, og alltid med en bekreftelsesdialog før sending (se
    // adminArkFraktBestill) siden det ikke kan angres. Hentet-varselet sendes automatisk ved
    // status Hentet (2026-11-17) og vises som en rød/grønn merkelapp; gikk det ikke ut, får
    // admin en reserveknapp i stedet for den røde lappen (2026-11-25, adminArkVisHentetReserveknapp).
    {title:'Frakt-e-post', field:'_fraktKnapper', minWidth:150, headerSort:false, hozAlign:'center', editable:false, rowHandle:true,
      formatter: cell => {
        if (!(me && me.rolle==='admin')) return '';
        const rad = cell.getRow().getData();
        const chassis = esc(rad.chassisNr||'').replace(/'/g,"\\'");
        // Begge knappene grået ut (ikke skjult) når chassis.nr mangler - samme mønster
        // som "Bestill" allerede bruker når fraktselskap ikke er valgt, i stedet for at
        // knappene bare forsvinner uten forklaring (Henrik spurte 2026-09-22 hvorfor han
        // ikke fikk trykket på dem for enkelte rader - årsaken var usynlige, ikke bare
        // grå, knapper).
        const manglerChassis = !rad.chassisNr;
        const erHenterSelv = rad.fraktselskap === FRAKTSELSKAP_HENTE_SELV;
        const erLeveringAvOss = rad.fraktselskap === FRAKTSELSKAP_LEVERING_AV_OSS;
        const bestillDisabled = manglerChassis || !rad.fraktselskap || erLeveringAvOss;
        // Automatisk forberedt (s90-20261104-x, Henrik 4.11): ordren gikk selv til "Klar for
        // henting" med fraktselskap valgt, så databasen har alt markert raden som klar for
        // bekreftelse (frakt_forberedt_at) - trenger bare ÉTT trykk her for faktisk sending,
        // samme dialog som før, bare forhåndsutfylt. Ren visningsmarkering (gul/puls), ingen
        // egen knapp - klikket er identisk med "Bestill" ellers.
        const erForberedtVenterBekreft = !!rad.fraktForberedtAt && !rad.bestiltFrakt;
        const bestillTitel = manglerChassis ? 'Krever chassis.nr' : (erLeveringAvOss ? 'Ingen bestilling nødvendig - Salmakern leverer selv' : (!rad.fraktselskap ? 'Velg fraktselskap først' : erForberedtVenterBekreft ? 'Automatisk forberedt da ordren ble Klar for henting - trykk for å bekrefte og sende' : (erHenterSelv ? 'Varsle kontaktperson om at bilen er klar for henting' : 'Send fraktbestilling på e-post')));
        const hentetTitel = rad.hentetVarslet ? 'Kontaktpersonen er varslet om at bilen er hentet' : 'Ikke varslet ennå - e-posten sendes automatisk når ordren settes til Hentet';
        // Rødt rundt knappen før den er trykket, grønt etter - bedt om av Henrik
        // 2026-09-30, samme farger som resten av appen bruker for av/på-tilstander
        // (STATUSER sine egne grønn/rød-par i core.js). Gult (puls) i stedet for rødt når
        // automatikken venter på bekreftelse - skal skille seg synlig fra "ingenting gjort ennå".
        const knappFarge = trykket => trykket ? 'border-color:#22c55e;color:#86efac' : 'border-color:#ef4444;color:#fca5a5';
        const bestillStil = erForberedtVenterBekreft ? 'border-color:#eab308;color:#fde047;animation:adminArkFraktPuls 1.6s ease-in-out infinite' : knappFarge(rad.bestiltFrakt);
        return `<div style="display:flex;gap:4px;justify-content:center">
          <button class="btn sm" style="padding:3px 7px;font-size:11px;${bestillStil}" ${bestillDisabled?'disabled':''} onclick="adminArkFraktBestill('${chassis}')" title="${bestillTitel}">${erForberedtVenterBekreft?'📧 Bekreft bestilling':'📧 Bestill'}</button>
          ${adminArkVisHentetReserveknapp(rad)
            ? `<button class="btn sm" style="padding:3px 7px;font-size:11px;${knappFarge(false)}" onclick="adminArkVarsleHentetManuelt('${chassis}')" title="Ikke varslet: den automatiske e-posten gikk ikke ut (f.eks. fordi statusen ble satt av en som ikke er admin). Trykk for å sende den nå.">📧 Send hentet-varsel</button>`
            : `<span style="padding:3px 7px;font-size:11px;border:1px solid;border-radius:8px;${knappFarge(rad.hentetVarslet)}" title="${hentetTitel}">${rad.hentetVarslet?'✔ Hentet varslet':'Hentet ikke varslet'}</span>`}
        </div>`;
      }},
    {title:'Merknader', field:'merknader', width: adminArkMaalBredde(data,'merknader','Merknader',90), headerSort:false, hozAlign:'left', editor: kanRedigere ? 'input' : false, rowHandle:true},
    {title:'Utstyr', field:'utstyr', width: adminArkMaalBredde(data,'utstyr','Utstyr',90), headerSort:false, hozAlign:'left', editor: kanRedigere ? 'input' : false, rowHandle:true,
      formatter: cell => esc(cell.getValue()||'')},
    {title:'Flåte', field:'flateVis', minWidth:80, headerSort:false, hozAlign:'center',
      editor: kanRedigere ? 'input' : false, editable: cell => kanRedigere && !cell.getRow().getData()._flateErEkte, rowHandle:true},
    {title:'Vedtak', field:'vedtakVis', minWidth:70, headerSort:false, hozAlign:'center',
      formatter: cell => cell.getValue()==null ? '' : adminArkHakeFormatter(cell),
      editor: kanRedigere ? 'list' : false,
      editorParams:{values: ADMIN_ARK_VEDTAK_VERDIER},
      editable: cell => kanRedigere && cell.getRow().getData()._erOrdre, rowHandle:true},
    {title:'Time bekreftet', field:'timeBekreftetVis', width: adminArkMaalBredde(data,'timeBekreftetVis','Time bekreftet',115), headerSort:false, hozAlign:'center', editor: kanRedigere ? 'input' : false,
      cssClass:'admin-ark-slippmal admin-ark-tb-celle',
      formatter: (cell, params, onRendered) => {
        const verdi = esc(cell.getValue() || '');
        onRendered(() => {
          const el = cell.getElement();
          if (!kanRedigere || !verdi) return;
          el.style.cursor = 'grab';
          el.title = 'Klikk og dra ned på Ventende timer for å sette tilbake til uavklart';
          el.addEventListener('mousedown', e => {
            e.preventDefault();
            tbStartFlytting(e, cell);
          });
        });
        return verdi;
      }
    },
    {title:'Ventende timer', field:'ventendeTimer', minWidth:100, headerSort:false, hozAlign:'center', editor: kanRedigere ? 'input' : false,
      cssClass:'admin-ark-vt-celle',
      formatter: (cell, params, onRendered) => {
        const verdi = esc(cell.getValue() || '');
        const radIdx = cell.getRow().getPosition();
        onRendered(() => {
          const el = cell.getElement();
          if (!kanRedigere || !verdi) return;
          el.title = 'Klikk og dra nedover for å markere flere rader. Klikk og dra en markert celle over på Time bekreftet for å bekrefte.';

          // Som i Excel: klikk-og-dra på en UMARKERT celle starter en ny markering
          // (dra nedover for å ta med flere rader). Klikk-og-dra på en celle som
          // ALLEREDE er markert flytter/bekrefter i stedet.
          el.addEventListener('mousedown', e => {
            if (vtMerking.rader.has(radIdx)) { vtStartFlytting(e); return; }
            // Uten dette starter nettleseren sin egen tekstmarkering (blå highlight) når
            // man drar over teksten, som ellers hindrer mouseenter-basert merking under.
            e.preventDefault();
            vtMerking = { aktiv:true, startIdx:radIdx, rader:new Set([radIdx]), fikkDrag:false };
            vtMerkOppdaterVisning();
          });
          el.addEventListener('mouseenter', () => {
            if (!vtMerking.aktiv) return;
            vtMerking.fikkDrag = true;
            const alleIdx = adminArkTable.getRows().map(r => r.getPosition());
            const fraPos = alleIdx.indexOf(vtMerking.startIdx);
            const tilPos = alleIdx.indexOf(radIdx);
            if (fraPos === -1 || tilPos === -1) return;
            const [lav, hoy] = fraPos <= tilPos ? [fraPos, tilPos] : [tilPos, fraPos];
            vtMerking.rader = new Set(alleIdx.slice(lav, hoy + 1));
            vtMerkOppdaterVisning();
          });
        });
        return verdi ? `<span style="user-select:none;-webkit-user-select:none">${verdi}</span>` : '';
      }
    }
  ].map(k => ({...k, headerHozAlign:'center'}));

  // Setter en eksplisitt pixel-bredde på selve tabell-boksen (summen av kolonnene, pluss
  // litt slingring for kantlinjer/scrollbar) - ellers strekker boksen seg over hele
  // vinduet selv om innholdet (fitData) stopper mye tidligere.
  // Er summen av kolonnene bredere enn det som faktisk er plass til i vinduet, caper vi
  // boksens bredde til det synlige - da får boksen sin EGEN vannrette scrollbar (overflow:
  // auto er allerede satt) med de frosne kolonnene liggende fast, i stedet for at siste
  // kolonne (Ventende timer) rett og slett havner utenfor skjermen og blir usynlig.
  // Kolonner med variabel tekstlengde (Forhandler, Kontaktperson, Chassis.nr osv.) har
  // fått sin "width" forhåndsberegnet av adminArkMaalBredde() over, basert på HELE
  // datasettet - IKKE Tabulators egen fitData-tilpasning, som kun måler rader som faktisk
  // er tegnet til DOM-en (upålitelig med virtuell rad-rendering, se kommentaren ved
  // adminArkMaalBredde). Summen her er derfor allerede nøyaktig.
  const totalKolonneBredde = kolonner.reduce((sum, k) => sum + (k.width || k.minWidth || 100), 0);
  const arkElForBredde = document.getElementById('adminArkTabell');
  const tilgjengeligBredde = window.innerWidth - arkElForBredde.getBoundingClientRect().left - 24;
  arkElForBredde.style.width = adminArkManuellBredde || Math.min(totalKolonneBredde + 20, Math.max(400, tilgjengeligBredde)) + 'px';

  // Etter at Tabulator faktisk har bygget og målt kolonnene (fitData tilpasser bredden på
  // de "auto"-kolonnene til det virkelige innholdet), korrigerer vi boksbredden til det den
  // EGENTLIG trenger - slik at arket utvider seg for å vise lange navn fullt ut, ikke "BOS Jes...".
  function adminArkOppdaterTabellBredde() {
    if (adminArkManuellBredde) { arkElForBredde.style.width = adminArkManuellBredde; return; }
    // .tabulator-header scroller i takt med selve tabellkroppen og er derfor alltid begrenset
    // til boksens SYNLIGE bredde - .tabulator-tableholder sitt scrollWidth er det som faktisk
    // viser hvor bred hele det virkelige innholdet (alle kolonnene) er.
    const holder = arkElForBredde.querySelector('.tabulator-tableholder');
    const naturligBredde = (holder ? holder.scrollWidth : totalKolonneBredde) + 20;
    const naaTilgjengelig = window.innerWidth - arkElForBredde.getBoundingClientRect().left - 24;
    arkElForBredde.style.width = Math.min(naturligBredde, Math.max(400, naaTilgjengelig)) + 'px';
  }

  // Rettet 4.11 (s08-058, funnet i ekte bruk 1.11): en vanlig re-rendring (f.eks. rett etter at et
  // chassisnummer nettopp ble lagret, se cellEdited under) bygger HELE tabellen på nytt (destroy +
  // new Tabulator), som alltid starter med scrollTop 0 - uavhengig av scrollTilBunn-fristen over, som
  // bare styrer om den TVINGES til bunnen. Uten dette hoppet arket til toppen etter hver lagring, så
  // neste klikk på samme skjermposisjon traff en annen rad. Fanges opp FØR destroy, gjenopprettes i
  // tableBuilt/renderComplete under (samme to steder scroll-til-bunn gjør det, av samme grunn).
  const forrigeScrollTop = (!scrollTilBunn && adminArkTable) ? document.getElementById('adminArkTabell')?.querySelector('.tabulator-tableholder')?.scrollTop : null;
  if (adminArkTable) { adminArkTable.destroy(); adminArkTable = null; }
  // Den FØRSTE raden i "Vist på biltilsynet og videre"-gruppen (data er allerede sortert
  // gruppe-først over) får en oransje skillelinje over seg i rowFormatter under - samme
  // oransje farge som selve "Vist på biltilsynet"-statusen ellers i appen (STATUSER i
  // core.js), og samme idé som den håndtegnede streken i Henriks eksisterende Excel-ark (en
  // ren linje, ingen tekst på selve streken der heller - se adminArkOppdaterSkjultAntall()
  // for forklaringsteksten i verktøylinjen). Nøkkelen (ikke radens INDEKS) brukes siden
  // rowFormatter kalles per rad uavhengig av rekkefølge på nye render. Bevisst INGEN
  // flytende tekst-etikett på selve streken: en slik etikett som stikker opp OVER radens
  // egen boks (negativ top) ble skåret av/dekket av raden over i Tabulators virtuelle DOM
  // (sett i nettleser 2026-12-28, uavhengig av z-index - radene får en egen stabling per
  // rad som ikke garanterer at en senere rad alltid tegnes over en tidligere i akkurat dette
  // tilfellet).
  const forsteVistRad = data.find(adminArkErVistGruppe);
  const forsteVistNoekkel = forsteVistRad ? (forsteVistRad._ordreId || forsteVistRad._arkId) : null;
  adminArkTable = new Tabulator('#adminArkTabell', {
    data,
    layout: 'fitData',
    columns: kolonner,
    // Rekkefølgen er nå fast (sortert etter Time bekreftet, se radDataFraAdminArk) - en
    // dra-og-slipp-flytting av en rad ville bare bli overstyrt tilbake med én gang av
    // sorteringen igjen, så selve dra-funksjonen er skrudd av i stedet for å la den virke
    // ødelagt (Henrik 2026-09-18).
    movableRows: false,
    clipboard: true,
    clipboardPasteAction: 'update',
    placeholder: 'Ingen ordre for ' + adminArkAar,
    rowFormatter: row => {
      const rad = row.getData();
      const el = row.getElement();
      const noekkel = rad._ordreId || rad._arkId;
      el.style.borderTop = (forsteVistNoekkel && noekkel === forsteVistNoekkel) ? '3px solid #f97316' : '';
      // Fri fargevelger per celle (Henrik 2026-12-28, se adminArkApneFargevalg).
      const farger = rad.tekstFarger;
      if (farger && Object.keys(farger).length) {
        row.getCells().forEach(cell => {
          const felt = cell.getField();
          if (felt && farger[felt]) cell.getElement().style.color = farger[felt];
        });
      }
    }
  });

  // Tabulator bygger radene asynkront - et snapshot tatt rett etter new Tabulator(...)
  // kan derfor bli tomt. tableBuilt garanterer at radene faktisk finnes når vi leser dem.
  // De eldste/historiske radene ligger øverst, det aktive/nyeste nederst - så man skal
  // starte nederst og bla oppover ved behov, ikke måtte scrolle forbi alt det historiske
  // hver gang man åpner Admin-siden. Kun ved selve sidenavigeringen (showPage), ikke ved
  // vanlige re-renderinger (sanntidsoppdatering fra andre) - det ville revet bort
  // scroll-posisjonen til noen som står midt i og redigerer. Bruker Tabulator sin egen
  // scrollToRow() (ikke rå scrollTop) siden virtual-DOM-rendringen ellers kan tilbakestille
  // en manuell scrollTop-endring når den justerer synlig rad-vindu i etterkant.
  // Hopper over de tomme reserve-radene helt nederst - lander på den siste raden som
  // FAKTISK har innhold, ikke på en blank rad (visnings-formen har andre feltnavn enn
  // S.adminArk sin adminArkErTomRad(), derfor egen sjekk her).
  function adminArkVisningRadErTom(r) {
    return !r.chassisNr && !r.forhandler && !r.kontaktperson && !r.mottatt && !r.papirer &&
           !r.dokumenter && !r.fraktselskap && !r.bestiltFrakt && !r.utstyr && !r.merknader && !r.flateVis && !r.timeBekreftet && !r.ventendeTimer;
  }
  function scrollAdminArkTilBunn() {
    const rader = adminArkTable.getRows();
    let mal = null;
    for (let i = rader.length - 1; i >= 0; i--) {
      if (!adminArkVisningRadErTom(rader[i].getData())) { mal = rader[i]; break; }
    }
    if (!mal) mal = rader[rader.length - 1];
    if (mal) adminArkTable.scrollToRow(mal, 'bottom', false).catch(()=>{});
  }
  // scrollTilBunn skal KUN gjelde den korte oppstarts-vinden rett etter at man navigerer
  // inn på siden - IKKE resten av tabellens levetid. Uten denne tidsgrensen ville f.eks.
  // uendelig-scroll-påfyllingen (som også trigger renderComplete) blitt tvangsscrollet
  // til bunnen på nytt hver gang, som igjen utløser "nær bunnen" på nytt, som legger til
  // flere rader, som scroller igjen... en evig løkke som så ut som siden "scrollet av seg selv".
  const scrollTilBunnFrist = scrollTilBunn ? Date.now() + 1500 : 0;
  adminArkTable.on('tableBuilt', () => {
    adminArkOppdaterVentendeTimerSnapshot();
    adminArkOppdaterTabellBredde();
    adminArkKobleFargevalgKontekstmeny();
    const boksForKryss = document.getElementById('adminArkSkjulFerdigeBoks');
    if (boksForKryss) boksForKryss.checked = adminArkSkjulFerdige;
    adminArkOppdaterFilter();
    if (Date.now() < scrollTilBunnFrist) scrollAdminArkTilBunn();
    else if (forrigeScrollTop != null) {
      const nyHolder = document.getElementById('adminArkTabell')?.querySelector('.tabulator-tableholder');
      if (nyHolder) nyHolder.scrollTop = forrigeScrollTop;
    }
    // "Uendelig" scroll nedover (som Excel) - fyller på 10 nye tomme rader hver gang man
    // nærmer seg bunnen av det som faktisk er lastet, i stedet for en fast øvre grense.
    // Ny lytter må settes på hver gang siden hele tabellen (og dermed elementet) bygges på
    // nytt fra bunnen av ved en full re-rendring. Selve sjekken er rAF-throttlet - scroll-
    // eventet fyrer svært ofte (mange ganger per sekund under en dra-bevegelse), og
    // scrollHeight/clientHeight tvinger frem en layout-beregning hver gang de leses, så å
    // gjøre det på HVERT event ga merkbar hakking i selve scrollingen på et stort ark.
    // Med rAF gjøres sjekken maks én gang per skjermoppdatering i stedet.
    const holder = document.getElementById('adminArkTabell')?.querySelector('.tabulator-tableholder');
    if (holder && kanRedigere) {
      let rafPlanlagt = false;
      holder.addEventListener('scroll', () => {
        if (rafPlanlagt) return;
        rafPlanlagt = true;
        requestAnimationFrame(() => {
          rafPlanlagt = false;
          if (holder.scrollTop + holder.clientHeight >= holder.scrollHeight - 300) {
            adminArkLeggTilFlereReserveRader(10);
          }
        });
      }, { passive: true });
    }
  });
  // De auto-brede kolonnene (Forhandler/Kontaktperson/Fraktselskap/Merknader) kan trenge
  // MER enn én layout-runde før Tabulator har regnet ut sin endelige, innholds-tilpassede
  // bredde - tableBuilt alene var for tidlig. renderComplete fyrer på nytt hver gang
  // Tabulator selv har måttet justere rad/kolonne-mål videre, så vi korrigerer boksbredden
  // igjen der - trygt å kalle flere ganger, den regner bare ut på nytt fra faktiske DOM-mål.
  // Samme grunn til at scroll-til-bunn gjentas her (innenfor fristen) - virtual-DOM-
  // justeringen kan ellers rekke å skyve synlig rad-vindu tilbake til toppen etter tableBuilt.
  adminArkTable.on('renderComplete', () => {
    adminArkOppdaterTabellBredde();
    if (Date.now() < scrollTilBunnFrist) scrollAdminArkTilBunn();
    else if (forrigeScrollTop != null) {
      const nyHolder = document.getElementById('adminArkTabell')?.querySelector('.tabulator-tableholder');
      if (nyHolder) nyHolder.scrollTop = forrigeScrollTop;
    }
  });

  adminArkTable.on('cellEdited', cell => {
    if (!adminArkSisteTastVarEnter) return;
    adminArkSisteTastVarEnter = false;
    const felt = cell.getField();
    const posNaa = cell.getRow().getPosition();
    const nesteRad = adminArkTable.getRows().find(r => r.getPosition() === posNaa + 1);
    const nesteCelle = nesteRad?.getCell(felt);
    if (nesteCelle) setTimeout(() => nesteCelle.edit(true), 0);
  });

  adminArkTable.on('cellEdited', cell => {
    const felt = cell.getField();
    const rad = cell.getRow().getData();

    // Forhandler/Kontaktperson/Chassis.nr er kun redigerbare for LØSE rader (kunLose i
    // kolonnedefinisjonen) - for en rad som kommer fra en ekte ordre er disse hentet FRA
    // ordren og skal ikke kunne endres herfra. `editable`-innstillingen hindrer vanlig
    // klikk-og-skriv-redigering, men lim inn (Ctrl+V, clipboardPasteAction:'update' lenger
    // opp) går via `editable` i det hele tatt - Tabulator kaller cell.setValue() direkte
    // uansett, som fortsatt trigger cellEdited og ville lagret endringen. Derfor en egen
    // sjekk her, ikke bare i kolonnedefinisjonen.
    if (['forhandler', 'kontaktperson', 'chassisNr'].includes(felt) && rad._erOrdre) {
      cell.restoreOldValue();
      return;
    }

    if (felt === 'flateVis') {
      if (rad._flateErEkte) { cell.restoreOldValue(); return; }
      if (!rad.chassisNr) { visToast('Denne raden mangler chassisnummer og kan ikke lagres'); cell.restoreOldValue(); return; }
      adminArkLagreFelter(rad, { flateHypotetisk: cell.getValue() || '' });
      return;
    }

    // Fullmakt og Vedtak har ingen egen admin_ark-kolonne - de speiler o.fullmakt/
    // o.godkjentBiltilsyn direkte, og er derfor kun redigerbare for rader som faktisk
    // tilhører en ordre (kolonnedefinisjonens `editable` hindrer vanlig redigering av løse
    // rader, men lim inn går utenom det - se tilsvarende kommentar over for chassisNr).
    if (felt === 'fullmaktVis') {
      if (!rad._erOrdre) { cell.restoreOldValue(); return; }
      sf(rad._ordreId, 'fullmakt', cell.getValue());
      return;
    }
    if (felt === 'vedtakVis') {
      if (!rad._erOrdre) { cell.restoreOldValue(); return; }
      settGodkjentBiltilsyn(rad._ordreId, cell.getValue() === 'gronn');
      return;
    }

    // Utstyr sendes inn som egen linje i den matchede ordrens "Utstyr - Skal ha etter
    // visning" - den forrige verdien (rad.utstyr, FØR denne redigeringen) fjernes og
    // erstattes med den nye, uten å røre annen fritekst i feltet. Krever et chassisnummer
    // (som de fleste andre feltene) - uten en ordre å synke mot lagres teksten bare lokalt.
    if (felt === 'utstyr') {
      if (!rad.chassisNr) { visToast('Denne raden mangler chassisnummer og kan ikke lagres'); cell.restoreOldValue(); return; }
      const nyVerdi = (cell.getValue()||'').trim();
      // cell.getOldValue() - IKKE rad.utstyr - siden Tabulator allerede har oppdatert
      // radens data til den NYE verdien på dette tidspunktet (det er jo poenget med
      // cellEdited). rad.utstyr ville da vært identisk med nyVerdi, og aldri funnet den
      // forrige linja som skal fjernes.
      const gammelVerdi = (cell.getOldValue()||'').trim();
      const o = S.ordrer.find(x => !erLeveranse(x) && !erKunEkstrautstyr(x) && samsvarerChassis(x.chassis, rad.chassisNr));
      if (o) adminArkSyncUtstyr(o, gammelVerdi, nyVerdi);
      adminArkLagreFelter(rad, { utstyr: nyVerdi });
      return;
    }

    if (felt === 'timeBekreftetVis') {
      if (!rad.chassisNr) { visToast('Denne raden mangler chassisnummer og kan ikke lagres'); cell.restoreOldValue(); return; }
      const tekst = (cell.getValue()||'').trim();
      if (!tekst) { adminArkLagreFelter(rad, {timeBekreftet:'', timeBekreftetTid:'', timeBekreftetSted:''}); return; }
      const tolket = parseTimeBekreftetTekst(tekst);
      if (!tolket) { visToast('Ugyldig format - skriv f.eks. 07.08 - 09:00 Skien'); cell.restoreOldValue(); return; }
      // Normaliserer visningen (f.eks. "7.8-9:00 skien" -> "07.08 - 09:00 skien") uten et
      // fullt gjenoppbygg av tabellen. Bruker row.update (ikke cell.setValue) - det siste
      // trigger et nytt cellEdited-kall og ender i en unødvendig dobbel-lagring.
      adminArkLagreFelter(rad, {timeBekreftet: tolket.dato, timeBekreftetTid: tolket.tid, timeBekreftetSted: tolket.sted})
        .then((lagret) => { if (lagret) cell.getRow().update({ timeBekreftetVis: fmtTimeBekreftetVis(tolket.dato, tolket.tid, tolket.sted) }); });
      return;
    }

    if (!ADMIN_ARK_EDITERBARE_FELT.includes(felt)) return;
    // Ventende timer skal kunne fylles inn på en fri rad UTEN at bilen/chassis-nummeret
    // er kjent ennå - det er jo poenget med en "ventende" (uavklart) time. De andre
    // feltene krever fortsatt chassis-nr (eller er selve identifikasjonsfeltene).
    const KREVER_IKKE_CHASSIS = new Set(['chassisNr', 'forhandler', 'kontaktperson', 'ventendeTimer']);
    if (!KREVER_IKKE_CHASSIS.has(felt) && !rad.chassisNr) {
      visToast('Denne raden mangler chassisnummer og kan ikke lagres');
      cell.restoreOldValue();
      return;
    }
    // Chassis-nr normaliseres til store bokstaver UTEN mellomrom/bindestrek med en gang det
    // skrives inn - samme normalisering som portal_koble_bestilling bruker på CHASSIS (se
    // migrasjonen). samsvarerChassis() tåler bare ulik store/små bokstaver og ytre mellomrom,
    // IKKE indre mellomrom/bindestrek - uten denne normaliseringen her kunne en portal-koblet
    // ordre (chassis normalisert av SQL-funksjonen) og admin_ark-raden (rå tekst) ende med to
    // ulike strenger som aldri matcher hverandre igjen (s90-20261101-1, funnet av portal-økta).
    // Bruker row.update (ikke cell.setValue) for visnings-normaliseringen - det siste ville
    // trigget et nytt cellEdited-kall.
    const verdi = felt === 'chassisNr' ? (cell.getValue()||'').replace(/[\s-]/g, '').toUpperCase() : cell.getValue();
    adminArkLagreFelter(rad, {[felt]: verdi})
      .then((lagret) => {
        // Rettet 4.11 (s08-058): en mislykket lagring (nettfeil) skal aldri trigge limet under
        // (automatisk ordreopprettelse for et nytt chassisnummer, knapp-reformatering) - raden i
        // admin_ark fikk jo aldri den nye verdien. visToast('Kunne ikke lagre: ...') er allerede
        // vist av adminArkLagreFelter selv.
        if (!lagret) return;
        // "Frakt-e-post"-kolonnen (Bestill-knappen) leser fraktselskap/bestiltFrakt fra
        // raden sin i formatteren sin, men Tabulator tegner ikke den kolonnen på nytt bare
        // fordi EN ANNEN celle i raden endret verdi - uten dette ble "Bestill"-knappen
        // stående grået ut helt til noe annet (f.eks. et realtime-oppdatering) tilfeldigvis
        // tegnet raden på nytt, selv om fraktselskap faktisk var valgt (meldt av Henrik).
        if (felt === 'fraktselskap' || felt === 'bestiltFrakt') cell.getRow().reformat();
        if (felt !== 'chassisNr') return;
        if (verdi !== cell.getValue()) cell.getRow().update({ chassisNr: verdi });
        // _fraktKnapper-formatteren leser også rad.chassisNr ("Krever chassis.nr") - uten
        // dette eksplisitte reformat()-kallet ble knappene stående igjen i sin FORRIGE
        // tilstand (inkl. det gamle chassisnummeret bakt inn i onclick) når noen TØMTE
        // feltet helt (den betingede renderAdminArk() under kjører kun når et NYTT
        // chassisnummer settes, ikke når et gammelt fjernes) - funnet 2026-10-22.
        cell.getRow().reformat();
        // Løs rad (ingen ordre ennå) som nettopp fikk et chassis-nr - oppretter automatisk en ny
        // ordre ("På vei") for den. Sjekker FØRST om raden er tilknyttet en portal-bestilling
        // (s90-20261101-1, se adminArkKobleChassisTilPortalHvisAktuelt()); er den IKKE det (det
        // vanlige), faller den tilbake til den opprinnelige, uendrede veien.
        if (verdi && !rad._erOrdre) {
          adminArkKobleChassisTilPortalHvisAktuelt(rad, verdi).then(({ tilknyttet }) => {
            if (!tilknyttet) adminArkOpprettOrdreForChassis(rad, verdi);
            renderAdminArk();
          });
        }
      });
  });

  adminArkTable.on('rowMoved', () => {
    if (!kanRedigere) return;
    adminArkPersisterRekkefolge(adminArkVentendeTimerPerPosisjon);
  });
}
