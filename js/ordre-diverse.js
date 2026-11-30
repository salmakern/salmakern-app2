// ════════════════════════════════════════════════════
// DRIVSTOFF-SATSER
// ════════════════════════════════════════════════════
function toggleDsVerdi() {
  const type = document.getElementById('dsType')?.value;
  const wrap = document.getElementById('dsVerdiWrap');
  const lbl  = document.getElementById('dsVerdiLbl');
  if (!wrap) return;
  if (type==='uten_moms' || type==='uten_mva' || type==='bos') { wrap.style.display='none'; return; }
  wrap.style.display='block';
  lbl.textContent = type==='prosent_rabatt'
    ? 'Prosent rabatt (f.eks. 10 = 10% trekk)'
    : type==='kr_rabatt'
    ? 'Kr-trekk per liter (f.eks. 2,00)'
    : 'Verdi';
}

function lagreDrivstoffSats() {
  const navn  = document.getElementById('dsNavn').value.trim();
  const type  = document.getElementById('dsType').value;
  const verdi = parseFloat(document.getElementById('dsVerdi').value)||0;
  if (!navn) { alert('Navn er påkrevd'); return; }
  const ingenVerdi = ['uten_moms','uten_mva','bos'].includes(type);
  if (!ingenVerdi && !verdi) { alert('Verdi er påkrevd'); return; }
  S.drivstoffSatser.push({id:'ds'+(++S.nextId), navn, type, verdi});
  saveDrivstoffSatser();
  closeModal('nyDrivstoffSats');
  ['dsNavn','dsVerdi'].forEach(i=>{ const el=document.getElementById(i); if(el) el.value=''; });
  renderDrivstoffSatser();
}

function slettDrivstoffSats(id) {
  if (!confirm('Slette denne satsen?')) return;
  S.drivstoffSatser = S.drivstoffSatser.filter(s=>s.id!==id);
  saveDrivstoffSatser();
  renderDrivstoffSatser();
}

function renderDrivstoffSatser() {
  const el = document.getElementById('drivstoffSatsListe'); if(!el) return;
  if (!S.drivstoffSatser.length) { el.innerHTML='<div class="muted small">Ingen satser lagt inn ennå</div>'; return; }
  const typeNavn = {kr_rabatt:'Kr-trekk',prosent_rabatt:'% rabatt',uten_moms:'Uten MVA (÷1,25)',uten_mva:'Uten Mva (×0,8)',bos:'BOS'};
  el.innerHTML = S.drivstoffSatser.map(s=>`
    <div class="box" style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:8px">
      <div>
        <b>${esc(s.navn)}</b>
        <span class="pill" style="font-size:11px;margin-left:4px">${esc(typeNavn[s.type]||s.type)}</span>
        <div class="small muted" style="margin-top:3px">
          ${s.type==='kr_rabatt'?`–${s.verdi} kr/L`:s.type==='prosent_rabatt'?`–${s.verdi}%`:s.type==='uten_moms'?'÷1,25':s.type==='uten_mva'?'×0,8 (–20%)':s.type==='bos'?'(×0,8)÷0,97':''}
        </div>
      </div>
      <button onclick="slettDrivstoffSats('${s.id}')" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:18px;padding:0">✕</button>
    </div>`).join('');
}

// Reisetid pr. kontrollstasjon (s90-...: 11.11, Henrik valgte selv å fylle inn reisetider
// manuelt per stasjonsnavn, fremfor automatisk kart-oppslag). Samme lagre/slett/render-
// mønster som drivstoffSatser over. Brukes av supabase/functions/send-push sin
// paaminnelser_sjekk til å erstatte den faste 30-minutters-grensen for «Time på
// biltilsynet» når stedet (tid_biltilsynet_sted) matcher et registrert navn (case-
// insensitivt, trimmet). Ukjente/uregistrerte stasjonsnavn faller tilbake på 30 min.
function lagreBiltilsynReisetid() {
  const sted = document.getElementById('brSted').value.trim();
  const minutter = parseInt(document.getElementById('brMinutter').value, 10);
  if (!sted) { alert('Stasjonsnavn er påkrevd'); return; }
  if (!minutter || minutter < 1) { alert('Reisetid (minutter) er påkrevd og må være minst 1'); return; }
  S.biltilsynReisetider = (S.biltilsynReisetider||[]).filter(r => r.sted.toLowerCase() !== sted.toLowerCase());
  S.biltilsynReisetider.push({id:'br'+(++S.nextId), sted, minutter});
  saveBiltilsynReisetider();
  closeModal('nyBiltilsynReisetid');
  ['brSted','brMinutter'].forEach(i=>{ const el=document.getElementById(i); if(el) el.value=''; });
  renderBiltilsynReisetider();
}

function slettBiltilsynReisetid(id) {
  if (!confirm('Slette denne reisetiden?')) return;
  S.biltilsynReisetider = (S.biltilsynReisetider||[]).filter(r=>r.id!==id);
  saveBiltilsynReisetider();
  renderBiltilsynReisetider();
}

function renderBiltilsynReisetider() {
  const el = document.getElementById('biltilsynReisetiderListe'); if(!el) return;
  const liste = (S.biltilsynReisetider||[]).slice().sort((a,b)=>a.sted.localeCompare(b.sted,'no'));
  if (!liste.length) { el.innerHTML='<div class="muted small">Ingen reisetider lagt inn ennå - alle stasjoner bruker 30 minutter</div>'; return; }
  el.innerHTML = liste.map(r=>`
    <div class="box" style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:8px">
      <div>
        <b>${esc(r.sted)}</b>
        <div class="small muted" style="margin-top:3px">${Number(r.minutter)} min før timen</div>
      </div>
      <button onclick="slettBiltilsynReisetid('${r.id}')" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:18px;padding:0">✕</button>
    </div>`).join('');
}

function beregnDrivstoffHTML(df, innhold=false) {
  if (!df) return '';
  const literpris = parseFloat(df.literpris)||0;
  const liter     = parseFloat(df.liter)||0;
  const sats      = (S.drivstoffSatser||[]).find(s=>s.id===df.satsId);
  if (!literpris && !liter && !sats) return innhold ? '' : `<div id="drivstoffBeregning_" style="margin-top:10px"></div>`;

  const totalpumpe = literpris * liter;
  let kundeLiterpris = literpris;
  let forklaring = '';
  if (sats) {
    if (sats.type==='kr_rabatt')       { kundeLiterpris = literpris - parseFloat(sats.verdi||0); forklaring=`–${sats.verdi} kr/L rabatt`; }
    if (sats.type==='prosent_rabatt')  { kundeLiterpris = literpris * (1 - parseFloat(sats.verdi||0)/100); forklaring=`–${sats.verdi}% rabatt`; }
    if (sats.type==='uten_moms')       { kundeLiterpris = literpris/1.25; forklaring='Uten MVA (÷1,25)'; }
    // bakoverkompatibilitet med gamle satser
    if (sats.type==='prosent')         { kundeLiterpris = literpris*(parseFloat(sats.verdi||100)/100); forklaring=`${sats.verdi}% av pumpepris`; }
    if (sats.type==='fast_pris')       { kundeLiterpris = parseFloat(sats.verdi||0); forklaring=`Fast ${sats.verdi} kr/L`; }
    if (kundeLiterpris < 0) kundeLiterpris = 0;
  }
  const kundetotal   = kundeLiterpris * liter;
  const besparelse   = totalpumpe - kundetotal;
  const kr = n => n.toLocaleString('no-NO',{minimumFractionDigits:2,maximumFractionDigits:2});

  const html = `
    <div style="background:#0f0f12;border:1px solid #27272a;border-radius:12px;padding:12px;margin-top:10px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        ${literpris?`<div class="small muted">Pumpepris</div><div class="small" style="text-align:right">${kr(literpris)} kr/L</div>`:''}
        ${liter?`<div class="small muted">Antall liter</div><div class="small" style="text-align:right">${kr(liter)} L</div>`:''}
        ${totalpumpe?`<div class="small muted">Totalt ved pumpe</div><div class="small" style="text-align:right;font-weight:700">${kr(totalpumpe)} kr</div>`:''}
        ${sats?`<div class="small muted">Sats</div><div class="small" style="text-align:right;color:#fde68a">${esc(sats.navn)}${forklaring?' · '+esc(forklaring):''}</div>`:''}
        ${sats&&liter?`<div class="small muted">Kundepris per liter</div><div class="small" style="text-align:right">${kr(kundeLiterpris)} kr/L</div>`:''}
        ${sats&&liter?`<div class="small muted" style="font-weight:700">Kundepris totalt</div><div style="text-align:right;font-weight:800;font-size:15px;color:#86efac">${kr(kundetotal)} kr</div>`:''}
        ${sats&&besparelse>0?`<div class="small muted">Besparelse</div><div class="small" style="text-align:right;color:#a1a1aa">–${kr(besparelse)} kr</div>`:''}
      </div>
    </div>`;
  if (innhold) return html;
  return `<div id="drivstoffBeregning_">${html}</div>`;
}
function su(id,f,val) {
  const o = S.ordrer.find(x=>x.id===id); if(!o) return;
  // Endres selve "skal ha etter visning"-teksten etter at den er bekreftet, er den gamle
  // bekreftelsen ikke lenger gyldig - krev en ny (bedt om av Henrik 2026-10-08). Bygger
  // detaljvisningen på nytt KUN i dette tilfellet (feltet endres uansett først ved blur,
  // ikke per tastetrykk, så det forstyrrer ikke skriving) slik at bekreft-kortet faktisk
  // viser seg som ubekreftet igjen med en gang.
  if (f==='skalHa' && o.utstyr.skalHaBekreftet && o.utstyr.skalHa!==val) {
    o.utstyr.skalHaBekreftet=false;
    o.utstyr[f]=val; save(id); buildOrdreDetail();
    return;
  }
  o.utstyr[f]=val; save(id);
}
// Velges Hengerfeste, skal artikkelnummeret til hengerfestet (521 - "Montering av
// tillhengerfeste" i Fiken sin produktliste, rettet fra 526 til 521 2026-09-24) rett inn
// i Fiken-faktureringen - IKKE i "Utstyr - Skal ha etter visning" som tidligere (bedt om
// av Henrik 2026-09-24: fakturalinjen skal legges direkte i o.fikenLinjer, samme mønster
// som oppdaterFikenLinjeForOppskrift() allerede bruker for Ekstra utstyr-oppskrifter).
function settHengerfeste(id, val) {
  su(id, 'hengerfeste', val);
  oppdaterFikenLinjeForOppskrift('521', val === 'hengerfeste');
  oppdaterHengerfesteNrVisning(id);
}

