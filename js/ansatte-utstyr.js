// ════════════════════════════════════════════════════
// BESKJEDER
// ════════════════════════════════════════════════════
// Lagres nå atomisk via beskjed_upsert() (radlås i databasen, se migrasjonen
// 20261022170000) i stedet for saveInnstillinger() sin blinde full-rad-skriving av HELE
// innstillinger-raden (som også sendte en potensielt utdatert kopi av kontakter på nytt ved
// hver eneste beskjed - funnet 2026-10-22).
async function lagreBeskjed() {
  const tekst = document.getElementById('bTekst').value.trim();
  if (!tekst) return;
  const beskjed = {id:'b'+Date.now()+'_'+Math.random().toString(36).slice(2,7), av:me.navn, avId:me.id, tekst, dato:new Date().toISOString()};
  S.beskjeder.unshift(beskjed);
  planleggLocalSpeiling();
  closeModal('nyBeskjed');
  document.getElementById('bTekst').value='';
  renderBeskjeder();
  if (db) {
    const { data, error } = await db.rpc('beskjed_upsert', { p_beskjed: beskjed });
    if (error) { console.error('Kunne ikke lagre beskjed:', error.message); return; }
    S.beskjeder = data || S.beskjeder;
    renderBeskjeder();
  }
}

async function slettBeskjed(id) {
  S.beskjeder = S.beskjeder.filter(b=>b.id!==id);
  renderBeskjeder();
  if (db) {
    const { data, error } = await db.rpc('beskjed_slett', { p_beskjed_id: id });
    if (error) { console.error('Kunne ikke slette beskjed:', error.message); return; }
    S.beskjeder = data || S.beskjeder;
  }
  planleggLocalSpeiling();
  renderBeskjeder();
}

function renderBeskjeder() {
  const erAdmin = me && me.rolle==='admin';
  document.getElementById('merBeskjedAdminBtn').innerHTML = erAdmin
    ? '<button class="btn sm red" onclick="openModal(\'nyBeskjed\')">+ Ny beskjed</button>' : '';
  const el = document.getElementById('beskjedListe');
  if (!S.beskjeder.length) { el.innerHTML='<div class="muted small">Ingen beskjeder</div>'; return; }
  el.innerHTML = S.beskjeder.slice(0,10).map(b=>`
    <div class="box" style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div style="flex:1">${esc(b.tekst).replace(/\n/g,'<br>')}</div>
        ${erAdmin?`<button onclick="slettBeskjed('${b.id}')" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:16px;padding:0">✕</button>`:''}
      </div>
      <div class="small muted" style="margin-top:6px">${esc(b.av)} · ${new Date(b.dato).toLocaleDateString('no',{day:'numeric',month:'short',year:'numeric'})}</div>
    </div>`).join('');
}

// ════════════════════════════════════════════════════
// KONTAKTER
// ════════════════════════════════════════════════════
// Håndterer BÅDE oppretting av en helt ny kontakt OG redigering av en eksisterende
// (kId satt av apneRedigerForhandler() - se der). Ved redigering av en Forhandler sitt
// navn: alle ordre som i dag har nøyaktig dette navnet i Forhandler-feltet (o.kunde)
// oppdateres til det nye navnet samtidig, samlet i ETT upsert-kall - ellers ville ordre
// blitt stående igjen under det gamle (usynlige) navnet, akkurat samme root-cause-bug
// som redigerModellNavn() i lager.js hadde for lagerOppskrifter/utstyrMaler (fikset
// 2026-09-25, se der for det opprinnelige mønsteret).
// Lagrer via kontakter_upsert() i databasen (se migrasjon
// 20260926120000_kontakter_sikker_sletting_og_databeskyttelse.sql) i stedet for
// saveInnstillinger() sin blinde full-overskriving av HELE kontakter-kolonnen - samme
// rotårsak-fiks som slettKontakt() under. Bygger det KOMPLETTE kontakt-objektet (inkl.
// eksisterende, urørte felt som kontaktpersoner) FØR det sendes, siden upsert erstatter
// hele kontakten med akkurat det som sendes inn.
async function lagreKontakt() {
  const navn = document.getElementById('kNavn').value.trim();
  if (!navn) { alert('Navn er påkrevd'); return; }
  const type = document.getElementById('kType').value;
  const tlf = document.getElementById('kTlf').value.trim();
  const epost = document.getElementById('kEpost').value.trim();
  const notat = document.getElementById('kNotat').value.trim();
  const forhandlerNr = document.getElementById('kForhandlerNr').value.trim();
  let orgnr = document.getElementById('kOrgnr').value.trim();
  const kId = document.getElementById('kId').value;
  const eksisterende = kId ? S.kontakter.find(k=>k.id===kId) : null;

  // Slår automatisk opp org.nr for en HELT NY forhandler som ikke selv har fylt det inn -
  // samme eksakt-navnetreff-regel som det manuelle 🔍-oppslaget/batch-knappen bruker (se
  // brregEksaktTreff, med samme begrunnelse for hvorfor kun eksakt treff godtas automatisk).
  // Kun ved OPPRETTELSE, ikke redigering av en eksisterende forhandler - de har allerede
  // 🔍-knappen og "Hent org.nr for alle forhandlere" for det samme (bedt om av Henrik
  // 2026-10-09: "når jeg legger inn nye forhandlere... finner den automatisk org.nr").
  if (type === 'Forhandler' && !eksisterende && !orgnr) {
    try {
      const funnet = await brregEksaktTreff(navn);
      if (funnet) { orgnr = funnet; visToast(`Fant org.nr automatisk: ${vegvesenFormaterOrgnr(funnet)}`, 'ok'); }
    } catch (e) { console.error('Automatisk org.nr-oppslag ved opprettelse feilet:', e); }
  }

  let kontakt, gammeltNavn = null;
  if (eksisterende) {
    gammeltNavn = eksisterende.navn;
    kontakt = { ...eksisterende, navn, tlf, epost, notat };
    if (kontakt.type === 'Forhandler') { kontakt.forhandlerNr = forhandlerNr; kontakt.orgnr = orgnr; }
  } else {
    kontakt = {id:'k'+(++S.nextId), navn, type, tlf, epost, notat};
    // Kontaktpersoner ligger nøstet under sin forhandler (se lagreKontaktperson under) -
    // Forhandler-kontakter trenger derfor alltid et (evt. tomt) kontaktpersoner-array klart.
    if (type === 'Forhandler') { kontakt.kontaktpersoner = []; kontakt.forhandlerNr = forhandlerNr; kontakt.orgnr = orgnr; }
  }

  if (db) {
    const { data, error } = await db.rpc('kontakter_upsert', { p_kontakt: kontakt });
    if (error) { visToast('Kunne ikke lagre: ' + error.message); return; }
    S.kontakter = data || [];
  } else if (eksisterende) {
    Object.assign(eksisterende, kontakt);
  } else {
    S.kontakter.push(kontakt);
  }
  planleggLocalSpeiling();

  if (gammeltNavn !== null && gammeltNavn !== navn) {
    const beroerteOrdre = (S.ordrer||[]).filter(o => o.kunde === gammeltNavn);
    beroerteOrdre.forEach(o => { o.kunde = navn; });
    if (db && beroerteOrdre.length) db.from('ordrer').upsert(beroerteOrdre.map(o=>({id:o.id, kunde:navn})), {onConflict:'id'})
      .then(r=>{if(r.error) console.error('Ordre-kunde-oppdatering feilet:', r.error.message);});
  }

  closeModal('nyKontakt');
  ['kNavn','kTlf','kEpost','kNotat','kForhandlerNr','kOrgnr'].forEach(i=>document.getElementById(i).value='');
  document.getElementById('kOrgnrStatus').textContent = '';
  document.getElementById('kId').value = '';
  document.getElementById('kType').disabled = false;
  if (kontakt.type === 'Forhandler' && eksisterende) {
    document.getElementById('fdForhandlerId').value = kontakt.id;
    renderForhandlerDetalj();
    openModal('forhandlerDetalj');
  } else {
    renderKontakter();
  }
}

// Nullstiller modalen til "ny kontakt"-tilstand - trengs siden samme modal/felter
// gjenbrukes til redigering (apneRedigerForhandler), som ellers ville latt gamle
// verdier/låst Type-felt henge igjen neste gang noen oppretter en helt ny kontakt.
function apneNyKontakt() {
  document.getElementById('nyKontaktTittel').textContent = 'Ny kontakt';
  document.getElementById('kId').value = '';
  ['kNavn','kTlf','kEpost','kNotat','kForhandlerNr','kOrgnr'].forEach(i=>document.getElementById(i).value='');
  document.getElementById('kOrgnrStatus').textContent = '';
  document.getElementById('kType').value = 'Forhandler';
  document.getElementById('kType').disabled = false;
  document.getElementById('kForhandlerNrWrap').style.display = '';
  document.getElementById('kOrgnrWrap').style.display = '';
  openModal('nyKontakt');
}
// Forhandler.nr/Org.nr gir ingen mening for andre kontakttyper - skjuler feltene med en
// gang admin bytter Type i "Ny/Rediger kontakt"-modalen, i stedet for å la dem henge igjen
// synlig (eller motsatt) fra forrige gang modalen ble åpnet.
function oppdaterKForhandlerNrSynlighet() {
  const visFelt = document.getElementById('kType').value === 'Forhandler' ? '' : 'none';
  document.getElementById('kForhandlerNrWrap').style.display = visFelt;
  document.getElementById('kOrgnrWrap').style.display = visFelt;
}

// Speiler lukkNyKontaktperson() sitt mønster: gikk vi hit fra forhandlerDetalj (kId satt
// til en Forhandler-kontakt), går vi tilbake dit ved Avbryt - ellers bare lukk.
function lukkNyKontakt() {
  const kId = document.getElementById('kId').value;
  const kontakt = kId ? S.kontakter.find(k=>k.id===kId) : null;
  closeModal('nyKontakt');
  document.getElementById('kType').disabled = false;
  if (kontakt && kontakt.type === 'Forhandler') {
    document.getElementById('fdForhandlerId').value = kontakt.id;
    renderForhandlerDetalj();
    openModal('forhandlerDetalj');
  }
}

// Åpner "Ny kontakt"-modalen forhåndsutfylt for redigering av en eksisterende forhandler -
// Type låses (kan ikke endres bort fra Forhandler her, siden nøstede kontaktpersoner og
// forhandlerNr da ville blitt stående på feil type). Bedt om av Henrik 2026-09-25: "det må
// være mulig for meg å endre navnene på forhandlerne".
function apneRedigerForhandler(id) {
  const forhandler = S.kontakter.find(k=>k.id===id); if (!forhandler) return;
  document.getElementById('nyKontaktTittel').textContent = 'Rediger forhandler';
  document.getElementById('kId').value = id;
  document.getElementById('kNavn').value = forhandler.navn;
  document.getElementById('kType').value = forhandler.type;
  document.getElementById('kType').disabled = true;
  document.getElementById('kTlf').value = forhandler.tlf||'';
  document.getElementById('kEpost').value = forhandler.epost||'';
  document.getElementById('kNotat').value = forhandler.notat||'';
  document.getElementById('kForhandlerNr').value = forhandler.forhandlerNr||'';
  document.getElementById('kOrgnr').value = forhandler.orgnr||'';
  document.getElementById('kOrgnrStatus').textContent = '';
  document.getElementById('kForhandlerNrWrap').style.display = '';
  document.getElementById('kOrgnrWrap').style.display = '';
  closeModal('forhandlerDetalj');
  openModal('nyKontakt');
}

// Samme modal som apneRedigerForhandler(), for de ANDRE kontakttypene (Fraktselskap,
// Leverandør, Biltilsyn, Kunde, Annet) - disse hadde ingen rediger-knapp i det hele tatt
// fra før, kun slett (bedt om av Henrik 2026-09-26: "det må være mulig å redigere de").
// Type LÅSES ikke her, i motsetning til Forhandler - en ren Fraktselskap-kontakt har ingen
// nøstede kontaktpersoner/forhandlerNr som ville blitt stående feil ved et typebytte.
function apneRedigerKontakt(id) {
  const k = S.kontakter.find(x=>x.id===id); if (!k) return;
  document.getElementById('nyKontaktTittel').textContent = 'Rediger kontakt';
  document.getElementById('kId').value = id;
  document.getElementById('kNavn').value = k.navn;
  document.getElementById('kType').value = k.type;
  document.getElementById('kType').disabled = false;
  document.getElementById('kTlf').value = k.tlf||'';
  document.getElementById('kEpost').value = k.epost||'';
  document.getElementById('kNotat').value = k.notat||'';
  document.getElementById('kForhandlerNrWrap').style.display = 'none';
  document.getElementById('kOrgnrWrap').style.display = 'none';
  openModal('nyKontakt');
}

// Sletting av en Forhandler-kontakt tar med seg alle nøstede kontaktpersoner under den -
// derfor et eget, tydeligere bekreftelsesspørsmål for den typen (bedt om av Henrik
// 2026-09-23: "det må ikke være så enkelt å slette en forhandler... det må være et
// sikkerhetsspørsmål på det å slette forhandler eller kontaktperson"). closeModal på en
// modal som uansett ikke er åpen er en no-op (se lager.js), så det er trygt å alltid lukke
// forhandlerDetalj her selv om sletting skjedde et annet sted enn den modalen.
// Sletter via kontakter_slett()-funksjonen i databasen (se migrasjon
// 20260926120000_kontakter_sikker_sletting_og_databeskyttelse.sql) i stedet for den
// gamle "filtrer lokalt og lagre HELE S.kontakter over igjen"-tilnærmingen - den siste
// slettet EN gang alle 82+ kontakter samtidig (rapportert av Henrik 2026-09-26), fordi
// denne fanens lokale kopi av S.kontakter var foreldet (se migrasjonens kommentar for full
// forklaring). Databasefunksjonen regner alltid ut fra kontakter sin FERSKE verdi i
// databasen, uansett hvor foreldet denne fanen måtte være.
async function slettKontakt(id) {
  const k = S.kontakter.find(x=>x.id===id); if (!k) return;
  const antallKp = (k.kontaktpersoner||[]).length;
  const advarsel = k.type==='Forhandler' && antallKp
    ? `Slette forhandleren "${k.navn}"? Dette sletter også alle ${antallKp} kontaktperson${antallKp===1?'':'er'} under den.`
    : `Slette kontakten "${k.navn}"?`;
  if (!confirm(advarsel)) return;
  if (db) {
    const { data, error } = await db.rpc('kontakter_slett', { p_kontakt_id: id });
    if (error) { visToast('Kunne ikke slette: ' + error.message); return; }
    S.kontakter = data || [];
  } else {
    S.kontakter = S.kontakter.filter(x=>x.id!==id);
  }
  planleggLocalSpeiling();
  if (k.type === 'Forhandler') { closeModal('forhandlerDetalj'); renderForhandlerListe(); openModal('forhandlerListe'); }
  renderKontakter();
}

// Forhandlere vises IKKE i den vanlige Kontakter-lista lenger, men i en egen fane/modal
// (bedt om av Henrik 2026-09-23: "det må være egen knapp som henter se forhandlerne så
// kommer det opp en fane med alle forhandlerne også kan vi trykke inn på forhandlerne") -
// åpnes via "Forhandlere"-knappen ved siden av "+ Ny kontakt".
function apneForhandlerListe() {
  const sokFelt = document.getElementById('forhandlerSok');
  if (sokFelt) sokFelt.value = '';
  renderForhandlerListe();
  openModal('forhandlerListe');
}

// Bedt om av Henrik 2026-09-23: "det må være mulig å søke i forhandler fanen etter
// forhandler" - med 49 forhandlere importert fra ordre-historikken er en flat, uskrollbar
// liste upraktisk. Enkelt case-uavhengig delstreng-søk på navn, samme mønster som
// feltForslagHTML/velgFeltForslag andre steder i appen bruker for autocomplete-forslag.
// Utvidet 2026-09-25 (Henrik: "det må være mulig å søke opp kontaktpersonene der
// oversikten over forhandlerne") til også å matche på navnet til en av forhandlerens
// kontaktpersoner - ikke bare forhandlerens eget navn - siden man ofte husker selgerens
// navn bedre enn hvilken forhandler vedkommende jobber hos.
function renderForhandlerListe() {
  const el = document.getElementById('forhandlerListeInnhold'); if (!el) return;
  const batchWrap = document.getElementById('forhandlerOrgnrBatchWrap');
  if (batchWrap) batchWrap.style.display = (me && me.rolle==='admin') ? 'block' : 'none';
  const sok = (document.getElementById('forhandlerSok')?.value||'').trim().toLowerCase();
  const forhandlere = S.kontakter
    .filter(k=>k.type==='Forhandler')
    .map(k=>({ k, kpTreff: sok ? (k.kontaktpersoner||[]).filter(kp=>(kp.navn||'').toLowerCase().includes(sok)) : [] }))
    .filter(({k,kpTreff})=> !sok || k.navn.toLowerCase().includes(sok) || kpTreff.length);
  if (!forhandlere.length) { el.innerHTML = `<div class="small muted">${sok?'Ingen forhandlere eller kontaktpersoner matcher søket':'Ingen forhandlere lagt til ennå'}</div>`; return; }
  el.innerHTML = forhandlere.map(({k,kpTreff})=>{
    const antallKp = (k.kontaktpersoner||[]).length;
    // Traff vi kun via en kontaktperson (forhandlerens eget navn matcher ikke søket) -
    // vis hvilken person det var, så treffet er forklart i stedet for et tilsynelatende
    // urelatert forhandlernavn i listen.
    const visKpTreff = kpTreff.length && !k.navn.toLowerCase().includes(sok);
    return `
      <div class="box" style="margin-bottom:8px;cursor:pointer" onclick="apneForhandlerDetalj('${k.id}')">
        <div><b>${esc(k.navn)}</b></div>
        ${visKpTreff
          ? `<div class="small" style="margin-top:4px;color:#ef4444">Treff: ${kpTreff.map(kp=>esc(kp.navn)).join(', ')} →</div>`
          : `<div class="small muted" style="margin-top:4px">${antallKp} kontaktperson${antallKp===1?'':'er'} →</div>`}
      </div>`;
  }).join('');
}

// ── Org.nr fra Brønnøysundregistrenes åpne API ──────────────────────────────
// Henter det juridiske organisasjonsnummeret til en forhandler automatisk i stedet for at
// noen skriver det inn selv (bedt om av Henrik 2026-09-27: "hent ut det juridiske org.nr
// til de ulike forhandlerne... så vi slipper å skrive inn org.,nr oss selv"). Åpent,
// nøkkelfritt API (data.brreg.no) med CORS-støtte (access-control-allow-origin: *,
// bekreftet 2026-09-27) - ingen egen Supabase-funksjon trengs for selve oppslaget.
// Kun EKSAKT (normalisert) navnetreff aksepteres automatisk - dette tallet ender opp på
// ekte Vegvesen-dokumenter (se vegvesenFormaterOrgnr i js/vegvesen-dokumenter.js), så et
// feilgjettet org.nr fra et likelydende, men FEIL selskap ville vært verre enn å la feltet
// stå tomt til noen sjekker manuelt.
const BRREG_API = 'https://data.brreg.no/enhetsregisteret/api/enheter';
function brregNormaliserNavn(navn) {
  return (navn||'').toUpperCase().replace(/\./g,'').replace(/\s+/g,' ').trim();
}
async function brregSokEnheter(navn) {
  const res = await fetch(`${BRREG_API}?navn=${encodeURIComponent(navn)}&size=5`);
  if (!res.ok) throw new Error('Brreg svarte ' + res.status);
  const data = await res.json();
  return (data._embedded?.enheter || []).map(e => ({navn: e.navn, orgnr: e.organisasjonsnummer}));
}
// Returnerer orgnr KUN ved eksakt (normalisert) navnetreff, ellers null - se begrunnelse
// i kommentaren over BRREG_API.
async function brregEksaktTreff(navn) {
  const treff = await brregSokEnheter(navn);
  const maal = brregNormaliserNavn(navn);
  const eksakt = treff.find(t => brregNormaliserNavn(t.navn) === maal);
  return eksakt ? eksakt.orgnr : null;
}

// Manuelt oppslag for ÉN kontakt fra "Ny/Rediger kontakt"-modalen (🔍-knappen ved siden
// av Org.nr-feltet) - dekker både engangstilfellet og forhandlere som batch-oppslaget
// under ikke fant et eksakt treff for.
async function hentOrgnrForKontaktModal() {
  const navn = document.getElementById('kNavn').value.trim();
  const statusEl = document.getElementById('kOrgnrStatus');
  if (!navn) { statusEl.textContent = 'Skriv inn navnet først'; return; }
  statusEl.textContent = 'Slår opp...';
  try {
    const treff = await brregSokEnheter(navn);
    const maal = brregNormaliserNavn(navn);
    const eksakt = treff.find(t => brregNormaliserNavn(t.navn) === maal);
    if (eksakt) {
      document.getElementById('kOrgnr').value = eksakt.orgnr;
      statusEl.innerHTML = `<span style="color:#4ade80">✔ Funnet: ${esc(eksakt.navn)} (${esc(eksakt.orgnr)})</span>`;
    } else if (treff.length) {
      statusEl.innerHTML = 'Ingen eksakt treff. Mulige treff: ' + treff.map(t =>
        `<span style="text-decoration:underline;cursor:pointer" onclick="document.getElementById('kOrgnr').value='${t.orgnr}';document.getElementById('kOrgnrStatus').textContent='Valgt: ${esc(t.navn).replace(/'/g,"\\'")}'">${esc(t.navn)} (${esc(t.orgnr)})</span>`
      ).join(', ');
    } else {
      statusEl.textContent = 'Ingen treff i Brønnøysundregistrene for dette navnet';
    }
  } catch (e) {
    statusEl.textContent = 'Oppslag feilet: ' + e.message;
  }
}