// ════════════════════════════════════════════════════
// ORDRE ACTIONS
// ════════════════════════════════════════════════════
// "Ansatte på ordren" lar bevisst FLERE ansatte melde seg på samme ordre samtidig, hver i
// sin egen nettleserøkt - meldPaa()/meldAv() skriver nå ansatteSignert atomisk via
// oppdater_ordre_ansatt_signert() (radlås i databasen, se migrasjonen 20261022180000) i
// stedet for den generelle save() (full-rad-upsert fra nettleserens lokale kopi), som kunne
// la to påmeldinger tett i tid overskrive hverandre (funnet 2026-10-22, samme rotårsak som
// dokumenter-/fikenLinjer-kappløpet).
// Hvilket tidsfelt (hvis noen) som skal løpe automatisk gitt ordrens NÅVÆRENDE status - se
// migrasjonen 20261023140000 for fasegrensen (bekreftet av Henrik 2026-10-23). KUN Ombygging
// er automatisert - Klargjøring ble bevisst tatt ut igjen samme dag (Henrik: klargjøring kan
// skje på varierende tidspunkter, ikke pålitelig avgrenset til statusen "Vist på
// biltilsynet") og er nå en ren manuell klokke (se startOrdreTimer()/stoppOrdreTimer()),
// uten noen kobling til status eller meldt-på i det hele tatt.
function ordreAktivFase(o) {
  if (o.ordreStatus === 'paabegynt') return 'ordreTimerSessions';
  if (erLeveranse(o) && o.ordreStatus === 'under_arbeid') return 'ordreTimerSessions'; // leveranse: arbeidsklokka går mens den er «Under arbeid»
  return null;
}
function feltTilKolonne(felt) { return felt==='ordreTimerSessions' ? 'ordre_timer_sessions' : 'klargjoring_timer_sessions'; }
function ansattHarApenOrdreSesjon(o, felt, ansattId) {
  return (o[felt]||[]).some(s=>s.ansattId===ansattId && !s.stopp);
}
// Finner andre ordre hvor denne ansatte har en gående klokke (glemt å melde seg av) - brukt
// til å melde dem automatisk av derfra når de melder seg på en NY bil, slik at samme person
// aldri får tid tikkende på to biler samtidig (bedt om av Henrik 2026-10-23).
// Også en ordre jeg ennå er meldt på i en tidtatt fase uten en åpen økt (klokka ble stoppet av utstempling eller opprydding, men påmeldingen står): melder jeg meg på en ny bil FØR jeg stempler inn, er det den nye
// jeg jobber på, og ellers ville innstemplingen siden startet klokke på BEGGE (gjenopptaMineOrdreKlokkerVedInnstempling starter for alle påmeldte ordrer i fase).
// Den utvidede avmeldingen gjelder BARE når den nye ordren selv står i en tidtatt fase: melder jeg meg på en bil som ennå ikke tidtas (f.eks. Ikke påbegynt), starter ingen klokke der, og jeg skal ikke miste påmeldingen
// på bilen jeg faktisk jobber på.
function finnAndreApneOrdreForAnsatt(unntattOrdreId, ansattId) {
  const nyOrdre = (S.ordrer||[]).find(x => x.id === unntattOrdreId);
  const nyTidtatt = !!(nyOrdre && ordreAktivFase(nyOrdre));
  return (S.ordrer||[]).filter(o => o.id !== unntattOrdreId && (
    ansattHarApenOrdreSesjon(o, 'ordreTimerSessions', ansattId) ||
    ansattHarApenOrdreSesjon(o, 'klargjoringTimerSessions', ansattId) ||
    (nyTidtatt && (o.ansatteSignert||[]).some(a => a.id === ansattId) && !!ordreAktivFase(o))
  ));
}
// Ombygging-klokka (ordreTimerSessions) kan BARE gå for en ansatt som er stemplet inn på lønnsklokka (2026-11-04, «A: reparer dagens» etter at Ismails klokke gikk en hel natt): ellers ble
// tiden en rå klokke uten arbeid bak. Unntatt er ansatte som ikke fører lønn i appen (kan_fore_lonn = false): de kan ikke stemple og ville aldri fått en klokke. Klargjøring er en rent manuell
// klokke og er ikke begrenset. DATABASEN avgjør alene (ansatt_kan_ha_ordreklokke): appen forhåndssjekker bevisst ikke ut fra lokal kopi av stemplingen (den kan være utdatert, f.eks. stemplet inn på en
// annen enhet med Realtime nede), men spør databasen og viser beskjeden når den sier nei.
const IKKE_STEMPLET_BESKJED = 'Du er ikke stemplet inn. Ombygging-klokka går bare mens du er stemplet inn: den starter av seg selv når du stempler inn.';
// Ved manuell start starter ingenting av seg selv (man er kanskje ikke meldt på ordren, eller den står ikke i en fase som tidtas): be om å stemple inn og trykke Start igjen.
// Velger meldingen: har den lokale klokka gått i over 16 t (glemt utstempling), er det den som må ryddes, ikke «stemple inn».
function ikkeStempletBeskjed(manuell) {
  if (typeof timerStart !== 'undefined' && timerStart && Date.now() - timerStart > 16 * 3600000)
    return 'Klokka på Timer-siden har gått i over 16 timer (glemt utstempling?). Stemple ut og inn igjen, så kan Ombygging-klokka gå.';
  return manuell ? IKKE_STEMPLET_MANUELL_BESKJED : IKKE_STEMPLET_BESKJED;
}
const IKKE_STEMPLET_MANUELL_BESKJED = 'Du er ikke stemplet inn. Ombygging-klokka går bare mens du er stemplet inn: stemple inn på Timer-siden og trykk «Start min klokke» igjen.';
// Returnerer true (klokka står i gang), 'ikke_stemplet' (serveren sa nei fordi ansatten ikke er stemplet inn) eller false (annen feil).
async function startOrdreTimerForAnsatt(o, felt, ansattId, ansattNavn, ettForsok) {
  if (!db) { o[felt]=o[felt]||[]; if(!ansattHarApenOrdreSesjon(o,felt,ansattId)) o[felt].push({start:Date.now(),stopp:null,ansattId,ansatt:ansattNavn}); return true; }
  const { data, error } = await db.rpc('oppdater_ordre_timer_sesjon', { p_ordre_id:o.id, p_felt:feltTilKolonne(felt), p_handling:'start', p_ansatt_id:ansattId, p_ansatt:ansattNavn });
  if (error) {
    if (String(error.message||'').includes('IKKE_STEMPLET_INN')) {
      // Min egen klokke går lokalt, men databasen mangler innstemplingen (skrivingen mislyktes): reparer den og prøv ÉN gang til (se reparerManglendeStempling i timer.js).
      if (!ettForsok && me && ansattId === me.id && typeof timerStart !== 'undefined' && timerStart && typeof reparerManglendeStempling === 'function') {
        let reparert = false;
        try { reparert = await reparerManglendeStempling(); } catch (e) { console.error('Kunne ikke reparere stemplingen:', e && e.message); }
        if (reparert) return startOrdreTimerForAnsatt(o, felt, ansattId, ansattNavn, true);
      }
      return 'ikke_stemplet';
    }
    console.error('Kunne ikke starte '+ORDRE_TIMER_LABEL[felt]+'-klokke:', error.message); return false;
  }
  o[felt] = data?.sessions ?? o[felt];
  return true;
}
async function stoppOrdreTimerForAnsatt(o, felt, ansattId, ansattNavn) {
  if (!db) { (o[felt]||[]).forEach(s=>{ if(s.ansattId===ansattId && !s.stopp) s.stopp=Date.now(); }); return; }
  const { data, error } = await db.rpc('oppdater_ordre_timer_sesjon', { p_ordre_id:o.id, p_felt:feltTilKolonne(felt), p_handling:'stopp', p_ansatt_id:ansattId, p_ansatt:ansattNavn });
  if (error) { console.error('Kunne ikke stoppe '+ORDRE_TIMER_LABEL[felt]+'-klokke:', error.message); return; }
  o[felt] = data?.sessions ?? o[felt];
}
async function meldPaa(id) {
  const o = S.ordrer.find(x=>x.id===id);
  if (!o || o.ansatteSignert.find(a=>a.id===me.id)) return;
  for (const annen of finnAndreApneOrdreForAnsatt(id, me.id)) {
    await meldAv(annen.id, {stille:true});
  }
  const ansatt = {id:me.id, navn:me.navn, tid:fmt(new Date())};
  o.ansatteSignert.push(ansatt);
  logChange(o, me.navn+' meldt på');
  buildOrdreDetail();
  if (db) {
    const { data, error } = await db.rpc('oppdater_ordre_ansatt_signert', { p_ordre_id: id, p_ansatt_id: me.id, p_ansatt: ansatt });
    if (error) { console.error('Kunne ikke melde på:', error.message); return; }
    o.ansatteSignert = data || o.ansatteSignert;
  }
  planleggLocalSpeiling();
  // Starter automatisk riktig klokke (Ombygging/Klargjøring) hvis ordren akkurat nå står i
  // en fase som skal tidtas - se ordreAktivFase(). Ingen klokke starter i "dødsonen" eller
  // når ordren allerede er ferdig.
  const felt = ordreAktivFase(o);
  if (felt) {
    // Meldt på uten å være stemplet inn: påmeldingen står, men databasen starter ikke klokka. Den starter når vedkommende stempler inn (gjenopptaMineOrdreKlokkerVedInnstempling).
    const r = await startOrdreTimerForAnsatt(o, felt, me.id, me.navn);
    if (r === 'ikke_stemplet') visToast(ikkeStempletBeskjed(false), 'feil');
    buildOrdreDetail();
  }
}
async function meldAv(id, opts) {
  const stille = opts && opts.stille;
  const o = S.ordrer.find(x=>x.id===id);
  if (!o) return;
  if (!stille && !confirm('Vil du melde deg av denne ordren?')) return;
  o.ansatteSignert = o.ansatteSignert.filter(a=>a.id!==me.id);
  logChange(o, me.navn+' meldt av');
  buildOrdreDetail();
  if (db) {
    const { data, error } = await db.rpc('oppdater_ordre_ansatt_signert', { p_ordre_id: id, p_ansatt_id: me.id, p_ansatt: null });
    if (error) { console.error('Kunne ikke melde av:', error.message); return; }
    o.ansatteSignert = data || o.ansatteSignert;
  }
  planleggLocalSpeiling();
  for (const felt of ['ordreTimerSessions','klargjoringTimerSessions']) {
    if (ansattHarApenOrdreSesjon(o, felt, me.id)) await stoppOrdreTimerForAnsatt(o, felt, me.id, me.navn);
  }
  buildOrdreDetail();
}
// Ordretid er delt i to uavhengige tidtakere på samme ordre - Ombygging (feltet het
// opprinnelig bare "Ordretid" og er nå gjenbrukt som Ombygging-tiden, uendret lagringsform)
// og Klargjøring (nytt, egen kolonne). Alle funksjonene under tar "felt" (hvilket av de to
// session-arrayene på ordren det gjelder) som parameter, slik at begge kan stå og gå
// samtidig uten å påvirke hverandre.
const ORDRE_TIMER_LABEL = { ordreTimerSessions:'Ombygging', klargjoringTimerSessions:'Klargjøring' };
// To eller flere ansatte kan ha hver sin økt gående samtidig på samme ordre (bedt om av
// Henrik 2026-10-23) - "løper" sjekkes derfor PER ansatt (den som ser på siden akkurat nå),
// ikke om NOEN økt i det hele tatt er åpen.
function ordreTimerLoperForMeg(o, felt) {
  return !!me && ansattHarApenOrdreSesjon(o, felt, me.id);
}
function ordreTimerTotalMs(o, felt) {
  const sessions = o[felt]||[];
  const now = Date.now();
  return sessions.reduce((sum,s)=>sum+(s.stopp||now)-s.start, 0);
}
function fmtTime(ms) {
  const h=Math.floor(ms/3600000), m=Math.floor((ms%3600000)/60000);
  return `${h>0?h+'t ':''}${m}min`;
}
// En åpen Ombygging-økt over 10 timer er nesten sikkert glemt (en arbeidsdag er ca. 8 t): merkes «Glemt?» og vises på Oversikt for admin. Databasen stopper den uansett etter 14 t (stopp_forlatte_ordreklokker).
const ORDRE_KLOKKE_GLEMT_MS = 10 * 3600000;
function ordreSesjonGlemt(s, naa) { return !!s && !s.stopp && ((naa || Date.now()) - s.start) > ORDRE_KLOKKE_GLEMT_MS; }
// Hvorfor en økt ble stoppet av systemet i stedet for av den ansatte selv (settes av databasen: autoStopp / stoppetAvAdmin).
function ordreSesjonStoppMerke(s) {
  if (!s || !s.stopp) return '';
  if (s.stoppetAvAdmin) return 'stoppet av administrator';
  if (s.autoStopp === 'ikke_stemplet_inn') return 'stoppet automatisk (ikke stemplet inn)';
  if (s.autoStopp === 'glemt') return 'stoppet automatisk (gikk i over 14 t)';
  return '';
}
function ordreTimerKortHTML(o, felt) {
  const sessions = o[felt]||[];
  const gaaende = sessions.filter(s=>!s.stopp);
  const erAdmin = !!me && me.rolle === 'admin';
  // «Glemt?» gjelder bare Ombygging-klokka (den som ryddes automatisk): Klargjøring er rent manuell og skal ikke se ut som om noe følger med.
  const glemtMerke = felt === 'ordreTimerSessions';
  const migLoper = ordreTimerLoperForMeg(o, felt);
  const totalMs = ordreTimerTotalMs(o, felt);
  const h = Math.floor(totalMs/3600000);
  const m = Math.floor((totalMs%3600000)/60000);
  const s = Math.floor((totalMs%60000)/1000);
  const tidStr = totalMs>0 ? `${h>0?h+'t ':''} ${m}min ${s}s` : '<span class="muted small">Ingen tid registrert på denne ordren</span>';
  const fmtTs = ts => new Date(ts).toLocaleString('no-NO',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div>
        <div class="h">${erLeveranse(o) && felt==='ordreTimerSessions' ? 'Arbeidstid' : ORDRE_TIMER_LABEL[felt]}</div>
        <div style="font-size:28px;font-weight:800;margin-top:4px;color:${gaaende.length?'#86efac':'#f4f4f5'}">${tidStr}</div>
        ${gaaende.length?`<div class="small" style="color:#86efac;margin-top:2px">● Kjører nå: ${gaaende.map(x=>esc(x.ansatt||'?')+(glemtMerke && ordreSesjonGlemt(x)?' <span style="color:#fbbf24;font-weight:700">⚠ Glemt?</span>':'')).join(', ')}</div>`:''}
        <div class="small muted" style="margin-top:2px">${felt==='ordreTimerSessions' ? (erLeveranse(o) ? 'Starter/stopper normalt automatisk (meldt på + status \"Under arbeid\") - knappen er en manuell nødløsning' : 'Starter/stopper normalt automatisk (meldt på + status \"Påbegynt\") - knappen er en manuell nødløsning') : 'Rent manuell - trykk Start når du begynner, Stopp når du er ferdig'}</div>
      </div>
      <div style="display:flex;gap:8px">
        ${migLoper
          ? `<button class="btn red" onclick="stoppOrdreTimer('${o.id}','${felt}')">⏹ Stopp min klokke</button>`
          : `<button class="btn green" onclick="startOrdreTimer('${o.id}','${felt}')">▶ Start min klokke</button>`}
      </div>
    </div>
    ${sessions.length>0?`
    <div style="margin-top:12px;display:flex;flex-direction:column;gap:6px">
      ${sessions.slice().reverse().map((s)=>{
        const ms=(s.stopp||Date.now())-s.start;
        const merke = ordreSesjonStoppMerke(s);
        const glemt = glemtMerke && ordreSesjonGlemt(s);
        // Admin kan stoppe en åpen Ombygging-økt (også en annen ansatts) og velge klokkeslettet (se apneStoppOktModal).
        const adminStopp = erAdmin && felt==='ordreTimerSessions' && !s.stopp && s.ansattId!=null
          ? ` <button class="btn sm" onclick="apneStoppOktModal('${o.id}',${Number(s.ansattId)})">Stopp…</button>` : '';
        return `<div class="box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px">
          <span class="muted">${esc(s.ansatt||'?')} · ${fmtTs(s.start)} → ${s.stopp?fmtTs(s.stopp):'<span style="color:#86efac">pågår</span>'}${glemt?' <span style="color:#fbbf24;font-weight:700">⚠ Glemt?</span>':''}${merke?` <span style="color:#fbbf24">· ${merke}</span>`:''}</span>
          <span style="font-weight:700;white-space:nowrap">${fmtTime(ms)}${adminStopp}</span>
        </div>`;
      }).join('')}
    </div>`:''}`;
}
function startOrdreTimerTick(id, felt) {
  const nokkel = felt+'_'+id;
  if (ordreTimerTicks[nokkel]) clearInterval(ordreTimerTicks[nokkel]);
  ordreTimerTicks[nokkel] = setInterval(()=>{
    const o=S.ordrer.find(x=>x.id===id); if(!o) { clearInterval(ordreTimerTicks[nokkel]); delete ordreTimerTicks[nokkel]; return; }
    const el=document.getElementById('ordretimerKort_'+felt+'_'+id);
    if(!el) { clearInterval(ordreTimerTicks[nokkel]); delete ordreTimerTicks[nokkel]; return; }
    if(!(o[felt]||[]).some(s=>!s.stopp)) { clearInterval(ordreTimerTicks[nokkel]); delete ordreTimerTicks[nokkel]; return; }
    el.innerHTML=ordreTimerKortHTML(o, felt);
  },1000);
}
// Sikrer at klokka tikker videre på skjermen for ALLE kort med minst én åpen økt - kalt fra
// buildOrdreDetail() ved hver visning av en ordre, siden øktene nå ofte startes automatisk
// (meldt på + status) i stedet for kun via disse manuelle knappene.
function sikreOrdreTimerTicking(o) {
  ['ordreTimerSessions','klargjoringTimerSessions'].forEach(felt => {
    if ((o[felt]||[]).some(s=>!s.stopp)) startOrdreTimerTick(o.id, felt);
  });
}
const ordreKlokkeStarter = new Set();   // «ordre|felt» som akkurat nå startes: dobbeltrykk skal ikke gi to logglinjer
async function startOrdreTimer(id, felt) {
  const o=S.ordrer.find(x=>x.id===id); if(!o||!me||ansattHarApenOrdreSesjon(o,felt,me.id)) return;
  const vern = id + '|' + felt;
  if (ordreKlokkeStarter.has(vern)) return;
  ordreKlokkeStarter.add(vern);
  try {
    // Databasen avgjør (Ombygging krever at man er stemplet inn), så økta vises først når den er startet der: ingen lokal «spøkelsesøkt» som må rulles tilbake.
    const r = await startOrdreTimerForAnsatt(o, felt, me.id, me.navn);
    if (r === 'ikke_stemplet') { visToast(ikkeStempletBeskjed(true), 'feil'); return; }
    if (r === false) { visToast('Kunne ikke starte klokka. Prøv igjen.', 'feil'); return; }
    const na = S.ordrer.find(x=>x.id===id);          // objektet kan ha blitt byttet ut (Realtime) mens vi ventet
    if (na && na !== o) na[felt] = o[felt];
    logChange(na||o, ORDRE_TIMER_LABEL[felt]+' startet manuelt av '+me.navn);
    const el=document.getElementById('ordretimerKort_'+felt+'_'+id);
    if(el) el.innerHTML=ordreTimerKortHTML(na||o, felt);
    startOrdreTimerTick(id, felt);
  } finally {
    ordreKlokkeStarter.delete(vern);
  }
}
async function stoppOrdreTimer(id, felt) {
  const o=S.ordrer.find(x=>x.id===id); if(!o||!me||!ansattHarApenOrdreSesjon(o,felt,me.id)) return;
  (o[felt]||[]).forEach(s=>{ if(s.ansattId===me.id && !s.stopp) s.stopp=Date.now(); });
  logChange(o, ORDRE_TIMER_LABEL[felt]+' stoppet manuelt av '+me.navn);
  const el=document.getElementById('ordretimerKort_'+felt+'_'+id);
  if(el) el.innerHTML=ordreTimerKortHTML(o, felt);
  await stoppOrdreTimerForAnsatt(o, felt, me.id, me.navn);
}

// ── Admin stopper en åpen Ombygging-klokke og velger når den stoppet (2026-11-04) ──
// Brukes når noen har glemt å stoppe: admin velger klokkeslettet klokka egentlig skulle stoppet (aldri før start, aldri frem i tid). Selve stoppen gjøres i databasen
// (stopp_ordreklokker_for_ansatt), som begrenser tiden på nytt og logger «stoppet av administrator» på ordren.
function datoTilDatetimeLocal(ms) {
  const d = new Date(ms); const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
// Utgangspunkt for stopptiden: startet økta i dag er det nå, ellers 15:00 samme dag som den startet (begrenset til [start, nå]); admin retter til det riktige.
function standardStoppOkt(startMs, naaMs) {
  const naa = naaMs == null ? Date.now() : naaMs;
  const s = new Date(startMs);
  if (s.toDateString() === new Date(naa).toDateString()) return datoTilDatetimeLocal(naa);
  const kl15 = new Date(s); kl15.setHours(15, 0, 0, 0);
  return datoTilDatetimeLocal(Math.max(startMs, Math.min(kl15.getTime(), naa)));
}
// Ren beregning (testes uten DOM): valgt «ÅÅÅÅ-MM-DDTHH:MM» (lokal tid) mot starten og nå.
function beregnStoppOkt(startMs, valgt, naaMs) {
  const naa = naaMs == null ? Date.now() : naaMs;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valgt || '')) return { feil: 'Velg dato og klokkeslett for stoppen.' };
  const stoppMs = new Date(valgt).getTime();
  if (isNaN(stoppMs)) return { feil: 'Ugyldig dato eller klokkeslett.' };
  if (stoppMs > naa + 60000) return { feil: 'Stoppen kan ikke ligge frem i tid.' };
  // Starten har sekunder (databasen setter ms), mens feltet bare har hele minutter: sammenlign mot starten avrundet NED til minutt, og aldri gi en stopp før selve starten (databasen klemmer uansett).
  const startMin = Math.floor(startMs / 60000) * 60000;
  if (stoppMs < startMin) return { feil: 'Stoppen må være etter at klokka startet (' + datoTilDatetimeLocal(startMs).replace('T', ' kl. ') + ').' };
  const stopp = Math.max(stoppMs, startMs);
  return { stoppMs: stopp, ms: stopp - startMs };
}
let stoppOktOrdreId = null, stoppOktAnsattId = null;
function apneStoppOktModal(ordreId, ansattId) {
  if (!me || me.rolle !== 'admin') return;
  const o = S.ordrer.find(x => x.id === ordreId);
  const s = o && (o.ordreTimerSessions || []).find(x => x.ansattId === ansattId && !x.stopp);
  if (!s) { visToast('Klokka er allerede stoppet', 'ok'); return; }
  stoppOktOrdreId = ordreId; stoppOktAnsattId = ansattId;
  document.getElementById('stoppOktNavn').textContent = s.ansatt || '';
  document.getElementById('stoppOktInfo').textContent = ordreLabelFullTekst(o) + ' · startet ' + datoTilDatetimeLocal(s.start).replace('T', ' kl. ');
  const felt = document.getElementById('stoppOktTid');
  felt.min = datoTilDatetimeLocal(s.start); felt.max = datoTilDatetimeLocal(Date.now());
  felt.value = standardStoppOkt(s.start);
  oppdaterStoppOktOppsummering();
  openModal('stoppOkt');
}
// Ren tekst (uten HTML) til vindustittelen; ordreLabel() gir escapet HTML og passer ikke i textContent.
function ordreLabelFullTekst(o) { return erLeveranse(o) ? leveranseTittel(o) : (o.regnr || (o.chassis ? 'Chassis: ' + o.chassis : 'Uten reg.nr')); }
function oppdaterStoppOktOppsummering() {
  const el = document.getElementById('stoppOktOppsummering'); const knapp = document.getElementById('stoppOktBekreft');
  const o = S.ordrer.find(x => x.id === stoppOktOrdreId);
  const s = o && (o.ordreTimerSessions || []).find(x => x.ansattId === stoppOktAnsattId && !x.stopp);
  if (!el || !s) return;
  const r = beregnStoppOkt(s.start, document.getElementById('stoppOktTid').value);
  if (r.feil) { el.style.color = '#fca5a5'; el.textContent = r.feil; if (knapp) knapp.disabled = true; return; }
  el.style.color = '#86efac';
  el.textContent = 'Økta blir ' + fmtTime(r.ms) + ' (rå tid, før fradrag for pause og tid uten stempling).';
  if (knapp) knapp.disabled = false;
}
async function bekreftStoppOkt() {
  if (!me || me.rolle !== 'admin' || !db) return;
  const knapp = document.getElementById('stoppOktBekreft');
  if (knapp && knapp.disabled) return;
  if (knapp) knapp.disabled = true;
  try {
    const o = S.ordrer.find(x => x.id === stoppOktOrdreId);
    const s = o && (o.ordreTimerSessions || []).find(x => x.ansattId === stoppOktAnsattId && !x.stopp);
    if (!s) { closeModal('stoppOkt'); visToast('Klokka er allerede stoppet', 'ok'); return; }
    const r = beregnStoppOkt(s.start, document.getElementById('stoppOktTid').value);
    if (r.feil) { visToast(r.feil, 'feil'); oppdaterStoppOktOppsummering(); return; }
    const { data, error } = await db.rpc('stopp_ordreklokker_for_ansatt', { p_ansatt_id: stoppOktAnsattId, p_ordre_id: o.id, p_stopp_ms: r.stoppMs });
    if (error) {
      const m = String(error.message || '');
      visToast(m.includes('STOPP_I_FREMTIDEN') ? 'Stoppen kan ikke ligge frem i tid.' : m.includes('IKKE_TILLATT') ? 'Bare administrator kan stoppe en annens klokke.' : 'Kunne ikke stoppe klokka. Prøv igjen.', 'feil');
      console.error('Kunne ikke stoppe ordreklokka:', m); return;
    }
    const ny = ((data && data.ordrer) || []).find(x => x.id === o.id);
    const stoppet = !!(data && data.antall > 0);
    if (ny && Array.isArray(ny.sessions)) o.ordreTimerSessions = ny.sessions;
    else if (!stoppet) {
      // Ingenting ble stoppet: klokka var allerede stoppet (av den ansatte, automatisk eller av en annen admin) og vår kopi er utdatert. Hent de ferske øktene.
      try {
        const f = await db.from('ordrer').select('ordre_timer_sessions').eq('id', o.id).single();
        if (!f.error && f.data && Array.isArray(f.data.ordre_timer_sessions)) o.ordreTimerSessions = f.data.ordre_timer_sessions;
      } catch (e) { console.error('Kunne ikke hente ferske klokker:', e && e.message); }
    }
    closeModal('stoppOkt');
    const kort = document.getElementById('ordretimerKort_ordreTimerSessions_' + o.id);
    if (kort) kort.innerHTML = ordreTimerKortHTML(o, 'ordreTimerSessions');
    if (typeof renderLangeOrdreklokker === 'function') renderLangeOrdreklokker();
    if (stoppet) visToast(`Klokka til ${s.ansatt || 'den ansatte'} er stoppet (${fmtTime(r.ms)})`, 'ok');
    else visToast('Klokka var allerede stoppet (av den ansatte, automatisk eller av en annen administrator). Tidspunktet du valgte ble ikke brukt.', 'ok');
  } finally {
    if (knapp) knapp.disabled = false;
  }
}

// ════════════════════════════════════════════════════
// BIL-EFFEKTIVITET: brukt tid vs. standardtid per modell
// ════════════════════════════════════════════════════
// Rå øktvarighet (stopp-start) er IKKE det samme som faktisk arbeidstid - en økt kan stå
// åpen gjennom natta/en helg hvis arbeidsdagen er ferdig uten at bilen er det (se migrasjonen
// 20261023140000 for hvorfor dette IKKE løses med sanntids-sjekk av lønnsklokka). I stedet
// beregnes EFFEKTIV tid som overlappet mellom hver økt og den aktuelle ansattes faktiske
// stemplede arbeidstid (timer_entries), hentet direkte fra databasen (ikke S.timer, som kun
// holder de siste 300 radene på tvers av ALLE ansatte - for lite for en lengre periode).
// Slår sammen tidsrom {start, slutt, vekt?} som overlapper hverandre til ikke-overlappende tidsrom (sortert på start); tidsrom som bare tangerer holdes adskilt. To timeføringer som dekker
// samme tid (funnet i dataene 2026-11-04: Ismail 2.11 og Henrik 30.9/7.10/10.10) skal ikke telle tiden to ganger. En sammenslått gruppe får vekten til det LENGSTE tidsrommet i gruppen
// (tilnærming: hvor pausen ligger er ukjent). Tidsrom med slutt <= start (ugyldige) droppes.
function slaaSammenTidsrom(liste) {
  const sortert = (liste||[]).filter(x => x && x.slutt > x.start).slice().sort((a,b) => a.start - b.start || a.slutt - b.slutt);
  const ut = [];
  let g = null;
  sortert.forEach(iv => {
    const lengde = iv.slutt - iv.start;
    if (g && iv.start < g.slutt) {
      g.slutt = Math.max(g.slutt, iv.slutt);
      if (lengde > g.lengste) { g.lengste = lengde; g.vekt = iv.vekt; }
    } else {
      if (g) ut.push({ start: g.start, slutt: g.slutt, vekt: g.vekt });
      g = { start: iv.start, slutt: iv.slutt, vekt: iv.vekt, lengste: lengde };
    }
  });
  if (g) ut.push({ start: g.start, slutt: g.slutt, vekt: g.vekt });
  return ut;
}
// Effektiv tid for øktene = overlappet mellom øktene og den ansattes faktiske arbeidstid, hvor
//  - overlappende økter for samme ansatt og overlappende arbeidstider slås sammen først (ingen dobbelttelling),
//  - hvert arbeidstidsrom har en vekt (netto minutter / rå tid) slik at pausen som er trukket fra i lønnen også er trukket fra her (vekt mangler = 1).
function beregnOverlappMs(sesjoner, intervaller) {
  const perAnsatt = {};
  (sesjoner||[]).forEach(s => {
    if (s.ansattId==null) return;
    (perAnsatt[s.ansattId] = perAnsatt[s.ansattId]||[]).push({ start: s.start, slutt: s.stopp||Date.now() });
  });
  let totalMs = 0;
  Object.keys(perAnsatt).forEach(id => {
    const mine = slaaSammenTidsrom((intervaller||{})[id]||[]);
    slaaSammenTidsrom(perAnsatt[id]).forEach(s => {
      mine.forEach(iv => {
        const overlapMs = Math.min(s.slutt, iv.slutt) - Math.max(s.start, iv.start);
        if (overlapMs > 0) totalMs += overlapMs * (iv.vekt == null ? 1 : iv.vekt);
      });
    });
  });
  return Math.round(totalMs);
}
// Vekten til en timeføring: netto minutter (etter pausetrekk) delt på rå tid mellom start og stopp, aldri over 1. Mangler/ugyldig mins gir 1 (da regnes hele tidsrommet).
function arbeidstidVekt(mins, startMs, sluttMs) {
  const m = Number(mins);
  if (!(m > 0) || !(sluttMs > startMs)) return 1;
  return Math.min(1, (m * 60000) / (sluttMs - startMs));
}
async function hentArbeidsintervaller(ansattIder, fraDato, tilDato) {
  const intervaller = {};
  if (!db || !ansattIder.length) return intervaller;
  // Datoene utvides med én dag på hver side: kallerne gir UTC-datoer av lokale tidspunkter, og en vakt over midnatt hører til dagen FØR.
  const dagForskyv = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().split('T')[0]; };
  const { data, error } = await db.from('timer_entries')
    .select('ansatt_id,dato,start,stopp,type,mins')
    .in('ansatt_id', ansattIder).in('type', ['normal','manuell'])
    .gte('dato', dagForskyv(fraDato, -1)).lte('dato', dagForskyv(tilDato, 1));
  if (error) { console.error('Kunne ikke hente arbeidsintervaller:', error.message); return intervaller; }
  (data||[]).forEach(r => {
    if (!r.start || !r.stopp || r.start==='–' || r.stopp==='–') return;
    const start = new Date(r.dato+'T'+r.start).getTime();
    let slutt = new Date(r.dato+'T'+r.stopp).getTime();
    if (isNaN(start) || isNaN(slutt)) return;
    if (slutt < start) slutt += 24*3600000; // vakt som krysser midnatt, føre var
    (intervaller[r.ansatt_id] = intervaller[r.ansatt_id]||[]).push({ start, slutt, vekt: arbeidstidVekt(r.mins, start, slutt) });
  });
  // En ansatt som er stemplet inn akkurat nå har ennå ingen timeføring (den lages først ved utstempling): den pågående innstemplingen telles som arbeidstid frem til nå,
  // ellers ville en klokke som går mens man jobber vist 0 effektiv tid. Pausetrekket regnes som for en ferdig føring (30 min ved 8 t eller mer).
  const naa = Date.now();
  (typeof S !== 'undefined' && S.ansatte || []).forEach(a => {
    if (!a || !a.stempletInnSiden || !ansattIder.includes(a.id)) return;
    const start = new Date(a.stempletInnSiden).getTime();
    if (isNaN(start) || start >= naa) return;
    // Tak på 16 t (som admin-utstempling): en glemt utstempling (stemplet inn mandag, ikke ut) skal ikke gjøre hele natta og neste dag til «arbeidstid» frem til noen stempler ut.
    const slutt = Math.min(naa, start + 16 * 3600000);
    const raaMin = Math.floor((slutt - start) / 60000);
    const vekt = typeof beregnNettoMinutter === 'function' && raaMin > 0 ? beregnNettoMinutter(raaMin).netto / raaMin : 1;
    (intervaller[a.id] = intervaller[a.id]||[]).push({ start, slutt, vekt });
  });
  return intervaller;
}
// Som effektivOrdreTidMs(), men bryter i tillegg ned totalen per ansatt - brukt av
// renderBilEffektivitetBadge() til å vise hvor mye HVER bidragsyter faktisk brukte på
// ordren, ikke bare summen (bedt om av Henrik 2026-10-26: "hvor lang tid bruker en ansatt
// per bil"). Henter arbeidsintervallene ÉN gang og gjenbruker dem for både total og
// nedbrytning, i stedet for to separate DB-kall.
// KUN Ombygging telles med her (og i standardtid/snitt-beregningen under) - Klargjøring er
// en ren manuell klokke uten noen fast fasegrense (se ordreAktivFase()), og Henrik ba
// eksplisitt 2026-10-28 om at den IKKE skal være med i noen gjennomsnitts-/standardtid-
// sammenligning, kun den automatiserte og dermed pålitelig målte Ombygging-tiden.
async function effektivOrdreTidPerAnsattMs(o) {
  const alleSesjoner = o.ordreTimerSessions||[];
  if (!alleSesjoner.length) return { totalMs: 0, perAnsatt: [] };
  const ansattIder = [...new Set(alleSesjoner.map(s=>s.ansattId).filter(x=>x!=null))];
  if (!ansattIder.length) return { totalMs: 0, perAnsatt: [] };
  let intervaller = {};
  if (db) {
    const minStart = Math.min(...alleSesjoner.map(s=>s.start));
    const maxSlutt = Math.max(...alleSesjoner.map(s=>s.stopp||Date.now()));
    intervaller = await hentArbeidsintervaller(ansattIder, new Date(minStart).toISOString().split('T')[0], new Date(maxSlutt).toISOString().split('T')[0]);
  } else {
    // Uten database (offline/test) - beste estimat er rå tid, ingen overlapp-data tilgjengelig.
    ansattIder.forEach(id => { intervaller[id] = [{start:-Infinity, slutt:Infinity}]; });
  }
  const perAnsatt = ansattIder.map(ansattId => {
    const mine = alleSesjoner.filter(s=>s.ansattId===ansattId);
    const navn = mine.find(s=>s.ansatt)?.ansatt || '?';
    const ms = beregnOverlappMs(mine, intervaller);
    return { ansattId, navn, ms };
  }).filter(r => r.ms > 0).sort((a,b) => b.ms - a.ms);
  const totalMs = perAnsatt.reduce((sum,r) => sum+r.ms, 0);
  return { totalMs, perAnsatt };
}
async function effektivOrdreTidMs(o) {
  return (await effektivOrdreTidPerAnsattMs(o)).totalMs;
}
// Standardtid = TOTAL forventet OMBYGGINGS-tid for bilen, ikke delt per ansatt selv når flere
// jobber samtidig (bekreftet av Henrik 2026-10-23). Klargjøring telles bevisst IKKE med (se
// effektivOrdreTidPerAnsattMs() over) - modeller uten satt standardtid gir null (ingen
// vurdering vises, i stedet for å late som 0 minutter er riktig).
function ordreStandardMs(o) {
  const rad = (S.standardtider||{})[o.modell];
  if (!rad) return null;
  const minutter = Number(rad.ombygging)||0;
  return minutter>0 ? minutter*60000 : null;
}
const BIL_EFFEKTIVITET_TERSKLER = { god: 1.0, noksaaGod: 1.2 }; // forhold brukt/standard
function bilEffektivitetVurdering(ratio) {
  if (ratio <= BIL_EFFEKTIVITET_TERSKLER.god) return {label:'God', farge:'#4ade80'};
  if (ratio <= BIL_EFFEKTIVITET_TERSKLER.noksaaGod) return {label:'Nokså god', farge:'#facc15'};
  return {label:'Bør følges opp', farge:'#f87171'};
}
// Samlet oversikt per ansatt for en periode - "brukt" telles per FERDIGSTILT ordre
// (dato_klar_henting i perioden) der modellen har en satt standardtid. Hver ordre teller likt
// for alle som bidro til den, uansett hvor mange som jobbet sammen - se kommentaren i
// migrasjonen 20261023140000 om hvorfor standardtiden ikke deles per hode.
async function beregnBilEffektivitetPerAnsatt(fraDato, tilDato) {
  const relevante = (S.ordrer||[]).filter(o =>
    o.datoKlarHenting && o.datoKlarHenting>=fraDato && o.datoKlarHenting<=tilDato && o.kunEkstrautstyr !== true && ordreStandardMs(o)!=null // «Kun ekstrautstyr» (Henrik 2026-11-19) holdes utenfor: ingen standardtid å sammenligne med
  );
  if (!relevante.length) return [];
  const alleSesjoner = relevante.flatMap(o => o.ordreTimerSessions||[]);
  const ansattIder = [...new Set(alleSesjoner.map(s=>s.ansattId).filter(x=>x!=null))];
  if (!ansattIder.length) return [];
  const minStart = Math.min(...alleSesjoner.map(s=>s.start));
  const maxSlutt = Math.max(...alleSesjoner.map(s=>s.stopp||Date.now()));
  const intervaller = await hentArbeidsintervaller(ansattIder, new Date(minStart).toISOString().split('T')[0], new Date(maxSlutt).toISOString().split('T')[0]);

  const perAnsatt = {};
  relevante.forEach(o => {
    const sesjoner = o.ordreTimerSessions||[];
    const brukt = beregnOverlappMs(sesjoner, intervaller);
    if (!brukt) return;
    const standard = ordreStandardMs(o);
    const ratio = brukt / standard;
    const bidragsytere = [...new Set(sesjoner.map(s=>s.ansattId).filter(x=>x!=null))];
    bidragsytere.forEach(ansattId => {
      const navn = sesjoner.find(s=>s.ansattId===ansattId)?.ansatt || '?';
      if (!perAnsatt[ansattId]) perAnsatt[ansattId] = {ansattId, navn, ratioer:[]};
      perAnsatt[ansattId].ratioer.push(ratio);
    });
  });
  return Object.values(perAnsatt).map(r => {
    const snittRatio = r.ratioer.reduce((a,b)=>a+b,0)/r.ratioer.length;
    return { ansattId:r.ansattId, navn:r.navn, antallBiler:r.ratioer.length, snittRatio, vurdering: bilEffektivitetVurdering(snittRatio) };
  }).sort((a,b)=>a.snittRatio-b.snittRatio);
}
// Fyller "Brukt tid: Xt Ym (standard: Zt Wm)"-kortet på ordre-siden (admin-only) - asynkron
// fordi effektiv tid krever et DB-oppslag (se effektivOrdreTidMs()), kalles fra
// buildOrdreDetail() i ordre-detalj.js.
// Er ordren Hentet, er tallet FROSSET (o.effektivTidFrossen, satt av endreStatus() i
// oversikt-kalender.js) - da brukes det lagrede tallet direkte i stedet for en ny
// DB-spørring, og det endrer seg ikke lenger selv om en timeføring rettes i ettertid (s09-020).
async function renderBilEffektivitetBadge(o) {
  const el = document.getElementById('bilEffektivitetBadge_'+o.id); if (!el) return;
  // «Kun ekstrautstyr» (Henrik 2026-11-19): ingen sammenligning mot modellens standardtid for en hel ombygging (timer for f.eks. gummimatter ville alltid sett «lave» ut),
  // bare brukt tid og kostnad. Inline (ikke erKunEkstrautstyr): funksjonen lastes alene i enkelte tester.
  const kun = o.kunEkstrautstyr === true;
  const standardMs = kun ? null : ordreStandardMs(o);
  if (!kun && standardMs == null) { el.innerHTML = `<div class="small muted">Ingen standardtid satt for "${esc(o.modell||'ukjent modell')}" (sett under Mer → Standardtider)</div>`; return; }
  const frossen = o.effektivTidFrossen;
  const { totalMs: bruktMs, perAnsatt } = frossen ? frossen : await effektivOrdreTidPerAnsattMs(o);
  const elNa = document.getElementById('bilEffektivitetBadge_'+o.id); if (!elNa) return; // kan ha forsvunnet mens vi ventet (byttet ordre)
  const vurdering = kun ? null : bilEffektivitetVurdering(bruktMs/standardMs);
  const nedbrytning = perAnsatt.length > 1 ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:3px">
      ${perAnsatt.map(r => `<div class="small" style="display:flex;justify-content:space-between"><span class="muted">${esc(r.navn)}</span><span>${fmtTime(r.ms)}</span></div>`).join('')}
    </div>` : '';
  const kostnadHTML = (S.timesatsKr != null && S.timesatsKr > 0)
    ? `<div class="small" style="margin-top:4px">Kostnad: ${Math.round((bruktMs/3600000)*S.timesatsKr).toLocaleString('nb-NO')} kr <span class="muted">(${S.timesatsKr} kr/t)</span></div>`
    : '';
  elNa.innerHTML = kun ? `<div class="h">Brukt tid</div>
    <div style="font-size:22px;font-weight:800;margin-top:4px">${fmtTime(bruktMs)}</div>
    ${nedbrytning}
    ${kostnadHTML}
    <div class="small muted" style="margin-top:4px">${frossen ? 'Tiden er frosset (bilen er hentet) og endrer seg ikke lenger' : 'Brukt tid er faktisk tid stemplet inn, ikke rå kalendertid på klokka'}</div>`
  : `<div class="h">Bil-effektivitet</div>
    <div style="font-size:22px;font-weight:800;margin-top:4px;color:${vurdering.farge}">
      Brukt tid ${fmtTime(bruktMs)} <span style="font-size:15px;font-weight:600;color:#a1a1aa">(standard ${fmtTime(standardMs)})</span>
    </div>
    <div class="small" style="color:${vurdering.farge};margin-top:2px">${vurdering.label}</div>
    ${nedbrytning}
    ${kostnadHTML}
    <div class="small muted" style="margin-top:4px">${frossen ? 'Tiden er frosset (bilen er hentet) og endrer seg ikke lenger' : 'Brukt tid er faktisk tid stemplet inn, ikke rå kalendertid på klokka'}</div>`;
}
// Historisk snitt per modell (alle ferdigstilte biler, ikke bare denne måneden) - til hjelp
// når admin skal avgjøre/justere standardtiden for en modell under Mer → Standardtider
// (bedt om av Henrik 2026-10-26: "gjennomsnitt tid på modellene"). Henter arbeidsintervaller
// ÉN gang for ALLE relevante ansatte/datoer, samme mønster som beregnBilEffektivitetPerAnsatt().
async function beregnGjennomsnittTidPerModell() {
  const relevante = (S.ordrer||[]).filter(o => o.modell && o.datoKlarHenting && o.kunEkstrautstyr !== true && (o.ordreTimerSessions||[]).length); // «Kun ekstrautstyr» (Henrik 2026-11-19) holdes utenfor snittet per modell
  if (!relevante.length) return {};
  const alleSesjoner = relevante.flatMap(o => o.ordreTimerSessions||[]);
  const ansattIder = [...new Set(alleSesjoner.map(s=>s.ansattId).filter(x=>x!=null))];
  if (!ansattIder.length) return {};
  const minStart = Math.min(...alleSesjoner.map(s=>s.start));
  const maxSlutt = Math.max(...alleSesjoner.map(s=>s.stopp||Date.now()));
  const intervaller = await hentArbeidsintervaller(ansattIder, new Date(minStart).toISOString().split('T')[0], new Date(maxSlutt).toISOString().split('T')[0]);

  const perModell = {};
  relevante.forEach(o => {
    const sesjoner = o.ordreTimerSessions||[];
    const brukt = beregnOverlappMs(sesjoner, intervaller);
    if (!brukt) return;
    (perModell[o.modell] = perModell[o.modell]||[]).push(brukt);
  });
  const resultat = {};
  Object.entries(perModell).forEach(([modell, tider]) => {
    resultat[modell] = { snittMs: tider.reduce((a,b)=>a+b,0)/tider.length, antallBiler: tider.length };
  });
  return resultat;
}

// Sperre mot å arkivere/lukke en UFAKTURERT bil-ordre (Henrik 2026-11-30: «Ja greit» til hard sperre med
// admin-overstyring, etter at 27 arkiverte bil-ordrer viste seg å være ufakturerte; 25 av dem var lukket med
// «Godkjenn og lukk», 9 hadde i tillegg «Arkivert»). Gjelder bil-ordrer, også «Kun ekstrautstyr» (de faktureres
// som andre). Leveranser har sin egen regel (leveranseSjekkArkiver / leveranseKanArkiveres krever fakturert).
// Brukt av arkiver() og bekreftGodkjenn(). Gir:
//   null              - ingen sperre (fakturert, eller leveranse)
//   'sperret'         - godkjenner (ikke admin): stopp med melding
//   'admin_overstyr'  - admin: kan gå videre, men må bekrefte, og logglinjen sier at den ble lukket ufakturert
const ARKIVER_UFAKTURERT_MELDING = 'Ordren er ikke fakturert og kan ikke arkiveres eller lukkes ennå. Fakturer den først (Fakturering), eller be en administrator om å gjøre det.';
const ARKIVER_UFAKTURERT_LOGG = ' (arkivert UFAKTURERT - overstyrt av admin)';
function arkiveringFakturaSperre(o) {
  if (!o || erLeveranse(o) || o.fakturert) return null;
  return (me && me.rolle === 'admin') ? 'admin_overstyr' : 'sperret';
}
function bekreftArkiverUfakturert(o) {
  const navn = [o.chassis || o.regnr || '', o.kunde || ''].filter(Boolean).join(', ');
  return confirm(`Ordren${navn ? ' (' + navn + ')' : ''} er IKKE fakturert.

Vil du likevel arkivere den som admin? Det blir notert i loggen på ordren at den ble arkivert ufakturert.`);
}

async function arkiver(id) {
  // Ansatt skal ikke kunne arkivere ordre (bedt om av Henrik 2026-10-01) - kun godkjenner/admin.
  if (!me || !(me.rolle==='godkjenner'||me.rolle==='admin')) return;
  const o=S.ordrer.find(x=>x.id===id); if(!o) return;
  const sperre = arkiveringFakturaSperre(o);
  if (sperre === 'sperret') { visToast(ARKIVER_UFAKTURERT_MELDING); return; }
  if (sperre === 'admin_overstyr' && !bekreftArkiverUfakturert(o)) return;
  o.status='arkivert';
  // logChange() persisterer logglinjen atomisk selv (se egen kommentar der) - denne
  // målrettede status-skrivingen sender derfor ikke lenger "endringer" selv (fjernet
  // 2026-10-22, samme rotårsak som dokumenter-kappløpet).
  logChange(o, 'Arkivert' + (sperre === 'admin_overstyr' ? ARKIVER_UFAKTURERT_LOGG : ''));
  planleggLocalSpeiling();
  // save() utelater bevisst status/endringer fra sin egen lagring (se kommentaren i
  // core.js save()) nettopp fordi EN SLIK målrettet oppdatering som denne skal styre
  // status-feltet alene - men denne egen-skrivingen fikk aldri save() sin
  // ignorerRealtimeFor-beskyttelse mot egne Realtime-ekko (funnet 2026-10-14).
  ignorerRealtimeFor.add(id);
  setTimeout(()=>ignorerRealtimeFor.delete(id), 10000);
  let feil = null;
  if (db) {
    const { error } = await db.from('ordrer').update({status:o.status}).eq('id', id);
    if (error) feil = error.message;
  }
  if (feil) {
    o.status='aktiv';
    visToast('Kunne ikke arkivere ordren: ' + feil + ' — prøv igjen.');
    return;
  }
  renderAll(); tilbakeOrdreList();
}
function apneNyOrdreModal() {
  const statusFelt = document.getElementById('n_status');
  if (statusFelt) statusFelt.value = 'ikke_paabegynt';
  oppdaterNyOrdreStatusFelt();
  oppdaterNyOrdreKunFelt();
  document.getElementById('n_farge').innerHTML = fargeSelectOptions('');
  renderNyOrdreModellValg();
  document.getElementById('n_merke_forslag').innerHTML = feltForslagHTML('n_merke', merkeForslag());
  renderModellForslag('n_merke','n_modell','n_modell_forslag');
  renderTypeForslag('n_merke','n_modell','n_type','n_type_forslag');
  renderVariantForslag('n_merke','n_modell','n_type','n_variant','n_variant_forslag');
  renderVersjonForslag('n_merke','n_modell','n_type','n_versjon','n_versjon_forslag');
  renderForhandlerForslag('n_merke','n_modell','n_kunde','n_kunde_forslag');
  // renderKontaktpersonForslag() ble fjernet 2026-09-18 (urelatert kode fortsatte å
  // kalle den herfra helt til Henrik meldte at "oppretting av ordre" var i stykker
  // 2026-09-22 - denne oninput-kjeden var ikke fanget opp av grep-verifiseringen den
  // gangen siden funksjonen fortsatt het likt, bare i en annen fil). Erstattet med
  // samme Kontakter-baserte forslag som ordredetaljsiden fikk 2026-09-22 - trenger ikke
  // re-populeres på hvert tastetrykk i Merke/Modell slik den gamle varianten gjorde,
  // siden denne ikke er filtrert på merke/modell.
  document.getElementById('n_eier_forslag').innerHTML = feltForslagHTML('n_eier', kontaktpersonKontakterForslag(feltVerdi('n_kunde')));
  openModal('nyOrdre');
}

function opprettOrdre() {
  const regnr  = document.getElementById('n_regnr').value.trim().toUpperCase();
  const chassis= document.getElementById('n_chassis').value.trim().toUpperCase();
  if (!regnr && !chassis){ alert('Fyll inn enten reg.nr eller chassis-nr'); return; }
  if (chassis && chassis.length !== 17) { alert(`Chassis-nr må være nøyaktig 17 tegn (er nå ${chassis.length}).`); return; }

  // Chassis-nr er en unik identifikator for selve bilen - finnes det allerede en aktiv
  // ordre på samme chassis, åpnes DEN i stedet for å opprette en duplikat-ordre.
  if (chassis) {
    const eksisterende = S.ordrer.find(o => o.status==='aktiv' && !erLeveranse(o) && samsvarerChassis(o.chassis, chassis));
    if (eksisterende) {
      visToast(`Finnes allerede en ordre på dette chassis-nummeret - åpner ${ordreLabel(eksisterende)}`);
      closeModal('nyOrdre');
      openOrdre(eksisterende.id);
      return;
    }
  }
  // Reg.nr er ikke like unikt garantert over tid (skilt kan i sjeldne tilfeller
  // flyttes/endres), så her advarer vi i stedet for å tvinge gjenbruk.
  const duplikatRegnr = regnr ? S.ordrer.find(o => o.status==='aktiv' && (o.regnr||'').toUpperCase() === regnr) : null;
  if (duplikatRegnr && !confirm(`Det finnes allerede en aktiv ordre for dette reg.nr-et (${ordreLabel(duplikatRegnr)}). Opprette en ny ordre likevel?`)) return;

  // Samme regel som endreStatus(): en bil "På vei" er ikke fysisk ankommet ennå og skal
  // derfor ikke ha en ankomstdato, uansett hva som evt. står i datofeltet i skjemaet.
  const startStatus = document.getElementById('n_status')?.value || 'ikke_paabegynt';
  const ankomstdato = startStatus === 'paa_vei' ? '' : (document.getElementById('n_dato').value||new Date().toISOString().split('T')[0]);

  const id='ord_'+Date.now();
  // «Kun ekstrautstyr (ingen ombygging)» (Henrik 2026-11-17): ordreToDb skriver aldri kolonnen, så den legges til i insert-en under (bare når den er på).
  // Henrik 2026-11-19: Type, Variant, Versjon og Farge er ikke med i en slik ordre (feltene skjules i skjemaet), så det som står der (skjult) tas ikke med.
  const kunNy = !!document.getElementById('n_kunEkstrautstyr')?.checked;
  const nyVerdi = f => kunNy ? '' : document.getElementById(f).value.trim();
  const ny=mkOrdre(id,regnr,
    document.getElementById('n_kunde').value.trim(),
    document.getElementById('n_eier').value.trim(),
    nyVerdi('n_type'),
    nyVerdi('n_variant'),
    ankomstdato,'','','','',startStatus);
  ny.merke   = document.getElementById('n_merke').value.trim();
  ny.type    = nyVerdi('n_type');
  ny.modell  = document.getElementById('n_modell').value.trim();
  ny.versjon = nyVerdi('n_versjon');
  ny.farge   = nyVerdi('n_farge');
  ny.chassis = chassis;
  ny._localAt = Date.now();
  ny.kunEkstrautstyr = kunNy;
  // Modellvelgeren (s90-20261120-modellvelger): modellnøkkelen fra katalogen, bare når Merke/Modell fortsatt er nøyaktig katalogens tekst
  // (se nyOrdreValgtModellSlug). ordreToDb skriver aldri portal_modell_slug, så den legges til i insert-en under.
  const modellSlug = nyOrdreValgtModellSlug();
  ny.portalModellSlug = modellSlug;
  // Samme oppslag som autoFyllForhandlerNr()/autoFyllForhandlerOrgnr() bruker på
  // detaljsiden - uten dette sto Forhandler.nr/Org.nr alltid tomt på en fersk ordre inntil
  // Forhandler-feltet ble rørt på nytt.
  // «Kun ekstrautstyr» (Henrik 2026-11-19): Forhandler.nr, org.nr og fullmakt er ikke med i ordren, så de fylles ikke ut og ingen fullmakt legges ved.
  const forhandlerNr = ny.kunEkstrautstyr ? '' : finnForhandlerNr(ny.kunde);
  if (forhandlerNr) ny.utstyr.forhandlerNr = forhandlerNr;
  const forhandlerOrgnr = ny.kunEkstrautstyr ? '' : finnForhandlerOrgnr(ny.kunde);
  if (forhandlerOrgnr) ny.forhandlerOrgnr = forhandlerOrgnr;
  // Samme auto-vedlegg som autoFyllForhandlerFullmakt() i ordre-detalj.js gjør for en
  // EKSISTERENDE ordre - her for en helt ny ordre i stedet. `dokumenter` inngår bevisst ikke
  // i ordreToDb() (se der), så dette MÅ skrives med et eget update-kall ETTER at selve
  // insert-en er bekreftet vellykket, ikke samtidig - ellers kan update-kallet nå frem før
  // raden faktisk finnes i databasen og forsvinne sporløst (0 rader truffet, ingen feil).
  const fullmakt = ny.kunEkstrautstyr ? null : finnForhandlerFullmakt(ny.kunde);
  if (fullmakt) ny.dokumenter = [{ navn: fullmakt.navn, url: fullmakt.url, lastetOppAv: 'Automatisk (forhandlerfullmakt)', dato: new Date().toISOString() }];
  S.ordrer.push(ny);
  if (db) db.from('ordrer').insert({ ...ordreToDb(ny), ...(ny.kunEkstrautstyr ? { kun_ekstrautstyr: true } : {}), ...(modellSlug ? { portal_modell_slug: modellSlug } : {}) }).then(r=>{
    if (r.error) { console.error(r.error.message); if (ny.kunEkstrautstyr) visToast('Kunne ikke opprette ordren: ' + r.error.message); return; }
    if (ny.dokumenter && ny.dokumenter.length) db.from('ordrer').update({dokumenter:ny.dokumenter}).eq('id', id)
      .then(r2=>{if(r2.error) console.error('Fullmakt-auto-vedlegg feilet:', r2.error.message);});
  });
  // Push-varsel til alle ansatte om at en ny ordre er registrert (s09-017, bedt om av
  // Henrik 30.10) - dekker kun manuelt opprettede ordrer; ordrer som kommer automatisk fra
  // Forhandlerportalen har sitt eget varsel (se portal-bestilling-funksjonen).
  edgeFetch('send-push', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'ny_ordre', ordreId: id, bil: ny.chassis || ny.regnr || ny.kunde, ansattNavn: me?.navn || '?' })
  }, { stille: true }).catch(e => console.warn('Ny ordre-varsel feilet:', e));
  planleggLocalSpeiling();
  closeModal('nyOrdre'); renderAll();
  ['n_regnr','n_chassis','n_kunde','n_eier','n_merke','n_type','n_modell','n_variant','n_farge','n_versjon','n_dato'].forEach(i=>document.getElementById(i).value='');
  const nRegnrStatus = document.getElementById('n_regnrStatus');
  if (nRegnrStatus) nRegnrStatus.innerHTML = '';
  const nChassisTel = document.getElementById('n_chassis_tel');
  if (nChassisTel) nChassisTel.textContent = '0/17';
  const statusFelt = document.getElementById('n_status');
  if (statusFelt) statusFelt.value = 'ikke_paabegynt';
  const kunFelt = document.getElementById('n_kunEkstrautstyr');
  if (kunFelt) kunFelt.checked = false;
  const modellValg = document.getElementById('n_modellvalg');
  if (modellValg) modellValg.value = '';
  oppdaterNyOrdreStatusFelt();
  oppdaterNyOrdreKunFelt();
  openOrdre(id);
  autoVelgUtstyrMal(id); // gjør ingenting for en «kun ekstrautstyr»-ordre (se autoVelgUtstyrMal)
}

// Viser/skjuler Ankomstdato-feltet i "Ny ordre"-skjemaet basert på valgt status - feltet
// er meningsløst (og verdien blir uansett forkastet, se opprettOrdre()) når "På vei" er valgt.
function oppdaterNyOrdreStatusFelt() {
  const paaVei = document.getElementById('n_status')?.value === 'paa_vei';
  const wrap = document.getElementById('n_dato_wrap');
  if (wrap) wrap.style.display = paaVei ? 'none' : '';
}
// «Kun ekstrautstyr» (Henrik 2026-11-19): Type, Variant, Versjon og Farge er ikke med i en slik ordre, så de skjules i skjemaet når avkrysningen er på (opprettOrdre() tar dem
// uansett ikke med). Verdiene blir stående i feltene, så de er tilbake hvis avkrysningen tas av igjen.
function oppdaterNyOrdreKunFelt() {
  const kun = !!document.getElementById('n_kunEkstrautstyr')?.checked;
  ['n_felt_type', 'n_felt_variant', 'n_felt_farge', 'n_felt_versjon'].forEach(i => { const el = document.getElementById(i); if (el) el.style.display = kun ? 'none' : ''; });
}

// ── Modellvelger i «+ Ny ordre» (s90-20261120-modellvelger, 2026-11-25) ──
// Bare 2 av 77 aktive bil-ordrer hadde en modellnøkkel (ordrer.portal_modell_slug) 20.11: de som kom fra portalen/e-post. Her velger den ansatte
// modellen fra katalogen (S.portalModellKobling, samme tabell portal_koble_bestilling bruker; kolonnen har fremmednøkkel dit), og Merke/Modell
// fylles med katalogens tekst. Fritekst er reserven: velges ingenting, eller endres Merke/Modell etterpå, lagres ingen nøkkel (som før).
// Fakturering: med nøkkel bruker finnFikenOmbyggingModell/kanoniskMerkeModell katalogens tekst og slug, men siden teksten er NØYAKTIG katalogens,
// gir det samme Fiken-numre som fritekst (bevist for alle katalograder i test/modellvelger-ny-ordre.test.js).
function nyOrdreModellValg() {
  const rader = (Array.isArray(S.portalModellKobling) ? S.portalModellKobling : [])
    .filter(r => r && typeof r.portal_modell_slug === 'string' && r.portal_modell_slug && String(r.merke || '').trim() && String(r.modell || '').trim());
  const nokkel = r => `${String(r.merke).trim()} ${String(r.modell).trim()}`.toLowerCase();
  const antall = {};
  rader.forEach(r => { antall[nokkel(r)] = (antall[nokkel(r)] || 0) + 1; });
  return rader.map(r => {
    const merke = String(r.merke).trim(), modell = String(r.modell).trim();
    // To katalograder med samme tekst (ID BUZZ kort/lang): skilles med siste ledd i nøkkelen.
    const etikett = `${merke} ${modell}` + (antall[nokkel(r)] > 1 ? ` (${r.portal_modell_slug.split('-').pop()})` : '');
    return { slug: r.portal_modell_slug, merke, modell, etikett };
  }).sort((a, b) => a.etikett.localeCompare(b.etikett, 'no'));
}
function renderNyOrdreModellValg() {
  const el = document.getElementById('n_modellvalg'); if (!el) return;
  el.innerHTML = '<option value="">– Velg modell –</option>'
    + nyOrdreModellValg().map(m => `<option value="${esc(m.slug)}">${esc(m.etikett)}</option>`).join('');
  el.value = '';
}
function velgNyOrdreModell(slug) {
  const m = nyOrdreModellValg().find(x => x.slug === slug);
  if (!m) return; // «skriv selv»: feltene røres ikke
  document.getElementById('n_merke').value = m.merke;
  document.getElementById('n_modell').value = m.modell;
  // Samme forslag som når man skriver i feltene selv.
  renderModellForslag('n_merke','n_modell','n_modell_forslag');
  renderTypeForslag('n_merke','n_modell','n_type','n_type_forslag');
  renderVariantForslag('n_merke','n_modell','n_type','n_variant','n_variant_forslag');
  renderVersjonForslag('n_merke','n_modell','n_type','n_versjon','n_versjon_forslag');
  renderForhandlerForslag('n_merke','n_modell','n_kunde','n_kunde_forslag');
}
// Den valgte nøkkelen, men bare når Merke og Modell fortsatt er katalogens tekst (uten forskjell på store/små bokstaver og mellomrom i endene).
function nyOrdreValgtModellSlug() {
  const slug = document.getElementById('n_modellvalg')?.value || '';
  const m = slug ? nyOrdreModellValg().find(x => x.slug === slug) : null;
  if (!m) return null;
  const lik = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  return lik(document.getElementById('n_merke')?.value, m.merke) && lik(document.getElementById('n_modell')?.value, m.modell) ? m.slug : null;
}
// Skriver den ansatte noe annet i Merke/Modell etter å ha valgt en modell, nullstilles valget, så skjemaet ikke sier noe annet enn det som lagres.
function nyOrdreModellTekstEndret() {
  const el = document.getElementById('n_modellvalg');
  if (el && el.value && !nyOrdreValgtModellSlug()) el.value = '';
}