// Batch-oppslag for ALLE forhandlere som mangler org.nr ennå (🔍-knappen i forhandlerListe-
// modalen) - ETT samlet databasekall til slutt (kontakter_orgnr_batch_oppdater), aldri ett
// kall per forhandler i løkka (samme regel som lagerBatchFlush() i lager.js).
// Kjører BRREG_SAMTIDIGE oppslag parallelt i stedet for helt sekvensielt (hvert med sin egen
// 150ms-pause mellom kallene) - med 49+ forhandlere var det rene sekvensielle løpet merkbart
// tregt (meldt av Henrik 2026-10-08: "appen sliter med å laste opp org.nr... det går litt
// for sakte"). 4 samtidige strømmer, hver med samme pause som før, er fortsatt skånsomt mot
// det gratis offentlige APIet - bare ~4x raskere totalt.
const BRREG_SAMTIDIGE = 4;
async function hentOrgnrForAlleForhandlere() {
  const btn = document.getElementById('forhandlerOrgnrBatchBtn');
  const statusEl = document.getElementById('forhandlerOrgnrBatchStatus');
  const manglerOrgnr = S.kontakter.filter(k => k.type==='Forhandler' && !k.orgnr);
  if (!manglerOrgnr.length) { statusEl.textContent = 'Alle forhandlere har allerede org.nr registrert'; return; }
  btn.disabled = true;
  const treff = [];
  const ikkeFunnet = [];
  let fullfort = 0;
  let neste = 0;
  async function arbeider() {
    while (neste < manglerOrgnr.length) {
      const k = manglerOrgnr[neste++];
      try {
        const orgnr = await brregEksaktTreff(k.navn);
        if (orgnr) treff.push({id: k.id, orgnr}); else ikkeFunnet.push(k.navn);
      } catch (e) {
        console.error('Brreg-oppslag feilet for ' + k.navn + ':', e);
        ikkeFunnet.push(k.navn);
      }
      fullfort++;
      statusEl.textContent = `Slår opp ${fullfort} av ${manglerOrgnr.length}...`;
      if (neste < manglerOrgnr.length) await new Promise(r => setTimeout(r, 150));
    }
  }
  await Promise.all(Array.from({length: Math.min(BRREG_SAMTIDIGE, manglerOrgnr.length)}, arbeider));
  if (treff.length) {
    if (db) {
      const { data, error } = await db.rpc('kontakter_orgnr_batch_oppdater', { p_oppdateringer: treff });
      if (error) { statusEl.textContent = 'Fant treff, men lagring feilet: ' + error.message; btn.disabled = false; return; }
      S.kontakter = data || [];
    } else {
      treff.forEach(({id, orgnr}) => { const k = S.kontakter.find(x=>x.id===id); if (k) k.orgnr = orgnr; });
    }
    planleggLocalSpeiling();
  }
  statusEl.innerHTML = `Fant org.nr for ${treff.length} av ${manglerOrgnr.length} forhandlere.` +
    (ikkeFunnet.length ? `<br>Ikke funnet (sjekk navn/skrivemåte manuelt): ${esc(ikkeFunnet.join(', '))}` : '');
  btn.disabled = false;
  renderForhandlerListe();
}

// Kontaktpersoner er IKKE egne rader i S.kontakter - de lever nøstet i .kontaktpersoner
// på sin Forhandler-kontakt (bekreftet av Henrik 2026-09-23: "det skal være forhandler
// og under hver forhandler så skal det være kontaktpersonene"). Administreres kun inne i
// forhandlerDetalj-modalen ("man må trykke inn på forhandleren for å slette og opprette
// nye kontaktpersoner" - bevisst friksjon, ikke direkte redigerbart fra hovedlisten).
// Brukes også av kontaktpersonKontakterForslag() i ordre-detalj.js til å foreslå/filtrere
// Kontaktperson-feltet på ordre ut fra hvilken forhandler som er valgt.
function apneForhandlerDetalj(forhandlerId) {
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId); if (!forhandler) return;
  document.getElementById('fdForhandlerId').value = forhandlerId;
  renderForhandlerDetalj();
  closeModal('forhandlerListe');
  openModal('forhandlerDetalj');
}

// "Tilbake"-navigasjon til forhandler-lista (kalt fra Lukk-knappen på forhandlerDetalj) -
// apneForhandlerDetalj() kalles i dag ALLTID fra forhandlerListe, så det er trygt å anta
// det er dit man skal tilbake.
function lukkForhandlerDetalj() {
  closeModal('forhandlerDetalj');
  renderForhandlerListe();
  openModal('forhandlerListe');
}

function renderForhandlerDetalj() {
  const forhandlerId = document.getElementById('fdForhandlerId')?.value;
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId);
  const el = document.getElementById('forhandlerDetaljInnhold');
  if (!forhandler || !el) return;
  const erAdmin = me && me.rolle==='admin';
  document.getElementById('forhandlerDetaljTittel').textContent = forhandler.navn;
  el.innerHTML = `
    ${erAdmin?`<button class="btn sm" style="padding:4px 10px;font-size:12px" onclick="apneRedigerForhandler('${forhandler.id}')">✎ Rediger</button>`:''}
    ${forhandler.forhandlerNr?`<div class="small" style="margin-top:6px">Forhandler.nr: <b>${esc(forhandler.forhandlerNr)}</b></div>`:''}
    ${forhandler.orgnr?`<div class="small" style="margin-top:4px">Org.nr: <b>${esc(vegvesenFormaterOrgnr(forhandler.orgnr))}</b></div>`:''}
    ${forhandler.tlf?`<div class="small" style="margin-top:4px">📞 <a href="tel:${esc(forhandler.tlf)}" style="color:#ef4444;font-weight:600;text-decoration:none">${esc(forhandler.tlf)}</a></div>`:''}
    ${forhandler.epost?`<div class="small">✉ <a href="mailto:${esc(forhandler.epost)}" style="color:#a1a1aa;text-decoration:none">${esc(forhandler.epost)}</a></div>`:''}
    ${forhandler.notat?`<div class="small muted" style="margin-top:4px">${esc(forhandler.notat)}</div>`:''}
    <div style="margin-top:14px;padding-top:14px;border-top:1px solid #27272a">
      <div class="small muted" style="margin-bottom:6px">Kontaktpersoner</div>
      ${(forhandler.kontaktpersoner||[]).length ? forhandler.kontaktpersoner.map(p=>`
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;padding:6px 0 6px 10px;border-left:2px solid #3f3f46;margin-bottom:4px">
          <div>
            <div>${esc(p.navn)}</div>
            ${p.tlf?`<div class="small" style="margin-top:2px">📞 <a href="tel:${esc(p.tlf)}" style="color:#ef4444;font-weight:600;text-decoration:none">${esc(p.tlf)}</a></div>`:''}
            ${p.epost?`<div class="small">✉ <a href="mailto:${esc(p.epost)}" style="color:#a1a1aa;text-decoration:none">${esc(p.epost)}</a></div>`:''}
            ${p.notat?`<div class="small muted" style="margin-top:2px">${esc(p.notat)}</div>`:''}
          </div>
          ${erAdmin?`<div style="display:flex;gap:8px;flex-shrink:0">
            <button onclick="apneRedigerKontaktperson('${forhandler.id}','${p.id}')" style="background:none;border:none;color:#a1a1aa;cursor:pointer;font-size:14px;padding:0" title="Rediger">✏️</button>
            <button onclick="slettKontaktperson('${forhandler.id}','${p.id}')" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:14px;padding:0" title="Slett">✕</button>
          </div>`:''}
        </div>`).join('') : '<div class="small muted" style="padding-left:10px">Ingen kontaktpersoner lagt til</div>'}
      ${erAdmin?`<button class="btn sm" style="margin-top:8px;padding:4px 10px;font-size:12px" onclick="apneNyKontaktperson('${forhandler.id}')">+ Legg til kontaktperson</button>`:''}
    </div>
    <div style="margin-top:14px;padding-top:14px;border-top:1px solid #27272a">
      <div class="small muted" style="margin-bottom:6px">Fullmakt</div>
      ${forhandler.fullmaktUrl ? `
        <div class="small"><a ${filLenkeAttr(forhandler.fullmaktUrl)} style="color:#ef4444;font-weight:600;text-decoration:none">📄 ${esc(forhandler.fullmaktNavn||'Fullmakt')}</a></div>
        ${forhandler.fullmaktDato?`<div class="small muted" style="margin-top:2px">Lastet opp ${new Date(forhandler.fullmaktDato).toLocaleDateString('no',{day:'numeric',month:'short',year:'numeric'})}${forhandler.fullmaktLastetOppAv?' av '+esc(forhandler.fullmaktLastetOppAv):''}</div>`:''}
        ${erAdmin?`
          <label id="fdFullmaktDropzone" class="dok-dropzone small muted" style="margin-top:8px;display:block;padding:10px" title="Samme filnavn erstatter forrige versjon"
              ondragover="fullmaktDragOver(event)" ondragleave="fullmaktDragLeave(event)" ondrop="fullmaktDrop(event)">
            Dra ny fullmakt hit, eller klikk for å velge
            <input type="file" accept="application/pdf,image/*" style="display:none" onchange="lastOppForhandlerFullmakt(this.files[0])">
          </label>
          <button class="btn sm" style="margin-top:6px;padding:4px 10px;font-size:12px;color:#ef4444" onclick="fjernForhandlerFullmakt('${forhandler.id}')">Fjern</button>
          <div id="fdFullmaktStatus" class="small muted" style="margin-top:4px"></div>
        `:''}
      ` : `
        <div class="small muted">Ingen fullmakt lastet opp</div>
        ${erAdmin?`
          <label id="fdFullmaktDropzone" class="dok-dropzone small muted" style="margin-top:8px;display:block;padding:14px" title="Dra inn PDF/bilde, eller klikk for å velge"
              ondragover="fullmaktDragOver(event)" ondragleave="fullmaktDragLeave(event)" ondrop="fullmaktDrop(event)">
            Dra fullmakt hit, eller klikk for å velge
            <input type="file" accept="application/pdf,image/*" style="display:none" onchange="lastOppForhandlerFullmakt(this.files[0])">
          </label>
          <div id="fdFullmaktStatus" class="small muted" style="margin-top:4px"></div>
        `:''}
      `}
    </div>
    ${erAdmin?`<button class="btn sm" style="margin-top:14px;padding:4px 10px;font-size:12px;color:#ef4444" onclick="slettKontakt('${forhandler.id}')">Slett forhandler</button>`:''}
  `;
}

// Fullmakt lastes opp PER FORHANDLER her i Kontakter (bedt om av Henrik 2026-10-09: "at jeg
// kan laste opp en fullmakt i forhandleren under kontakter") - kopieres deretter automatisk
// inn i dokumentlisten på enhver ordre som har denne forhandleren valgt, se
// autoFyllForhandlerFullmakt() i js/ordre-detalj.js. Lagres som felt direkte på selve
// kontakt-objektet (fullmaktUrl/fullmaktNavn/...) siden kontakter er en JSONB-liste uten
// faste kolonner - ingen egen migrasjon trengs, kontakter_upsert() tar imot objektet som det
// er (se migrasjon 20260926120000). Gjenbruker samme ordre-dokumenter-bucket/opplastingsmønster
// som lastOppEtDokument() i ordre-diverse.js, bare med forhandler-id i stien i stedet for
// ordre-id. Den GAMLE filen i storage slettes bevisst IKKE ved ny opplasting/fjerning - en
// ordre som allerede har kopiert inn URL-en til dokumentlisten sin ville ellers mistet en
// gyldig lenke til en fullmakt som var riktig DA den ble lagt til, selv om forhandleren siden
// har skiftet den ut.
async function lastOppForhandlerFullmakt(file) {
  if (!file) return;
  const forhandlerId = document.getElementById('fdForhandlerId')?.value;
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId);
  if (!forhandler) return;
  if (!db) { visToast('Ikke koblet til Supabase'); return; }
  const statusEl = document.getElementById('fdFullmaktStatus');
  if (statusEl) statusEl.textContent = 'Laster opp...';
  try {
    const tryggNavn = file.name.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-zA-Z0-9.\-]/g,'_');
    const filnavn = `forhandlere/${forhandlerId}/${Date.now()}_${tryggNavn}`;
    const { error: uploadError } = await db.storage.from('ordre-dokumenter').upload(filnavn, file, {contentType: file.type || 'application/octet-stream', cacheControl:'31536000'});
    if (uploadError) throw uploadError;
    const { data } = db.storage.from('ordre-dokumenter').getPublicUrl(filnavn);
    const oppdatertKontakt = { ...forhandler, fullmaktUrl: data.publicUrl, fullmaktNavn: file.name, fullmaktLastetOppAv: me.navn, fullmaktDato: new Date().toISOString() };
    const { data: nyeKontakter, error } = await db.rpc('kontakter_upsert', { p_kontakt: oppdatertKontakt });
    if (error) throw error;
    S.kontakter = nyeKontakter || [];
    planleggLocalSpeiling();
    renderForhandlerDetalj();
    visToast('Fullmakt lastet opp', 'ok');
  } catch (e) {
    if (statusEl) statusEl.textContent = '';
    visToast('Opplasting feilet: ' + e.message);
  }
}

// Dra-og-slipp for fullmakt-opplastingen over - samme mønster (CSS-klasser og hover-logikk)
// som dokDragOver/dokDragLeave/dokDrop for ordre-dokumenter i ordre-diverse.js (bedt om av
// Henrik 2026-10-15). Kun ett Forhandler-detalj-vindu kan være åpent av gangen, så i
// motsetning til ordre-varianten trengs ingen id-suffiks på dropzone-elementet.
function fullmaktDragOver(e) {
  e.preventDefault();
  document.getElementById('fdFullmaktDropzone')?.classList.add('dok-dropzone-over');
}
function fullmaktDragLeave(e) {
  document.getElementById('fdFullmaktDropzone')?.classList.remove('dok-dropzone-over');
}
function fullmaktDrop(e) {
  e.preventDefault();
  document.getElementById('fdFullmaktDropzone')?.classList.remove('dok-dropzone-over');
  const file = e.dataTransfer?.files?.[0];
  if (file) lastOppForhandlerFullmakt(file);
  else visTomDropToast();
}

async function fjernForhandlerFullmakt(forhandlerId) {
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId); if (!forhandler || !forhandler.fullmaktUrl) return;
  if (!confirm(`Fjerne fullmakten for "${forhandler.navn}"?`)) return;
  const { fullmaktUrl, fullmaktNavn, fullmaktLastetOppAv, fullmaktDato, ...resten } = forhandler;
  if (db) {
    const { data, error } = await db.rpc('kontakter_upsert', { p_kontakt: resten });
    if (error) { visToast('Kunne ikke fjerne: ' + error.message); return; }
    S.kontakter = data || [];
  } else {
    Object.assign(forhandler, { fullmaktUrl: undefined, fullmaktNavn: undefined, fullmaktLastetOppAv: undefined, fullmaktDato: undefined });
  }
  planleggLocalSpeiling();
  renderForhandlerDetalj();
}

// Hopper midlertidig ut av forhandlerDetalj mens Ny/Rediger kontaktperson-modalen er åpen
// (begge er faste z-index-overlays i samme lag - uten dette ville forhandlerDetalj tegnet
// seg oppå/under den på en uforutsigbar måte i stedet for at de veksler ryddig). Kalles fra
// BÅDE Lagre og Avbryt i nyKontaktperson-modalen, se lagreKontaktperson()/salmakern.html.
// Tomt kpId-felt betyr "ny kontaktperson" i lagreKontaktperson() - se der.
function apneNyKontaktperson(forhandlerId) {
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId); if (!forhandler) return;
  document.getElementById('kpTittel').textContent = 'Ny kontaktperson';
  document.getElementById('kpForhandlerId').value = forhandlerId;
  document.getElementById('kpId').value = '';
  document.getElementById('kpForhandlerNavn').textContent = 'Under ' + forhandler.navn;
  ['kpNavn','kpTlf','kpEpost','kpNotat'].forEach(i=>document.getElementById(i).value='');
  closeModal('forhandlerDetalj');
  openModal('nyKontaktperson');
}