// ════════════════════════════════════════════════════
// FLYTT
// ════════════════════════════════════════════════════
function openFlytt(id) {
  flyttOrdreId=id;
  document.getElementById('fl_dato').value=new Date().toISOString().split('T')[0];
  openModal('flytt');
}
async function bekreftFlytt() {
  const o=S.ordrer.find(x=>x.id===flyttOrdreId); if(!o) return;
  if (kalenderUtenAdminArk(o)) {
    // Leveranse eller «kun ekstrautstyr»: bare kalendertiden settes (målrettet skriving). Time på biltilsynet/Admin-ark gjelder biler som bygges om, og chassis.nr kan være samme som en bil.
    const dato = document.getElementById('fl_dato').value, tid = document.getElementById('fl_tid').value || '09:00';
    const ugyldig = leveranseKalenderUgyldig(dato, tid);
    if (ugyldig) { visToast(ugyldig); return; }
    const ok = await leveranseSettKalender(o, dato, tid, 'Flyttet til kalender: ' + dato + ' ' + tid);
    if (!ok) return;
    closeModal('flytt'); renderAll();
    if (activeOrdreId===flyttOrdreId) buildOrdreDetail();
    return;
  }
  o.kalenderDato=document.getElementById('fl_dato').value;
  o.kalenderTid=document.getElementById('fl_tid').value;
  logChange(o,'Flyttet til kalender: '+o.kalenderDato+' '+o.kalenderTid);
  // Må speile Time på biltilsynet/Admin-arkets Time bekreftet på samme måte som
  // drag-og-slipp (bekreftKalenderSted()) og fjerning (fjernFraKalender()) gjør - ellers
  // blir de stående på den GAMLE datoen etter en flytting, som fortsatt trigger 30-min-
  // varselet på feil dag og viser feil dato i Admin-arket (rapportert av Henrik: varsel om
  // biltilsyn i dag for en ordre som ikke lenger sto i kalenderen i dag).
  if (o.chassis) {
    await adminArkLagreFelter({chassisNr: o.chassis, _erOrdre: true}, {
      timeBekreftet: o.kalenderDato || '',
      timeBekreftetTid: o.kalenderTid || '',
      timeBekreftetSted: o.tidBiltilsynetSted || ''
    });
  } else {
    o.tidBiltilsynet = o.kalenderDato || '';
    o.tidBiltilsynetTid = o.kalenderTid || '';
    save(flyttOrdreId);
    await lagreBiltilsynTidPaaOrdre(o);
  }
  closeModal('flytt'); renderAll();
  if (activeOrdreId===flyttOrdreId) buildOrdreDetail();
  if (document.getElementById('admin')?.classList.contains('active')) renderAdminArk();
}