// Bedt om av Henrik 2026-09-23: "det må være mulig å redigere kontaktpersonene" - gjenbruker
// samme modal som Ny kontaktperson, forhåndsutfylt, og lagreKontaktperson() oppdaterer i
// stedet for å legge til når kpId er satt.
function apneRedigerKontaktperson(forhandlerId, kpId) {
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId); if (!forhandler) return;
  const p = (forhandler.kontaktpersoner||[]).find(x=>x.id===kpId); if (!p) return;
  document.getElementById('kpTittel').textContent = 'Rediger kontaktperson';
  document.getElementById('kpForhandlerId').value = forhandlerId;
  document.getElementById('kpId').value = kpId;
  document.getElementById('kpForhandlerNavn').textContent = 'Under ' + forhandler.navn;
  document.getElementById('kpNavn').value = p.navn;
  document.getElementById('kpTlf').value = p.tlf||'';
  document.getElementById('kpEpost').value = p.epost||'';
  document.getElementById('kpNotat').value = p.notat||'';
  closeModal('forhandlerDetalj');
  openModal('nyKontaktperson');
}

function lukkNyKontaktperson() {
  const forhandlerId = document.getElementById('kpForhandlerId').value;
  closeModal('nyKontaktperson');
  if (forhandlerId && S.kontakter.some(k=>k.id===forhandlerId)) {
    document.getElementById('fdForhandlerId').value = forhandlerId;
    renderForhandlerDetalj();
    openModal('forhandlerDetalj');
  }
}

// Lagres nå atomisk via kontaktperson_upsert() (radlås i databasen, se migrasjonen
// 20261022170000) i stedet for saveInnstillinger() sin blinde full-rad-skriving av HELE
// innstillinger-raden, inkl. hele kontakter-arrayet - kunne overskrive en ANNEN admins
// nylig lagrede/slettede kontakt eller kontaktperson (funnet 2026-10-22).
async function lagreKontaktperson() {
  const forhandlerId = document.getElementById('kpForhandlerId').value;
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId); if (!forhandler) return;
  const navn = document.getElementById('kpNavn').value.trim();
  if (!navn) { alert('Navn er påkrevd'); return; }
  const felter = {
    navn,
    tlf:document.getElementById('kpTlf').value.trim(),
    epost:document.getElementById('kpEpost').value.trim(),
    notat:document.getElementById('kpNotat').value.trim()
  };
  if (!forhandler.kontaktpersoner) forhandler.kontaktpersoner = [];
  const kpId = document.getElementById('kpId').value;
  const kontaktperson = kpId ? { id: kpId, ...felter } : { id:'kp'+Date.now()+'_'+Math.random().toString(36).slice(2,7), ...felter };
  const eksisterende = kpId ? forhandler.kontaktpersoner.find(p=>p.id===kpId) : null;
  if (eksisterende) Object.assign(eksisterende, felter);
  else forhandler.kontaktpersoner.push(kontaktperson);
  renderKontakter();
  lukkNyKontaktperson();
  if (db) {
    const { data, error } = await db.rpc('kontaktperson_upsert', { p_forhandler_id: forhandlerId, p_kontaktperson: kontaktperson });
    if (error) { visToast('Kunne ikke lagre kontaktperson: ' + error.message); return; }
    S.kontakter = data || S.kontakter;
    renderKontakter();
  }
  planleggLocalSpeiling();
}

async function slettKontaktperson(forhandlerId, kpId) {
  const forhandler = S.kontakter.find(k=>k.id===forhandlerId); if (!forhandler) return;
  const p = (forhandler.kontaktpersoner||[]).find(x=>x.id===kpId); if (!p) return;
  if (!confirm(`Slette kontaktpersonen "${p.navn}"?`)) return;
  forhandler.kontaktpersoner = forhandler.kontaktpersoner.filter(x=>x.id!==kpId);
  renderForhandlerDetalj();
  renderKontakter();
  if (db) {
    const { data, error } = await db.rpc('kontaktperson_slett', { p_forhandler_id: forhandlerId, p_kontaktperson_id: kpId });
    if (error) { visToast('Kunne ikke slette kontaktperson: ' + error.message); return; }
    S.kontakter = data || S.kontakter;
    renderForhandlerDetalj();
    renderKontakter();
  }
  planleggLocalSpeiling();
}

// Forhandlere er bevisst utelatt fra denne lista (se apneForhandlerListe/renderForhandlerListe
// over) - de har sin egen fane nå.
function renderKontakter() {
  const erAdmin = me && me.rolle==='admin';
  document.getElementById('merKontaktAdminBtn').innerHTML =
    '<button class="btn sm" onclick="apneForhandlerListe()">Forhandlere</button>' +
    (erAdmin ? ' <button class="btn sm red" onclick="apneNyKontakt()">+ Ny kontakt</button>' : '') +
    (erAdmin ? ' <button class="btn sm" id="hentSelgereBtn" onclick="hentSelgereFraPortalen()">Hent selgere fra portalen</button>' : '') +
    (erAdmin ? ' <button class="btn sm" id="hentRabatterBtn" onclick="hentRabatterFraPortalen()">Hent rabatter fra portalen</button>' : '') +
    (erAdmin ? ' <button class="btn sm" id="hentProdukterBtn" onclick="hentProdukterFraPortalen()">Hent produkter fra portalen</button>' : '');
  const el = document.getElementById('kontaktListe');
  const andre = S.kontakter.filter(k=>k.type!=='Forhandler');
  if (!andre.length) { el.innerHTML='<div class="muted small">Ingen kontakter lagt til</div>'; return; }
  el.innerHTML = andre.map(k=>`
    <div class="box" style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">
        <div>
          <div><b>${esc(k.navn)}</b> <span class="pill" style="font-size:11px;padding:2px 8px">${esc(k.type)}</span></div>
          ${k.tlf?`<div class="small" style="margin-top:4px">📞 <a href="tel:${esc(k.tlf)}" style="color:#ef4444;font-weight:600;text-decoration:none">${esc(k.tlf)}</a></div>`:''}
          ${kontaktEpostVisningHTML(k.epost)}
          ${k.notat?`<div class="small muted" style="margin-top:4px">${esc(k.notat)}</div>`:''}
        </div>
        ${erAdmin?`<div style="display:flex;gap:10px;flex-shrink:0">
          <button onclick="apneRedigerKontakt('${k.id}')" style="background:none;border:none;color:#a1a1aa;cursor:pointer;font-size:15px;padding:0">✎</button>
          <button onclick="slettKontakt('${k.id}')" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:16px;padding:0">✕</button>
        </div>`:''}
      </div>
    </div>`).join('');
}

// "Hent selgere fra portalen" (5.11, Henriks ja: appen HENTER (pull) selgere fra
// Forhandlerportalen inn i kontaktpersonene - portalen EIER dem, appen sletter/overskriver
// aldri noe som ikke kommer derfra. Selve sammenslåingen (fem matcheregler, se
// portal_selgere_synk) skjer atomisk server-side; denne knappen trigger bare kallet og viser
// resultatet. S.kontakter oppdateres IKKE herfra - skrivingen kommer fra serveren via
// edge-funksjonen, så den vanlige Realtime-hendelsen for innstillinger plukker den opp og
// rendrer på nytt selv, akkurat som når en annen ansatt redigerer en kontaktperson.
// Leser rapporten fra portal_selgere_synk og lager én linje per forhandler som ble hoppet over eller har en konflikt.
// Statusene settes i databasefunksjonen (migrasjon 20261105120000_portal_selgere_synk.sql).
const SELGER_SYNK_GRUNN = {
  ukjent_kontakt_id: 'finnes i portalen, men er ikke koblet til en kontakt i appen',
  navn_stemmer_ikke: 'navnet i portalen er ulikt navnet i Kontakter',
  flere_navnekandidater: 'flere kontaktpersoner kan passe til en selger',
  samme_navn_annen_epost: 'en selger har samme navn, men annen e-post i appen',
};
function selgerSynkAvvik(rader) {
  return (rader || [])
    .filter(r => r && r.status && SELGER_SYNK_GRUNN[r.status])
    .map(r => `${r.forhandler || '(uten navn)'}: ${SELGER_SYNK_GRUNN[r.status]}`);
}

async function hentSelgereFraPortalen() {
  if (!me || me.rolle !== 'admin') return;
  const btn = document.getElementById('hentSelgereBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Henter...'; }
  try {
    const res = await edgeFetch('hent-selgere-fra-portalen', { method: 'POST' });
    const svar = await res.json();
    if (!res.ok || !svar.ok) { visToast('Kunne ikke hente selgere: ' + (svar.error || res.status)); return; }
    const rader = svar.rapport || [];
    const sum = (felt) => rader.reduce((t, r) => t + (r[felt] || 0), 0);
    const deler = [`${svar.antallForhandlere} forhandlere sjekket`];
    if (sum('opprettet')) deler.push(`${sum('opprettet')} nye`);
    if (sum('oppdatert')) deler.push(`${sum('oppdatert')} oppdatert`);
    if (sum('koblet')) deler.push(`${sum('koblet')} koblet`);
    if (sum('konflikt') || svar.ukjentKontaktId || svar.navnMismatch) {
      deler.push(`${sum('konflikt') + (svar.ukjentKontaktId||0) + (svar.navnMismatch||0)} trenger et manuelt blikk`);
    }
    // Navn og grunn for hver forhandler som trenger et blikk (2026-11-18, Henrik: «vis navnet»).
    const avvik = selgerSynkAvvik(rader);
    if (avvik.length) {
      visToast(deler.join(', ') + ':\n' + avvik.join('\n'), 'ok', 20000);
      console.info('Hent selgere fra portalen, trenger et manuelt blikk:\n' + avvik.join('\n'));
    } else {
      visToast(deler.join(', '), 'ok');
    }
  } catch (e) {
    visToast('Henting av selgere feilet: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Hent selgere fra portalen'; }
  }
}

// "Hent rabatter fra portalen" (5.11, Henriks ja: "Ja det er bare å starte" - rabatt-prosjektet
// steg 1 av 4: "bygg+verifiser henting av portalsatser"). Henter forhandler-rabattsatser fra
// Forhandlerportalen inn i en EGEN, rå tabell (portal_kunde_rabatt) - IKKE inn i
// fiken_kunde_rabatt, og IKKE koblet til fakturering ennå (se migrasjon
// 20261105130000_portal_rabatter_synk for hvorfor). Denne knappen henter og viser bare
// resultatet - ingenting i S endres herfra.
async function hentRabatterFraPortalen() {
  if (!me || me.rolle !== 'admin') return;
  const btn = document.getElementById('hentRabatterBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Henter...'; }
  try {
    const res = await edgeFetch('hent-rabatter-fra-portalen', { method: 'POST' });
    const svar = await res.json();
    if (!res.ok || !svar.ok) { visToast('Kunne ikke hente rabatter: ' + (svar.error || res.status)); return; }
    const deler = [`${svar.antallForhandlere} forhandlere sjekket`];
    if (svar.opprettet) deler.push(`${svar.opprettet} nye`);
    if (svar.oppdatert) deler.push(`${svar.oppdatert} oppdatert`);
    if (svar.uendret) deler.push(`${svar.uendret} uendret`);
    if (svar.ugyldigRad || svar.ukjentKontaktId) deler.push(`${(svar.ugyldigRad||0) + (svar.ukjentKontaktId||0)} trenger et manuelt blikk`);
    visToast(deler.join(', '), 'ok');
  } catch (e) {
    visToast('Henting av rabatter feilet: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Hent rabatter fra portalen'; }
  }
}

// "Hent produkter fra portalen" (trinn 2 av «Én produktliste», Henrik 17.11.2026): henter produktlista fra Forhandlerportalen inn i
// portal_produkter. Ombyggingslinjen på fakturaen (finnFikenOmbyggingModell i ordre-detalj.js) bruker så portalens numre per modell.
// stille = true: kalt automatisk ved innlasting for admin (se hentProdukterHvisGamle), bare feil vises.
async function hentProdukterFraPortalen(stille = false) {
  if (!me || me.rolle !== 'admin') return;
  const btn = document.getElementById('hentProdukterBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Henter...'; }
  try {
    const res = await edgeFetch('hent-produkter-fra-portalen', { method: 'POST' });
    const svar = await res.json().catch(() => ({}));
    if (!res.ok || !svar.ok) { visToast('Kunne ikke hente produkter fra portalen: ' + (svar.error || res.status)); return; }
    const { data } = await db.from('portal_produkter').select('portal_id, type, modell_slug, variant_portal_id, fiken_nummer, nummer_status, navn, app_rolle, velges_nar, hentet_at');
    if (data) { S.portalProdukter = data; S.portalProduktRoller = data.filter(r => r.app_rolle); }
    settPortalIngenRabattIder(await hentPortalIngenRabattIder());
    const endret = (svar.endredeRoller || []).length + (svar.fjernedeRoller || []).length;
    if (!stille || endret) {
      const deler = [`${svar.modeller} modeller, ${svar.rader} produkter hentet`];
      if (endret) deler.push(`${endret} ombyggingsnummer endret (${[...(svar.endredeRoller||[]), ...(svar.fjernedeRoller||[])].join(', ')})`);
      visToast(deler.join(', '), 'ok');
    }
  } catch (e) {
    visToast('Henting av produkter feilet: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Hent produkter fra portalen'; }
  }
}
// Automatisk for admin: henter på nytt når lista er eldre enn 6 timer (eller tom), så endringer i portalen kommer med uten et trykk.
const PRODUKTLISTE_MAKS_ALDER_MS = 6 * 60 * 60 * 1000;
let _produktlisteSjekket = false;
function hentProdukterHvisGamle() {
  if (_produktlisteSjekket || !me || me.rolle !== 'admin') return;
  _produktlisteSjekket = true;
  const nyeste = Math.max(0, ...(S.portalProduktRoller || []).map(r => Date.parse(r.hentet_at) || 0));
  if (Date.now() - nyeste > PRODUKTLISTE_MAKS_ALDER_MS) hentProdukterFraPortalen(true);
}

// Kontakter kan nå ha flere e-postadresser, kommaseparert i samme felt (bedt om av Henrik
// 2026-09-26: "det må være mulig at de kan ha flere e mailer" - kom opp da han la til
// fraktselskaper med flere mottakere). Viser hver som sin egen mailto-lenke i stedet for
// én lenke med et komma i midten (som ville sendt til feil/udefinert adresse).
function kontaktEpostVisningHTML(epost) {
  const adresser = (epost||'').split(',').map(e=>e.trim()).filter(Boolean);
  if (!adresser.length) return '';
  return `<div class="small">✉ ${adresser.map(a=>`<a href="mailto:${esc(a)}" style="color:#a1a1aa;text-decoration:none">${esc(a)}</a>`).join(', ')}</div>`;
}

// ════════════════════════════════════════════════════
// FRAVÆRSKALENDER (månedsvisning)
// ════════════════════════════════════════════════════
// Kortversjonen (fravær som egen linje per dato) ble slått sammen inn i selve
// ukekalenderen på Oversikt-siden 2026-09-27 (se FRAVAR_FARGE/FRAVAR_LABEL og headCols i
// js/oversikt-kalender.js sin renderWeek()) - men Henrik ville i tillegg beholde denne
// fulle månedsoversikten (bedre for å se mønstre over tid enn kun én uke), gjenopprettet
// samme dag som egen knapp+visning på Mer-siden (samme "knapp åpner egen fane"-mønster
// som Timer/Ordrerapport, se visMerFravarKalender() i js/arkiv-mer.js). Gjenbruker
// FRAVAR_FARGE/FRAVAR_LABEL fra oversikt-kalender.js i stedet for en egen lokal fargemap,
// slik at fargene/etikettene for fraværstyper kun vedlikeholdes ett sted.
let fravarKalOffset = 0;
function fravarKalNaviger(dir) { fravarKalOffset += dir; renderFravarKalender(); }