// ════════════════════════════════════════════════════
// GODKJENNING
// ════════════════════════════════════════════════════
async function bekreftGodkjenn() {
  // «Godkjenn og lukk» arkiverer også ordren (status 'arkivert'), så samme fakturasperre som arkiver().
  // Sjekkes FØR PIN-en, så en godkjenner som stoppes ikke bruker opp PIN-forsøk.
  const oSperre = S.ordrer.find(x=>x.id===activeOrdreId);
  const sperre = arkiveringFakturaSperre(oSperre);
  if (sperre === 'sperret') {
    document.getElementById('godkjErr').textContent = ARKIVER_UFAKTURERT_MELDING;
    visToast(ARKIVER_UFAKTURERT_MELDING);
    return;
  }
  const pin=document.getElementById('godkjPIN').value;
  let godkjenner = null;
  let forMangeForsok = false;
  if (db) {
    const { data, error } = await db.rpc('login_med_pin', { kandidat_pin: pin });
    if (error?.message?.includes('FOR_MANGE_FORSOK')) forMangeForsok = true;
    else if (!error && data && data.length && (data[0].rolle==='godkjenner'||data[0].rolle==='admin')) godkjenner = data[0];
  }
  if (!godkjenner){
    let melding = forMangeForsok ? 'For mange feilforsøk – vent noen minutter og prøv igjen' : 'Feil PIN eller ikke godkjenner';
    // Etter en nødbrems avviser databasen også en gammel PIN som ikke er byttet ennå (samme svar som feil PIN).
    if (!forMangeForsok && db && typeof nodbremsPinBytteKanGjelde === 'function' && await nodbremsPinBytteKanGjelde()) {
      melding += '. Har du ikke satt ny PIN etter at admin stengte innloggingen, må du logge inn selv og sette ny PIN først.';
    }
    document.getElementById('godkjErr').textContent = melding;
    return;
  }
  const o=S.ordrer.find(x=>x.id===activeOrdreId); if(!o) return;
  // Admin: bekreft bevisst at en ufakturert bil-ordre lukkes (etter riktig PIN, før noe skrives).
  // Regnes ut på nytt her: ordren kan ha blitt fakturert mens PIN-en ble sjekket.
  const fakturaOverstyr = arkiveringFakturaSperre(o) === 'admin_overstyr';
  if (fakturaOverstyr && !bekreftArkiverUfakturert(o)) return;
  const btn = document.querySelector('#godkjenn .btn.red');
  if (btn) { btn.disabled = true; btn.textContent = 'Lagrer...'; }
  o.godkjent=true; o.godkjennerNavn=godkjenner.navn; o.status='arkivert';
  const tvangsflytOk = tvangsflyt(o).every(t=>t.ok);
  const overstyrTekst = (!tvangsflytOk && me?.rolle==='admin') ? ' (tvangsflyt overstyrt av admin - ikke alle punkter var fullført)' : '';
  // logChange() persisterer logglinjen atomisk selv (se egen kommentar der) - denne
  // målrettede skrivingen sender derfor ikke lenger "endringer" selv (fjernet 2026-10-22,
  // samme rotårsak som dokumenter-kappløpet).
  logChange(o, 'Godkjent og lukket av '+godkjenner.navn+overstyrTekst+(fakturaOverstyr ? ARKIVER_UFAKTURERT_LOGG : ''));
  planleggLocalSpeiling();
  // Samme manglende beskyttelse som arkiver() - denne målrettede status-skrivingen (se
  // kommentaren i core.js save()) manglet ignorerRealtimeFor (funnet 2026-10-14).
  ignorerRealtimeFor.add(activeOrdreId);
  setTimeout(()=>ignorerRealtimeFor.delete(activeOrdreId), 10000);
  let feil = null;
  if (db) {
    const { error } = await db.from('ordrer').update({godkjent:o.godkjent, godkjenner_navn:o.godkjennerNavn, status:o.status}).eq('id', activeOrdreId);
    if (error) feil = error.message;
  }
  if (feil) {
    // Lagringen feilet - ikke la det se ut som ordren er lukket når den ikke er det
    o.godkjent=false; o.godkjennerNavn=''; o.status='aktiv';
    if (btn) { btn.disabled = false; btn.textContent = 'Godkjenn og lukk'; }
    visToast('Kunne ikke lukke ordren: ' + feil + ' — prøv igjen.');
    return;
  }
  document.getElementById('godkjPIN').value='';
  document.getElementById('godkjErr').textContent='';
  if (btn) { btn.disabled = false; btn.textContent = 'Godkjenn og lukk'; }
  closeModal('godkjenn'); tilbakeOrdreList(); renderAll();
}