function renderFravarKalender() {
  const el = document.getElementById('fravarKalender');
  if (!el) return;

  const maanedNavn = ['Januar','Februar','Mars','April','Mai','Juni','Juli','August','September','Oktober','November','Desember'];

  const now = new Date();
  const forste = new Date(now.getFullYear(), now.getMonth() + fravarKalOffset, 1);
  const aar = forste.getFullYear(), mnd = forste.getMonth();
  const antallDager = new Date(aar, mnd+1, 0).getDate();
  const prefix = `${aar}-${String(mnd+1).padStart(2,'0')}`;
  const idag = new Date().toISOString().split('T')[0];

  // Fravær per dato: { '2026-09-08': [{navn, type}] }
  const perDag = {};
  S.timer.filter(t => t.dato?.startsWith(prefix) && FRAVAR_FARGE[t.type])
    .forEach(t => { (perDag[t.dato] = perDag[t.dato] || []).push(t); });

  // Mandag som første ukedag
  const forsteUkedag = (forste.getDay() + 6) % 7;
  const celler = [];
  for (let i=0; i<forsteUkedag; i++) celler.push('<div></div>');

  for (let d=1; d<=antallDager; d++) {
    const ds = `${prefix}-${String(d).padStart(2,'0')}`;
    const fravar = perDag[ds] || [];
    const dow = new Date(aar, mnd, d).getDay();
    const helg = dow===0 || dow===6;
    const erIdag = ds === idag;
    const hovedType = fravar[0]?.type;
    const kant = fravar.length ? FRAVAR_FARGE[hovedType] : (erIdag ? '#ef4444' : '#27272a');
    const tittel = fravar.length ? fravar.map(t=>`${t.ansatt} – ${FRAVAR_LABEL[t.type]}`).join('\n') : '';

    // Én prikk per person som er borte, maks fire synlige
    const prikker = fravar.slice(0,4).map(t =>
      `<span style="width:5px;height:5px;border-radius:999px;background:${FRAVAR_FARGE[t.type]}"></span>`).join('');

    celler.push(`<div title="${esc(tittel)}" style="aspect-ratio:1;border-radius:10px;border:1px solid ${kant};background:${fravar.length?'#ffffff08':(helg?'#0c0c0e':'#0f0f12')};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px">
      <span style="font-size:11px;color:${fravar.length||erIdag?'#f4f4f5':(helg?'#3f3f46':'#52525b')};font-weight:${erIdag?'700':'400'}">${d}</span>
      <span style="display:flex;gap:2px;height:5px">${prikker}</span>
    </div>`);
  }

  // Hvem er borte denne måneden, oppsummert
  const perPerson = {};
  Object.values(perDag).flat().forEach(t => {
    const k = t.ansattId + '|' + t.ansatt + '|' + t.type;
    perPerson[k] = (perPerson[k] || 0) + 1;
  });
  // Egenmelding-kvoten (maks 4 betalte siste 12 mnd, se egenmeldingEpisoderSisteAar() i
  // timer.js) vises nå rett i oppsummeringen - bedt om av Henrik 2026-10-23 ("regler blir
  // fulgt"): uten dette måtte man telle episoder manuelt for å se om en gitt ansatt
  // nærmer seg/har passert grensa, selv om selve lønnsberegningen allerede håndhever den
  // riktig i bakgrunnen. KUN admin ser dette - denne kalenderen er synlig for ALLE
  // ansatte (ingen rollesperre på selve knappen/visningen), og betalt/ubetalt-status er
  // lønnsrelatert informasjon kollegaer ikke skal se om hverandre.
  const erAdmin = me && me.rolle === 'admin';
  const sammendrag = Object.entries(perPerson)
    .sort((a,b) => b[1]-a[1])
    .map(([k,n]) => {
      const [ansattIdStr, navn, type] = k.split('|');
      let kvoteTekst = '';
      if (type === 'egenmelding' && erAdmin) {
        const brukt = egenmeldingEpisoderSisteAar(S.timer, Number(ansattIdStr), idag);
        kvoteTekst = ` (${brukt}/4 siste 12mnd${brukt>=4?' - UBETALT':''})`;
      }
      return `<span class="pill" style="margin:0;font-size:11px;padding:3px 10px;border-color:${FRAVAR_FARGE[type]}55;color:${FRAVAR_FARGE[type]}">${esc(navn)} · ${n}d ${FRAVAR_LABEL[type]}${kvoteTekst}</span>`;
    }).join('');

  el.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px">
      <button class="btn sm" onclick="fravarKalNaviger(-1)">◀</button>
      <span style="font-weight:700;font-size:13.5px">${maanedNavn[mnd]} ${aar}</span>
      <button class="btn sm" onclick="fravarKalNaviger(1)">▶</button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:4px">
      ${['M','T','O','T','F','L','S'].map(d=>`<div class="small muted" style="text-align:center;font-size:10px">${d}</div>`).join('')}
    </div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${celler.join('')}</div>
    ${sammendrag?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px solid #27272a">${sammendrag}</div>`
      :'<div class="muted small" style="margin-top:12px">Ingen fravær registrert denne måneden</div>'}
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:10px;font-size:11.5px" class="muted">
      <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:999px;background:${FRAVAR_FARGE.syk}"></span>Syk</span>
      <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:999px;background:${FRAVAR_FARGE.egenmelding}"></span>Egenmelding</span>
      <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:999px;background:${FRAVAR_FARGE.ferie}"></span>Ferie</span>
      <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:999px;background:${FRAVAR_FARGE.permisjon}"></span>Permisjon</span>
    </div>`;
}


// ════════════════════════════════════════════════════
// ORDRERAPPORT
// ════════════════════════════════════════════════════
// ════════════════════════════════════════════════════
// ORDRERAPPORT – navigering
// ════════════════════════════════════════════════════
let rapportOffset = 0;
function rapportNaviger(dir) {
  rapportOffset += dir;
  if (rapportOffset > 0) rapportOffset = 0;
  renderOrdreRapport();
}

// Ordrene som telles i Ordrerapport og den detaljerte rapporten. «Kun ekstrautstyr» (Henrik 2026-11-19) er ikke en bil som er bygget om, så den holdes utenfor
// (som Bil-effektivitet). Leveranser (2026-12-10, Henrik: «hold dem helt utenfor») er heller ikke en ombygging - de fikk Merke/Modell for at «Varer fra
// lager» skal finne oppskrifter, ikke for å telle som produksjon av den modellen. Inline-sjekk, ikke erKunEkstrautstyr()/erLeveranse(): filen lastes alene i enkelte tester.
function rapportOrdrer() { return (S.ordrer||[]).filter(o => o.kunEkstrautstyr !== true && o.ordretype !== 'leveranse'); }

// Kjøres per hele kalenderår (rapportOffset er antall år tilbake fra i år), med de 12
// månedene som stolper og en sammenligning mot forrige år (antall + vekst i %).
function renderOrdreRapport() {
  const el = document.getElementById('ordreRapportInnhold'); if(!el) return;
  const elAar = document.getElementById('ordreRapportAarTotal');
  const lbl = document.getElementById('rapportLbl');
  const maanedNavn=['Januar','Februar','Mars','April','Mai','Juni','Juli','August','September','Oktober','November','Desember'];
  const visAar = new Date().getFullYear() + rapportOffset;
  if (lbl) lbl.textContent = String(visAar);

  const rapporter = [];
  for (let m=0; m<12; m++) {
    const prefix = `${visAar}-${String(m+1).padStart(2,'0')}`;
    const ordrer = rapportOrdrer().filter(o=>o.ankomstdato?.startsWith(prefix));
    const ferdig = ordrer.filter(o=>o.godkjent).length;
    rapporter.push({lbl:maanedNavn[m], tot:ordrer.length, ferdig});
  }
  const maxTot = Math.max(1, ...rapporter.map(r=>r.tot));
  el.innerHTML = rapporter.map(r=>`
    <div style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;margin-bottom:3px">
        <span class="small">${r.lbl}</span>
        <span class="small muted">${r.tot} biler · ${r.ferdig} ferdig</span>
      </div>
      <div style="background:#27272a;border-radius:6px;height:10px;overflow:hidden">
        <div style="height:100%;background:#ef4444;width:${Math.round(r.tot/maxTot*100)}%;border-radius:6px;transition:width 0.3s"></div>
      </div>
    </div>`).join('');

  const aarOrdrer = rapportOrdrer().filter(o=>o.ankomstdato?.startsWith(`${visAar}-`));
  const aarFerdig = aarOrdrer.filter(o=>o.godkjent).length;
  const forrigeAntall = rapportOrdrer().filter(o=>o.ankomstdato?.startsWith(`${visAar-1}-`)).length;
  let veksttekst = '<div class="small muted" style="margin-top:8px">Ingen data for ' + (visAar-1) + ' å sammenligne med</div>';
  if (forrigeAntall > 0) {
    const veksProsent = Math.round((aarOrdrer.length - forrigeAntall) / forrigeAntall * 100);
    const positiv = veksProsent >= 0;
    veksttekst = `<div class="small" style="margin-top:8px;color:${positiv?'#4ade80':'#fca5a5'}">${positiv?'▲':'▼'} ${Math.abs(veksProsent)}% ${positiv?'mer':'mindre'} enn ${visAar-1} (${forrigeAntall} biler)</div>`;
  }
  if (elAar) elAar.innerHTML = `<div class="small muted" style="margin-bottom:4px">Årstotal ${visAar}</div>
    <div style="display:flex;gap:16px;flex-wrap:wrap">
      <div><span style="font-size:20px;font-weight:700;color:#f4f4f5">${aarOrdrer.length}</span><div class="small muted">biler totalt</div></div>
      <div><span style="font-size:20px;font-weight:700;color:#22c55e">${aarFerdig}</span><div class="small muted">ferdigstilt</div></div>
      <div><span style="font-size:20px;font-weight:700;color:#a1a1aa">${aarOrdrer.length-aarFerdig}</span><div class="small muted">pågår</div></div>
    </div>
    ${veksttekst}`;
}

// ════════════════════════════════════════════════════
// DETALJERT ORDRERAPPORT - egen side, åpnes fra en knapp på Ordrerapport-kortet.
// Viser en glattet "bølge"-graf (areal-graf) over antall biler per år de siste 5/10
// årene - klikk på et årspunkt for å se det årets biler gruppert på modell og hvilke
// forhandlere de kom fra.
// ════════════════════════════════════════════════════
let detRapportRange = 5; // 5 eller 10 år
let detRapportValgtAar = new Date().getFullYear();

function visDetaljertOrdrerapport() {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('detaljertOrdrerapport').classList.add('active');
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.tab')[5].classList.add('active'); // "Mer" - denne siden er nådd derfra
  const sokFelt = document.getElementById('detRapportForhandlerSok');
  if (sokFelt) sokFelt.value = '';
  renderDetaljertOrdrerapport();
  window.scrollTo(0,0);
}
function tilbakeFraDetaljertOrdrerapport() {
  showPage('mer', document.querySelectorAll('.tab')[5]);
}
function settDetRapportRange(range) {
  detRapportRange = range;
  const naAar = new Date().getFullYear();
  // Faller det valgte året utenfor det nye tidsrommet, hopp til nyeste år i det
  if (detRapportValgtAar < naAar - range + 1) detRapportValgtAar = naAar;
  renderDetaljertOrdrerapport();
}
function velgDetRapportAar(aar) {
  detRapportValgtAar = aar;
  renderDetaljertOrdrerapport();
}

// Tegner en glattet kurve (kubiske bezier-segmenter mellom punktene, ikke rette
// linjer) med et gradient-fylt areal under - selve "bølgen". Hvert punkt er klikkbart
// og markerer valgt år tydelig (rødt, større).
function detRapportGrafSVG(data, valgtAar) {
  const bredde = 700, hoyde = 170, padX = 26, padTopp = 22, padBunn = 34;
  const maxVal = Math.max(1, ...data.map(d=>d.antall));
  const stepX = data.length>1 ? (bredde - padX*2) / (data.length-1) : 0;
  const yFor = antall => hoyde - padBunn - (antall/maxVal) * (hoyde - padTopp - padBunn);
  const punkter = data.map((d,i) => ({ x: padX + i*stepX, y: yFor(d.antall), d }));

  let linje = `M ${punkter[0].x} ${punkter[0].y}`;
  for (let i=0; i<punkter.length-1; i++) {
    const p0=punkter[i], p1=punkter[i+1], midX=(p0.x+p1.x)/2;
    linje += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  const grunnlinje = hoyde - padBunn;
  const areal = `${linje} L ${punkter[punkter.length-1].x} ${grunnlinje} L ${punkter[0].x} ${grunnlinje} Z`;

  const merker = punkter.map(p => {
    const valgt = p.d.aar === valgtAar;
    return `
      <text x="${p.x}" y="${p.y-11}" text-anchor="middle" font-size="12" font-weight="700" fill="#e4e4e7">${p.d.antall}</text>
      <circle cx="${p.x}" cy="${p.y}" r="${valgt?7:4}" fill="${valgt?'#ef4444':'#f4f4f5'}" stroke="#09090b" stroke-width="2" style="cursor:pointer" onclick="velgDetRapportAar(${p.d.aar})"/>
      <text x="${p.x}" y="${hoyde-10}" text-anchor="middle" font-size="12" font-weight="${valgt?'700':'400'}" fill="${valgt?'#f4f4f5':'#71717a'}" style="cursor:pointer" onclick="velgDetRapportAar(${p.d.aar})">${p.d.aar}</text>
    `;
  }).join('');

  return `<svg viewBox="0 0 ${bredde} ${hoyde}" style="width:100%;height:auto;display:block">
    <defs>
      <linearGradient id="detRapportGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ef4444" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="#ef4444" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <path d="${areal}" fill="url(#detRapportGrad)"/>
    <path d="${linje}" fill="none" stroke="#ef4444" stroke-width="2.5"/>
    ${merker}
  </svg>`;
}

function renderDetaljertOrdrerapport() {
  const el = document.getElementById('detRapportGraf'); if (!el) return;
  const naAar = new Date().getFullYear();
  const data = [];
  for (let i = detRapportRange-1; i >= 0; i--) {
    const aar = naAar - i;
    data.push({ aar, antall: rapportOrdrer().filter(o=>o.ankomstdato?.startsWith(String(aar))).length });
  }
  document.getElementById('detRapport5Btn')?.classList.toggle('red', detRapportRange===5);
  document.getElementById('detRapport10Btn')?.classList.toggle('red', detRapportRange===10);
  el.innerHTML = detRapportGrafSVG(data, detRapportValgtAar);

  const valgtAar = detRapportValgtAar;
  const valgtAarEl = document.getElementById('detRapportValgtAar');
  if (valgtAarEl) valgtAarEl.textContent = valgtAar;

  const forhandlerSok = (document.getElementById('detRapportForhandlerSok')?.value||'').toLowerCase().trim();
  const ordrerIAar = rapportOrdrer()
    .filter(o=>o.ankomstdato?.startsWith(String(valgtAar)))
    .filter(o=>!forhandlerSok || (o.kunde||'').toLowerCase().includes(forhandlerSok));
  const perModell = {};
  ordrerIAar.forEach(o => {
    const navn = [o.merke, o.modell].filter(Boolean).join(' ') || 'Ukjent bil';
    if (!perModell[navn]) perModell[navn] = { antall:0, forhandlere:{} };
    perModell[navn].antall++;
    const fh = o.kunde || 'Ukjent forhandler';
    perModell[navn].forhandlere[fh] = (perModell[navn].forhandlere[fh]||0) + 1;
  });
  const modellNokler = Object.keys(perModell).sort((a,b)=>perModell[b].antall-perModell[a].antall);

  const oversiktEl = document.getElementById('detRapportModellOversikt');
  if (oversiktEl) oversiktEl.innerHTML = modellNokler.length
    ? modellNokler.map(navn => {
        const m = perModell[navn];
        const forhandlerNokler = Object.keys(m.forhandlere).sort((a,b)=>m.forhandlere[b]-m.forhandlere[a]);
        return `<div class="box" style="margin-bottom:8px;padding:12px 14px">
          <div class="row">
            <b>${esc(navn)}</b>
            <span class="pill" style="margin:0;background:rgba(239,68,68,.16);color:#fca5a5">${m.antall} stk</span>
          </div>
          <div style="margin-top:8px;display:flex;flex-direction:column;gap:4px">
            ${forhandlerNokler.map(fh => `
              <div style="display:flex;justify-content:space-between;font-size:12.5px">
                <span class="muted">${esc(fh)}</span>
                <span>${m.forhandlere[fh]} stk</span>
              </div>`).join('')}
          </div>
        </div>`;
      }).join('')
    : `<div class="muted small">${forhandlerSok ? `Ingen treff på «${esc(forhandlerSok)}» i ${valgtAar}` : `Ingen ordre registrert i ${valgtAar}`}</div>`;

  const valgtAarEl2 = document.getElementById('detRapportValgtAar2');
  if (valgtAarEl2) valgtAarEl2.textContent = valgtAar;
  const pivotEl = document.getElementById('detRapportPivot');
  if (pivotEl) pivotEl.innerHTML = detRapportPivotHTML(ordrerIAar, valgtAar);
}

// Kryss-tabell: forhandlere som rader, modeller som kolonner, antall solgt i hver
// krysning - samme data som modell-oversikten over, bare snudd for å se hvilke
// forhandlere som kjøper hvilke modeller (og hvilke som IKKE kjøper en gitt modell).
function detRapportPivotHTML(ordrerIAar, valgtAar) {
  if (!ordrerIAar.length) return `<div class="muted small">Ingen ordre registrert i ${valgtAar}</div>`;

  const modellNavn = o => o.modell || o.merke || 'Ukjent bil'; // kun modellnavn her - kortere kolonner
  const modellTotal = {};
  const perForhandler = {};
  ordrerIAar.forEach(o => {
    const fh = o.kunde || 'Ukjent forhandler';
    const m = modellNavn(o);
    if (!perForhandler[fh]) perForhandler[fh] = {};
    perForhandler[fh][m] = (perForhandler[fh][m]||0) + 1;
    modellTotal[m] = (modellTotal[m]||0) + 1;
  });
  // Både rader og kolonner sortert flest til færrest ordre, ikke alfabetisk.
  const modeller = Object.keys(modellTotal).sort((a,b)=>modellTotal[b]-modellTotal[a]);
  const totalForFh = fh => Object.values(perForhandler[fh]).reduce((s,n)=>s+n,0);
  const forhandlere = Object.keys(perForhandler).sort((a,b)=>totalForFh(b)-totalForFh(a));

  const th = 'text-align:center;padding:3px 6px;font-size:8.5px;text-transform:uppercase;letter-spacing:.04em;color:#71717a;font-weight:600;border-bottom:1px solid #27272a;white-space:nowrap;line-height:1.3';
  return `<div style="overflow-x:auto">
    <table style="width:100%;border-collapse:collapse;font-size:10.5px;line-height:1.3">
      <thead><tr>
        <th style="${th}text-align:left">Forhandler</th>
        ${modeller.map(m=>`<th style="${th}">${esc(m)}</th>`).join('')}
        <th style="${th}">Totalt</th>
      </tr></thead>
      <tbody>
        ${forhandlere.map(fh => `<tr>
          <td style="padding:3px 6px;border-bottom:1px solid #27272a">${esc(fh)}</td>
          ${modeller.map(m => `<td style="text-align:center;padding:3px 6px;border-bottom:1px solid #27272a;color:${perForhandler[fh][m]?'#f4f4f5':'#3f3f46'}">${perForhandler[fh][m]||'–'}</td>`).join('')}
          <td style="text-align:center;padding:3px 6px;border-bottom:1px solid #27272a;font-weight:700">${totalForFh(fh)}</td>
        </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <td style="padding:3px 6px;font-weight:700;border-top:2px solid #3f3f46">Totalt</td>
        ${modeller.map(m=>`<td style="text-align:center;padding:3px 6px;font-weight:700;border-top:2px solid #3f3f46">${modellTotal[m]}</td>`).join('')}
        <td style="text-align:center;padding:3px 6px;font-weight:700;border-top:2px solid #3f3f46">${ordrerIAar.length}</td>
      </tr></tfoot>
    </table>
  </div>`;
}

// ════════════════════════════════════════════════════
// LAGRE INNSTILLINGER TIL SUPABASE
// ════════════════════════════════════════════════════
// saveBiltilsynReisetider() het saveInnstillinger() frem til 2026-11-28. Den skrev da også
// utstyr_maler og drivstoff_satser, men de to har nå hver sin RPC (saveUtstyrMaler()/
// saveDrivstoffSatser() under, migrasjon 20261128120000_lagre_utstyr_drivstoff_rpc.sql):
// beskyttelsestriggeren beskytt_innstillinger_lister reverserte ellers STILLE en lagring som
// sletter den SISTE malen/satsen (ikke-tom -> tom liste), og bare en RPC kan sette markeringen
// app.tillat_tom_liste. Funksjonen skriver nå bare biltilsyn_reisetider (ikke beskyttet av
// triggeren).
function saveBiltilsynReisetider() {
  planleggLocalSpeiling();
  if (!db) return;
  // Unngår at sanntids-echo av vår egen skriving trigger en unødvendig (og potensielt
  // race-utsatt) reinnlesning like etterpå - se samme mønster for ordre (save()).
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  // gps_lat/gps_lng/gps_radius er BEVISST utelatt her - de skrives KUN via saveGPS(),
  // aldri via denne generelle "lagre alt"-funksjonen. Var med her før, og kunne da bli
  // overskrevet med en utdatert GPS-verdi fra minnet hver gang NOEN lagret noe helt
  // urelatert (f.eks. genererte en ny PIN) på en enhet som ikke hadde fått med seg en
  // fersk GPS-endring via sanntid ennå - reell bug rapportert 2026-09-04.
  // beskjeder/kontakter er av SAMME grunn fjernet herfra 2026-10-22 - kontakter hadde
  // allerede egne atomiske funksjoner (kontakter_upsert/kontakter_slett), men ble likevel
  // sendt på nytt i DENNE payloaden fra hver eneste beskjed-lagring, og kunne dermed
  // stille overskrive en ANNEN admins nylig lagrede/slettede kontakt. beskjeder/
  // kontaktpersoner har nå sine egne atomiske funksjoner (se lagreBeskjed/slettBeskjed/
  // lagreKontaktperson/slettKontaktperson og migrasjonen 20261022170000).
  // utstyr_maler/drivstoff_satser er fjernet herfra 2026-11-28 (egne RPC-er, se over), og
  // standardtider 2026-11-25 - denne funksjonen skriver nå KUN biltilsyn_reisetider.
  // (HMS flyttet 2026-10-30 fra et jsonb-felt her til egne hms_*-tabeller, se js/hms.js.)
  // dagens_pin er AV SAMME GRUNN fjernet herfra 2026-11-12 (funnet under undersøkelse av
  // "vi blir logget ut hele tiden"): denne kolonnen roterer automatisk hvert døgn kl. 00:00
  // (migrasjon 20260916200000), og core.js logger ut ALLE innloggede ansatte øyeblikkelig
  // hvis dagens_pin "endrer seg" (se linje ~1197 der). En fane som sto åpen og synlig gjennom
  // midnatt hadde en utdatert S.dagensPIN i minnet - og NESTE urelaterte lagring herfra (f.eks.
  // en drivstoffsats eller en standardtid) skrev den gamle PIN-en tilbake, som tvangslogget hele
  // bedriften med meldingen "Dagens PIN er byttet". dagens_pin skrives nå KUN via saveDagensPin(),
  // kalt fra genPIN() - det eneste stedet som faktisk skal endre den.
  db.from('innstillinger').upsert({
    id: 1,
    biltilsyn_reisetider: S.biltilsynReisetider||[]
    // standardtider er fjernet herfra 2026-11-25 (s09-027): skrives bare via sett_standardtid (lagreStandardtid under), én modell om
    // gangen i databasen, så en utdatert lokal kopi aldri kan skrive over en annen admins standardtid.
  }, {onConflict:'id'}).then(r=>{ if(r.error) console.error('Innstillinger feil:',r.error.message); });
}

// Lagrer HELE utstyr_maler-lista via RPC-en lagre_utstyr_maler (migrasjon 20261128120000), som
// setter markeringen app.tillat_tom_liste så en bevisst sletting av den SISTE malen får stå.
// Samme mønster som saveMonteringsveiledninger() i js/montering.js (lokal speiling og
// Realtime-ignorering som de andre innstillinger-lagringene).
function saveUtstyrMaler() {
  planleggLocalSpeiling();
  if (!db) return;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  db.rpc('lagre_utstyr_maler', { p_liste: S.utstyrMaler || [] })
    .then(r => { if (r.error) console.error('Utstyr-mal-lagring feil:', r.error.message); });
}

// Som saveUtstyrMaler(), for drivstoff_satser (RPC-en lagre_drivstoff_satser).
function saveDrivstoffSatser() {
  planleggLocalSpeiling();
  if (!db) return;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  db.rpc('lagre_drivstoff_satser', { p_liste: S.drivstoffSatser || [] })
    .then(r => { if (r.error) console.error('Drivstoffsats-lagring feil:', r.error.message); });
}

// Lagrer KUN dagens_pin (målrettet update) - se forklaringen i saveBiltilsynReisetider() over for
// hvorfor denne IKKE kan være med i "lagre alt"-upserten der.
function saveDagensPin() {
  planleggLocalSpeiling();
  if (!db) return;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  db.from('innstillinger').update({ dagens_pin: S.dagensPIN }).eq('id', 1)
    .then(r=>{ if(r.error) console.error('Dagens PIN-lagring feil:',r.error.message); });
}

// ════════════════════════════════════════════════════
// STANDARDTID PER MODELL (bil-effektivitet)
// ════════════════════════════════════════════════════
// Settes av admin som den forventede TOTALE tiden (Ombygging + Klargjøring) for en modell -
// brukt til å vise "brukt tid vs. standard" på hver ordre og til effektivitetsoversikten per
// ansatt (se effektivOrdreTidMs()/beregnBilEffektivitetPerAnsatt() i ordre-diverse.js og
// samtalen 2026-10-23 for full begrunnelse på hvorfor tiden regnes ut som den gjør).
async function renderStandardtider() {
  const timesatsEl = document.getElementById('timesatsKr');
  if (timesatsEl) timesatsEl.value = S.timesatsKr ?? '';
  const el = document.getElementById('standardtiderListe'); if (!el) return;
  const modeller = alleKjenteModeller();
  if (!modeller.length) { el.innerHTML = '<div class="muted small">Ingen modeller funnet ennå (legges til via Lager/Utstyr-maler)</div>'; return; }
  el.innerHTML = modeller.map(m => {
    const rad = (S.standardtider||{})[m] || {};
    return `<div class="box" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:6px" id="standardtidRad_${esc(m)}">
      <div style="flex:1;min-width:120px">
        <div style="font-weight:700">${esc(m)}</div>
        <div class="small muted" data-faktisk-snitt>Henter faktisk snitt...</div>
        ${kalkyleForslagHTML(m)}
      </div>
      <label class="small muted">Ombygging (min)
        <input type="number" min="0" value="${rad.ombygging||''}" style="width:80px;display:block" onchange="settStandardtid('${esc(m).replace(/'/g,"\\'")}','ombygging',this.value)">
      </label>
    </div>`;
  }).join('');
  // Faktisk historisk snitt (alle ferdigstilte biler, ikke bare denne måneden) hentes
  // asynkront og etterfylles per rad - til hjelp når standardtiden skal settes/justeres
  // (bedt om av Henrik 2026-10-26: "gjennomsnitt tid på modellene").
  const snittPerModell = await beregnGjennomsnittTidPerModell();
  modeller.forEach(m => {
    const rad = document.getElementById('standardtidRad_'+esc(m));
    const snittEl = rad?.querySelector('[data-faktisk-snitt]'); if (!snittEl) return;
    const snitt = snittPerModell[m];
    snittEl.textContent = snitt ? `Faktisk snitt: ${fmtTime(snitt.snittMs)} (${snitt.antallBiler} bil${snitt.antallBiler===1?'':'er'})` : 'Ingen ferdigstilte biler med registrert tid ennå';
  });
}
// ── Forslag fra kalkylen i portalen (s09-027, 2026-11-25) ──
// «Hent forslag fra kalkylen» henter kalkulerte ombyggingsminutter per kalkylemodell (edge-funksjonen hent-kalkyle-tider-fra-portalen,
// bare admin). De holdes bare i minnet på denne siden og vises som forslag på hver modellrad; en standardtid endres først når admin
// trykker «Bruk» (lagreStandardtid → sett_standardtid). Kalkylemodellen kobles til modellraden via portalens modellnøkkel: radens tekst
// matches mot FIKEN_OMBYGGING_MODELLER (samme gjenkjenning som fakturering bruker) og gir en nøkkel; bare ÉN kalkylemodell med den
// nøkkelen og et tall gir et forslag (flere eller ingen: ikke noe forslag, aldri en gjetning). Aldri timer per ansatt.
const KALKYLE_FORSLAG = { data: null };
function kalkyleForslagForModell(modellTekst) {
  const d = KALKYLE_FORSLAG.data;
  if (!d || !Array.isArray(d.modeller)) return null;
  const tabell = typeof FIKEN_OMBYGGING_MODELLER !== 'undefined' ? FIKEN_OMBYGGING_MODELLER : [];
  const rad = tabell.find(r => r.match.test(String(modellTekst || '')));
  if (!rad || !rad.slug) return null;
  const treff = d.modeller.filter(k => k && k.portal_modell_slug === rad.slug && Number.isInteger(k.minutter) && k.minutter >= 0);
  return treff.length === 1 ? treff[0] : null;
}
function kalkyleForslagHTML(modellTekst) {
  const f = kalkyleForslagForModell(modellTekst);
  if (!f) return '';
  const naa = Number(((S.standardtider || {})[modellTekst] || {}).ombygging) || 0;
  const knapp = naa === f.minutter
    ? '<span class="muted"> · lik standardtiden</span>'
    : ` <button class="btn sm" style="padding:2px 8px;font-size:11.5px" data-modell="${esc(modellTekst)}" onclick="brukKalkyleStandardtid(this.dataset.modell)">Bruk</button>`;
  return `<div class="small" style="margin-top:2px;color:#a5b4fc" data-kalkyle-forslag>Kalkyle («${esc(f.kalkyle_navn)}»): ${f.minutter} min (${fmtTime(f.minutter * 60000)})${knapp}</div>`;
}
async function hentKalkyleTider() {
  const knapp = document.getElementById('hentKalkyleTiderBtn');
  const status = document.getElementById('kalkyleTiderStatus');
  if (knapp && knapp.disabled) return;
  if (knapp) { knapp.disabled = true; knapp.textContent = 'Henter...'; }
  try {
    const res = await edgeFetch('hent-kalkyle-tider-fra-portalen', { method: 'POST' });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.ok !== true || !Array.isArray(body.modeller)) {
      if (status) status.textContent = 'Kunne ikke hente fra kalkylen: ' + ((body && body.error) || ('HTTP ' + res.status));
      return;
    }
    KALKYLE_FORSLAG.data = { generert: body.generert, modeller: body.modeller };
    const antall = alleKjenteModeller().filter(m => kalkyleForslagForModell(m)).length;
    if (status) status.textContent = `Hentet fra kalkylen (${body.modeller.length} kalkylemodeller, forslag på ${antall} av modellene under). Ingenting er endret før du trykker «Bruk».`;
    renderStandardtider();
  } catch (e) {
    if (status) status.textContent = 'Kunne ikke hente fra kalkylen: ' + ((e && e.message) || 'ukjent feil');
  } finally {
    if (knapp) { knapp.disabled = false; knapp.textContent = 'Hent forslag fra kalkylen'; }
  }
}
async function brukKalkyleStandardtid(modellTekst) {
  const f = kalkyleForslagForModell(modellTekst);
  if (!f) return false;
  const naa = Number(((S.standardtider || {})[modellTekst] || {}).ombygging) || 0;
  if (!confirm(`Sette standardtiden for «${modellTekst}» til ${f.minutter} min (${fmtTime(f.minutter * 60000)}) fra kalkylen «${f.kalkyle_navn}»?` + (naa ? `\nNå: ${naa} min.` : ''))) return false;
  const ok = await lagreStandardtid(modellTekst, f.minutter);
  if (ok) visToast(`Standardtid for ${modellTekst} satt til ${fmtTime(f.minutter * 60000)}`);
  renderStandardtider();
  return ok;
}

// Henger igjen s09-027 (2026-11-25): standardtiden lagres med en egen, målrettet rutine (RPC-en sett_standardtid, migrasjon
// 20261125100000) i stedet for saveInnstillinger(), som skriver HELE utstyrsmalene, drivstoffsatsene og reisetidene fra nettleserens
// minne (samme feilklasse som dagens_pin-feilen 12.11). Databasen endrer bare nøkkelen for denne ene modellen og sjekker at kalleren
// er admin, og svaret (alle standardtider, ferske) erstatter den lokale kopien. Bare «ombygging» finnes (Klargjøring er bevisst
// holdt utenfor, se ordreStandardMs()).
function settStandardtid(modell, felt, val) {
  if (felt !== 'ombygging') return Promise.resolve(false);
  return lagreStandardtid(modell, Math.max(0, Math.round(Number(val)||0)));
}
async function lagreStandardtid(modell, minutter) {
  S.standardtider = S.standardtider || {};
  const forrige = S.standardtider[modell];
  S.standardtider[modell] = { ...(forrige||{}), ombygging: minutter };
  planleggLocalSpeiling();
  if (!db) return true;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  const { data, error } = await db.rpc('sett_standardtid', { p_modell: modell, p_ombygging_min: minutter });
  if (error) {
    // Tilbake til det som sto, så skjermen ikke viser en standardtid som ikke er lagret.
    if (forrige === undefined) delete S.standardtider[modell]; else S.standardtider[modell] = forrige;
    const kode = String(error.message||'');
    visToast(kode.includes('KUN_ADMIN') ? 'Bare administrator kan endre standardtider.' : 'Kunne ikke lagre standardtiden: ' + kode);
    if (document.getElementById('merStandardtiderView')?.style.display === 'block') renderStandardtider();
    return false;
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) S.standardtider = data;
  return true;
}

// Timesats (kr/time), brukt til å vise "Bil-effektivitet"-badgens brukte tid som en kostnad
// (s09-020). Tomt felt = ingen timesats satt, kostnad vises da ikke i det hele tatt.
function settTimesats(val) {
  const trimmet = String(val||'').trim().replace(',', '.');
  S.timesatsKr = trimmet === '' ? null : Math.max(0, Number(trimmet)||0);
  saveTimesatsKr();
}
// Lagrer KUN timesats-feltet (målrettet update, samme mønster og begrunnelse som saveGPS()/
// saveDagensPin() over) - aldri via den generelle saveInnstillinger(), slik at en annen
// admins nylig lagrede timesats aldri kan overskrives av en utdatert lokal kopi.
function saveTimesatsKr() {
  planleggLocalSpeiling();
  if (!db) return;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  db.from('innstillinger').update({ timesats_kr: S.timesatsKr }).eq('id', 1)
    .then(r=>{ if(r.error) console.error('Timesats-lagring feil:',r.error.message); });
}

// Lagrer KUN GPS-feltene (målrettet update, ikke hele innstillinger-raden via
// saveInnstillinger() over) - unngår at en annen ansatt/enhet som lagrer noe HELT
// urelatert (f.eks. genererer ny PIN, redigerer en melding) med en litt utdatert kopi
// av S.gps i minnet (f.eks. fordi enheten var frakoblet sanntid en liten stund)
// uforvarende skriver den GAMLE GPS-verdien tilbake og overskriver en nettopp satt
// lokasjon/radius. Reell bug: lokasjonen kunne "hoppe" til feil koordinater en stund
// etter at den ble satt riktig, uten at noen bevisst endret GPS igjen.
function saveGPS() {
  planleggLocalSpeiling();
  if (!db) return;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(()=>{ignorerRealtimeInnstillinger=false;}, 10000);
  db.from('innstillinger').update({
    gps_lat: S.gps?.lat||null,
    gps_lng: S.gps?.lng||null,
    gps_radius: S.gps?.radius||300
  }).eq('id', 1).then(r=>{ if(r.error) console.error('GPS-lagring feil:',r.error.message); });
}

// ════════════════════════════════════════════════════
// UTSTYR-MALER
// ════════════════════════════════════════════════════
function lagreUtstyrMal() {
  const navn = document.getElementById('uMalNavn').value.trim();
  const biltype = document.getElementById('uMalBiltype').value.trim();
  const punkterRaw = document.getElementById('uMalPunkter').value;
  const editId = document.getElementById('uMalEditId').value;
  if (!navn) { alert('Navn er påkrevd'); return; }
  const punkter = punkterRaw.split('\n').map(p=>p.trim()).filter(Boolean);
  if (!punkter.length) { alert('Legg til minst ett punkt'); return; }
  if (editId) {
    const idx = S.utstyrMaler.findIndex(m=>String(m.id)===String(editId));
    if (idx>=0) S.utstyrMaler[idx] = {...S.utstyrMaler[idx], navn, biltype, punkter};
  } else {
    S.utstyrMaler.push({id:'u'+(++S.nextId), navn, biltype, punkter});
  }
  saveUtstyrMaler();
  closeModal('nyUtstyrMal');
  ['uMalNavn','uMalBiltype','uMalPunkter','uMalEditId'].forEach(i=>{ const el=document.getElementById(i); if(el) el.value=''; });
  document.getElementById('uMalTittel').textContent='Ny utstyr-mal (ankomst)';
  renderUtstyrMaler();
}

function redigerUtstyrMal(id) {
  const m = S.utstyrMaler.find(x=>String(x.id)===String(id)); if(!m) return;
  document.getElementById('uMalEditId').value = m.id;
  document.getElementById('uMalNavn').value = m.navn;
  document.getElementById('uMalBiltype').value = m.biltype||'';
  document.getElementById('uMalPunkter').value = m.punkter.join('\n');
  document.getElementById('uMalTittel').textContent = 'Rediger utstyr-mal';
  openModal('nyUtstyrMal');
}

function renderUtstyrMaler() {
  const el = document.getElementById('utstyrMalListe'); if(!el) return;
  if (!S.utstyrMaler.length) { el.innerHTML='<div class="muted small">Ingen maler opprettet ennå</div>'; return; }
  el.innerHTML = S.utstyrMaler.map((m,i)=>`
    <div class="box" style="margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <div>
          <b>${esc(m.navn)}</b>
          ${m.biltype?`<span class="pill" style="font-size:11px;margin-left:4px">${esc(m.biltype)}</span>`:'<span class="pill" style="font-size:11px;margin-left:4px">Alle biler</span>'}
          <div class="small muted" style="margin-top:4px">${m.punkter.length} punkter: ${m.punkter.slice(0,4).map(esc).join(', ')}${m.punkter.length>4?'...':''}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button onclick="redigerUtstyrMalIdx(${i})" style="background:none;border:none;color:#a1a1aa;cursor:pointer;font-size:15px;padding:0" title="Rediger">✏️</button>
          <button onclick="slettUtstyrMalIdx(${i})" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:16px;padding:0" title="Slett">✕</button>
        </div>
      </div>
    </div>`).join('');
}

function redigerUtstyrMalIdx(i) {
  const m = S.utstyrMaler[i]; if(!m) return;
  document.getElementById('uMalEditId').value = String(m.id);
  document.getElementById('uMalNavn').value = m.navn;
  document.getElementById('uMalBiltype').value = m.biltype||'';
  document.getElementById('uMalPunkter').value = m.punkter.join('\n');
  document.getElementById('uMalTittel').textContent = 'Rediger utstyr-mal';
  openModal('nyUtstyrMal');
}

function slettUtstyrMalIdx(i) {
  const m = S.utstyrMaler[i]; if(!m) return;
  if (!confirm(`Slette malen "${m.navn}"?`)) return;
  S.utstyrMaler.splice(i, 1);
  saveUtstyrMaler();
  renderUtstyrMaler();
}

// Velger automatisk en matchende utstyr-mal når Merke/Modell endres (bedt om av Henrik
// 2026-09-24) - samme to-veis delstreng-matching som oppskriftMatcherOrdre() i lager.js
// allerede bruker for å koble Ombygging/Ekstra utstyr-oppskrifter til en ordre, slik at
// begge stedene er enige om hva som teller som match. Overskriver ALDRI en allerede valgt
// mal - kun hvis ordren ikke har noen fra før - for å unngå å nullstille avkrysset
// fremgang på sjekklisten bare fordi noen retter en skrivefeil i Merke/Modell.
async function autoVelgUtstyrMal(ordreId) {
  const o = S.ordrer.find(x=>x.id===ordreId); if (!o) return;
  if (o.utstyrMalNavn) return;
  // «Kun ekstrautstyr» (Henrik 2026-11-17): ingen ombygging, så ingen automatisk ombyggings-utstyrsmal (den kan legge til fakturalinjer). Kan velges manuelt.
  if (o.kunEkstrautstyr === true) return;
  const mm = merkeModell(o).toLowerCase(); if (!mm) return;
  const mal = (S.utstyrMaler||[]).find(m => m.biltype && (mm.includes(m.biltype.toLowerCase()) || m.biltype.toLowerCase().includes(mm)));
  if (!mal) return;
  o.utstyrSjekkliste = mal.punkter.map(p=>({punkt:p, ok:false}));
  o.utstyrMalNavn = mal.navn;
  logChange(o, 'Utstyr-mal (ankomst) automatisk valgt: '+mal.navn);
  save(ordreId);
  // Samme "Ikke 501"-initiering som applyUtstyrMal() (manuelt valgt mal) gjør - uten
  // dette sto "Ikke 501" aldri i Skal ha etter visning for en EV9-ordre der malen ble
  // valgt HER (automatisk ved opprettelse) i stedet for manuelt, siden ingen noen gang
  // faktisk trykket på Panorama-punktet (bekreftet av Henrik 2026-09-30: "det må stå
  // ikke 501 på de ordrene som ikke får panorama huket av på"). Samme opprydding av en
  // ev. tidligere "501" som i applyUtstyrMal() - se kommentaren der.
  if (erKiaEv9(o) && o.utstyrSjekkliste.some(p => /panorama/i.test(p.punkt || ''))) {
    // ordreId sendes med (ikke bare «åpen ordre»): autoVelgUtstyrMal kan kjøres etter en await (Bekreft av portal-ordre), da brukeren kan ha gått til en annen ordre.
    oppdaterSkalHaForOppskrift(FIKEN_PRODUKTNUMMER_IKKE_PANORAMA, true, ordreId);
    oppdaterSkalHaForOppskrift(FIKEN_PRODUKTNUMMER_PANORAMA, false, ordreId);
    // Rettet 4.11 (portal-økta, demobestilling s90-20261031-7): MÅ avventes før funksjonen
    // returnerer - ellers kjører dette fiken_linjer-RPC-kallet i konkurranse med
    // leggTilPortalUtstyrLinjer() sine egne, uavhengige RPC-kall for SAMME ordre
    // (portalBekreftOrdre kalte tidligere begge funksjonene uten await).
    await oppdaterFikenLinjeForOppskrift(FIKEN_PRODUKTNUMMER_PANORAMA, false, ordreId);
  }
  const container = document.getElementById('utstyrSjekkliste_' + ordreId);
  if (container) container.innerHTML = utstyrSjekklisteHTML(o.utstyrSjekkliste||[], ordreId, 'toggleUtstyrPunkt', o.utstyrMalNavn||'');
  const select = document.getElementById('uMalValgAnkomst');
  if (select) select.value = String((S.utstyrMaler||[]).findIndex(m=>m===mal));
}

function applyUtstyrMal(ordreId, malIdx) {
  const o = S.ordrer.find(x=>x.id===ordreId); if(!o) return;
  const mal = S.utstyrMaler[parseInt(malIdx)];
  if(!mal) return;
  if(o.utstyrSjekkliste?.length && !confirm(`Erstatte eksisterende liste (${o.utstyrSjekkliste.length} punkter) med "${mal.navn}"?`)) return;
  o.utstyrSjekkliste = mal.punkter.map(p=>({punkt:p, ok:false}));
  o.utstyrMalNavn = mal.navn;
  logChange(o, 'Utstyr-mal (ankomst) valgt: '+mal.navn);
  save(ordreId); buildOrdreDetail();
  // Alle punkter starter uhuket - har malen et panorama-punkt betyr det standard
  // (ikke-panorama) glasstak, som skal vises som "Ikke 501" med en gang (se
  // toggleUtstyrPunkt under for samme logikk ved manuell av/på-huking, inkl. hvorfor
  // dette er begrenset til KIA EV9). Fjerner også en ev. "501"/fiken-linje fra en
  // TIDLIGERE huket Panorama-tilstand på denne ordren - uten dette kunne en ordre som
  // allerede hadde fått "501" lagt til (bilen var faktisk huket av fra før malen ble
  // valgt/byttet på nytt) ende opp med BÅDE "501" og "Ikke 501" stående samtidig i Skal
  // ha etter visning, siden denne funksjonen nullstiller sjekklisten til uhuket uten å
  // rydde opp i den forrige huket-tilstandens følger (funnet 2026-10-21 i ekte ordredata).
  if (erKiaEv9(o) && o.utstyrSjekkliste.some(p => /panorama/i.test(p.punkt || ''))) {
    oppdaterSkalHaForOppskrift(FIKEN_PRODUKTNUMMER_IKKE_PANORAMA, true);
    oppdaterSkalHaForOppskrift(FIKEN_PRODUKTNUMMER_PANORAMA, false);
    oppdaterFikenLinjeForOppskrift(FIKEN_PRODUKTNUMMER_PANORAMA, false);
  }
}

// "501" (panorama glasstak) og "502" («Tillegg for 180 graders stoler» i Fiken) er KIA EV9-spesifikke
// Fiken-produktnumre - skal BÅDE stå i "Utstyr - Skal ha etter visning" (fritekst-
// påminnelse for den som gjør klar bilen) OG legges rett inn i fakturagrunnlaget
// (fikenLinjer), samtidig (bekreftet av Henrik 2026-09-24: "må fortsatt havne i
// utstyr - skal ha etter visning både der og i fiken" - ULIKT hengerfeste, som bevisst
// KUN skal i fikenLinjer og ikke lenger i skal ha-teksten).
// Selv om flere andre modeller (Defender, Discovery 5, ID BUZZ) også har et "Panorama
// glasstak"-punkt i sin egen utstyr-mal, skal disse to auto-oppskriftene KUN trigges for
// EV9 - samme /\bev9\b/i-mønster som brukt for modell-matching ellers i appen (se f.eks.
// FIKEN_OMBYGGING_MODELLER i ordre-detalj.js).
function erKiaEv9(o) {
  return /\bev9\b/i.test(`${o.merke||''} ${o.modell||''}`);
}
const FIKEN_PRODUKTNUMMER_PANORAMA = '501';
// Stor "I" i "Ikke" (bedt om av Henrik 2026-10-21) - teksten går rett inn i "Skal ha etter
// visning" via oppdaterSkalHaForOppskrift() under, uten noen egen formatering/kapitalisering.
const FIKEN_PRODUKTNUMMER_IKKE_PANORAMA = 'Ikke 501';
const FIKEN_PRODUKTNUMMER_4SETER_180 = '502';
// Punktet i EV9-malen som utløser 502. Malen (innstillinger.utstyr_maler, «KIA EV9») har
// hatt to tekster: «4-seter bak 180» (gammel, står fortsatt i 85 eldre ordrers sjekkliste)
// og «180 svingbare» (dagens mal, 17.11.2026). Koden lyttet bare på den gamle, så 502 kom
// aldri med fra en ny ordre (funnet 17.11, trinn 0 «én produktliste»). Fikens eget navn
// («Tillegg for 180 graders stoler», Henriks valg 17.11) godtas også, så malen kan få det
// navnet uten ny kodeendring.
const PUNKT_180_STOLER = ['4-seter bak 180', '180 svingbare', 'Tillegg for 180 graders stoler'];
function erPunkt180Stoler(tekst) {
  const t = String(tekst || '').trim().toLowerCase();
  return PUNKT_180_STOLER.some(p => p.toLowerCase() === t);
}

// Samme mønster for Mercedes-Benz Geländewagen (bekreftet av Henrik 2026-09-24) - kun
// fikenLinjer, ikke "Skal ha etter visning" (som 502/180 graders stoler, ikke som panorama).
// Punkt-tekstene er hentet direkte fra den ekte utstyr-malen ("Mercedes-Benz
// Geländewagen", biltype "Geländewagen") i databasen.
function erMercedesGelandewagen(o) {
  return /gel[aä]ndewagen/i.test(`${o.merke||''} ${o.modell||''}`);
}
const GELANDEWAGEN_PUNKT_PRODUKTNUMMER = {
  'DVD - skjermer': '308',
  'Airbag 2. seterad': '302',
  'Takluke': '306',
  'Taktrekk i skinn': '309',
};

// Samme mønster for Mercedes-Benz GLS (bekreftet av Henrik 2026-09-24) - kun fikenLinjer,
// ikke "Skal ha etter visning". Punkt-tekstene er hentet direkte fra den ekte utstyr-malen
// ("Mercedes-Benz GLS", biltype "GLS") i databasen.
function erMercedesGls(o) {
  return /\bgls\b/i.test(`${o.merke||''} ${o.modell||''}`);
}
const GLS_PUNKT_PRODUKTNUMMER = {
  'Klima i taket': '401',
  'Airbag': '402',
  'Koppholder i midt konsoll': '403',
  'Subwoofer': '404',
  'DVD-Skjermer': '405',
};

// Samme mønster for VW ID BUZZ (bekreftet av Henrik 2026-09-24) - kun fikenLinjer, ikke
// "Skal ha etter visning". Punkt-teksten er hentet direkte fra den ekte utstyr-malen
// ("Volkswagen ID BUZZ", biltype "ID BUZZ") i databasen. Samme /id\.?\s*buzz/i-mønster som
// brukt for modell-matching ellers i appen (se FIKEN_OMBYGGING_MODELLER i ordre-detalj.js).
function erIdBuzz(o) {
  return /id\.?\s*buzz/i.test(`${o.merke||''} ${o.modell||''}`);
}
const ID_BUZZ_PUNKT_PRODUKTNUMMER = {
  'Lang Modell': '1801',
};

// Samme mønster for Land Rover Discovery 5 (bedt om av Henrik 2026-09-28) - kun
// fikenLinjer, ikke "Skal ha etter visning". Punkt-tekstene er hentet direkte fra den ekte
// utstyr-malen ("Land Rover Discovery 5", biltype "Discovery 5") i databasen - "5- seter
// bak" er skrevet nøyaktig sånn (mellomrom før "seter") i den ekte malen. Samme
// /discovery\s*5\b/i-mønster som brukt for modell-matching ellers i appen (se
// FIKEN_OMBYGGING_MODELLER i ordre-detalj.js).
function erDiscovery5(o) {
  return /discovery\s*5\b/i.test(`${o.merke||''} ${o.modell||''}`);
}
const DISCOVERY5_PUNKT_PRODUKTNUMMER = {
  '5- seter bak': '201',
  'Klima i taket': '202',
  'AD': '204',
  'Reservehjul': '205',
};

function toggleUtstyrPunkt(ordreId, idx) {
  const o = S.ordrer.find(x=>x.id===ordreId); if(!o) return;
  const punkt = o.utstyrSjekkliste[idx];
  punkt.ok = !punkt.ok;
  // Trinn 3: på en ordre med «Skal på bilen» velges produktene ut fra reglene i portalen (synkProduktliste), ikke de faste koblingene under.
  const nyListe = typeof erNyProduktliste === 'function' && erNyProduktliste(o);
  if (!nyListe && erKiaEv9(o)) {
    if (/panorama/i.test(punkt.punkt || '')) {
      oppdaterSkalHaForOppskrift(FIKEN_PRODUKTNUMMER_PANORAMA, punkt.ok);
      oppdaterSkalHaForOppskrift(FIKEN_PRODUKTNUMMER_IKKE_PANORAMA, !punkt.ok);
      oppdaterFikenLinjeForOppskrift(FIKEN_PRODUKTNUMMER_PANORAMA, punkt.ok);
    }
    // 502 (180 graders stoler) skal, ulikt panorama, KUN i fikenLinjer - ikke i "Skal ha etter
    // visning" i det hele tatt (bekreftet av Henrik 2026-09-24, samme mønster som
    // hengerfeste).
    if (erPunkt180Stoler(punkt.punkt)) {
      oppdaterFikenLinjeForOppskrift(FIKEN_PRODUKTNUMMER_4SETER_180, punkt.ok);
    }
  }
  if (!nyListe && erMercedesGelandewagen(o)) {
    const produktnr = GELANDEWAGEN_PUNKT_PRODUKTNUMMER[punkt.punkt];
    if (produktnr) oppdaterFikenLinjeForOppskrift(produktnr, punkt.ok);
  }
  if (!nyListe && erMercedesGls(o)) {
    const produktnr = GLS_PUNKT_PRODUKTNUMMER[punkt.punkt];
    if (produktnr) oppdaterFikenLinjeForOppskrift(produktnr, punkt.ok);
  }
  if (!nyListe && erIdBuzz(o)) {
    const produktnr = ID_BUZZ_PUNKT_PRODUKTNUMMER[punkt.punkt];
    if (produktnr) oppdaterFikenLinjeForOppskrift(produktnr, punkt.ok);
  }
  if (!nyListe && erDiscovery5(o)) {
    const produktnr = DISCOVERY5_PUNKT_PRODUKTNUMMER[punkt.punkt];
    if (produktnr) oppdaterFikenLinjeForOppskrift(produktnr, punkt.ok);
  }
  save(ordreId);
  if (nyListe) synkProduktliste(o, { tillatAngre: true }).then(() => renderSkalPaaBilen(ordreId));
  // Oppdater kun sjekklisten - ikke bygg om hele ordresiden, det gir et lite
  // layout-hopp midt i trykket som kan gjøre at neste trykk treffer feil boks.
  const container = document.getElementById('utstyrSjekkliste_' + ordreId);
  if (container) container.innerHTML = utstyrSjekklisteHTML(o.utstyrSjekkliste||[], ordreId, 'toggleUtstyrPunkt', o.utstyrMalNavn||'');
}

function genPIN() {
  S.dagensPIN=String(Math.floor(1000+Math.random()*9000));
  saveDagensPin();
  renderMer();
}

function toggleKanForeLonn(id) {
  const a=S.ansatte.find(x=>x.id===id||String(x.id)===String(id)); if(!a) return;
  a.kanForeLonn = a.kanForeLonn===false ? true : false;
  ignorerRealtimeAnsatt.add(String(id));
  setTimeout(()=>ignorerRealtimeAnsatt.delete(String(id)), 5000);
  if(db) db.from('ansatte').update({kan_fore_lonn: a.kanForeLonn}).eq('id',id)
    .then(r=>{
      if(r.error){ alert('Feil ved lagring: '+r.error.message); }
    });
  planleggLocalSpeiling();
  renderMer();
  if(me?.rolle==='admin'||me?.rolle==='godkjenner') renderTimerOversikt();
}

// Admin retter en ansatts navn (feilskrevet, navnebytte osv.) - redigerbart felt direkte i
// ansatte-listen, samme mønster som rolle/ansettelsesdato rett under (bedt om av Henrik
// 2026-10-08).
function endreAnsattNavn(id, navn) {
  navn = (navn||'').trim();
  const a=S.ansatte.find(x=>x.id===id||String(x.id)===String(id)); if(!a || !navn) return;
  a.navn = navn;
  ignorerRealtimeAnsatt.add(String(id));
  setTimeout(()=>ignorerRealtimeAnsatt.delete(String(id)), 5000);
  if(db) db.from('ansatte').update({navn}).eq('id',id)
    .then(r=>{if(r.error) alert('Feil ved lagring: '+r.error.message);});
  planleggLocalSpeiling();
  renderMer();
}

// Admin setter en NY PIN for en VILKÅRLIG ansatt - dekker "glemt PIN"-tilfellet (en ansatt
// som ikke kan logge inn kan naturligvis ikke bruke lagreEgenPin() selv). Går via
// admin_sett_pin()-funksjonen (se migrasjon 20261008150000) siden ansatte_pin ikke har
// noen RLS-policyer i det hele tatt - kun SECURITY DEFINER-funksjoner kan skrive dit.
function adminSettNyPin(id) {
  const a=S.ansatte.find(x=>x.id===id||String(x.id)===String(id)); if(!a) return;
  const pin = prompt(`Sett ny PIN for ${a.navn} (6 siffer):`);
  if (pin === null) return;
  if (!/^[0-9]{6}$/.test(pin.trim())) { alert('PIN må være nøyaktig 6 siffer'); return; }
  if (!db) return;
  db.rpc('admin_sett_pin', {p_ansatt_id:id, p_ny_pin:pin.trim()}).then(r=>{
    if (r.error) {
      alert(r.error.message.includes('KUN_ADMIN') ? 'Kun admin kan sette PIN for andre'
        : r.error.message.includes('FOR_MANGE_FORSOK') ? 'For mange forsøk på kort tid - prøv igjen om noen minutter'
        : 'Feil ved lagring: '+r.error.message);
      return;
    }
    // endre_egen_pin/admin_sett_pin raiser IKKE lenger for PIN_I_BRUK (ville slettet rate-limit-
    // registreringen i samme slengen, se migrasjon 20261106000000) - svaret kommer i stedet som data.
    if (r.data === 'PIN_I_BRUK') { alert('Denne PIN-en er allerede i bruk av en annen ansatt'); return; }
    visToast(`Ny PIN satt for ${a.navn}`, 'ok');
  });
}

// ── Min profil (selvbetjening, Mer-fanen - synlig for ALLE innloggede) ──
// En ansatt retter sitt eget navn direkte (samme oppdatering som endreAnsattNavn() over,
// bare for seg selv og uten admin-sjekk siden db.from('ansatte').update() allerede er
// åpent for enhver innlogget ansatt på denne tabellen, se RLS-policyen
// "krever_innlogget_ansatt").
function endreEgetNavn(navn) {
  navn = (navn||'').trim();
  if (!me || !navn) return;
  const a = S.ansatte.find(x=>x.id===me.id); if (!a) return;
  a.navn = navn; me.navn = navn;
  ignorerRealtimeAnsatt.add(String(me.id));
  setTimeout(()=>ignorerRealtimeAnsatt.delete(String(me.id)), 5000);
  if (db) db.from('ansatte').update({navn}).eq('id', me.id)
    .then(r=>{if(r.error) alert('Feil ved lagring: '+r.error.message);});
  planleggLocalSpeiling();
  visToast('Navn oppdatert', 'ok');
  renderMer();
}
function apneEndreEgenPin() {
  const form = document.getElementById('mpPinForm'); if (!form) return;
  form.style.display = 'flex';
  const felt = document.getElementById('mpNyPin');
  felt.value = ''; felt.focus();
}
// Går via endre_egen_pin() (se migrasjon 20261008150000) - current_ansatt() i den
// funksjonen beviser hvem som faktisk ringer ut fra JWT-sesjonen, så den kan aldri endre
// noen ANNEN sin PIN uansett hva som sendes inn herfra.
function lagreEgenPin() {
  const pin = (document.getElementById('mpNyPin')?.value||'').trim();
  if (!/^[0-9]{6}$/.test(pin)) { alert('PIN må være nøyaktig 6 siffer'); return; }
  if (!db) return;
  db.rpc('endre_egen_pin', {p_ny_pin:pin}).then(r=>{
    if (r.error) {
      alert(r.error.message.includes('FOR_MANGE_FORSOK') ? 'For mange forsøk på kort tid - prøv igjen om noen minutter' : 'Feil ved lagring: '+r.error.message);
      return;
    }
    // endre_egen_pin raiser IKKE lenger for PIN_I_BRUK (ville slettet rate-limit-registreringen
    // i samme slengen, se migrasjon 20261106000000) - svaret kommer i stedet som data.
    if (r.data === 'PIN_I_BRUK') { alert('Denne PIN-en er allerede i bruk av en annen ansatt'); return; }
    document.getElementById('mpPinForm').style.display = 'none';
    visToast('PIN endret', 'ok');
  });
}

function endreAnsattRolle(id, rolle) {
  const a=S.ansatte.find(x=>x.id===id||String(x.id)===String(id)); if(!a) return;
  a.rolle = rolle;
  ignorerRealtimeAnsatt.add(String(id));
  setTimeout(()=>ignorerRealtimeAnsatt.delete(String(id)), 5000);
  if(db) db.from('ansatte').update({rolle}).eq('id',id)
    .then(r=>{if(r.error) alert('Feil ved lagring: '+r.error.message);});
  planleggLocalSpeiling();
  renderMer();
}

// Styrer 2-månedersregelen for egenmelding (se egenmeldingKvalifisert() i timer.js) - tom
// dato = ikke sperret ennå (vi vet ikke når vedkommende faktisk startet, så vi antar
// kvalifisert i stedet for å plutselig stenge ute alle eksisterende ansatte med en gang
// feltet ble lagt til). Admin må fylle inn ekte datoer per ansatt (bedt om av Henrik
// 2026-10-08).
function settAnsattAnsettelsesdato(id, dato) {
  const a=S.ansatte.find(x=>x.id===id||String(x.id)===String(id)); if(!a) return;
  a.ansettelsesdato = dato || null;
  ignorerRealtimeAnsatt.add(String(id));
  setTimeout(()=>ignorerRealtimeAnsatt.delete(String(id)), 5000);
  if(db) db.from('ansatte').update({ansettelsesdato: dato || null}).eq('id',id)
    .then(r=>{if(r.error) alert('Feil ved lagring: '+r.error.message);});
  planleggLocalSpeiling();
}

// Mobilnummer og fødselsdato - forberedelse til kjøreseddel-integrasjonen (migrasjon
// 20261028130000). Henrik bekreftet 2026-10-28 at begge trengs for å faktisk skrive en
// kjøreseddel (sammen med navnet, som allerede finnes), i tillegg til at mobilnummer er
// nyttig kontaktinfo uavhengig av kjøreseddel.
//
// Flyttet 2026-10-29 (migrasjon 20261029123000_ansatt_kontaktinfo_isolert) til en EGEN
// tabell (ansatte_kontaktinfo) utenfor ansatte - et rått select('*') på ansatte ga tidligere
// ALLE innloggede ansatte ALLE andres mobilnummer/fødselsdato (ikke bare admin, som er den
// eneste UI-en faktisk viser dette til), og Supabase Realtime sender hele raden til alle
// abonnenter uansett kolonnevalg i selve spørringen - samme mønster som PIN-koder
// (ansatte_pin) bruker allerede. `_ansattKontaktinfo` er en ren admin-lokal cache (ALDRI i
// S eller speilet til localStorage), fylt via den admin-only RPC-en `admin_hent_ansatt_-
// kontaktinfo()` og skrevet via `admin_sett_ansatt_kontaktinfo()`.
let _ansattKontaktinfo = null;
async function hentAnsattKontaktinfo() {
  if (_ansattKontaktinfo) return _ansattKontaktinfo;
  if (!db) return {};
  const { data, error } = await db.rpc('admin_hent_ansatt_kontaktinfo');
  if (error) { console.error('Kunne ikke hente ansatt-kontaktinfo:', error.message); return {}; }
  _ansattKontaktinfo = {};
  (data||[]).forEach(r => { _ansattKontaktinfo[r.ansatt_id] = { mobil: r.mobil||'', fodselsdato: r.fodselsdato||'' }; });
  return _ansattKontaktinfo;
}
async function lagreAnsattKontaktinfo(id, mobil, fodselsdato) {
  if (!db) return;
  const { error } = await db.rpc('admin_sett_ansatt_kontaktinfo', { p_ansatt_id: id, p_mobil: mobil || null, p_fodselsdato: fodselsdato || null });
  if (error) { alert('Feil ved lagring: ' + error.message); return; }
  if (!_ansattKontaktinfo) _ansattKontaktinfo = {};
  _ansattKontaktinfo[id] = { mobil: mobil || '', fodselsdato: fodselsdato || '' };
}
function endreAnsattMobil(id, mobil) {
  mobil = (mobil||'').trim();
  const naavarende = _ansattKontaktinfo?.[id] || {};
  lagreAnsattKontaktinfo(id, mobil, naavarende.fodselsdato || '');
}
function settAnsattFodselsdato(id, dato) {
  const naavarende = _ansattKontaktinfo?.[id] || {};
  lagreAnsattKontaktinfo(id, naavarende.mobil || '', dato || '');
}

// Rask, MIDLERTIDIG deaktivering (f.eks. permittering, lang sykmelding) - rører kun aktiv.
// PIN-koden, push-abonnementene og en eventuell pågående stempling/ordreklokke står urørt.
// Bruk avsluttAnsatt() i stedet når ansatten faktisk SLUTTER (full tilgangssperring).
function settAnsattInaktiv(id) {
  const a=S.ansatte.find(x=>x.id===id); if(!a) return;
  if (!confirm(`Sette ${a.navn} midlertidig inaktiv?\n\nAnsatten kan ikke logge inn før admin aktiverer igjen (krever da en ny PIN). PIN-koden, varsler og en eventuell stempling/ordreklokke røres ikke av denne knappen - bruk «🔒 Avslutt ansatt» i stedet hvis ansatten faktisk slutter.`)) return;
  a.aktiv = false;
  planleggLocalSpeiling();
  renderMer();
  if(db) db.from('ansatte').update({aktiv:false}).eq('id',id).then(r=>{
    if (r.error) {
      a.aktiv = true; planleggLocalSpeiling(); renderMer();
      visToast('Kunne ikke sette ansatt inaktiv: '+r.error.message);
    }
  });
}

// «Aktiver igjen» krever alltid en ny 6-sifret PIN (admin_reaktiver_ansatt, migrasjon
// 20261120100000_avslutt_ansatt.sql) - en ansatt avsluttet med avsluttAnsatt() har ingen
// PIN-rad igjen i det hele tatt, og det er enklere og tryggere å alltid kreve en ny PIN ved
// reaktivering enn å måtte skille på HVORDAN ansatten ble satt inaktiv.
function reaktiverAnsattMedNyPin(id) {
  const a=S.ansatte.find(x=>x.id===id); if(!a || !db) return;
  const pin = prompt(`Aktiver ${a.navn} igjen - sett en ny PIN (6 siffer):`);
  if (pin === null) return;
  if (!/^[0-9]{6}$/.test(pin.trim())) { alert('PIN må være nøyaktig 6 siffer'); return; }
  db.rpc('admin_reaktiver_ansatt', {p_ansatt_id:id, p_ny_pin:pin.trim()}).then(r=>{
    if (r.error) {
      visToast(r.error.message.includes('KUN_ADMIN') ? 'Kun admin kan aktivere ansatte'
        : r.error.message.includes('ANSATT_FINNES_IKKE') ? 'Fant ikke ansatten'
        : r.error.message.includes('FOR_MANGE_FORSOK') ? 'For mange forsøk på kort tid - prøv igjen om noen minutter'
        : 'Feil ved aktivering: '+r.error.message);
      return;
    }
    if (r.data === 'PIN_I_BRUK') { alert('Denne PIN-en er allerede i bruk av en annen ansatt'); return; }
    a.aktiv = true;
    planleggLocalSpeiling();
    renderMer();
    visToast(`${a.navn} er aktivert med ny PIN`, 'ok');
  });
}

// Full tilgangssperring i ÉN bekreftet, atomisk operasjon (admin) - går via avslutt_ansatt()
// (migrasjon 20261120100000_avslutt_ansatt.sql, se CLAUDE.md): stempler ut hvis innstemplet
// (samme beregning som admin-utstempling, men klokkeslettet er alltid NÅ), stopper åpne
// ordreklokker, setter aktiv=false, nuller session_token, sletter PIN-raden og push-
// abonnementene - alt eller ingenting (feiler ett steg, ruller databasen alt tilbake).
// Timelister, lønn og ordre-logger som allerede peker på ansatten røres ikke.
async function avsluttAnsatt(id) {
  if (!me || me.rolle !== 'admin' || !db) return;
  const a = S.ansatte.find(x=>x.id===id); if (!a) return;
  if (id === me.id) { alert('Du kan ikke avslutte deg selv - be en annen admin gjøre det.'); return; }
  if (!confirm(`Avslutte ${a.navn} HELT?\n\nDette gjør, i ett steg:\n- Stempler ut (hvis innstemplet) og stopper åpne ordreklokker\n- Setter ansatten inaktiv\n- Sletter PIN-koden\n- Sletter push-varslene på enhetene\n\nAnsatten kan IKKE logge inn igjen før en admin aktiverer med en helt ny PIN.\n\nTimelister, lønn og ordre-logger beholdes som før.`)) return;
  try {
    const { data, error } = await db.rpc('avslutt_ansatt', {p_ansatt_id:id});
    if (error) {
      const m = error.message || '';
      visToast(
        m.includes('KAN_IKKE_AVSLUTTE_SEG_SELV') ? 'Du kan ikke avslutte deg selv.'
        : m.includes('KUN_ADMIN') ? 'Kun admin kan avslutte ansatte'
        : m.includes('ANSATT_FINNES_IKKE') ? 'Fant ikke ansatten (kanskje allerede slettet)'
        : 'Kunne ikke avslutte ansatt: '+m
      );
      return;
    }
    a.aktiv = false; a.stempletInnSiden = null;
    planleggLocalSpeiling();
    renderMer();
    if (typeof renderStempletInnNa === 'function') renderStempletInnNa();
    if (typeof renderPaaJobbNa === 'function') renderPaaJobbNa();
    visToast(`${a.navn} er avsluttet`
      + (data?.timeRegistrert ? ' - siste arbeidsøkt registrert' : '')
      + (data?.ordreklokkerStoppet ? `, ${data.ordreklokkerStoppet} ordreklokke(r) stoppet` : ''), 'ok');
  } catch (e) {
    visToast('Kunne ikke avslutte ansatt: '+(e && e.message || 'ukjent feil'));
  }
}

function opprettAnsatt() {
  const navn=document.getElementById('na_navn').value.trim();
  const pin=document.getElementById('na_pin').value.trim();
  if(!navn||pin.length!==6||isNaN(Number(pin))){alert('Fyll ut navn og 6-sifret PIN');return;}
  const nyA={id:++S.nextId, navn, rolle:document.getElementById('na_rolle').value, aktiv:true};
  S.ansatte.push(nyA);
  planleggLocalSpeiling();
  // Ansatt + PIN opprettes atomisk i databasen (opprett_ansatt) - PIN-koder
  // lagres ikke lenger direkte via klienten, og dup-sjekk skjer server-side.
  if(db) db.rpc('opprett_ansatt', {p_id:nyA.id, p_navn:navn, p_rolle:nyA.rolle, p_pin:pin})
    .then(r=>{
      if(r.error){
        console.error('Ansatt insert feil:',r.error.message);
        alert(r.error.message.includes('PIN_I_BRUK') ? 'Denne PIN er allerede i bruk'
          : r.error.message.includes('KUN_ADMIN') ? 'Kun admin kan opprette ansatte'
          : 'Feil ved lagring av ansatt: '+r.error.message);
        S.ansatte=S.ansatte.filter(a=>a.id!==nyA.id);
        renderMer(); return;
      }
    });
  closeModal('nyAnsatt'); renderMer();
  ['na_navn','na_pin'].forEach(i=>document.getElementById(i).value='');
}

// ════════════════════════════════════════════════════
// CSV EKSPORT
// ════════════════════════════════════════════════════
// ════════════════════════════════════════════════════
// SLETT ANSATT (admin)
// ════════════════════════════════════════════════════
function slettAnsatt(id) {
  const a = S.ansatte.find(x=>x.id===id); if(!a) return;
  if (!confirm(`Sikker på at du vil slette ${a.navn}?\n\nAlle timeregistreringer for denne ansatte beholdes, men kobles ikke lenger til personen.`)) return;
  S.ansatte = S.ansatte.filter(x=>x.id!==id);
  planleggLocalSpeiling();
  if(db) db.from('ansatte').delete().eq('id',id).then(r=>{if(r.error)console.error(r.error.message)});
  renderMer();
}

// ════════════════════════════════════════════════════
// ANSATT-DETALJ (klikk på ansatt i timer-oversikt)
// ════════════════════════════════════════════════════
let ansattDetaljId = null;
let ansattDetaljOffset = 0;

function visAnsattDetalj(id) {
  if (!me || me.rolle !== 'admin') return;
  ansattDetaljId = id;
  ansattDetaljOffset = 0;
  openModal('ansattDetaljModal');
  renderAnsattDetalj();
}

function ansattDetaljNaviger(dir) {
  ansattDetaljOffset += dir;
  renderAnsattDetalj();
}

function renderAnsattDetalj() {
  const a = S.ansatte.find(x=>x.id===ansattDetaljId); if(!a) return;
  const maanedNavn=['Januar','Februar','Mars','April','Mai','Juni','Juli','August','September','Oktober','November','Desember'];
  const now = new Date();
  const dato = new Date(now.getFullYear(), now.getMonth()+ansattDetaljOffset, 1);
  const prefix = `${dato.getFullYear()}-${String(dato.getMonth()+1).padStart(2,'0')}`;
  const aarPrefix = `${dato.getFullYear()}-`;

  document.getElementById('ansattDetaljNavn').textContent = a.navn;
  document.getElementById('ansattDetaljLbl').textContent = `${maanedNavn[dato.getMonth()]} ${dato.getFullYear()}`;

  // Egenmeldingskvoten er alltid "akkurat nå" (rullerende 12 måneder bakover fra i dag) -
  // ikke knyttet til måneden/året som navigeres i resten av visningen under. Viste
  // tidligere kun "X dager" for navigert KALENDERÅR, som ikke stemte med den faktiske
  // kvoteregelen (rettet 2026-10-08 etter spørsmål fra Henrik: "er det mulig for admin å
  // se hvor mange egenmeldinger de ansatte har brukt").
  const egenmKvoteBrukt = egenmeldingEpisoderSisteAar(S.timer, a.id, new Date().toISOString().split('T')[0]);
  const egenmKvoteEl = document.getElementById('ansattDetaljEgenmKvote');
  if (egenmKvoteEl) {
    egenmKvoteEl.textContent = `Egenmelding: ${egenmKvoteBrukt} av 4 siste 12 måneder${egenmKvoteBrukt>=4?' - neste blir ubetalt':''}`;
    egenmKvoteEl.style.color = egenmKvoteBrukt>=4 ? '#fca5a5' : '#a1a1aa';
  }

  const timer = S.timer.filter(t=>t.ansattId===a.id && t.dato?.startsWith(prefix));
  const arbTimer = timer.filter(t=>t.mins>0);
  const totMins = arbTimer.reduce((s,t)=>s+t.mins,0);

  let normal=0,ot50=0,ot100=0;
  arbTimer.forEach(t=>{ const ot=beregnOvertid(t.mins,t.dato); normal+=ot.normal; ot50+=ot.ot50; ot100+=ot.ot100; });

  const sykDager   = timer.filter(t=>t.type==='syk').length;
  const egenmDager = timer.filter(t=>t.type==='egenmelding').length;
  const ferieDager = timer.filter(t=>t.type==='ferie').length;
  const permDager  = timer.filter(t=>t.type==='permisjon').length;
  const ugyldigDager = timer.filter(t=>t.type==='ugyldig_fravaer').length;
  const arbDager   = [...new Set(arbTimer.map(t=>t.dato))].length;

  // Alle dager i måneden med registrering
  const fraværTyper = ['syk','egenmelding','ferie','permisjon','ugyldig_fravaer'];
  const dagsRader = timer.sort((a,b)=>a.dato?.localeCompare(b.dato)).map(t=>{
    const fType = fraværTyper.includes(t.type);
    // "Betalt" settes nå automatisk til false av lagreTimer() selv når en egenmelding er
    // den 5. (eller senere) siste rullerende 12 måneder (se egenmeldingEpisoderSisteAar()
    // i timer.js) - denne avkrysningen er en manuell OVERSTYRING admin kan bruke i tillegg
    // ved behov.
    // Kun relevant for egenmelding, ikke Syk (sykemelding dekkes av arbeidsgiverperioden
    // uansett).
    const betaltHTML = t.type==='egenmelding' ? `<label style="display:flex;align-items:center;gap:4px;cursor:pointer" title="Betalt egenmelding">
        <input type="checkbox" ${t.betalt!==false?'checked':''} onchange="adminSettTimerBetalt('${t.id}',this.checked)" style="width:14px;height:14px;accent-color:#22c55e;cursor:pointer">
        <span class="small muted">Betalt</span>
      </label>` : '';
    // Admin må kunne notere om selve sykemeldingen (legeerklæringen) faktisk er levert av
    // den ansatte - uten den kan ikke arbeidsgiver kreve NAV-refusjon for perioden etter
    // arbeidsgiverperioden (bedt om av Henrik 2026-10-02). Ren manuell avkrysning, samme
    // mønster som Betalt-haken for egenmelding rett over.
    const sykLevertHTML = t.type==='syk' ? `<label style="display:flex;align-items:center;gap:4px;cursor:pointer" title="Sykemelding levert">
        <input type="checkbox" ${t.sykemeldingLevert?'checked':''} onchange="adminSettSykemeldingLevert('${t.id}',this.checked)" style="width:14px;height:14px;accent-color:#22c55e;cursor:pointer">
        <span class="small muted">Sykemelding levert</span>
      </label>` : '';
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;border-radius:6px;background:#18181b;margin-bottom:4px;font-size:13px;gap:8px;flex-wrap:wrap">
      <span>${t.dato} <span style="color:${fType?'#fca5a5':'#f4f4f5'}">${fType?t.type:t.start+' – '+t.stopp}</span></span>
      <span style="display:flex;align-items:center;gap:8px">
        ${betaltHTML}
        ${sykLevertHTML}
        <span style="color:#f4f4f5;font-weight:600">${t.mins>0?fmtTid(t.mins):''}</span>
        <button onclick="adminRedigerTimer('${t.id}')" style="background:none;border:none;color:#a1a1aa;cursor:pointer;font-size:14px;padding:0" title="Rediger">✏️</button>
        <button onclick="adminSlettTimer('${t.id}')" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:14px;padding:0" title="Slett">✕</button>
      </span>
    </div>`;
  }).join('');

  // Årstotaler
  const aarTimer = S.timer.filter(t=>t.ansattId===a.id && t.dato?.startsWith(aarPrefix));
  const aarArbTimer = aarTimer.filter(t=>t.mins>0);
  const aarTotMins = aarArbTimer.reduce((s,t)=>s+t.mins,0);
  const aarSyk     = aarTimer.filter(t=>t.type==='syk').length;
  const aarEgenm   = aarTimer.filter(t=>t.type==='egenmelding').length;
  const aarFerie   = aarTimer.filter(t=>t.type==='ferie').length;
  const aarPerm    = aarTimer.filter(t=>t.type==='permisjon').length;
  const aarUgyldig = aarTimer.filter(t=>t.type==='ugyldig_fravaer').length;
  let aarNormal=0, aarOt50=0, aarOt100=0;
  aarArbTimer.forEach(t=>{ const ot=beregnOvertid(t.mins,t.dato); aarNormal+=ot.normal; aarOt50+=ot.ot50; aarOt100+=ot.ot100; });

  document.getElementById('ansattDetaljInnhold').innerHTML = `
    <div class="small muted" style="margin-bottom:6px;font-weight:700;font-size:13px">Denne måneden</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:8px;margin-bottom:16px">
      <div style="background:#18181b;border-radius:10px;padding:10px;text-align:center">
        <div class="small muted">Arbeidsdager</div>
        <div style="font-size:22px;font-weight:700;color:#f4f4f5;margin-top:2px">${arbDager}</div>
      </div>
      <div style="background:#18181b;border-radius:10px;padding:10px;text-align:center">
        <div class="small muted">Timer totalt</div>
        <div style="font-size:18px;font-weight:700;color:#f4f4f5;margin-top:2px">${fmtTid(totMins)}</div>
      </div>
      <div style="background:#42200688;border-radius:10px;padding:10px;text-align:center">
        <div class="small" style="color:#fde68a">50% OT</div>
        <div style="font-size:18px;font-weight:700;color:#facc15;margin-top:2px">${fmtTid(ot50)}</div>
      </div>
      <div style="background:#43140788;border-radius:10px;padding:10px;text-align:center">
        <div class="small" style="color:#fed7aa">100% OT</div>
        <div style="font-size:18px;font-weight:700;color:#f97316;margin-top:2px">${fmtTid(ot100)}</div>
      </div>
      ${sykDager+egenmDager>0?`<div style="background:#3f0000;border-radius:10px;padding:10px;text-align:center">
        <div class="small" style="color:#fca5a5">Syk/Egenmeld</div>
        <div style="font-size:18px;font-weight:700;color:#fca5a5;margin-top:2px">${sykDager+egenmDager} dager</div>
      </div>`:''}
      ${ferieDager+permDager>0?`<div style="background:#18181b;border-radius:10px;padding:10px;text-align:center">
        <div class="small muted">Ferie/Perm</div>
        <div style="font-size:18px;font-weight:700;color:#a1a1aa;margin-top:2px">${ferieDager+permDager} dager</div>
      </div>`:''}
      ${ugyldigDager>0?`<div style="background:#431407;border-radius:10px;padding:10px;text-align:center;border:1px solid #ea580c">
        <div class="small" style="color:#fdba74">⚠ Ugyldig fravær</div>
        <div style="font-size:18px;font-weight:700;color:#fb923c;margin-top:2px">${ugyldigDager} dager</div>
      </div>`:''}
    </div>

    <div style="border-top:1px solid #27272a;padding-top:14px;margin-bottom:10px">
      <div class="small muted" style="font-weight:700;font-size:13px;margin-bottom:8px">Hele ${dato.getFullYear()} – totalt</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:8px;margin-bottom:14px">
        <div style="background:#18181b;border-radius:10px;padding:10px;text-align:center">
          <div class="small muted">Timer</div>
          <div style="font-size:18px;font-weight:700;color:#f4f4f5;margin-top:2px">${fmtTid(aarTotMins)}</div>
        </div>
        ${aarOt50>0?`<div style="background:#42200688;border-radius:10px;padding:10px;text-align:center">
          <div class="small" style="color:#fde68a">50% OT</div>
          <div style="font-size:16px;font-weight:700;color:#facc15;margin-top:2px">${fmtTid(aarOt50)}</div>
        </div>`:''}
        ${aarOt100>0?`<div style="background:#43140788;border-radius:10px;padding:10px;text-align:center">
          <div class="small" style="color:#fed7aa">100% OT</div>
          <div style="font-size:16px;font-weight:700;color:#f97316;margin-top:2px">${fmtTid(aarOt100)}</div>
        </div>`:''}
        <div style="background:#3f0000;border-radius:10px;padding:10px;text-align:center">
          <div class="small" style="color:#fca5a5">Syk</div>
          <div style="font-size:18px;font-weight:700;color:#fca5a5;margin-top:2px">${aarSyk} dager</div>
        </div>
        <div style="background:#1a1a00;border-radius:10px;padding:10px;text-align:center">
          <div class="small" style="color:#fde68a">Egenmeld</div>
          <div style="font-size:18px;font-weight:700;color:#fde68a;margin-top:2px">${aarEgenm} dager</div>
        </div>
        <div style="background:#0f1f2e;border-radius:10px;padding:10px;text-align:center">
          <div class="small" style="color:#93c5fd">Ferie</div>
          <div style="font-size:18px;font-weight:700;color:#93c5fd;margin-top:2px">${aarFerie} dager</div>
        </div>
        ${aarPerm>0?`<div style="background:#18181b;border-radius:10px;padding:10px;text-align:center">
          <div class="small muted">Permisjon</div>
          <div style="font-size:18px;font-weight:700;color:#a1a1aa;margin-top:2px">${aarPerm} dager</div>
        </div>`:''}
        ${aarUgyldig>0?`<div style="background:#431407;border-radius:10px;padding:10px;text-align:center;border:1px solid #ea580c">
          <div class="small" style="color:#fdba74">⚠ Ugyldig fravær</div>
          <div style="font-size:18px;font-weight:700;color:#fb923c;margin-top:2px">${aarUgyldig} dager</div>
        </div>`:''}
      </div>
    </div>

    <div class="row" style="margin-bottom:6px">
      <div class="small muted">Alle registreringer denne måneden</div>
      <button class="btn sm" onclick="adminNyTimer()">+ Legg til</button>
    </div>
    ${dagsRader || '<div class="muted small">Ingen registreringer</div>'}`;
}

function adminSettTimerBetalt(id, betalt) {
  const t = S.timer.find(x=>x.id===id); if(!t) return;
  t.betalt = betalt;
  ignorerRealtimeTimer.add(String(id));
  setTimeout(()=>ignorerRealtimeTimer.delete(String(id)), 10000);
  if(db) db.from('timer_entries').update({betalt}).eq('id',id).then(r=>{if(r.error) console.error('Betalt-oppdatering feilet:', r.error.message);});
  planleggLocalSpeiling();
}

function adminSettSykemeldingLevert(id, levert) {
  const t = S.timer.find(x=>x.id===id); if(!t) return;
  t.sykemeldingLevert = levert;
  ignorerRealtimeTimer.add(String(id));
  setTimeout(()=>ignorerRealtimeTimer.delete(String(id)), 10000);
  if(db) db.from('timer_entries').update({sykemelding_levert:levert}).eq('id',id).then(r=>{if(r.error) console.error('Sykemelding-levert-oppdatering feilet:', r.error.message);});
  planleggLocalSpeiling();
}

function adminSlettTimer(id) {
  if (!confirm('Slette denne registreringen?')) return;
  S.timer = S.timer.filter(t=>t.id!==id);
  if(db) db.from('timer_entries').delete().eq('id',id).then(r=>{if(r.error)console.error(r.error.message);});
  planleggLocalSpeiling();
  renderAnsattDetalj();
}

function adminRedigerTimer(id) {
  const t = S.timer.find(x=>x.id===id); if(!t) return;
  document.getElementById('adminTimerModalTittel').textContent = 'Rediger registrering';
  document.getElementById('adminTimerId').value = id;
  document.getElementById('adminTimerAnsattId').value = '';
  document.getElementById('adminTimerDato').value = t.dato||'';
  document.getElementById('adminTimerType').value = t.type||'normal';
  document.getElementById('adminTimerFra').value = t.start!=='–'?t.start:'';
  document.getElementById('adminTimerTil').value = t.stopp!=='–'?t.stopp:'';
  adminTimerTypeToggle();
  openModal('adminTimerModal');
}

function adminNyTimer() {
  const a = S.ansatte.find(x=>x.id===ansattDetaljId); if(!a) return;
  document.getElementById('adminTimerModalTittel').textContent = 'Ny registrering – ' + a.navn;
  document.getElementById('adminTimerId').value = '';
  document.getElementById('adminTimerAnsattId').value = a.id;
  document.getElementById('adminTimerDato').value = new Date().toISOString().split('T')[0];
  document.getElementById('adminTimerType').value = 'normal';
  document.getElementById('adminTimerFra').value = '';
  document.getElementById('adminTimerTil').value = '';
  adminTimerTypeToggle();
  openModal('adminTimerModal');
}

function adminTimerTypeToggle() {
  const type = document.getElementById('adminTimerType').value;
  const fraværTyper = ['syk','egenmelding','ferie','permisjon','ugyldig_fravaer'];
  document.getElementById('adminTimerTidWrap').style.display = fraværTyper.includes(type)?'none':'block';
}

let _adminTimerLagrer = false;
async function adminLagreTimer() {
  if (_adminTimerLagrer) return;
  const id = document.getElementById('adminTimerId').value;
  const dato = document.getElementById('adminTimerDato').value;
  const type = document.getElementById('adminTimerType').value;
  const fra  = document.getElementById('adminTimerFra').value;
  const til  = document.getElementById('adminTimerTil').value;
  const ansattIdFelt = document.getElementById('adminTimerAnsattId').value;   // leses FØR overlapp-sjekken: åpner admin et annet skjema mens den venter, skal føringen ikke havne på en annen ansatt
  const fraværTyper = ['syk','egenmelding','ferie','permisjon','ugyldig_fravaer'];
  // En føring uten dato er ugyldig (og kunne ikke tolkes av noe som leser timene, f.eks. opprydningen av ordreklokker): krev dato.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dato || '')) { visToast('Velg dato for føringen', 'feil'); return; }
  let mins = 0, start = '–', stopp = '–';
  if (!fraværTyper.includes(type) && fra && til) {
    const [sh,sm]=fra.split(':').map(Number);
    const [eh,em]=til.split(':').map(Number);
    mins = Math.max(0,(eh*60+em)-(sh*60+sm)-30);
    start=fra; stopp=til;
  }
  // Advarsel hvis ansatten allerede har arbeidstid som overlapper (samme mekanisme som manuell føring og admin-utstempling): her oppsto de overlappende føringene som ligger i dataene (to føringer for samme tid = tiden teller to ganger i lønn).
  if ((type === 'normal' || type === 'manuell') && start !== '–') {
    _adminTimerLagrer = true;
    try {
      const ansattIdSjekk = id ? (S.timer.find(x=>x.id===id)||{}).ansattId : Number(ansattIdFelt);
      const ansattSjekk = (S.ansatte||[]).find(x=>x.id===ansattIdSjekk);
      const overlapp = ansattIdSjekk ? await finnOverlappendeTimeforinger(ansattIdSjekk, dato, start, stopp, id || undefined) : [];
      if (overlapp.length && !confirm(overlappAdvarselTekst(ansattSjekk ? ansattSjekk.navn : 'Ansatten', dato, start, stopp, overlapp))) return;
    } finally { _adminTimerLagrer = false; }
  }

  if (id) {
    const t = S.timer.find(x=>x.id===id); if(!t) return;
    t.dato=dato; t.type=type; t.start=start; t.stopp=stopp; t.mins=mins;
    const oppdatering = {dato,type,start,stopp,mins};
    // Får egenmeldingen en periode-id først nå (type endret TIL egenmelding, eller en gammel rad
    // fra før denne rettelsen 2026-12-07): se finnEllerLagEgenmeldingPeriodeId (timer.js). En rad
    // som alt har en periode-id (f.eks. fra den ansattes egen "Start egenmelding") røres ikke.
    // Samme steg setter nå også betalt/ubetalt (se finnEllerBeregnEgenmeldingBetalt, timer.js -
    // FUNNET 2026-12-21: denne grenen satte ALDRI betalt, så raden fikk alltid databasens
    // kolonne-default true uansett 4-gangersgrensen). `andreTimer` utelater raden som redigeres
    // selv (den er alt en del av S.timer og har akkurat fått type='egenmelding'/periode-id satt
    // over) - ellers ville den telt seg selv som én av de "tidligere" anledningene.
    if (type==='egenmelding' && !t.egenmeldingPeriodeId) {
      const andreTimer = S.timer.filter(x=>x!==t);
      t.egenmeldingPeriodeId = finnEllerLagEgenmeldingPeriodeId(andreTimer, t.ansattId, dato);
      t.betalt = finnEllerBeregnEgenmeldingBetalt(andreTimer, t.ansattId, dato, t.egenmeldingPeriodeId);
      oppdatering.egenmelding_periode_id = t.egenmeldingPeriodeId;
      oppdatering.betalt = t.betalt;
    }
    ignorerRealtimeTimer.add(String(id));
    setTimeout(()=>ignorerRealtimeTimer.delete(String(id)), 10000);
    if(db) db.from('timer_entries').update(oppdatering).eq('id',id)
      .then(r=>{if(r.error)console.error(r.error.message);});
  } else {
    const ansattId = ansattIdFelt;
    const a = S.ansatte.find(x=>String(x.id)===ansattId); if(!a) return;
    // Samme kollisjonsfrie skjema som nyTimerId() (timer.js) bruker for alle andre timer-rader
    // siden 2026-10-22 - 't'+(++S.nextId) var sårbart for akkurat den kollisjonen OG (funnet
    // 2026-11-18) for å forgifte S.nextId selv når ID-en senere ble digit-strippet ved innlasting.
    const nyId = nyTimerId('t');
    const timerEntry = { id:nyId, ansattId:a.id, ansatt:a.navn, dato, type, start, stopp, mins, _localAt:Date.now() };
    const rad = {id:nyId, ansatt_id:a.id, ansatt:a.navn, dato, type, start, stopp, mins};
    // Se finnEllerLagEgenmeldingPeriodeId (timer.js): uten denne ble 4-gangersgrensen aldri
    // håndhevet for en egenmelding lagt inn her (den ansattes egen "Start egenmelding" setter
    // den allerede selv i lagreTimer()). Samme sted setter nå også betalt/ubetalt (se
    // finnEllerBeregnEgenmeldingBetalt, timer.js) - FUNNET 2026-12-21: denne grenen satte ALDRI
    // betalt, så raden fikk alltid databasens kolonne-default true (betalt) uansett hvor mange
    // egenmeldinger den ansatte alt hadde brukt siste 12 måneder. Kjøres FØR S.timer.push under,
    // så raden selv ikke teller som en "tidligere" anledning.
    if (type==='egenmelding') {
      timerEntry.egenmeldingPeriodeId = finnEllerLagEgenmeldingPeriodeId(S.timer, a.id, dato);
      timerEntry.betalt = finnEllerBeregnEgenmeldingBetalt(S.timer, a.id, dato, timerEntry.egenmeldingPeriodeId);
      rad.egenmelding_periode_id = timerEntry.egenmeldingPeriodeId;
      rad.betalt = timerEntry.betalt;
    }
    S.timer.push(timerEntry);
    if(db) db.from('timer_entries').insert(rad)
      .then(r=>{if(r.error)console.error(r.error.message);});
  }
  planleggLocalSpeiling();
  closeModal('adminTimerModal');
  renderAnsattDetalj();
}


// ────────────────────────────────────────────────────────────
// NØDBREMS (samlet PIN-sperre, Henger igjen oe3ybyfat1g3ef6dx2rm, migrasjon 20261125200000_pin_nodbrems.sql)
// ────────────────────────────────────────────────────────────
// Ett trykk for admin: stenger all PIN-innlogging (admin slipper fortsatt inn) og logger ut ALLE andre økter, også
// andre administratorer. Selve sperren er i databasen (current_ansatt() avviser alle andre økter med en gang, også
// gyldige JWT-er); klientene får det med seg via Realtime på sikkerhet_tilstand (sjekkOktFortsattGyldig i core.js).
// Når den oppheves må alle, også admin, logge inn med sin gamle PIN én gang og sette en ny (bytteskjermen i core.js).
let sikkerhetTilstand = null;
let _sikkerhetTilstandHentet = false;
let _nodbremsPagar = false;

function settSikkerhetTilstand(rad) {
  sikkerhetTilstand = rad || null;
  _sikkerhetTilstandHentet = true;
  renderNodbremsKort();
}

async function hentSikkerhetTilstand() {
  if (!db) return null;
  try {
    const { data, error } = await db.from('sikkerhet_tilstand').select('*').eq('id', 1).maybeSingle();
    if (error) { console.warn('Henting av sikkerhet_tilstand feilet:', error.message); return sikkerhetTilstand; }
    settSikkerhetTilstand(data);
  } catch (e) { console.warn('Henting av sikkerhet_tilstand feilet:', e && e.message); }
  return sikkerhetTilstand;
}

function nodbremsKlokkeslett(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} kl. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function renderNodbremsKort() {
  const el = typeof document !== 'undefined' ? document.getElementById('merNodbremsKort') : null;
  if (!el) return;
  if (!me || me.rolle !== 'admin') { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'block';
  if (!_sikkerhetTilstandHentet) {
    el.innerHTML = '<div class="h">Nødbrems <span class="kort-admin-merke">ADMIN</span></div><div class="muted small" style="margin-top:6px">Henter status …</div>';
    hentSikkerhetTilstand();
    return;
  }
  const st = sikkerhetTilstand || {};
  if (st.nodbrems_aktiv) {
    const av = (S.ansatte || []).find(a => a.id === st.nodbrems_av);
    el.innerHTML = `
      <div class="h" style="color:#dc2626">NØDBREMS ER AKTIV <span class="kort-admin-merke">ADMIN</span></div>
      <div class="small" style="margin-top:6px">Trukket ${esc(nodbremsKlokkeslett(st.nodbrems_siden))}${av ? ' av ' + esc(av.navn) : ''}. All PIN-innlogging er stengt (bare admin slipper inn), og alle andre økter er logget ut.</div>
      <div class="muted small" style="margin-top:6px">Når du opphever den, må alle (også admin) logge inn med sin gamle PIN og sette en ny.</div>
      <button class="btn red" style="margin-top:10px" onclick="opphevNodbrems()" ${_nodbremsPagar ? 'disabled' : ''}>Opphev nødbrems</button>`;
  } else {
    el.innerHTML = `
      <div class="h">Nødbrems <span class="kort-admin-merke">ADMIN</span></div>
      <div class="small" style="margin-top:6px">Mistanke om at noen har en PIN de ikke skal ha? Ett trykk stenger all PIN-innlogging (bare admin slipper inn) og logger ut alle andre med en gang, også andre administratorer.</div>
      <div class="muted small" style="margin-top:6px">Når den oppheves igjen, må alle sette ny PIN første gang de logger inn.</div>
      <button class="btn red" style="margin-top:10px" onclick="trekkNodbrems()" ${_nodbremsPagar ? 'disabled' : ''}>Trekk nødbrems</button>`;
  }
}

async function trekkNodbrems() {
  if (_nodbremsPagar || !db) return;
  if (!confirm('Trekke nødbremsen?\n\nAll PIN-innlogging stenges, og ALLE andre blir logget ut med en gang (også andre administratorer). Bare admin kan logge inn til du opphever den.\n\nNår den oppheves må alle sette ny PIN.')) return;
  _nodbremsPagar = true; renderNodbremsKort();
  try {
    const { data, error } = await db.rpc('nodbrems_pa');
    if (error) { visToast('Kunne ikke trekke nødbremsen: ' + error.message); return; }
    visToast(data && data.alleredeAktiv ? 'Nødbremsen var allerede aktiv' : 'Nødbremsen er trukket. Alle andre er logget ut.', 'ok');
  } catch (e) {
    visToast('Kunne ikke trekke nødbremsen: ' + (e && e.message));
  } finally {
    _nodbremsPagar = false;
    await hentSikkerhetTilstand();
  }
}

async function opphevNodbrems() {
  if (_nodbremsPagar || !db) return;
  if (!confirm('Oppheve nødbremsen?\n\nPIN-innlogging åpnes igjen. Alle (også admin) må logge inn med sin gamle PIN én gang og sette en ny.')) return;
  _nodbremsPagar = true; renderNodbremsKort();
  try {
    const { error } = await db.rpc('nodbrems_av');
    if (error) { visToast('Kunne ikke oppheve nødbremsen: ' + error.message); return; }
    visToast('Nødbremsen er opphevet. Alle må sette ny PIN ved neste innlogging.', 'ok');
  } catch (e) {
    visToast('Kunne ikke oppheve nødbremsen: ' + (e && e.message));
  } finally {
    _nodbremsPagar = false;
    await hentSikkerhetTilstand();
  }
}