// ════════════════════════════════════════════════════
// FOTO
// ════════════════════════════════════════════════════
function openLightbox(imgId) {
  const img = document.getElementById(imgId);
  if (!img) return;
  document.getElementById('lightbox-img').src = img.src;
  document.getElementById('lightbox').classList.add('show');
  lbResetZoom();
}
function closeLightbox() {
  document.getElementById('lightbox').classList.remove('show');
  document.getElementById('lightbox-img').src = '';
  lbResetZoom();
}
document.addEventListener('keydown', e => { if(e.key==='Escape') closeLightbox(); });

// Zoom/pan i lightbox — dobbeltklikk/dobbelttrykk, scroll og knip-til-zoom.
// Bruker KUN Pointer Events (dekker mus, touch og penn i ett og samme API) - separate
// touch-handlere ved siden av gjorde at et to-fingers knip også trigget pointerdown/move
// for hver finger, og de to logikkene kjempet om samme lbX/lbY/lbScale samtidig. Det ga
// synlig hakking/rykking under knip på mobil (bekreftet ved å fjerne touch-handlerne).
let lbScale = 1, lbX = 0, lbY = 0;
let lbDrag = null;                 // { startX, startY } - aktiv panning med én peker
let lbPinchStart = null;           // { dist, scale } - aktiv knip med to pekere
const lbPointers = new Map();      // pointerId -> { x, y }, alle pekere som er nede nå

function lbApplyTransform() {
  const img = document.getElementById('lightbox-img');
  img.style.transform = `translate(${lbX}px, ${lbY}px) scale(${lbScale})`;
  img.style.cursor = lbScale > 1 ? 'grab' : 'zoom-in';
}
function lbResetZoom() {
  lbScale = 1; lbX = 0; lbY = 0; lbDrag = null; lbPinchStart = null; lbPointers.clear();
  lbApplyTransform();
}
function lbToggleZoom() {
  if (lbScale > 1) { lbResetZoom(); return; }
  lbScale = 2.5;
  lbApplyTransform();
}
function lbWheel(e) {
  e.preventDefault();
  const faktor = e.deltaY < 0 ? 1.15 : 1/1.15;
  lbScale = Math.min(6, Math.max(1, lbScale * faktor));
  if (lbScale === 1) { lbX = 0; lbY = 0; }
  lbApplyTransform();
}
function lbPinchDist() {
  const [p1, p2] = [...lbPointers.values()];
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}
function lbPointerDown(e) {
  e.target.setPointerCapture(e.pointerId);
  lbPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lbPointers.size === 2) {
    lbDrag = null; // andre finger ned - knip tar over for en ev. pågående panning
    lbPinchStart = { dist: lbPinchDist(), scale: lbScale };
  } else if (lbPointers.size === 1 && lbScale > 1) {
    lbDrag = { startX: e.clientX - lbX, startY: e.clientY - lbY };
  }
}
function lbPointerMove(e) {
  if (!lbPointers.has(e.pointerId)) return;
  lbPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lbPointers.size === 2 && lbPinchStart) {
    e.preventDefault();
    lbScale = Math.min(6, Math.max(1, lbPinchStart.scale * (lbPinchDist() / lbPinchStart.dist)));
    if (lbScale === 1) { lbX = 0; lbY = 0; }
    lbApplyTransform();
  } else if (lbDrag) {
    lbX = e.clientX - lbDrag.startX;
    lbY = e.clientY - lbDrag.startY;
    lbApplyTransform();
  }
}
function lbPointerUp(e) {
  lbPointers.delete(e.pointerId);
  lbPinchStart = null;
  lbDrag = null;
  // Én finger ble liggende igjen etter at den andre slapp under et knip - fortsett som
  // panning fra der den fingeren faktisk er nå, i stedet for å bare stoppe brått.
  if (lbPointers.size === 1 && lbScale > 1) {
    const [[, p]] = lbPointers;
    lbDrag = { startX: p.x - lbX, startY: p.y - lbY };
  }
}

async function slaOppRegnr(ordreId) {
  const o = S.ordrer.find(x=>x.id===ordreId); if(!o) return;
  const regnr = (document.getElementById('regnr_'+ordreId)?.value || o.regnr || '').trim().toUpperCase().replace(/\s/g,'');
  const statusEl = document.getElementById('regnrStatus_'+ordreId);
  if (!regnr) { if(statusEl) statusEl.innerHTML='<span style="color:#fca5a5">Skriv inn reg.nr først</span>'; return; }
  if(statusEl) statusEl.innerHTML='<span style="color:#a1a1aa">Søker...</span>';
  try {
    // Kaller en Supabase Edge Function (vegvesen-oppslag) i stedet for Statens vegvesen
    // direkte - nøkkelen holdes server-side der, se funksjonens egen kommentar for hvorfor.
    const res = await edgeFetch('vegvesen-oppslag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regnr })
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'Ikke funnet');
    const { merke, modell, aar, chassis } = data;
    if (erKunEkstrautstyr(o)) {
      // «Kun ekstrautstyr» (Henrik 2026-11-19): Type og Versjon er ikke med i ordren (skjulte felt skrives ikke). Det som vises er Merke og Modell, så de fylles ut (bare hvis tomme:
      // et navn noen har skrevet inn overskrives ikke, siden appen slår opp utstyr og priser på akkurat det).
      if (merke && !(o.merke||'').trim()) o.merke = merke;
      if (modell && !(o.modell||'').trim()) o.modell = modell;
    } else {
      if (merke)   { o.type    = merke+(modell?' '+modell:''); }
      if (aar)     { o.versjon = aar; }
    }
    // Chassis-nr skal alltid være nøyaktig 17 tegn i denne appen (se sf()) - Statens
    // vegvesen sitt understellsnummer-felt kan i sjeldne tilfeller være kortere/lengre
    // (eldre/spesialkjøretøy), så vi lar heller det eksisterende feltet stå enn å bryte
    // den regelen automatisk.
    if (chassis && chassis.length === 17) { o.chassis = chassis; }
    logChange(o, 'Bilinfo hentet fra Statens vegvesen: '+merke+' '+modell);
    save(ordreId); buildOrdreDetail();
    // buildOrdreDetail() bytter ut hele detaljen, så meldingen må skrives til det NYE elementet (det gamle sitter ikke lenger i siden).
    const statusElNa = document.getElementById('regnrStatus_'+ordreId) || statusEl;
    if(statusElNa) statusElNa.innerHTML=`<span style="color:#86efac">✔ Funnet: ${esc(merke)} ${esc(modell)} ${esc(aar)}</span>`;
  } catch(e) {
    if(statusEl) statusEl.innerHTML='<span style="color:#fca5a5">Ikke funnet – fyll inn manuelt</span>';
  }
}
// Samme oppslag som slaOppRegnr(), bare mot Ny ordre-skjemaets egne felt i stedet for
// en allerede lagret ordre - det finnes jo ingen S.ordrer-rad å skrive til ennå her.
async function slaOppRegnrNyOrdre() {
  const regnr = (document.getElementById('n_regnr')?.value || '').trim().toUpperCase().replace(/\s/g,'');
  const statusEl = document.getElementById('n_regnrStatus');
  if (!regnr) { if(statusEl) statusEl.innerHTML='<span style="color:#fca5a5">Skriv inn reg.nr først</span>'; return; }
  if(statusEl) statusEl.innerHTML='<span style="color:#a1a1aa">Søker...</span>';
  try {
    const res = await edgeFetch('vegvesen-oppslag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regnr })
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || 'Ikke funnet');
    const { merke, modell, aar, chassis } = data;
    if (document.getElementById('n_kunEkstrautstyr')?.checked) {
      // «Kun ekstrautstyr» (Henrik 2026-11-19): Type og Versjon er skjult og ikke med i ordren, så oppslaget fyller Merke og Modell (bare hvis tomme).
      const merkeInput = document.getElementById('n_merke'), modellInput = document.getElementById('n_modell');
      if (merke && merkeInput && !merkeInput.value.trim()) merkeInput.value = merke;
      if (modell && modellInput && !modellInput.value.trim()) modellInput.value = modell;
    } else {
      const typeInput = document.getElementById('n_type');
      if (merke && typeInput) {
        typeInput.value = merke+(modell?' '+modell:'');
        // Trigger samme oninput-kjede som når man skriver selv, slik at Variant/Versjon
        // sine forslagslister oppdaterer seg til det som faktisk hører til denne typen.
        typeInput.dispatchEvent(new Event('input', {bubbles:true}));
      }
      const versjonInput = document.getElementById('n_versjon');
      if (aar && versjonInput) versjonInput.value = aar;
    }
    if (chassis && chassis.length === 17) {
      const chassisInput = document.getElementById('n_chassis');
      if (chassisInput) chassisInput.value = chassis;
      const chassisTel = document.getElementById('n_chassis_tel');
      if (chassisTel) chassisTel.textContent = '17/17';
    }
    if(statusEl) statusEl.innerHTML=`<span style="color:#86efac">✔ Funnet: ${esc(merke)} ${esc(modell)} ${esc(aar)}</span>`;
  } catch(e) {
    if(statusEl) statusEl.innerHTML='<span style="color:#fca5a5">Ikke funnet – fyll inn manuelt</span>';
  }
}

async function lastOppFoto(e, id, side, idx) {
  const file=e.target.files[0]; if(!file) return;
  if(!S.ordrer.find(x=>x.id===id)) return;

  // Vis lasteindikator i fotoboksen
  const boksId = `foboks_${side}_${idx}`;
  const boks = document.getElementById(boksId);
  if(boks) boks.innerHTML = '<div style="font-size:22px">⏳</div><div style="font-size:11px">Laster opp...</div>';

  const komprimert = await komprimer(file, 1200, 0.82);

  let url = null;
  if (db) {
    try {
      const filnavn = `${id}/${side}_${idx}_${Date.now()}.jpg`;
      const { error } = await db.storage.from('bilder').upload(filnavn, komprimert, {contentType:'image/jpeg', upsert:true, cacheControl:'31536000'});
      if (!error) {
        const { data } = db.storage.from('bilder').getPublicUrl(filnavn);
        url = data.publicUrl;
      } else {
        console.warn('Storage feil:', error.message);
        visToast('Sky-lagring feilet (' + error.message + ') — lagrer lokalt');
      }
    } catch(err) {
      console.warn('Storage unntak:', err);
      visToast('Sky-lagring feilet — lagrer lokalt');
    }
  }
  // Fallback til base64 — komprimerer hardt for å holde filstørrelse liten
  if (!url) {
    const liten = await komprimer(file, 600, 0.65);
    url = await new Promise(res=>{
      const reader=new FileReader();
      reader.onload=ev=>res(ev.target.result);
      reader.readAsDataURL(liten);
    });
  }

  // Re-hent ordren fra S.ordrer — oppdaterApp() kan ha erstattet den under async-operasjoner
  const o = S.ordrer.find(x=>x.id===id);
  if (!o) { visToast('Ordren ble oppdatert under opplasting — prøv igjen'); return; }

  o[FOTO_SIDER[side].felt][idx]=url;
  if (!inFlightFotos[id]) inFlightFotos[id]={};
  inFlightFotos[id][`${side}_${idx}`]=url;
  logChange(o,'Bilde lastet opp');
  save(id);

  // Oppdater kun denne fotoboksen — ikke full rebuild
  oppdaterFotoboks(o, side, idx);
  // Oppdater telleren i korttittelen
  Object.keys(FOTO_SIDER).forEach(s => {
    const teller = document.getElementById(`bildeTeller_${s}_${id}`);
    if (teller) {
      const antall = o[FOTO_SIDER[s].felt].filter(Boolean).length;
      teller.textContent = antall + '/' + FOTO_SIDER[s].labler.length;
      teller.style.color = antall === FOTO_SIDER[s].labler.length ? '#4ade80' : '#fca5a5';
    }
  });
}

function oppdaterFotoboks(o, side, idx) {
  const boksId = `foboks_${side}_${idx}`;
  const boks = document.getElementById(boksId);
  if(!boks) return;
  const url = o[FOTO_SIDER[side].felt][idx];
  const imgId = `fo_${side}_${idx}_src`;
  if(url) {
    boks.innerHTML = `<img id="${imgId}" ${filBildeAttr(url)} style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:8px 8px 0 0" onerror="this.style.display='none';this.parentElement.querySelector('.fo-feil')?.style&&(this.parentElement.querySelector('.fo-feil').style.display='flex')">
      <div class="fo-feil" style="display:none;position:absolute;inset:0;align-items:center;justify-content:center;flex-direction:column;font-size:11px;color:#f87171;background:#3f0000;border-radius:8px 8px 0 0;padding:4px;text-align:center">⚠️ Bilde<br>ikke tilgjengelig</div>
      <div class="hover-del" onclick="event.stopPropagation()">
        <button data-viewonly onclick="openLightbox('${imgId}')" title="Vis">🔍</button>
        <button onclick="document.getElementById('fo_${side}_${idx}').click()" title="Bytt">📷</button>
        <button onclick="slettFoto('${o.id}','${side}',${idx})" title="Slett">🗑</button>
      </div>`;
    boks.onclick = ()=>openLightbox(imgId);
  } else {
    const lbl = FOTO_SIDER[side].labler[idx];
    boks.innerHTML = `<div style="font-size:22px">📷</div><div>${lbl}</div>`;
    boks.onclick = ()=>document.getElementById(`fo_${side}_${idx}`).click();
  }
}

function komprimer(file, maxPx, kvalitet) {
  return new Promise(resolve=>{
    const img=new Image();
    const url=URL.createObjectURL(file);
    img.onload=()=>{
      URL.revokeObjectURL(url);
      let w=img.width, h=img.height;
      if(w>maxPx||h>maxPx){
        if(w>h){h=Math.round(h*maxPx/w);w=maxPx;}
        else{w=Math.round(w*maxPx/h);h=maxPx;}
      }
      const c=document.createElement('canvas');
      c.width=w; c.height=h;
      c.getContext('2d').drawImage(img,0,0,w,h);
      c.toBlob(b=>resolve(b),'image/jpeg',kvalitet);
    };
    img.src=url;
  });
}

async function gjenopprettFotos(id) {
  if (!db) { visToast('Ikke koblet til Supabase'); return; }
  const o = S.ordrer.find(x=>x.id===id); if (!o) return;
  const { data: filer, error } = await db.storage.from('bilder').list(String(id));
  if (error || !filer?.length) { visToast('Ingen bildefiler funnet i Storage for denne ordren'); return; }
  let gjenopprettet = 0;
  filer.forEach(fil => {
    const deler = fil.name.split('_');
    if (deler.length < 2) return;
    const side = deler[0];
    const idx = parseInt(deler[1]);
    if (isNaN(idx) || idx < 0 || idx > 5 || !FOTO_SIDER[side]) return;
    // «Kun ekstrautstyr» (Henrik 2026-11-19): ankomst- og skadebilder (og manglende deler) er ikke med i ordren, så bare Levering gjenopprettes.
    if (erKunEkstrautstyr(o) && side !== 'l') return;
    const { data } = db.storage.from('bilder').getPublicUrl(`${id}/${fil.name}`);
    const url = data.publicUrl;
    const felt = FOTO_SIDER[side].felt;
    if (!o[felt][idx]) { o[felt][idx] = url; gjenopprettet++; }
  });
  if (gjenopprettet === 0) { visToast('Alle plasser er allerede fylt — ingen mangler å gjenopprette'); return; }
  save(id); buildOrdreDetail();
  visToast(gjenopprettet + ' bilde(r) gjenopprettet fra Storage!', 'ok');
}

// En fil i bøtta ordre-dokumenter kan peke fra FLERE steder: et Vegvesen-dokument generert for en hel flåte lagres ÉN gang (under mappa
// til første medlem) men står i dokumentlista til alle medlemmene, og en forhandlers fullmakt er EN fil (forhandlere/<id>/...) som kopieres
// inn i hver ordre for forhandleren og eies av kontakten. Å slette filen fordi EN ordre slipper den, ga ødelagte lenker på de andre
// (funnet 2026-11-02: 24 delte flåtefiler og 2 delte fullmaktfiler i de ekte dataene). Er du i tvil, returneres true (ikke slett).
function dokumentSti(urlEllerSti) {
  let sti = String(urlEllerSti || '');
  const i = sti.indexOf('/ordre-dokumenter/');
  if (i >= 0) sti = sti.slice(i + '/ordre-dokumenter/'.length);
  sti = sti.split('?')[0];
  try { return decodeURIComponent(sti); } catch (e) { return sti; }
}
function storageFilBrukesAvAndre(urlEllerSti, unntattOrdreIder) {
  const sti = dokumentSti(urlEllerSti);
  if (!sti) return true;
  if (sti.startsWith('forhandlere/')) return true; // forhandlerfullmakt eies av kontakten, aldri av en enkelt ordre
  if ((S.kontakter || []).some(k => k.fullmaktUrl && dokumentSti(k.fullmaktUrl) === sti)) return true;
  const unntatt = unntattOrdreIder || [];
  return (S.ordrer || []).some(x => !unntatt.includes(x.id) && (x.dokumenter || []).some(d => d.url && dokumentSti(d.url) === sti));
}

// Rydder opp ALLE Storage-filer som hører til en ordre (bilder - ankomst/levering/
// avstand-skader/signatur - og dokumenter, alt ligger under en mappe navngitt med
// ordre-id-en i sin respektive bucket) - kalles når selve ordren slettes for godt,
// slik at filene ikke blir liggende igjen og ta opp lagringsplass uten grunn.
async function slettOrdreStorageFiler(id) {
  if (!db) return;
  for (const bucket of ['bilder', 'ordre-dokumenter']) {
    try {
      const { data: filer, error } = await db.storage.from(bucket).list(String(id));
      if (error) { console.warn(`Kunne ikke liste ${bucket}-filer for ordre ${id}:`, error.message); continue; }
      // Delte dokumentfiler (flåte, fullmakt) beholdes så lenge en annen ordre peker på dem.
      const skalSlettes = (filer || []).filter(f => bucket !== 'ordre-dokumenter' || !storageFilBrukesAvAndre(`${id}/${f.name}`, [id]));
      if (skalSlettes.length) {
        const { error: rmErr } = await db.storage.from(bucket).remove(skalSlettes.map(f => `${id}/${f.name}`));
        if (rmErr) console.warn(`Kunne ikke slette ${bucket}-filer for ordre ${id}:`, rmErr.message);
      }
    } catch (e) {
      console.warn(`Uventet feil ved opprydding av ${bucket}-filer for ordre ${id}:`, e);
    }
  }
}

async function slettFoto(id, side, idx) {
  const o=S.ordrer.find(x=>x.id===id); if(!o) return;
  const felt = FOTO_SIDER[side].felt;
  const url = o[felt][idx];
  // Slett fra Supabase Storage hvis det er en URL (ikke base64)
  if (db && url && url.startsWith('http')) {
    const filnavn = url.split('/bilder/')[1];
    if (filnavn) await db.storage.from('bilder').remove([filnavn]);
  }
  o[felt][idx]=null;
  save(id); buildOrdreDetail();
}

// Bilder - manglende deler: i motsetning til Ankomst/Levering/Avstand-skader (faste,
// navngitte plasser via FOTO_SIDER) er dette en fritt voksende liste - fra 0 til
// uendelig bilder, lagt til/fjernet fritt (bedt om av Henrik 2026-09-15). Egen, enklere
// opplastings-/slettefunksjon i stedet for å tvinge inn i FOTO_SIDER-mønsteret.
async function lastOppBildeManglendeDel(e, id) {
  const file = e.target.files[0]; if (!file) return;
  const o = S.ordrer.find(x=>x.id===id); if (!o) return;
  const listeEl = document.getElementById('manglendeDelerListe_' + id);
  if (listeEl) listeEl.insertAdjacentHTML('beforeend', '<div class="photo-box" id="manglendeDelLaster"><div style="font-size:22px">⏳</div><div style="font-size:11px">Laster opp...</div></div>');

  const komprimert = await komprimer(file, 1200, 0.82);
  let url = null;
  if (db) {
    try {
      const filnavn = `${id}/m_${Date.now()}.jpg`;
      const { error } = await db.storage.from('bilder').upload(filnavn, komprimert, {contentType:'image/jpeg', upsert:true, cacheControl:'31536000'});
      if (!error) { url = db.storage.from('bilder').getPublicUrl(filnavn).data.publicUrl; }
      else { console.warn('Storage feil:', error.message); visToast('Sky-lagring feilet (' + error.message + ') — lagrer lokalt'); }
    } catch(err) { console.warn('Storage unntak:', err); visToast('Sky-lagring feilet — lagrer lokalt'); }
  }
  if (!url) {
    const liten = await komprimer(file, 600, 0.65);
    url = await new Promise(res=>{ const reader=new FileReader(); reader.onload=ev=>res(ev.target.result); reader.readAsDataURL(liten); });
  }

  const oNa = S.ordrer.find(x=>x.id===id);
  if (!oNa) { visToast('Ordren ble oppdatert under opplasting — prøv igjen'); return; }
  oNa.bilderManglendeDeler = [...(oNa.bilderManglendeDeler||[]), url];
  logChange(oNa, 'Bilde av manglende del lastet opp');
  save(id);
  buildOrdreDetail();
}
async function slettBildeManglendeDel(id, idx) {
  const o = S.ordrer.find(x=>x.id===id); if (!o) return;
  const url = (o.bilderManglendeDeler||[])[idx];
  if (db && url && url.startsWith('http')) {
    const filnavn = url.split('/bilder/')[1];
    if (filnavn) await db.storage.from('bilder').remove([filnavn]);
  }
  o.bilderManglendeDeler = (o.bilderManglendeDeler||[]).filter((_,i) => i !== idx);
  logChange(o, 'Bilde av manglende del slettet');
  save(id);
  buildOrdreDetail();
}

const DOK_TILLATTE_EXT = ['pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods','txt','csv','jpg','jpeg','png','heic'];
function dokIkon(navn) {
  const ext = (navn.split('.').pop()||'').toLowerCase();
  if (ext==='pdf') return '📄';
  if (['doc','docx','odt'].includes(ext)) return '📝';
  if (['xls','xlsx','ods','csv'].includes(ext)) return '📊';
  if (['ppt','pptx'].includes(ext)) return '📑';
  if (['jpg','jpeg','png','heic'].includes(ext)) return '🖼️';
  return '📁';
}
function dokumenterListeHTML(o) {
  const dok = o.dokumenter||[];
  dokumentKrympingSjekk(o); // diagnostikk, se core.js (DIAGNOSTIKK: dokumentlista som krymper på SKJERMEN)
  if (!dok.length) return '<div class="muted small">Ingen dokumenter lagt til</div>';
  // Kun admin kan slette dokumenter (bedt om av Henrik 2026-10-01 - godkjenner mistet denne).
  const kanSletteDok = me && me.rolle==='admin';
  return dok.map((d,i)=>`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #27272a30">
      <a ${filLenkeAttr(d.url)} style="color:#ef4444;font-weight:600;text-decoration:none;font-size:13px;word-break:break-word">${dokIkon(d.navn)} ${esc(d.navn)}</a>
      ${kanSletteDok?`<button onclick="slettDokument('${o.id}',${i})" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:15px;padding:0;flex-shrink:0">✕</button>`:''}
    </div>`).join('');
}

async function lastOppEtDokument(file, id) {
  const ext = (file.name.split('.').pop()||'').toLowerCase();
  if (!DOK_TILLATTE_EXT.includes(ext)) { visToast(`"${file.name}" - filtype ikke tillatt`); return; }
  const o = S.ordrer.find(x=>x.id===id); if (!o) return;
  if (!db) { visToast('Ikke koblet til Supabase'); return; }
  // Supabase Storage tillater ikke æøå/mellomrom/spesialtegn i selve filbanen -
  // det opprinnelige filnavnet vises fortsatt i appen (lagret i "navn" under),
  // dette er kun den tekniske lagringsnøkkelen.
  const tryggNavn = file.name
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // æ/ø/å m.fl. -> nærmeste ascii-bokstav
    .replace(/[^a-zA-Z0-9.\-]/g, '_');
  const filnavn = `${id}/${Date.now()}_${tryggNavn}`;
  const { error } = await db.storage.from('ordre-dokumenter').upload(filnavn, file, {contentType: file.type || 'application/octet-stream', cacheControl:'31536000'});
  if (error) { visToast(`Feil ved opplasting av "${file.name}": ` + error.message); return; }
  const { data } = db.storage.from('ordre-dokumenter').getPublicUrl(filnavn);
  const nyttDok = { navn: file.name, url: data.publicUrl, lastetOppAv: me.navn, dato: new Date().toISOString() };
  // Selve "dokumenter"-kolonnen oppdateres nå ATOMISK i databasen (oppdater_ordre_dokument,
  // samme radlåste funksjon som Vegvesen-dokumentene bruker, se migrasjonen 20261022120000)
  // i stedet for å lese/endre/skrive hele lista fra nettleserens eget minne - uten dette
  // kunne et dokument en annen ansatt lastet opp/slettet på samme ordre omtrent samtidig
  // forsvinne sporløst, akkurat som den bekreftede Vegvesen-hendelsen 2026-10-22, bare via
  // denne manuelle opplastingsveien.
  const { data: rpcData, error: dbError } = await db.rpc('oppdater_ordre_dokument', { p_ordre_id: id, p_navn: file.name, p_dokument: nyttDok });
  if (dbError) { visToast(`Kunne ikke lagre "${file.name}" i dokumentlisten: ` + dbError.message); return; }
  const forrige = rpcData?.forrige || null;
  o.dokumenter = rpcData?.dokumenter || [...(o.dokumenter||[]), nyttDok];
  if (forrige?.url) {
    const gammeltFilnavn = forrige.url.split('/ordre-dokumenter/')[1];
    // Den gamle filen kan være delt (flåte/fullmakt): da slettes den ikke, bare lenka på DENNE ordren er byttet ut.
    if (gammeltFilnavn && !storageFilBrukesAvAndre(forrige.url, [id])) await db.storage.from('ordre-dokumenter').remove([gammeltFilnavn]);
    logChange(o, 'Erstattet dokument med ny versjon: ' + file.name);
  } else {
    logChange(o, 'Lastet opp dokument: ' + file.name);
  }
}

// Delt av både filvelgeren og dra-og-slipp-boksen - laster opp én fil om gangen (Supabase
// Storage-kallet gjøres sekvensielt), men rerendrer kun ÉN gang til slutt i stedet for én
// gang per fil.
async function lastOppFlereDokumenter(files, id) {
  // Kun admin kan laste opp dokumenter (bedt om av Henrik 2026-10-01 - godkjenner mistet denne).
  if (!me || me.rolle!=='admin') return;
  for (const file of files) await lastOppEtDokument(file, id);
  planleggLocalSpeiling();
  const o = S.ordrer.find(x=>x.id===id);
  const listEl = document.getElementById('dokumenterListe_'+id);
  if (listEl && o) listEl.innerHTML = dokumenterListeHTML(o);
}

async function lastOppDokument(e, id) {
  const files = Array.from(e.target.files||[]);
  if (!files.length) return;
  await lastOppFlereDokumenter(files, id);
  e.target.value = '';
}

function dokDragOver(e, id) {
  e.preventDefault();
  document.getElementById('dokDropzone_'+id)?.classList.add('dok-dropzone-over');
}
function dokDragLeave(e, id) {
  document.getElementById('dokDropzone_'+id)?.classList.remove('dok-dropzone-over');
}
async function dokDrop(e, id) {
  e.preventDefault();
  document.getElementById('dokDropzone_'+id)?.classList.remove('dok-dropzone-over');
  const files = Array.from(e.dataTransfer?.files || []);
  if (!files.length) { visTomDropToast(); return; }
  await lastOppFlereDokumenter(files, id);
}

async function slettDokument(id, idx) {
  // Kun admin kan slette dokumenter (bedt om av Henrik 2026-10-01 - godkjenner mistet denne).
  if (!me || me.rolle!=='admin') return;
  const o = S.ordrer.find(x=>x.id===id); if (!o) return;
  const dok = o.dokumenter[idx]; if (!dok) return;
  if (!confirm(`Slette "${dok.navn}"?`)) return;

  // Et Vegvesen-dokument generert for en hel flåte har samme navn+url på ALLE
  // medlemsordrene (se vegvesenLagreGenerertDokumentFlere) - må fjernes fra alle,
  // ellers sitter søsken-ordrene igjen med ødelagte lenker når storage-filen slettes.
  const kontekst = vegvesenFlateKontext(o);
  const beroerte = kontekst ? kontekst.medlemmer.filter(m => (m.dokumenter||[]).some(d => d.navn===dok.navn && d.url===dok.url)) : [o];
  dokumentTapBevisst(beroerte.map(m => m.id), 1); // ETT dokument skal forsvinne per ordre - mer enn det er et avvik (diagnostikk i core.js)

  // Selve filen i Storage slettes til slutt (under), og bare hvis ingen ANDRE ordrer (utenom de som nå mister lenka) eller en
  // forhandlers fullmakt peker på den - tidligere ble den slettet først og betingelsesløst.
  // Fjerning av selve dokumentlinja går nå via den atomiske oppdater_ordre_dokument()-
  // funksjonen (p_dokument=null = slett) PER berørt ordre, i stedet for å lese/filtrere/
  // skrive hele dokumenter-lista fra nettleserens eget minne - samme kappløpsrisiko som
  // den bekreftede Vegvesen-hendelsen 2026-10-22 gjaldt også denne slette-veien.
  for (const m of beroerte) {
    if (db) {
      const { data, error } = await db.rpc('oppdater_ordre_dokument', { p_ordre_id: m.id, p_navn: dok.navn, p_dokument: null });
      if (error) { console.error('Dokument-sletting feilet:', error.message); continue; }
      m.dokumenter = data?.dokumenter ?? [];
    } else {
      m.dokumenter = m.dokumenter.filter(d => !(d.navn===dok.navn && d.url===dok.url));
    }
    merkLokalOrdreEndring(m.id);
    dokLogg('dok_slett', {id:m.id, antall:m.dokumenter.length});
    logChange(m, 'Slettet dokument: ' + dok.navn);
    const listEl = document.getElementById('dokumenterListe_'+m.id);
    if (listEl) listEl.innerHTML = dokumenterListeHTML(m);
  }
  if (db && dok.url) {
    const filnavn = dok.url.split('/ordre-dokumenter/')[1];
    if (filnavn && !storageFilBrukesAvAndre(dok.url, beroerte.map(m => m.id))) {
      const { error: rmFeil } = await db.storage.from('ordre-dokumenter').remove([filnavn]);
      if (rmFeil) console.warn('Kunne ikke slette filen ' + filnavn + ' fra Storage:', rmFeil.message);
    }
  }
  planleggLocalSpeiling();
}


// ════════════════════════════════════════════════════
// BESTILLING FRA FORHANDLERPORTALEN: Bekreft / Avvis (G6)
// ════════════════════════════════════════════════════
// En ordre opprettet av portalen (portal_koble_bestilling) står som «PORTAL · IKKE BEKREFTET» til en ansatt har sett over chassis.nr og trykket Bekreft.
// Begge handlingene går via databasefunksjonene portal_bekreft_ordre / portal_avvis_ordre (supabase/migrations/20261030230000_portal_bekreft_avvis.sql):
// de sjekker innlogget ansatt og rolle selv, og Avvis kan bare slette en URØRT, ubekreftet portal-ordre (aldri en ekte ordre). Alle ansatte kan bekrefte;
// bare administrator og godkjenner kan avvise. Ordre som er endret etter opprettelsen slettes som vanlig («Slett ordre», administrator).
const PORTAL_FEILTEKSTER = {
  IKKE_INNLOGGET: 'Du er ikke innlogget. Logg inn på nytt og prøv igjen.',
  IKKE_TILLATT: 'Bare administrator og godkjenner kan avvise en bestilling.',
  ORDRE_FINNES_IKKE: 'Ordren finnes ikke lenger (kanskje slettet av en kollega).',
  IKKE_PORTAL_ORDRE: 'Dette er ikke en ordre fra Forhandlerportalen.',
  ALLEREDE_BEKREFTET: 'Bestillingen er allerede bekreftet, og kan ikke avvises.',
  IKKE_URORT: 'Ordren er endret etter at den ble opprettet, så den kan ikke avvises her. En administrator kan slette den som en vanlig ordre.'
};
function portalFeilTekst(error) {
  const melding = String(error?.message || '');
  const kode = Object.keys(PORTAL_FEILTEKSTER).find(k => melding.includes(k));
  return kode ? PORTAL_FEILTEKSTER[kode] : 'Noe gikk galt. Sjekk nettforbindelsen og prøv igjen.';
}
// Forventede forretningsfeil (f.eks. IKKE_URORT) er ikke feil i appen: de logges som advarsel, ikke som feil (konsollen skal bare ha ekte feil).
function portalLoggFeil(hva, error) {
  const kjent = Object.keys(PORTAL_FEILTEKSTER).some(k => String(error?.message || '').includes(k));
  (kjent ? console.warn : console.error)(hva, error?.message || error);
}
let portalHandlingPagar = false; // hindrer dobbeltklikk og to handlinger samtidig
const PORTAL_OPPTATT_TEKST = 'En annen bekreftelse eller avvisning pågår. Vent et øyeblikk og prøv igjen.';
// Ordren er borte i databasen (slettet av en kollega): fjern den også her og gå tilbake til lista, så vi ikke står på en ordre som ikke finnes.
function portalFjernLokalt(id) {
  S.ordrer = S.ordrer.filter(x => x.id !== id);
  planleggLocalSpeiling();
  if (activeOrdreId === id) tilbakeOrdreList();
  planleggRenderAll();
}

function portalBekreftBannerHTML(o) {
  if (!erUbekreftetPortalOrdre(o) || o.status !== 'aktiv') return '';
  const opprettet = (o.endringer || []).find(e => e && e.av === 'Forhandlerportalen');
  const kanAvvise = me?.rolle === 'admin' || me?.rolle === 'godkjenner';
  const mangler = !o.eier
    ? 'Ingen kontaktperson er satt på ordren (navnet fra bestillingen finnes ikke som kontaktperson hos forhandleren i Kontakter).'
    : (!adminArkFinnKontaktEpost(o.eier) ? `Fant ingen e-postadresse til «${esc(o.eier)}» i Kontakter. Frakt- og hentet-e-post fra Admin-ark finner ingen mottaker før kontaktpersonen er lagt inn.` : '');
  return `<div id="portalBanner_${o.id}" style="background:#1c1008;border:1px solid #b45309;border-radius:10px;padding:12px 14px;margin-bottom:10px;font-size:13px">
    <div style="font-weight:700;color:#fbbf24;margin-bottom:4px">Bestilt i Forhandlerportalen - ikke bekreftet</div>
    ${opprettet ? `<div class="small" style="color:#a1a1aa;margin-bottom:4px">${esc(opprettet.txt || '')}</div>` : ''}
    <div style="color:#e4e4e7;margin-bottom:8px">Sjekk at chassis.nr stemmer, og trykk Bekreft.${kanAvvise ? ' Er chassis.nr feil, avvis og slett ordren.' : ' Er chassis.nr feil, be en administrator avvise ordren.'}</div>
    ${mangler ? `<div class="small" style="color:#fca5a5;margin-bottom:8px">${mangler}</div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="portalBekreftBtn_${o.id}" class="btn sm" onclick="portalBekreftOrdre('${o.id}')" style="background:rgba(34,197,94,.15);border-color:#22c55e;color:#86efac;font-weight:700">Bekreft bestilling</button>
      ${kanAvvise ? `<button id="portalAvvisBtn_${o.id}" class="btn sm" onclick="portalAvvisOrdre('${o.id}')" style="background:rgba(239,68,68,.1);border-color:rgba(239,68,68,.4);color:#fca5a5">Avvis og slett</button>` : ''}
    </div>
  </div>`;
}

async function portalBekreftOrdre(id) {
  const o = S.ordrer.find(x => x.id === id);
  if (!o || !db) return;
  if (portalHandlingPagar) { visToast(PORTAL_OPPTATT_TEKST, 'feil'); return; }
  portalHandlingPagar = true;
  for (const b of ['portalBekreftBtn_', 'portalAvvisBtn_']) { const k = document.getElementById(b + id); if (k) k.disabled = true; }
  // Funksjonen oppdaterer ordre-raden: marker den, så vårt eget Realtime-ekko ikke re-rendrer siden (samme mønster som alle andre lagringer; oppdateres lokalt under).
  ignorerRealtimeFor.add(id);
  setTimeout(() => ignorerRealtimeFor.delete(id), 10000);
  try {
    const { data, error } = await db.rpc('portal_bekreft_ordre', { p_ordre_id: id });
    if (error) {
      ignorerRealtimeFor.delete(id);
      portalLoggFeil('Bekreft portal-ordre feilet:', error);
      visToast(portalFeilTekst(error), 'feil');
      if (String(error.message || '').includes('ORDRE_FINNES_IKKE')) portalFjernLokalt(id);
      return;
    }
    const nyBekreftelse = data?.kode === 'ok';
    o.portalBekreftetAt = data?.portal_bekreftet_at || new Date().toISOString();
    o.portalBekreftetAv = data?.portal_bekreftet_av || me?.navn || '';
    if (Array.isArray(data?.endringer)) o.endringer = data.endringer;
    visToast(nyBekreftelse ? 'Bestillingen er bekreftet' : 'Bestillingen var allerede bekreftet', 'ok');
    // Ordren ble opprettet i databasen, ikke av appen, så utstyrsmalen (som opprettOrdre() ellers velger ved opprettelse) velges først nå ved bekreftelse. Kalles også når
    // svaret på første forsøk gikk tapt og ordren allerede var bekreftet (autoVelgUtstyrMal gjør ingenting hvis malen allerede er valgt).
    // Rettet 4.11 (portal-økta, demobestilling s90-20261031-7: fakturalinje 514 manglet etter
    // Bekreft): MÅ avventes i rekkefølge, ikke startes uavhengig av hverandre - begge gjør
    // RPC-kall som skriver o.fikenLinjer for SAMME ordre (autoVelgUtstyrMal sin egen
    // Panorama-fjerning for KIA EV9, og leggTilPortalUtstyrLinjer sine portalLinjer), og
    // kjørt samtidig kunne den ene sin gamle lokale kopi av fikenLinjer overskrive den andre
    // sin nettopp lagrede linje.
    await autoVelgUtstyrMal(id);
    // s08-048: produktlinjer fra bestillingen (utstyr+rabatt) inn i «Skal ha etter visning»
    // og fiken_linjer - gjør ingenting hvis ordren ikke har noen (o.portalLinjer tomt/null).
    await leggTilPortalUtstyrLinjer(id);
    planleggRenderAll();
    if (activeOrdreId === id) buildOrdreDetail();
  } catch (e) {
    ignorerRealtimeFor.delete(id);
    console.error('Bekreft portal-ordre feilet:', e);
    visToast('Noe gikk galt. Sjekk nettforbindelsen og prøv igjen.', 'feil');
  } finally {
    portalHandlingPagar = false;
    for (const b of ['portalBekreftBtn_', 'portalAvvisBtn_']) { const k = document.getElementById(b + id); if (k) k.disabled = false; }
  }
}

async function portalAvvisOrdre(id) {
  const o = S.ordrer.find(x => x.id === id);
  if (!o || !db) return;
  if (portalHandlingPagar) { visToast(PORTAL_OPPTATT_TEKST, 'feil'); return; }
  if (!confirm(`Avvise og slette bestillingen for ${ordreLabel(o)}?\n\nOrdren slettes, og bestillingen i portalen markeres som avvist (den opprettes ikke på nytt). Ta kontakt med kontaktpersonen selv hvis noe skal rettes.\n\nDette kan ikke angres.`)) return;
  portalHandlingPagar = true;
  for (const b of ['portalBekreftBtn_', 'portalAvvisBtn_']) { const k = document.getElementById(b + id); if (k) k.disabled = true; }
  try {
    const { error } = await db.rpc('portal_avvis_ordre', { p_ordre_id: id });
    if (error) {
      portalLoggFeil('Avvis portal-ordre feilet:', error);
      visToast(portalFeilTekst(error), 'feil');
      if (String(error.message || '').includes('ORDRE_FINNES_IKKE')) portalFjernLokalt(id);
      return;
    }
    visToast('Bestillingen er avvist og ordren slettet', 'ok');
    portalFjernLokalt(id);
  } catch (e) {
    console.error('Avvis portal-ordre feilet:', e);
    visToast('Noe gikk galt. Sjekk nettforbindelsen og prøv igjen.', 'feil');
  } finally {
    portalHandlingPagar = false;
    for (const b of ['portalBekreftBtn_', 'portalAvvisBtn_']) { const k = document.getElementById(b + id); if (k) k.disabled = false; }
  }
}
