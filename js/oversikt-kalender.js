// Digital klokke øverst på Oversikt-siden (bedt om av Henrik 2026-10-14). Elementet ligger
// statisk i salmakern.html og er alltid i DOM-et uansett hvilken side som er aktiv (sidene
// skjules kun med CSS, se showPage) - trygt å oppdatere kontinuerlig fra en global interval i
// stedet for å starte/stoppe den ved side-bytte. Guard på document-eksistens trengs for
// Node-testene (vm-context uten ekte DOM, se CLAUDE.md "Node vm-særtrekk").
function oppdaterDigitalKlokke() {
  const klokkeEl = document.getElementById('digitalKlokke');
  if (!klokkeEl) return;
  const now = new Date();
  klokkeEl.textContent = now.toLocaleTimeString('no', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const datoEl = document.getElementById('digitalKlokkeDato');
  if (datoEl) datoEl.textContent = now.toLocaleDateString('no', { weekday: 'long', day: 'numeric', month: 'long' });
}
if (typeof window !== 'undefined') {
  oppdaterDigitalKlokke();
  setInterval(oppdaterDigitalKlokke, 1000);
}

// ════════════════════════════════════════════════════
// PAGE ROUTING
// ════════════════════════════════════════════════════
function showPage(id, btn) {
  if (id === 'ordre') activeOrdreId = null;
  if (id === 'lager') aktivVareId = null;
  if (id === 'montering') monteringAktivId = null;
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.querySelector('.wrap').classList.toggle('full', id === 'admin');
  document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  if (id==='oversikt') renderOversikt();
  if (id==='ordre')    renderOrdreList();
  if (id==='timer')    { renderTimerHistorikk(); renderTimerMaaned(); }
  if (id==='arkiv')    renderArkiv();
  if (id==='lager')    { aktivKategori=null; oppskriftAktivModell=null; document.getElementById('lagerListeView').style.display='block'; document.getElementById('kategoriDetaljView').style.display='none'; document.getElementById('vareDetaljView').style.display='none'; document.getElementById('oppskriftModellerView').style.display='none'; document.getElementById('oppskriftModellDetaljView').style.display='none'; renderLagerListe(); }
  if (id==='mer')      renderMer();
  if (id==='montering') renderMontering();
  if (id==='fakturering') renderFakturering();
  if (id==='tester' && typeof renderTesterAttester === 'function') renderTesterAttester();
  if (id==='pdfVerktoy' && typeof renderPdfVerktoy === 'function') renderPdfVerktoy();
  if (id==='vegvesenTekster' && typeof renderVegvesenTekster === 'function') renderVegvesenTekster();
  if (id==='admin')    { document.getElementById('adminArkHovedView').style.display='block'; document.getElementById('adminHelsesjekkView').style.display='none'; renderAdminArk(true); }
  renderGlobalLavLagerVarsel();
}
function renderAll() {
  // Hver del kjøres isolert - en feil i én rendring (f.eks. utløst av uventet
  // datatilstand rett etter en sanntids-gjenoppkobling) skal ikke stoppe de andre
  // fra å oppdatere seg, og skal ikke kaste seg videre ut til kalleren (f.eks.
  // gjenoppkoblings-handleren i core.js, der resten av UI-et da ble stående ufrisket).
  [renderOversikt, renderArkiv, renderMer, renderOrdreList, renderGlobalLavLagerVarsel, renderHms].forEach(fn => {
    try { fn(); } catch(e) { console.error('renderAll: ' + fn.name + ' feilet:', e); }
  });
  // Egen guard (ikke i lista over): montering.js er et nytt, eget skript lastet SIST i
  // salmakern.html - en gammel, bufret versjon av siden (uten script-taggen) skal aldri
  // kaste her, bare la være å oppdatere en fane den ikke kjenner til ennå.
  if (typeof renderMontering === 'function') {
    try { renderMontering(); } catch (e) { console.error('renderAll: renderMontering feilet:', e); }
  }
}

function renderOrdreList() {
  const listEl   = document.getElementById('ordreList');
  const detailEl = document.getElementById('ordreDetail');
  if (activeOrdreId) {
    listEl.style.display = 'none';
    detailEl.style.display = 'block';
    return; // Ikke rebuild detail fra renderAll — forstyrrer skriving i inputfelter
  }
  // Ikke rebuild mens bruker har et interaktivt element fokusert (bakgrunnsoppdatering ville lukket picker/miste input)
  // - unntatt søkefeltet selv, ellers slutter søk-mens-du-skriver å virke siden feltet har fokus mens man skriver i det.
  const aktivtEl = document.activeElement;
  const sokFokusert = aktivtEl?.id === 'ordreSok' || aktivtEl?.id === 'ordreStatusFilter' || aktivtEl?.id === 'ordreSorterValg';
  const focusTag = aktivtEl?.tagName;
  if (!sokFokusert && listEl?.contains(aktivtEl) && (focusTag==='SELECT'||focusTag==='INPUT'||focusTag==='TEXTAREA')) return;
  detailEl.style.display = 'none';
  listEl.style.display   = 'block';
  // Søkefeltet (#ordreSok) ligger statisk i salmakern.html og røres IKKE her - det ble
  // tidligere ødelagt og gjenskapt via innerHTML på hvert eneste tastetrykk, som gjorde
  // søk upålitelig på mobil (virtuelt tastatur/markørposisjon mistet seg) og førte til at
  // søketeksten kunne bli usynlig (feltet så tomt ut) mens listen fortsatt var filtrert
  // på den gamle søketeksten, f.eks. etter "← Alle ordrer" fra en ordre-detalj. Nå
  // beholder nettleseren verdi/fokus/markør helt av seg selv siden elementet aldri
  // slettes - kun resultat-grid-en under bygges på nytt.
  const resultatEl = document.getElementById('ordreListeResultat');
  const gammelSok = document.getElementById('ordreSok')?.value || '';
  const sokTekst = gammelSok.toLowerCase().trim();
  const statusFilter = document.getElementById('ordreStatusFilter')?.value || '';
  const sorterValg = document.getElementById('ordreSorterValg')?.value || '';
  // «Hengerfeste først» (Henrik 2026-11-19): biler der hengerfeste er valgt øverst, resten under; innenfor hver gruppe den vanlige rekkefølgen (sorterOrdre).
  // En «kun ekstrautstyr»-ordre har ikke hengerfeste i visningen (kortet og ordredetaljen skjuler det), så en gammel verdi i dataene teller ikke her (en ordre som ble merket kun etter at hengerfeste var valgt).
  const medHengerfeste = o => (!erKunEkstrautstyr(o) && o.utstyr?.hengerfeste === 'hengerfeste' ? 1 : 0);
  const sorterFn = sorterValg === 'nyest' ? (a,b) => (b.ankomstdato||'').localeCompare(a.ankomstdato||'')
    : sorterValg === 'eldst' ? (a,b) => (a.ankomstdato||'').localeCompare(b.ankomstdato||'')
    : sorterValg === 'hengerfeste' ? (a,b) => (medHengerfeste(b) - medHengerfeste(a)) || sorterOrdre(a,b)
    : sorterOrdre;
  // «Fra portal, ikke bekreftet (N)»: ordre som Forhandlerportalen har opprettet og som en ansatt ennå ikke har bekreftet. Tallet i valget holdes oppdatert her
  // (bare når teksten faktisk endres, så et åpent nedtrekk ikke forstyrres).
  const portalValg = document.querySelector('#ordreStatusFilter option[value="portal_ubekreftet"]');
  if (portalValg) {
    const portalTekst = `Fra portal, ikke bekreftet (${S.ordrer.filter(o => o.status === 'aktiv' && erUbekreftetPortalOrdre(o)).length})`;
    if (portalValg.textContent !== portalTekst) portalValg.textContent = portalTekst;
  }
  // «Hengerfeste (N)» (Henrik 2026-11-24): filter, ikke bare sortering - viser KUN biler med hengerfeste valgt. Samme regel (medHengerfeste) som sorteringen over.
  const hengerfesteValg = document.querySelector('#ordreStatusFilter option[value="hengerfeste"]');
  if (hengerfesteValg) {
    const hengerfesteTekst = `Hengerfeste (${S.ordrer.filter(o => o.status === 'aktiv' && medHengerfeste(o)).length})`;
    if (hengerfesteValg.textContent !== hengerfesteTekst) hengerfesteValg.textContent = hengerfesteTekst;
  }
  const alle = S.ordrer.filter(o => {
    if (o.status !== 'aktiv') return false;
    if (statusFilter === 'portal_ubekreftet') { if (!erUbekreftetPortalOrdre(o)) return false; }
    // «Bestilt frakt» er en markering på ordren, ikke en ordreStatus (se core.js), så den kan ikke sammenlignes med ordreStatus.
    else if (statusFilter === 'bestilt_frakt') { if (!erBestiltFraktAktiv(o)) return false; }
    else if (statusFilter === 'leveranse') { if (!erLeveranse(o)) return false; }
    else if (statusFilter === 'hengerfeste') { if (!medHengerfeste(o)) return false; }
    else if (statusFilter && o.ordreStatus !== statusFilter) return false;
    if (!sokTekst) return true;
    return (o.regnr||'').toLowerCase().includes(sokTekst) ||
           (o.kunde||'').toLowerCase().includes(sokTekst) ||
           (o.eier||'').toLowerCase().includes(sokTekst) ||
           (o.type||'').toLowerCase().includes(sokTekst) ||
           (o.merke||'').toLowerCase().includes(sokTekst) ||
           (o.modell||'').toLowerCase().includes(sokTekst) ||
           (o.chassis||'').toLowerCase().includes(sokTekst) ||
           // Forhandler.nr (Henrik 2026-11-19). String(): utstyr er rå JSON fra databasen, og et tall her skal aldri kaste og blanke lista.
           String(o.utstyr?.forhandlerNr ?? '').toLowerCase().includes(sokTekst) ||
           (o.utstyr?.skalHa||'').toLowerCase().includes(sokTekst) ||
           (o.utstyr?.har||'').toLowerCase().includes(sokTekst) ||
           (erLeveranse(o) && ((o.leveranse.merking||'').toLowerCase().includes(sokTekst) || (o.leveranse.adresse||'').toLowerCase().includes(sokTekst) || (o.leveranse.sted||'').toLowerCase().includes(sokTekst) || (o.leveranse.fraktselskap||'').toLowerCase().includes(sokTekst)));
  }).sort(sorterFn);
  const antallEl = document.getElementById('ordreListAntall');
  if (antallEl) antallEl.textContent = `${alle.length} ordre${alle.length===1?'':'r'} · Klikk for å åpne`;
  if (resultatEl) resultatEl.innerHTML = alle.length ? alle.map(o=>{
    try {
    if (erLeveranse(o)) return leveranseKortHTML(o);
    return ordreKortHTML(o, 'liste');
    } catch (e) { return ordreKortFeilHTML(o, e); }
  }).join('') : `<div class="muted small" style="grid-column:1/-1">${sokTekst?'Ingen ordrer matcher søket':'Ingen aktive ordrer'}</div>`;
}

// ÉN bygger for ordrekortet (bil-ordre) i alle tre listene (Henrik 2026-11-25, «Alternativ 3: konsolidering uten skjuling», og «alle tre stedene skal
// vise det samme utvalget»). Før var det tre håndskrevne kopier som hadde drevet fra hverandre i hvilke merker de viste.
//   kontekst 'liste'  = Ordre-fanen: stor tittel (reg.nr/chassis, kunde, variant/farge), detaljboks, kalenderlinje + Vedtak/Fakturert (admin).
//   kontekst 'aktiv'  = Oversikt «Aktive»: kompakt, dras inn i kalenderen, klikk på tekstene åpner ordren.
//   kontekst 'venter' = Oversikt «Ventende»: kompakt, dras, Åpne/Flytt-knapper.
// Felles for alle tre: rammen (kant = ALLTID statusfargen, aldri prioritert/bestilt frakt), ★ foran tittelen for prioritert, merke-blokken
// (ordreKortMerkerHTML: pillene, tvangsflyt-stolpen, hengerfeste), ansatte meldt på og «+ Meld meg på». Leveranser har sitt eget kort (leveranseKortHTML).
function ordreKortHTML(o, kontekst) {
  const si = statusInfo(o.ordreStatus);
  const liste = kontekst === 'liste';
  const kun = erKunEkstrautstyr(o);
  const glod = o.ansatteSignert.length ? 'animation:pulseGlowKort 3s ease-in-out infinite' : '';
  const ramme = `position:relative;background:#18181b;border:1px solid ${si.border};border-radius:18px;display:flex;flex-direction:column;min-width:0;${liste ? 'padding:16px 17px 14px;gap:13px' : 'padding:12px;gap:8px'};${glod}`;
  const apne = liste ? `openOrdre('${o.id}')` : `openOrdre('${o.id}',false,true)`;
  const stjerne = prioritertStjerneHTML(o);

  let topp;
  if (liste) {
    topp = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 12px">
        <div onclick="${apne}" style="cursor:pointer;flex:1 1 0">
          ${o.regnr
            ? `<b style="font-size:16px;letter-spacing:-.2px;line-height:1.25">${stjerne}${esc(o.regnr)}</b>
               ${o.chassis?`<div class="small muted" style="margin-top:2px;display:flex;gap:4px;${CHASSIS_HEL_STIL}"><span>Chassis</span><span style="font-family:ui-monospace,'SF Mono',Menlo,monospace">${esc(o.chassis)}</span></div>`:''}`
            : `<div style="font-size:9px;letter-spacing:.14em;color:#52525b">CHASSIS</div>
               <div style="margin-top:1px">${stjerne}${o.chassis?`<span style="${CHASSIS_HEL_STIL};font-family:ui-monospace,'SF Mono',Menlo,monospace;font-size:15px;font-weight:800;letter-spacing:-.2px">${esc(o.chassis)}</span>`:'<b style="font-size:15px">Uten reg.nr</b>'}</div>`}
          ${o.kunde?`<div class="small muted" style="margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:0;min-width:100%">${esc(o.kunde)}</div>`:''}
          ${(!kun && (o.variant||o.farge))?`<div class="small muted" style="margin-top:3px">${esc(o.variant||'')}${o.farge?' · '+esc(o.farge):''}</div>`:''}
        </div>
        ${statusDropdown(o.id, o.ordreStatus, 'border-width:1px;border-radius:999px;padding:5px 10px;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', 'ordre-status-dropdown')}
      </div>`;
  } else {
    const tittelKlikk = kontekst === 'aktiv' ? ` style="cursor:pointer" onclick="${apne}"` : '';
    topp = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:6px">
        <b${tittelKlikk}>${stjerne}${ordreLabelFull(o)}</b>
        ${statusDropdown(o.id, o.ordreStatus)}
      </div>`;
  }

  let detaljer = '';
  if (liste) {
    const drivstoffTekst = drivstoffKundeprisTekst(o);
    detaljer = `<div class="box" onclick="${apne}" style="cursor:pointer;padding:12px 14px;display:flex;flex-direction:column;gap:3px">
          <div style="display:flex;align-items:baseline;gap:8px;font-size:12.5px">
            <span class="muted" style="min-width:54px">Ankomst</span>
            <span>${o.ankomstdato||'—'}</span>
          </div>
          <div style="display:flex;align-items:baseline;gap:8px;font-size:12.5px">
            <span class="muted" style="min-width:54px">Tilvalg</span>
            <span style="color:${o.utstyr?.skalHa?'#f4f4f5':'#71717a'}">${o.utstyr?.skalHa?esc(o.utstyr.skalHa).replace(/\n/g,', '):'Ingen tilvalg'}</span>
          </div>
          ${kun ? '' : `<div style="display:flex;align-items:baseline;gap:8px;font-size:12.5px">
            <span class="muted" style="min-width:54px">Drivstoff</span>
            <span style="color:${drivstoffTekst?'#f4f4f5':'#71717a'}">${drivstoffTekst||'—'}</span>
          </div>`}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <span onclick="${apne}" style="cursor:pointer;display:flex;align-items:center;gap:7px;min-width:0">
          <span style="width:7px;height:7px;border-radius:999px;background:${o.kalenderDato?'#3f3f46':'#ef4444'};flex-shrink:0"></span>
          <span class="small" style="color:${o.kalenderDato?'#f4f4f5':'#fca5a5'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${o.kalenderDato ? o.kalenderDato+' '+o.kalenderTid+(biltilsynStedVisning(o)?' · '+esc(biltilsynStedVisning(o)):'') : 'Ikke i kalender'}</span>
        </span>
        <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">
          ${godkjentKortHTML(o)}
          ${fakturertKortHTML(o)}
        </div>
      </div>`;
  } else if (kontekst === 'aktiv') {
    // Fargekodet (Henrik 2026-12-08: skille mellom de som har satt dato og de som ikke har) - rødt når ordren
    // ikke er lagt i kalenderen (= ingen biltilsyn-time satt opp), nøytralt når den er det. Samme dot-mønster som 'liste'.
    detaljer = `${(o.farge && !kun)?`<div class="small muted" onclick="${apne}" style="cursor:pointer">Farge: ${esc(o.farge)}</div>`:''}
          <div class="small muted" onclick="${apne}" style="cursor:pointer">Ankomst: ${o.ankomstdato||'—'}</div>
          <div class="small muted" onclick="${apne}" style="cursor:pointer">${o.utstyr?.skalHa?esc(o.utstyr.skalHa).replace(/\n/g,', '):'Ingen tilvalg'}</div>
          <div onclick="${apne}" style="cursor:pointer;display:flex;align-items:center;gap:7px">
            <span style="width:7px;height:7px;border-radius:999px;background:${o.kalenderDato?'#3f3f46':'#ef4444'};flex-shrink:0"></span>
            <span class="small" style="color:${o.kalenderDato?'#f4f4f5':'#fca5a5'}">${o.kalenderDato?'📅 '+o.kalenderDato+' '+o.kalenderTid+(biltilsynStedVisning(o)?' · '+esc(biltilsynStedVisning(o)):''):'Ikke i kalender'}</span>
          </div>`;
  } else {
    // Fargekodet dato-rad, også i «Ventende» (Henrik 2026-12-08: skille mellom de som har satt dato og de som
    // ikke har). Vises ALLTID nå (før kom linja bare når kalenderDato var satt) - rød prikk/tekst når ordren
    // ikke er lagt i kalenderen, samme dot-mønster som 'liste' og 'aktiv'. «Flytt til kalender»-knappen under
    // gjør handlingen tilgjengelig i begge tilfeller.
    detaljer = `${(o.farge && !kun)?`<div class="small muted">Farge: ${esc(o.farge)}</div>`:''}
          ${o.ankomstdato?`<div class="small muted">Ankomst: ${o.ankomstdato}</div>`:''}
          ${o.utstyr?.skalHa?`<div class="small muted">${esc(o.utstyr.skalHa).replace(/\n/g,', ')}</div>`:''}
          <div style="display:flex;align-items:center;gap:7px">
            <span style="width:7px;height:7px;border-radius:999px;background:${o.kalenderDato?'#3f3f46':'#ef4444'};flex-shrink:0"></span>
            <span class="small" style="color:${o.kalenderDato?'#f4f4f5':'#fca5a5'}">${o.kalenderDato?'📅 '+o.kalenderDato+' '+o.kalenderTid+(biltilsynStedVisning(o)?' · '+esc(biltilsynStedVisning(o)):''):'Ikke satt i kalender'}</span>
          </div>
          <div style="margin-top:4px;display:flex;gap:6px">
            <button class="btn sm" onclick="${apne}">Åpne</button>
            <button class="btn sm red" onclick="openFlytt('${o.id}')">Flytt til kalender</button>
          </div>`;
  }

  const rammeAttr = liste ? '' : ` class="drag-card" onpointerdown="dragOrdreStart(event,'${o.id}')"`;
  return `<div${rammeAttr} style="${ramme}">
      ${topp}
      ${ordreKortMerkerHTML(o)}
      ${ansatteSignertChipHTML(o)}
      ${meldPaaKnappHTML(o)}
      ${detaljer}
    </div>`;
}

// Én ordre som ikke lar seg tegne (f.eks. uventet form på data) skal bare gi et lite feilkort for DEN ordren, aldri en
// tom ordreliste for alle (2026-11-02: en ordre med tom vekter-kolonne fikk hele siden til å stoppe, se normaliserVekter()
// i core.js). Feilen logges, og meldes til Sentry (bare ordre-id og feilmelding, ingen kundedata).
const ordreKortFeilMeldt = new Set();
function ordreKortFeilHTML(o, e) {
  console.error('Kunne ikke tegne ordrekort for ' + (o && o.id) + ':', e);
  if (window.Sentry && o && !ordreKortFeilMeldt.has(o.id)) {
    ordreKortFeilMeldt.add(o.id);
    try { window.Sentry.captureMessage('Ordrekort kunne ikke tegnes', { level: 'error', tags: { omraade: 'ordreliste' }, extra: { ordreId: o.id, feil: String(e && e.message || e).slice(0, 200) }, fingerprint: ['ordrekort-feilet'] }); } catch (_) {}
  }
  return `<div class="box" style="padding:14px 16px;border:1px solid #7f1d1d;border-radius:18px;color:#fca5a5;font-size:13px;min-width:0"><b>Ordren kan ikke vises i lista</b><div class="small muted" style="margin-top:4px;word-break:break-all">${esc((o && (o.chassis || o.regnr || o.id)) || '')}</div><div class="small" style="margin-top:6px">Noe er uventet i dataene. Si ifra til Henrik, så rettes det.</div></div>`;
}

// ════════════════════════════════════════════════════
// OVERSIKT
// ════════════════════════════════════════════════════
function renderOversikt(q) {
  renderPaaJobbNa();
  renderMoterListe();
  renderStempletInnNa();
  renderLangeOrdreklokker();
  if (typeof renderInnkommendeEpost === 'function') renderInnkommendeEpost();
  q = q || (document.getElementById('sokInput')||{}).value || '';
  const now = new Date();
  const mnd = now.getMonth(), yr = now.getFullYear();
  // "Ferdigstilt denne måneden" bruker dato_klar_henting (når ordren faktisk ble klar), ikke
  // ankomstdato - en ordre som ankom i fjor men ble klar nå skal telle med her.
  // Oversikten gjelder biler (kalender, biltilsyn, ankomst). Leveranser (ordre uten bil) vises i Ordre-fanen.
  const bil = S.ordrer.filter(o => !erLeveranse(o));
  document.getElementById('s1').textContent = bil.filter(o=>{
    if (o.status!=='aktiv' || !['klar_henting','hentet'].includes(o.ordreStatus) || !o.datoKlarHenting) return false;
    const d = new Date(o.datoKlarHenting); return d.getMonth()===mnd && d.getFullYear()===yr;
  }).length;
  document.getElementById('s2').textContent = bil.filter(o=>o.status==='aktiv'&&['paabegynt','ikke_veid','klar_visning','vist_biltilsyn'].includes(o.ordreStatus)).length;
  document.getElementById('s3').textContent = bil.filter(o=>o.status==='aktiv'&&o.ordreStatus==='ikke_paabegynt').length;
  document.getElementById('s4').textContent = bil.filter(o=>o.status==='aktiv'&&!o.kalenderDato).length;

  const match = o => !q || ordreLabel(o).toLowerCase().includes(q.toLowerCase())||(o.chassis||'').toLowerCase().includes(q.toLowerCase())||(o.kunde||'').toLowerCase().includes(q.toLowerCase())||(o.eier||'').toLowerCase().includes(q.toLowerCase());
  // «Ikke satt i kalender først» (Henrik 2026-12-09): samme mønster som «Hengerfeste først» på Ordre-fanen - de uten
  // kalenderdato øverst, resten under i vanlig rekkefølge. Ett felles valg for begge listene (Aktive og Ventende).
  const sorterValg = document.getElementById('oversiktSorterValg')?.value || '';
  const utenKalenderDato = o => (!o.kalenderDato ? 1 : 0);
  const sorterFn = sorterValg === 'ikke_kalender' ? (a,b) => (utenKalenderDato(b) - utenKalenderDato(a)) || sorterOrdre(a,b) : sorterOrdre;
  const aktive  = bil.filter(o=>o.status==='aktiv'&&['paabegynt','ikke_veid','klar_visning','vist_biltilsyn'].includes(o.ordreStatus)&&match(o)).sort(sorterFn);
  const pending = bil.filter(o=>o.status==='aktiv'&&(o.ordreStatus==='ikke_paabegynt'||o.ordreStatus==='paa_vei')&&match(o)).sort(sorterFn);

  const activeEl = document.getElementById('activeList');
  const activeElHarFokusertValg = activeEl.contains(document.activeElement) && document.activeElement.tagName === 'SELECT';
  if (!activeElHarFokusertValg) activeEl.innerHTML = aktive.length
    ? aktive.map(o => {
        try {
        return ordreKortHTML(o, 'aktiv');
        } catch (e) { return ordreKortFeilHTML(o, e); }
      }).join('')
    : '<div class="muted small">Ingen aktive ordrer i kalender</div>';

  const pendEl = document.getElementById('pendingList');
  const pendElHarFokusertValg = pendEl.contains(document.activeElement) && document.activeElement.tagName === 'SELECT';
  if (!pendElHarFokusertValg) pendEl.innerHTML = pending.length
    ? pending.map(o => {
        try {
        return ordreKortHTML(o, 'venter');
        } catch (e) { return ordreKortFeilHTML(o, e); }
      }).join('')
    : '<div class="muted small">Ingen ventende ordrer</div>';

  // Leveranser (ordre uten bil) har sitt eget kort nederst: grupper etter status. Se js/leveranse.js.
  if (typeof renderLeveranseOversikt === 'function') renderLeveranseOversikt(q);
  renderWeek();
}

// «På jobb nå» (forslag B, Henrik 2026-11-14: «se på det med ansatte melder seg på og hvilke
// biler som blir kjørt inn og hva de holder på med» - «ta begge da» sammen med forslag A, se
// ansatteSignertChipHTML() i core.js). ETT sted, sortert per ansatt: hvem, hvilken bil/leveranse
// og hvilken fase - uten å måtte åpne hver ordre eller lete etter hvilke kort som lyser grønt.
// Viser også ansatte som er stemplet inn (lønnsklokka) uten å ha meldt seg på noen ordre -
// usynlig i dag utenfor det admin-only "Stemplet inn nå"-kortet, en enkel påminnelse om å melde
// seg på. Bygget utelukkende på data appen allerede har (o.ansatteSignert, ansatte.stempletInnSiden)
// - ingen ny tabell, ingen nye databasekall. Hver ordre hoppes over i try/catch (samme isolering
// som resten av Oversikt) - én rar ordre skal aldri blanke hele lista.
// Admin-only (endret 2026-11-18, Henrik: «ansatte på jobb skal kun admin se» - var tidligere
// synlig for alle roller, se historikken over).
function renderPaaJobbNa() {
  const kort = document.getElementById('paaJobbNaKort');
  const liste = document.getElementById('paaJobbNaListe');
  if (!kort || !liste) return;
  const erAdmin = me && me.rolle === 'admin';
  if (!erAdmin) { kort.style.display = 'none'; liste.innerHTML = ''; return; }
  const paaOrdre = new Map();
  (S.ordrer||[]).forEach(o => {
    try {
      if (o.status !== 'aktiv') return;
      (Array.isArray(o.ansatteSignert) ? o.ansatteSignert : []).forEach(a => {
        if (a && a.id != null) paaOrdre.set(a.id, { navn: a.navn, tid: a.tid, ordre: o });
      });
    } catch (e) { console.error('renderPaaJobbNa: ordre hoppet over:', e && e.message); }
  });
  const stempletUtenOrdre = (S.ansatte||[]).filter(a => a.aktiv && a.stempletInnSiden && !paaOrdre.has(a.id));
  if (!paaOrdre.size && !stempletUtenOrdre.length) { kort.style.display = 'none'; liste.innerHTML = ''; return; }
  kort.style.display = 'block';
  const paOrdreRader = [...paaOrdre.values()].sort((a,b)=>(a.navn||'').localeCompare(b.navn||'','no')).map(p => {
    let navn = '—';
    try { navn = statusInfo(p.ordre.ordreStatus).lbl; } catch (e) { /* ukjent status - vis bare bilen */ }
    return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid #1f1f23;font-size:12.5px;cursor:pointer" onclick="openOrdre('${p.ordre.id}')">
      <span style="width:7px;height:7px;border-radius:999px;background:#22c55e;flex-shrink:0"></span>
      <b style="min-width:92px;flex-shrink:0">${esc(p.navn||'?')}</b>
      <span style="color:#a1a1aa;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ordreLabel(p.ordre))} · ${esc(navn)} · siden ${esc(p.tid||'')}</span>
    </div>`;
  });
  const stempletRader = stempletUtenOrdre.sort((a,b)=>(a.navn||'').localeCompare(b.navn||'','no')).map(a => `
    <div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid #1f1f23;font-size:12.5px;opacity:.65">
      <span style="width:7px;height:7px;border-radius:999px;background:#52525b;flex-shrink:0"></span>
      <b style="min-width:92px;flex-shrink:0">${esc(a.navn||'?')}</b>
      <span style="color:#71717a">Stemplet inn - ikke meldt på noen ordre</span>
    </div>`);
  liste.innerHTML = [...paOrdreRader, ...stempletRader].join('');
}

// Viser hvem av de ansatte som fortsatt er stemplet inn på sin daglige Timer akkurat nå
// (bedt om av Henrik 2026-10-28) - admin-only. Se settStempletInnSiden()/
// stoppMineOrdreKlokkerVedUtstempling() i js/timer.js for hvordan feltet
// ansatt.stempletInnSiden faktisk settes/nullstilles, og core.js sitt sanntids-abonnement på
// "ansatte"-tabellen for hvorfor dette oppdateres live på tvers av alle innloggede økter.
function renderStempletInnNa() {
  const kort = document.getElementById('stempletInnNaKort');
  const liste = document.getElementById('stempletInnNaListe');
  if (!kort || !liste) return;
  const erAdmin = me && me.rolle === 'admin';
  kort.style.display = erAdmin ? 'block' : 'none';
  if (!erAdmin) return;
  const inne = (S.ansatte||[]).filter(a => a.aktiv && a.stempletInnSiden).sort((a,b)=>a.stempletInnSiden.localeCompare(b.stempletInnSiden));
  if (!inne.length) { liste.innerHTML = '<div class="muted small">Ingen stemplet inn akkurat nå</div>'; return; }
  liste.innerHTML = inne.map(a => {
    const siden = new Date(a.stempletInnSiden);
    const minutter = Math.max(0, Math.round((Date.now()-siden.getTime())/60000));
    const varighet = minutter>=60 ? `${Math.floor(minutter/60)}t ${minutter%60}min` : `${minutter}min`;
    return `<div class="box" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <span>${esc(a.navn)}</span>
      <span style="display:flex;align-items:center;gap:10px"><span class="small muted">siden ${siden.toLocaleTimeString('no',{hour:'2-digit',minute:'2-digit'})} (${varighet})</span><button class="btn sm" onclick="apneStempleUtModal(${Number(a.id)})">Stemple ut</button></span>
    </div>`;
  }).join('');
}

// Åpne Ombygging-klokker som har gått lenge (over 10 t, se ordreSesjonGlemt i ordre-diverse.js) - admin-only, skjult når det ikke finnes noen. Databasen stopper dem selv etter 14 t,
// men admin kan stoppe dem før det og velge klokkeslettet (apneStoppOktModal).
function renderLangeOrdreklokker() {
  const kort = document.getElementById('langeKlokkerKort');
  const liste = document.getElementById('langeKlokkerListe');
  if (!kort || !liste) return;
  const erAdmin = me && me.rolle === 'admin';
  const funnet = [];
  // Kalles først i renderOversikt: en rar verdi i en ordres klokkeliste (f.eks. null i lista) skal aldri blanke hele Oversikt (samme isolering per element som Ordre-lista), så hver ordre sjekkes for seg og alt står i try/catch.
  if (erAdmin) (S.ordrer||[]).forEach(o => {
    try { (Array.isArray(o.ordreTimerSessions) ? o.ordreTimerSessions : []).forEach(s => { if (s && typeof s === 'object' && s.ansattId != null && ordreSesjonGlemt(s)) funnet.push({ o, s }); }); }
    catch (e) { console.error('renderLangeOrdreklokker: ordre hoppet over:', e && e.message); }
  });
  try {
    kort.style.display = funnet.length ? 'block' : 'none';
    if (!funnet.length) { liste.innerHTML = ''; return; }
    funnet.sort((a, b) => a.s.start - b.s.start);
    liste.innerHTML = funnet.map(({ o, s }) => {
      const t = fmtTime(Date.now() - s.start);
      const siden = new Date(s.start).toLocaleString('no-NO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return `<div class="box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <span style="min-width:0"><b>${esc(s.ansatt||'?')}</b> <span class="small muted">· ${ordreLabel(o)} · siden ${siden} (${t})</span></span>
        <button class="btn sm" onclick="apneStoppOktModal('${o.id}',${Number(s.ansattId)})">Stopp…</button>
      </div>`;
    }).join('');
  } catch (e) { console.error('renderLangeOrdreklokker feilet:', e && e.message); kort.style.display = 'none'; }
}

function calNaviger(dir) { calWeekOffset += dir; renderWeek(); }
function calIdag()       { calWeekOffset = 0;    renderWeek(); }

// Overlappende hendelser (ordre/møter tett i tid, enten nøyaktig samme klokkeslett eller
// bare delvis overlappende varighet) deles side om side i smalere kolonner i stedet for å
// kaskadere nedover i full bredde (endret 2026-10-26 - stabling gjorde at mange ordre på
// samme tidspunkt tok opp hele dagens høyde visuelt og skjulte at andre dager var tomme).
// Samme "lane"-prinsipp som Google Kalender: hendelser grupperes i overlappende klynger
// (transitivt - overlapper A med B og B med C, havner alle tre i samme klynge), får hver
// sin kolonne innad i klyngen (grådig: første ledige kolonne som ikke kolliderer med noe
// allerede plassert i samme klynge), og klyngens høyeste kolonnenummer avgjør hvor smale
// kortene i akkurat den klyngen blir. it.html() kalles nå med (top, venstrePct, breddePct,
// totalKolonner) i stedet for bare (top) - se bruken i renderWeek() for hvordan kortet
// forkorter teksten og bytter til ordreLabel() (uten chassis) når totalKolonner>1.
function hendelserOverlapper(a, b) {
  return a.top < b.top + b.height && b.top < a.top + a.height;
}
function plasserKalenderHendelser(items) {
  const sortert = items.slice().sort((a,b) => a.top - b.top || a.height - b.height);
  const n = sortert.length;
  const klyngeId = new Array(n).fill(-1);
  let nesteKlyngeId = 0;
  for (let i = 0; i < n; i++) {
    if (klyngeId[i] !== -1) continue;
    klyngeId[i] = nesteKlyngeId;
    const ko = [i];
    while (ko.length) {
      const idx = ko.pop();
      for (let j = 0; j < n; j++) {
        if (klyngeId[j] !== -1) continue;
        if (hendelserOverlapper(sortert[idx], sortert[j])) { klyngeId[j] = nesteKlyngeId; ko.push(j); }
      }
    }
    nesteKlyngeId++;
  }
  const kolonne = new Array(n).fill(0);
  const klyngeMaxKolonne = {};
  for (let i = 0; i < n; i++) {
    const kid = klyngeId[i];
    const opptatt = new Set();
    for (let j = 0; j < i; j++) {
      if (klyngeId[j] === kid && hendelserOverlapper(sortert[i], sortert[j])) opptatt.add(kolonne[j]);
    }
    let k = 0;
    while (opptatt.has(k)) k++;
    kolonne[i] = k;
    klyngeMaxKolonne[kid] = Math.max(klyngeMaxKolonne[kid] || 0, k);
  }
  return sortert.map((it, i) => {
    const totalKolonner = klyngeMaxKolonne[klyngeId[i]] + 1;
    const breddePct = 100 / totalKolonner;
    const venstrePct = kolonne[i] * breddePct;
    // Én hendelse som ikke lar seg tegne (uventet dataform) skal ikke blanke hele uka.
    try { return it.html(it.top, venstrePct, breddePct, totalKolonner); }
    catch (e) { console.error('Kalenderhendelse kunne ikke tegnes:', e); return ''; }
  });
}

// Egenmelding fikk egen farge (amber, samme som "50% overtid" ellers i appen) 2026-10-23
// (bedt om av Henrik: gjøre fraværskalenderen "bedre og mer oversiktlig") - delte
// tidligere farge med Syk, så de to var kun til å skille fra hverandre via verktøytipset,
// ikke et blikk på selve kalenderruta/prikken.
const FRAVAR_FARGE = { syk:'#ef4444', egenmelding:'#facc15', ferie:'#22c55e', permisjon:'#a1a1aa' };
const FRAVAR_LABEL = { syk:'Syk', egenmelding:'Egenmelding', ferie:'Ferie', permisjon:'Permisjon' };

function renderWeek() {
  const el = document.getElementById('weekCal');
  const DAY_NAMES = ['Mandag','Tirsdag','Onsdag','Torsdag','Fredag'];
  const START_H = 7, END_H = 16;
  const SLOT_PX = 32;
  const HOUR_PX = SLOT_PX * 2;

  const now = new Date();
  const base = new Date(now);
  base.setDate(now.getDate() + calWeekOffset * 7);
  const mon = new Date(base);
  const dow = base.getDay();
  mon.setDate(base.getDate() - (dow === 0 ? 6 : dow - 1));

  const dates = DAY_NAMES.map((_, i) => {
    const d = new Date(mon); d.setDate(mon.getDate() + i); return d;
  });
  const todayStr = now.toISOString().split('T')[0];
  const nowFrac  = now.getHours() + now.getMinutes() / 60;
  const nowTop   = Math.max(0, (nowFrac - (START_H + 0.5)) * HOUR_PX);

  // Date range label e.g. "21.–25. april 2026"
  const fri = dates[4];
  const mndNavn = ['januar','februar','mars','april','mai','juni','juli','august','september','oktober','november','desember'];
  const rangeLabel = mon.getDate()+'.'+(mon.getMonth()!==fri.getMonth()?' '+mndNavn[mon.getMonth()]:'')+' – '+fri.getDate()+'. '+mndNavn[fri.getMonth()]+' '+fri.getFullYear();

  const slots30 = [];
  for (let h = START_H; h < END_H; h++) {
    if (h === START_H) {
      slots30.push({h, m:30, label:`${String(h).padStart(2,'0')}:30`});
    } else {
      slots30.push({h, m:0,  label:`${String(h).padStart(2,'0')}:00`});
      slots30.push({h, m:30, label:''});
    }
  }
  const START_MIN = START_H * 60 + 30; // 07:30

  const timeCol = slots30.map(s =>
    `<div class="cal-hour-lbl" style="height:${SLOT_PX}px">${s.label}</div>`
  ).join('');

  const dayCols = dates.map((dt) => {
    const ds      = dt.toISOString().split('T')[0];
    const isToday = ds === todayStr;
    // Leveranser (ordre uten bil) står i kalenderen på samme måte som biler: de legges inn automatisk når de opprettes (leveranseKalenderTidspunkt i leveranse.js).
    const orders  = S.ordrer.filter(o => o.kalenderDato === ds && o.status === 'aktiv');
    const moter   = (S.moter||[]).filter(m => m.dato === ds);

    const slotEls = slots30.map(s => {
      const tid = `${String(s.h).padStart(2,'0')}:${s.m===0?'00':'30'}`;
      // Klikk i en tom rute for å skrive en rask oppgave rett inn i kalenderen, uten å
      // åpne "+ Nytt møte"-dialogen (bedt om av Henrik 2026-09-26: "kanskje klikker rett
      // inn på en rute og skriver"). Hendelser (ordre/møter/oppgaver) ligger som egne,
      // absolutt-posisjonerte lag OVER disse rutene - et klikk på en hendelse treffer
      // aldri ruten under, så dette trigger kun når ruten faktisk er tom.
      return `<div class="cal-slot${s.m===0?' cal-hel-time':''}" data-dato="${ds}" data-tid="${tid}" onclick="apneHurtigOppgaveInput(this)" style="height:${SLOT_PX}px;cursor:text"></div>`;
    }).join('');

    const nowLine = (isToday && nowFrac >= START_H && nowFrac <= END_H)
      ? `<div class="cal-now" style="top:${nowTop}px"></div>` : '';

    // Slår ordre og møter sammen til én liste med tid/høyde før posisjonering, slik at
    // overlappende hendelser kan kaskaderes under hverandre i stedet for å legges rett
    // oppå hverandre (som ga uleselig overlapp ved tette timer) - se plasserKalenderHendelser().
    const items = [
      ...orders.map(o => {
        const si = statusInfo(o.ordreStatus);
        const [oh, om] = (o.kalenderTid || '09:00').split(':').map(Number);
        const beregnetTop = Math.max(0, (oh + om / 60 - (START_H + 0.5)) * HOUR_PX);
        const height = (!erLeveranse(o) && o.regnr && !o.chassis) ? Math.max(38, SLOT_PX) : Math.max(54, SLOT_PX); // romslig nok til at chassisnummer kan brytes over 2 linjer i en smal dagskolonne uten å flyte utover
        return { top: beregnetTop, height, html: (top, venstrePct, breddePct, totalKolonner) => {
          const smalt = totalKolonner > 1;
          // Smale kort (flere ordre side om side) bruker den kortere ordreLabel() (uten
          // chassis) og tvinger teksten til é line med "..." i stedet for å brekke over
          // flere linjer - se hendelserOverlapper()/plasserKalenderHendelser() for hvorfor.
          const tittel = smalt ? ordreLabel(o) : ordreLabelFull(o);
          return `<div class="cal-event${smalt?' cal-event-smal':''}" onpointerdown="dragOrdreStart(event,'${o.id}')" style="top:${top}px;height:${height}px;left:calc(${venstrePct}% + 2px);right:calc(${100-venstrePct-breddePct}% + 2px);background:${si.bg};border-color:${si.border}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;height:100%">
            <div onclick="openOrdre('${o.id}',false,true)" style="cursor:pointer;flex:1;min-width:0;overflow:hidden;height:100%">
              <div class="cal-event-regnr" style="color:${si.txt}">${erLeveranse(o) ? '🚚 ' : ''}${tittel}</div>
              <div class="cal-event-info" style="color:${si.txt};opacity:0.8">${o.kalenderTid}${(!smalt&&biltilsynStedVisning(o))?' - '+esc(biltilsynStedVisning(o)):''} - ${statusInfo(o.ordreStatus).lbl}</div>
            </div>
            <div style="position:relative;flex-shrink:0">
              <button onclick="event.stopPropagation();toggleCalMenu('${o.id}')" style="background:none;border:none;color:${si.txt};font-size:18px;line-height:1;padding:0 2px;cursor:pointer" title="Valg">⋯</button>
              <div id="calMenu_${o.id}" style="display:none;position:absolute;top:22px;right:0;background:#18181b;border:1px solid #3f3f46;border-radius:12px;padding:6px;z-index:200;min-width:150px;box-shadow:0 4px 20px #000a">
                <button onclick="event.stopPropagation();closeCalMenu();openFlyttKalender('${o.id}')" style="display:block;width:100%;text-align:left;background:none;border:none;color:#f4f4f5;padding:8px 12px;border-radius:8px;cursor:pointer;font-size:13px" onmouseover="this.style.background='#27272a'" onmouseout="this.style.background='none'">✎ Flytt</button>
                <button onclick="event.stopPropagation();closeCalMenu();fjernFraKalender('${o.id}')" style="display:block;width:100%;text-align:left;background:none;border:none;color:#fca5a5;padding:8px 12px;border-radius:8px;cursor:pointer;font-size:13px" onmouseover="this.style.background='#27272a'" onmouseout="this.style.background='none'">✕ Fjern fra kalender</button>
              </div>
            </div>
          </div>
        </div>`; } };
      }),
      ...moter.map(m => {
        const erOppgave = m.type === 'oppgave';
        const [mh, mm] = (m.tid || '09:00').split(':').map(Number);
        const beregnetTop = Math.max(0, (mh + mm / 60 - (START_H + 0.5)) * HOUR_PX);
        const height = Math.max(42, SLOT_PX);
        // Oppgaver får en annen farge enn møter (teal/grønn i stedet for lilla) så de er
        // lette å skille fra hverandre i kalenderen ved et raskt blikk.
        const bg = erOppgave ? '#0f3d3acc' : '#2e1065cc';
        const border = erOppgave ? '#2dd4bf' : '#a78bfa';
        const txt = erOppgave ? '#99f6e4' : '#ddd6fe';
        return { top: beregnetTop, height, html: (top, venstrePct, breddePct, totalKolonner) => `<div class="cal-event${totalKolonner>1?' cal-event-smal':''}" style="top:${top}px;height:${height}px;left:calc(${venstrePct}% + 2px);right:calc(${100-venstrePct-breddePct}% + 2px);background:${bg};border-color:${border}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;height:100%">
            <div style="flex:1;min-width:0">
              <div class="cal-event-regnr" style="color:${txt}">${erOppgave?'📝':'📅'} ${esc(m.tittel)}</div>
              <div class="cal-event-info" style="color:${txt};opacity:0.8">${m.tid} · ${erOppgave?'Oppgave':'Møte'}</div>
            </div>
            <button onclick="event.stopPropagation();slettMote('${m.id}')" style="background:none;border:none;color:${txt};font-size:16px;line-height:1;padding:0 2px;cursor:pointer" title="${erOppgave?'Slett oppgave':'Slett møte'}">✕</button>
          </div>
        </div>` };
      })
    ];
    const events = plasserKalenderHendelser(items).join('');

    return `<div class="cal-day-col${isToday?' cal-today-col':''}">${slotEls}${nowLine}${events}</div>`;
  }).join('');

  // Fravær vist som egen linje i kalenderhodet, rett under datotallet og over selve
  // tidsrutene (bedt om av Henrik 2026-09-27: slått sammen med den tidligere separate
  // Fraværskalender-visningen på Mer-siden, som nå er fjernet derfra).
  const headCols = dates.map((dt, i) => {
    const ds      = dt.toISOString().split('T')[0];
    const isToday = ds === todayStr;
    const fravar  = S.timer.filter(t => t.dato === ds && FRAVAR_FARGE[t.type]);
    const fravarLinje = fravar.length
      ? `<div class="cal-day-fravar" style="color:${FRAVAR_FARGE[fravar[0].type]}" title="${esc(fravar.map(t=>`${t.ansatt} – ${FRAVAR_LABEL[t.type]}`).join('\n'))}">${esc(fravar.map(t=>`${t.ansatt} (${FRAVAR_LABEL[t.type]})`).join(', '))}</div>`
      : '';
    return `<div class="cal-col-head${isToday?' cal-today':''}">
      <div class="cal-day-name">${DAY_NAMES[i]}</div>
      <div class="cal-day-num${isToday?' cal-today-num':''}">${dt.getDate()}</div>
      ${fravarLinje}
    </div>`;
  }).join('');

  el.innerHTML = `
  <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
    <button class="btn sm" onclick="calNaviger(-1)">◀</button>
    <button class="btn sm" onclick="calIdag()">I dag</button>
    <button class="btn sm" onclick="calNaviger(1)">▶</button>
    <span class="small muted" style="margin-left:4px">${rangeLabel}</span>
  </div>
  <div class="cal-wrap">
    <div class="cal-scroll">
      <div class="cal-inner">
        <div class="cal-head"><div class="cal-gutter"></div>${headCols}</div>
        <div class="cal-body-scroll">
          <div class="cal-body">
            <div class="cal-times">${timeCol}</div>
            <div class="cal-cols">${dayCols}</div>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// Klikk i en tom kalenderrute -> vis et lite autofokusert tekstfelt rett i ruten i
// stedet for å måtte åpne en egen dialogboks (bedt om av Henrik 2026-09-26). Enter ELLER
// å klikke bort (blur) lagrer som en hurtig-oppgave hvis det faktisk står noe der, Escape
// avbryter uten å lagre. "handtert"-vakten er nødvendig fordi Enter sin egen
// renderOversikt() fjerner input-elementet fra DOM-en, som i seg selv trigger et blur-
// event på et element som allerede er håndtert - uten vakten ville det forsøkt å lagre
// den samme teksten to ganger.
function apneHurtigOppgaveInput(el) {
  if (el.querySelector('input')) return; // allerede åpen (dobbeltklikk e.l.)
  const dato = el.dataset.dato, tid = el.dataset.tid;
  el.innerHTML = `<input type="text" placeholder="Skriv oppgave, Enter for å lagre..." style="width:100%;height:100%;box-sizing:border-box;background:#0f3d3a;border:1px solid #2dd4bf;border-radius:4px;color:#f4f4f5;font-size:12px;padding:2px 6px">`;
  const input = el.querySelector('input');
  let handtert = false;
  const lagreOgLukk = () => {
    if (handtert) return;
    handtert = true;
    const tekst = input.value.trim();
    if (tekst) opprettHurtigOppgave(dato, tid, tekst);
    renderOversikt();
  };
  input.focus();
  input.addEventListener('click', e => e.stopPropagation());
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') lagreOgLukk();
    else if (e.key === 'Escape') { handtert = true; renderOversikt(); }
  });
  input.addEventListener('blur', lagreOgLukk);
}

async function endreStatus(id, nyStatus) {
  const o = S.ordrer.find(x=>x.id===id); if(!o) return;
  if (erLeveranse(o)) return endreLeveranseStatus(id, nyStatus); // egen løype og regler, se js/leveranse.js
  // «Kun ekstrautstyr» (Henrik 2026-11-19) har bare fem statuser. Alt annet avvises FØR noe endres eller skrives (ingen logglinje, ingen databasekall).
  if (!statusTillattForOrdre(o, nyStatus)) {
    visToast('En ordre med «Kun ekstrautstyr» kan bare ha statusene På vei, Ikke påbegynt, Påbegynt, Klar for henting og Hentet.');
    if (document.activeElement?.tagName === 'SELECT') document.activeElement.blur();
    renderAll();
    if (activeOrdreId===id) buildOrdreDetail();
    return;
  }
  const forrigeStatus = o.ordreStatus;
  const forrigeArkivStatus = o.status;
  const forrigeDatoKlarHenting = o.datoKlarHenting;
  const forrigeAnkomstdato = o.ankomstdato;
  const forrigeEffektivTidFrossen = o.effektivTidFrossen;
  // Ingen skal kunne begynne å jobbe på en bil uten at det er registrert HVEM som gjør det, og at
  // tilstanden FØR ombygging er dokumentert (alle 6 ankomstbilder) - håndheves ved ETHVERT
  // hopp til Påbegynt eller lenger, uansett hvilken status ordren kommer FRA (tettet 2026-11-20, Henrik:
  // tidligere gjaldt kravene bare fra nøyaktig "Ikke påbegynt", så en bil kunne hoppe forbi sjekken rett
  // fra "På vei" til "Påbegynt" eller lenger, eller rett forbi "Påbegynt" til en senere status, uten
  // noen kontroll).
  // Diagnose-kravet (lagt til 2026-11-20) er FJERNET igjen 2026-11-25 (Henrik, etter at en ansatt ble
  // stoppet av det: «ja diagnose skal ikke være der») - diagnose kan fortsatt krysses av på ordren
  // (Diagnose-kortet, toggleDiagnose()) og er fortsatt ett av tvangsflyt-kravene for å lukke ordren,
  // men blokkerer ikke lenger selve overgangen til Påbegynt.
  // Allerede forbi Påbegynt (forrigeStatus er selv Påbegynt-eller-lenger) utløser ALDRI disse kravene
  // på nytt - de ble sjekket da ordren først gikk inn i den sonen.
  // «Kun ekstrautstyr» (Henrik 2026-11-19) har ingen ankomstbilder i ordren (kortet er borte), så det
  // kravet kan ikke oppfylles der - bare ansatt-kravet gjelder for en slik ordre.
  let kravOverstyrtAvAdmin = false; // sann bare hvis admin bevisst valgte å overstyre et manglende krav under
  if (erPaabegyntEllerLenger(nyStatus) && !erPaabegyntEllerLenger(forrigeStatus)) {
    const kun = erKunEkstrautstyr(o);
    const manglerAnsatt = !o.ansatteSignert.length;
    const manglerBilder = !kun && !(o.bilderAnkomst||[]).every(Boolean);
    if (manglerAnsatt || manglerBilder) {
      const mangler = [];
      if (manglerAnsatt) mangler.push('minst én ansatt er meldt på ordren');
      if (manglerBilder) mangler.push('alle 6 bilder fra ankomst er tatt');
      const lbl = statusInfo(nyStatus).lbl;
      const erAdmin = me && me.rolle === 'admin';
      const kravTekst = mangler.length === 1 ? 'dette kravet' : 'disse kravene';
      // Admin kan overstyre begge kravene, men bare med et bevisst, synlig valg - ikke en stille bakvei
      // som lar status-nedtrekket bare glippe forbi uten at admin vet at noe ble overstyrt.
      if (!erAdmin || !confirm('Ordren mangler: ' + mangler.join(', ') + '.\n\nDu overstyrer ' + kravTekst + ' som administrator - fortsett til «' + lbl + '»?')) {
        if (!erAdmin) visToast('Kan ikke sette ordren til «' + lbl + '» ennå - mangler: ' + mangler.join(', ') + '.');
        if (document.activeElement?.tagName === 'SELECT') document.activeElement.blur();
        renderAll();
        if (activeOrdreId===id) buildOrdreDetail();
        return;
      }
      kravOverstyrtAvAdmin = true;
    }
  }
  o.ordreStatus = nyStatus;
  // Ordren arkiveres automatisk når den er hentet - MEN kun hvis den allerede er
  // ferdig godkjent (tvangsflyt fullført og godkjenner har lukket den via signatur-
  // flyten). Er den ikke det ennå, skal den bli stående som aktiv slik at den fortsatt
  // dukker opp i "Til godkjenning"-lista på Mer-siden - ellers forsvinner den sporløst
  // inn i arkivet før noen har fått godkjent den.
  // Fakturert kreves også her (lagt til sammen med arkiveringFakturaSperre() i ordre-diverse.js,
  // samme sak): uten dette kunne en godkjent, men IKKE fakturert ordre bli arkivert helt automatisk
  // og stille her - nøyaktig den samme feilen sperren på arkiver()/bekreftGodkjenn() er bygget for
  // å hindre, bare via en tredje, automatisk vei (settes til Hentet på en allerede godkjent ordre,
  // f.eks. etter at admin har gjenopprettet en lukket ordre med gjenopprett() i arkiv-mer.js, som
  // setter status='aktiv' men lar godkjent stå).
  let skalArkiveres = nyStatus === 'hentet' && tvangsflyt(o).every(t=>t.ok) && o.godkjent && o.fakturert;
  // Bekreft før den faktisk forsvinner fra aktive ordre - et feilklikk på "Hentet" (f.eks.
  // fra den delte Booking-kontoen) skal ikke kunne arkivere en ordre stille i bakgrunnen.
  // Svarer man nei, settes statusen fortsatt til Hentet - det er bare selve arkiveringen
  // som stoppes (rapportert av Henrik 2026-09-11).
  if (skalArkiveres && !confirm('Denne ordren oppfyller tvangsflyt og er godkjent - den vil bli arkivert automatisk. Er du sikker?')) {
    skalArkiveres = false;
  }
  if (skalArkiveres) o.status = 'arkivert';
  // Admin-arket viser denne datoen i Henteklar-kolonnen mens ordren står i denne
  // statusen - satt her (ikke bare regnet ut fra endringer-loggen) slik at den er
  // en fast, stabil verdi uansett hvor mange ganger statusen evt. flipper frem og tilbake.
  if (nyStatus === 'klar_henting') o.datoKlarHenting = new Date().toISOString().split('T')[0];
  // En bil "På vei" er ikke fysisk ankommet ennå, så den skal ikke ha en ankomstdato -
  // og motsatt: bilen regnes som ankommet først når den går til "Ikke påbegynt", så
  // ankomstdato settes automatisk da. Kommer den FRA "På vei" spesifikt, overskrives
  // datoen alltid (uansett hva som måtte stå der) - "På vei" garanterer per definisjon
  // ingen gyldig dato, så et evt. innhold der må være en utdatert verdi fra en gammel
  // kopi av ordren i en annens nettleser (rapportert av Henrik 2026-09-14: en ordre som
  // sto på "På vei" i en måned fikk feil ankomstdato når den endelig ble flyttet videre,
  // fordi en annens utdaterte fane fortsatt hadde den gamle datoen liggende i minnet).
  // Fra andre statuser til "Ikke påbegynt" beholdes den forsiktige "kun hvis tom"-regelen,
  // siden en dato satt derfra kan være tilsiktet manuelt korrigert.
  if (nyStatus === 'paa_vei') o.ankomstdato = '';
  else if (nyStatus === 'ikke_paabegynt' && forrigeStatus === 'paa_vei') o.ankomstdato = new Date().toISOString().split('T')[0];
  else if (nyStatus === 'ikke_paabegynt' && !o.ankomstdato) o.ankomstdato = new Date().toISOString().split('T')[0];
  // Fryser "Bil-effektivitet"-tallet (brukt tid) når bilen er ferdig, slik at det ikke
  // fortsetter å endre seg i ettertid (f.eks. ved en senere rettet timeføring) og kan vises
  // som en kostnad (timesats × tid) uten en ny DB-spørring hver gang ordren åpnes (s09-020,
  // Henrik "ja legg det til" 2026-11-04). Flyttes bilen bort fra Hentet igjen, nullstilles
  // frysingen - den er da ikke lenger "ferdig", og badgen skal vise levende tall igjen.
  if (nyStatus === 'hentet') {
    try {
      const { totalMs, perAnsatt } = await effektivOrdreTidPerAnsattMs(o);
      o.effektivTidFrossen = { totalMs, perAnsatt, frossetVed: new Date().toISOString() };
    } catch (e) { console.warn('Kunne ikke fryse effektiv tid:', e); }
  } else if (forrigeStatus === 'hentet') {
    o.effektivTidFrossen = null;
  }
  logChange(o, 'Status endret til: ' + statusInfo(nyStatus).lbl + (skalArkiveres?' (arkivert automatisk)':'') + (kravOverstyrtAvAdmin?' (krav overstyrt av '+(me?.navn||'admin')+')':''));
  if (document.activeElement?.tagName === 'SELECT') document.activeElement.blur();
  planleggLocalSpeiling();
  // Målrettet oppdatering av kun disse feltene - IKKE via den generelle
  // save(), slik at denne handlingen aldri kan overskrives av en gammel
  // kopi av ordren som lagres fra et annet sted i appen. Manglet derimot selv
  // ignorerRealtimeFor, så et forsinket ekko av DENNE skrivingen kunne stille
  // reversere statusendringen lokalt (funnet 2026-10-14).
  ignorerRealtimeFor.add(id);
  setTimeout(()=>ignorerRealtimeFor.delete(id), 10000);
  let feil = null;
  if (db) {
    // Push-varsel sendes av databasetriggeren "ordre-push" (AFTER UPDATE på ordrer),
    // ikke herfra - ellers sendes varselet dobbelt. "endringer" sendes ikke lenger her -
    // logChange() over persisterer logglinjen atomisk selv (fjernet 2026-10-22, samme
    // rotårsak som dokumenter-kappløpet).
    const { error } = await db.from('ordrer').update({ordre_status:o.ordreStatus, status:o.status, dato_klar_henting:o.datoKlarHenting||null, ankomstdato:o.ankomstdato||null, effektiv_tid_frossen:o.effektivTidFrossen||null}).eq('id', id);
    if (error) feil = error.message;
  }
  if (feil) {
    o.ordreStatus = forrigeStatus;
    o.status = forrigeArkivStatus;
    o.datoKlarHenting = forrigeDatoKlarHenting;
    o.ankomstdato = forrigeAnkomstdato;
    o.effektivTidFrossen = forrigeEffektivTidFrossen;
    visToast('Kunne ikke endre status: ' + feil + ' — prøv igjen.');
    return;
  }
  // Trinn 3: delene på «Skal på bilen» trekkes fra lager når bilen kommer (alt forbi «På vei»). Idempotent per ordre+oppskrift.
  if (typeof erNyProduktliste === 'function' && erNyProduktliste(o) && nyStatus !== 'paa_vei') {
    synkProduktliste(o).catch(e => console.error('synkProduktliste ved ankomst:', e));
  }
  // Start/stopp automatisk Ombygging-klokka ut fra faseovergangen ('paabegynt'), og meld
  // av alle når fasen er over - ingen ny knapp, se ordreAktivFase()/migrasjonen
  // 20261023140000. KUN Ombygging er automatisert - Klargjøring ble bevisst fjernet fra
  // denne automatikken samme dag (Henrik: klargjøring skjer på varierende tidspunkter, ikke
  // pålitelig avgrenset til statusen "Vist på biltilsynet") og er nå en ren manuell klokke.
  if (db) {
    const feltForrige = forrigeStatus==='paabegynt' ? 'ordreTimerSessions' : null;
    const feltNy = ordreAktivFase(o);
    if (feltForrige && feltForrige !== feltNy) {
      const { data, error } = await db.rpc('oppdater_ordre_timer_fase', { p_ordre_id:id, p_felt:feltTilKolonne(feltForrige), p_handling:'avslutt_fase' });
      if (error) console.error('Kunne ikke avslutte '+ORDRE_TIMER_LABEL[feltForrige]+'-fasen:', error.message);
      else { o[feltForrige] = data.sessions ?? o[feltForrige]; o.ansatteSignert = data.ansatteSignert ?? o.ansatteSignert; }
    }
    if (feltNy && feltNy !== feltForrige) {
      const { data, error } = await db.rpc('oppdater_ordre_timer_fase', { p_ordre_id:id, p_felt:feltTilKolonne(feltNy), p_handling:'start_alle_paameldte' });
      if (error) console.error('Kunne ikke starte '+ORDRE_TIMER_LABEL[feltNy]+'-fasen:', error.message);
      else {
        o[feltNy] = data.sessions ?? o[feltNy];
        // Påmeldte som ikke er stemplet inn får ingen klokke (den starter av seg selv når de stempler inn): si fra så ingen tror klokka går.
        if (data.ikkeStemplet && data.ikkeStemplet.length) {
          const rest = await selvhelIkkeStemplet(data.ikkeStemplet);   // innstemplingen min kom kanskje aldri frem: repareres og klokkene gjenopptas
          if (rest.length) visToast('Ombygging-klokka startet ikke for ' + rest.join(', ') + ' (ikke stemplet inn). Den starter når de stempler inn.');
        }
      }
    }
  }
  renderAll();
  if (activeOrdreId===id) buildOrdreDetail();
  // Sender «Bilen er hentet»-e-posten til kontaktpersonen AUTOMATISK når statusen BYTTES til
  // Hentet (Henrik, Henger igjen 2026-11-17: knappen i Admin-ark er fjernet). Kjøres etter at
  // statusen er lagret og vist, så e-postkallet aldri holder igjen skjermen. Sendes bare én
  // gang per Admin-ark-rad (hentetVarslet), se adminArkVarsleHentetAuto() i admin-ark.js.
  // (Erstatter 2026-10-28-regelen som merket raden grønn UTEN å sende e-post.)
  if (nyStatus === 'hentet' && forrigeStatus !== 'hentet' && typeof adminArkVarsleHentetAuto === 'function') {
    try { await adminArkVarsleHentetAuto(o); }
    catch (e) { console.error('Hentet-varsel feilet:', e); }
  }
}

// Egen SVG-pil for status-nedtrekket (meldt av Henrik 30.10: lang tekst som "Vist på
// biltilsynet" presset mot telefonens EGEN nedtrekkspil, siden ingen appearance:none var
// satt - mobilnettlesere tegner da sin egen pil oppå den fargede pillen uten reservert
// plass). Fargen følger statusens egen tekstfarge for kontrast mot bakgrunnen.
function statusDropdownPilSvg(farge) {
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M5.5 7.5l4.5 4.5 4.5-4.5z' fill='${encodeURIComponent(farge)}'/%3E%3C/svg%3E`;
}
function statusDropdown(ordreId, currentStatus, extraStyle='', extraClass='') {
  const si = statusInfo(currentStatus);
  // pilStil legges ETTER extraStyle slik at padding-right alltid vinner - ordre-status-
  // dropdown (brukt i ordre-detalj.js og ukeoversikten) setter sin egen padding-snarvei for
  // en annen boks-fasong, som ellers ville nullstilt den reserverte plassen til pilen.
  // min-width:0 + overflow/ellipsis er ALLTID med her (ikke bare i de to extraStyle-kallene
  // som fra før hadde dette selv) - meldt av Henrik 30.10: uten dette kunne boksen (bredere nå
  // som pilen trenger plass) presse seg utenfor kortets egen ramme på smale telefonskjermer,
  // siden en <select> ellers ikke krymper under sin egen tekstbredde i en flex-rad.
  const pilStil = `appearance:none;-webkit-appearance:none;-moz-appearance:none;background-image:url('${statusDropdownPilSvg(si.txt)}');background-repeat:no-repeat;background-position:right 7px center;background-size:10px;padding-right:22px;min-width:0;max-width:100%;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`;
  const ordre = S.ordrer.find(x=>x.id===ordreId);
  // «Kun ekstrautstyr» (Henrik 2026-11-19): bare På vei, Ikke påbegynt, Påbegynt, Klar for henting og Hentet. Står ordren alt i en annen status, vises den også (valgt, men ikke valgbar tilbake),
  // så ingenting forsvinner stille.
  const kun = erKunEkstrautstyr(ordre);
  const liste = erLeveranse(ordre) ? LEVERANSE_STATUSER : kun ? STATUSER.filter(s => KUN_EKSTRAUTSTYR_STATUSER.includes(s.id) || s.id === currentStatus) : STATUSER;
  return `<select class="${extraClass}" onchange="endreStatus('${ordreId}',this.value)" style="background:${si.bg};color:${si.txt};border:2px solid ${si.border};border-radius:10px;padding:5px 8px;font-size:12px;font-weight:700;cursor:pointer;width:auto;${extraStyle};${pilStil}">
    ${liste.map(s=>`<option value="${s.id}" ${s.id===currentStatus?(kun && !KUN_EKSTRAUTSTYR_STATUSER.includes(s.id)?'selected disabled':'selected'):''}>${s.lbl}</option>`).join('')}
  </select>`;
}

const HENGERFESTE_MONTERT_LBL = {ikke_montert:'Ikke montert', ledningsnett:'Ledningsnett', montert:'Montert'};
function hengerfesteMontertDropdown(ordreId, montert) {
  const FARGE = {
    ikke_montert: {bg:'#42200688', txt:'#fef08a', border:'#facc15'},
    ledningsnett: {bg:'#17255488', txt:'#bfdbfe', border:'#60a5fa'},
    montert:      {bg:'#052e1688', txt:'#86efac', border:'#22c55e'}
  };
  const f = FARGE[montert] || FARGE.ikke_montert;
  return `<select onchange="settHengerfesteMontert('${ordreId}',this.value)" style="background:${f.bg};color:${f.txt};border:1px solid ${f.border};border-radius:999px;padding:3px 7px;font-size:10px;line-height:13px;font-weight:400;cursor:pointer;width:auto;box-sizing:border-box;white-space:nowrap;-webkit-text-size-adjust:100%;text-size-adjust:100%">
    ${Object.entries(HENGERFESTE_MONTERT_LBL).map(([val,lbl])=>`<option value="${val}" ${montert===val?'selected':''}>${lbl}</option>`).join('')}
  </select>`;
}
function settHengerfesteMontert(id, val) {
  const o = S.ordrer.find(x=>x.id===id); if(!o) return;
  o.utstyr.hengerfesteMontert = val;
  logChange(o, 'Hengerfeste: ' + (HENGERFESTE_MONTERT_LBL[val]||val));
  // Push-varsel sendes av databasetriggeren "ordre-push" (AFTER UPDATE på ordrer),
  // ikke herfra - ellers sendes varselet dobbelt.
  save(id); renderAll();
}
// Om selve hengerfeste-DELEN er bestilt/ankommet fra leverandør - uavhengig av
// hengerfesteMontert over, som gjelder MONTERING på bilen (bedt om av Henrik 2026-10-08:
// "noe som kan vise at hengerfeste til en bil har kommet").
const HENGERFESTE_BESTILT_LBL = {ikke_bestilt:'Ikke bestilt', bestilt:'Bestilt', ankommet:'Ankommet'};
function hengerfesteBestiltDropdown(ordreId, bestilt) {
  const FARGE = {
    ikke_bestilt: {bg:'#45121288', txt:'#fca5a5', border:'#ef4444'},
    bestilt:      {bg:'#42200688', txt:'#fef08a', border:'#facc15'},
    ankommet:     {bg:'#052e1688', txt:'#86efac', border:'#22c55e'}
  };
  const f = FARGE[bestilt] || FARGE.ikke_bestilt;
  return `<select onchange="settHengerfesteBestilt('${ordreId}',this.value)" style="background:${f.bg};color:${f.txt};border:1px solid ${f.border};border-radius:999px;padding:3px 7px;font-size:10px;line-height:13px;font-weight:400;cursor:pointer;width:auto;box-sizing:border-box;white-space:nowrap;-webkit-text-size-adjust:100%;text-size-adjust:100%">
    ${Object.entries(HENGERFESTE_BESTILT_LBL).map(([val,lbl])=>`<option value="${val}" ${bestilt===val?'selected':''}>${lbl}</option>`).join('')}
  </select>`;
}
function settHengerfesteBestilt(id, val) {
  const o = S.ordrer.find(x=>x.id===id); if(!o) return;
  o.utstyr.hengerfesteBestilt = val;
  logChange(o, 'Hengerfeste ' + (HENGERFESTE_BESTILT_LBL[val]||val).toLowerCase());
  save(id); renderAll();
}
function hengerfesteKortHTML(o) {
  if (erKunEkstrautstyr(o)) return ''; // «Kun ekstrautstyr» (Henrik 2026-11-19): hengerfeste er ikke med i ordren
  if (o.utstyr?.hengerfeste !== 'hengerfeste') return '';
  // Kun selve nummeret fra "Forhandler.nr"-feltet (ordre-detalj.js) vises her, rett ved
  // siden av Hengerfeste-pillen - og KUN når hengerfeste faktisk er huket av (bedt om av
  // Henrik 2026-09-25). Flyttet til ETTER "montert"-dropdownen og gjort mer synlig (hvit,
  // fet skrift i stedet for liten grå tekst) - bedt om av Henrik 2026-09-26 etter
  // skjermbilde som viste at den lette å overse mellom pillen og dropdownen.
  const forhandlerNr = o.utstyr?.forhandlerNr;
  // Hengerfeste-pillen + forhandler.nr på egen rad, dropdownene på raden under - prøvde
  // tidligere å presse alle fire inn på ÉN rad, men det tvang dropdownene så smale at
  // teksten ble avkortet til uleselighet ("A...", "M...", Henrik 2026-10-30: "ikke mulig å
  // lese i de"). Dropdownene har nå ingen maks-bredde og viser alltid hele statusnavnet -
  // de lengste (Ledningsnett/Ikke bestilt/Ikke montert) har god plass side om side på et
  // vanlig mobilkort uten pillen og forhandler.nr i veien.
  return `<div style="display:flex;flex-direction:column;gap:5px">
    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
      ${statusPill('Hengerfeste', 'warn')}
      ${forhandlerNr?`<span style="font-size:11px;font-weight:700;color:#f4f4f5;white-space:nowrap">${esc(forhandlerNr)}</span>`:''}
    </div>
    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
      ${hengerfesteBestiltDropdown(o.id, o.utstyr?.hengerfesteBestilt)}
      ${hengerfesteMontertDropdown(o.id, o.utstyr?.hengerfesteMontert)}
    </div>
  </div>`;
}
// Viser et varsel på selve ordrekortet (ikke bare inne i tvangsflyt-lista) helt til "Skal
// ha etter visning" er bekreftet - UANSETT om feltet har tekst eller ikke (rettet
// 2026-10-08: et unntak for tomt felt lot nettopp det glemmes videre, som er det hele
// poenget å hindre). Samme regel som tvangsflyt()-kravet i ordre-detalj.js.
function skalHaBadgeHTML(o) {
  if (o.utstyr?.skalHaBekreftet) return '';
  return statusPill('⚠ Utstyr ikke bekreftet', 'warn');
}
// Viser om ordren står i en flåte eller ikke, og hvilken - på selve ordrekortet (ikke
// bare inne i ordredetaljen), bedt om av Henrik 2026-09-17 for bedre oversikt i listene.
function flateKortHTML(o) {
  if (erKunEkstrautstyr(o)) return ''; // «Kun ekstrautstyr» (Henrik 2026-11-19): flåte er ikke med i ordren
  const f = o.flateId ? (S.flater||[]).find(x=>x.id===o.flateId) : null;
  return f ? statusPill('Flåte ' + (f.flatenummer ?? ''), 'info') : statusPill('Ingen flåte', 'neutral');
}

function dokStatusFarge(verdi) {
  if (verdi==='har') return {bg:'#052e1688', txt:'#86efac', border:'#22c55e'};
  if (verdi==='etterspurt') return {bg:'#42200688', txt:'#fef08a', border:'#facc15'};
  return {bg:'#450a0a88', txt:'#fca5a5', border:'#ef4444'}; // har_ikke
}
function dokStatusDropdown(ordreId, felt, verdi) {
  verdi = verdi || 'har_ikke';
  const f = dokStatusFarge(verdi);
  return `<select id="dokStatus_${felt}_${ordreId}" onchange="sf('${ordreId}','${felt}',this.value)" style="background:${f.bg};color:${f.txt};border:2px solid ${f.border};border-radius:10px;padding:7px 10px;font-size:13px;font-weight:700;cursor:pointer">
    <option value="har_ikke" ${verdi==='har_ikke'?'selected':''}>Har ikke</option>
    <option value="etterspurt" ${verdi==='etterspurt'?'selected':''}>Etterspurt</option>
    <option value="har" ${verdi==='har'?'selected':''}>Har</option>
  </select>`;
}
// COC/Fullmakt-pillen på kortet: samme faste toner som alle andre merker (statusPill), ikke dokStatusFarge (den er bare for nedtrekket i ordredetaljen).
function dokStatusPillHTML(label, verdi) {
  verdi = verdi || 'har_ikke';
  const kort = verdi==='har_ikke' ? 'Mangler' : (verdi==='etterspurt' ? 'Etterspurt' : 'OK');
  const tone = verdi==='har' ? 'ok' : (verdi==='etterspurt' ? 'warn' : 'bad');
  return statusPill(`${label}: ${kort}`, tone);
}
// Merkene på et ordrekort (bil-ordre), i fast rekkefølge, som piller i ÉN rad. Samme utvalg i alle tre kortene (Ordre-lista, Oversikt «Aktive» og
// «Ventende»: Henrik 2026-11-25, «alle tre stedene skal vise det samme»; før manglet COC/Fullmakt, hengerfeste og tvangsflyt på Oversikt).
// NÅR hvert merke vises er uendret (hver funksjon bestemmer det selv, også «kun ekstrautstyr»-reglene).
function ordreKortPillerHTML(o) {
  const kun = erKunEkstrautstyr(o);
  return [
    kun ? '' : dokStatusPillHTML('COC', o.coc),
    kun ? '' : dokStatusPillHTML('Fullmakt', o.fullmakt),
    flateKortHTML(o),
    portalBadgeHTML(o),
    kunEkstrautstyrBadgeHTML(o),
    bestiltFraktBadgeHTML(o),
    skalHaBadgeHTML(o),
  ].join('');
}
// Hele merke-blokken: pille-raden, tvangsflyt-stolpen rett under, og hengerfeste (pille + forhandler.nr + de to nedtrekkene) sist.
function ordreKortMerkerHTML(o) {
  const piller = ordreKortPillerHTML(o);
  const henger = hengerfesteKortHTML(o);
  return `<div style="display:flex;flex-direction:column;gap:8px">
    ${piller ? `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">${piller}</div>` : ''}
    ${tvangsflytBarHTML(o)}
    ${henger}
  </div>`;
}
// Biltilsynssted på kalenderlinjen (Ordre-lista og Oversikt-kortene) og kalenderkortene i ukekalenderen. «Kun ekstrautstyr» (Henrik 2026-11-19, «rydd alle»): Time på biltilsynet er ikke med i
// ordren, så et sted som står igjen i dataene skal ikke vises. Kalenderdato og -tid (der ordren ligger i kalenderen) vises som før.
function biltilsynStedVisning(o) { return erKunEkstrautstyr(o) ? '' : (o.tidBiltilsynetSted || ''); }
// Kompakt fremdriftsindikator for tvangsflyt-kravene på ordrekortene - samme
// krav som tvangsflyt(o) i ordre-detalj.js, bare vist som en rad segmenter i
// stedet for en full ✔/✕-liste, siden kortene har begrenset plass.
function tvangsflytBarHTML(o) {
  if (erLeveranse(o)) return '';
  // «Kun ekstrautstyr» har ett krav (Status er Hentet, tvangsflyt()) og får den vanlige stolpen («0 av 1 krav»), som i PDF-en (Henrik 2026-11-19: «Tvangsflyt 0/1»).
  // Før 2026-11-25 stod merket «KUN EKSTRAUTSTYR» her i stedet; det står nå i pille-raden på alle tre kortene (ordreKortPillerHTML).
  const tf = tvangsflyt(o);
  const oppfylt = tf.filter(t=>t.ok).length;
  const si = statusInfo(o.ordreStatus);
  const tallFarge = oppfylt===tf.length ? '#86efac' : oppfylt<Math.ceil(tf.length/2) ? '#fca5a5' : '#a1a1aa';
  return `<div onclick="event.stopPropagation()">
    <div class="small muted" style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-size:10px;letter-spacing:.06em;text-transform:uppercase">
      <span>Tvangsflyt</span><span style="font-weight:700;color:${tallFarge}">${oppfylt} av ${tf.length} krav</span>
    </div>
    <div style="display:flex;gap:4px;margin-top:4px">
      ${tf.map(t=>`<span title="${esc(t.lbl)}" style="flex:1;height:6px;border-radius:999px;background:${t.ok?si.border:'#27272a'}"></span>`).join('')}
    </div>
  </div>`;
}
// Vedtak er kun for admin å se/endre (bedt om av Henrik 2026-10-01) - samme mønster som
// fakturertKortHTML rett under.
function godkjentKortHTML(o) {
  if (!me || me.rolle !== 'admin') return '';
  if (o.kunEkstrautstyr === true) return ''; // «Kun ekstrautstyr» (Henrik 2026-11-19): ingen biltilsyn, så ingen Vedtak-avkrysning (inline: funksjonen lastes alene i enkelte tester)
  return `<label onclick="event.stopPropagation()" style="display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:${o.godkjentBiltilsyn?'#86efac':'#a1a1aa'};cursor:pointer;flex-shrink:0">
    Vedtak
    <input type="checkbox" ${o.godkjentBiltilsyn?'checked':''} onchange="toggleGodkjentBiltilsyn('${o.id}')" style="width:14px;height:14px;accent-color:#22c55e;cursor:pointer">
  </label>`;
}
// Fakturering er en admin-oppgave (samme sperre som Fakturering-kortet på selve ordresiden),
// så denne haken vises kun for admin - andre ansatte ser ingenting her.
function fakturertKortHTML(o) {
  if (!me || me.rolle !== 'admin') return '';
  return `<label onclick="event.stopPropagation()" style="display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:${o.fakturert?'#86efac':'#a1a1aa'};cursor:pointer;flex-shrink:0">
    Fakturert
    <input type="checkbox" ${o.fakturert?'checked':''} onchange="toggleFakturert('${o.id}')" style="width:14px;height:14px;accent-color:#22c55e;cursor:pointer">
  </label>`;
}

let _dragOrdre = null;
let _dragScrollRAF = null;
let _longPressTimer = null;
function dragOrdreStart(e, id) {
  if (e.button !== undefined && e.button !== 0) return;
  if (e.target.closest('button, select, input, a, textarea')) return;
  const startX = e.clientX, startY = e.clientY;
  const kortEl = e.target.closest('.drag-card');

  if (e.pointerType === 'touch') {
    // Vent på et lite trykk-og-hold før vi griper ordren, ellers blir
    // vanlig rulling i listen tolket som at man vil dra en ordre.
    const onEarlyMove = ev => { if (Math.hypot(ev.clientX-startX, ev.clientY-startY) > 10) cancelArm(); };
    const cancelArm = () => {
      clearTimeout(_longPressTimer);
      document.removeEventListener('pointermove', onEarlyMove);
      document.removeEventListener('pointerup', cancelArm);
    };
    document.addEventListener('pointermove', onEarlyMove);
    document.addEventListener('pointerup', cancelArm);
    _longPressTimer = setTimeout(() => { cancelArm(); armDrag(id, startX, startY, kortEl); }, 350);
  } else {
    e.preventDefault();
    armDrag(id, startX, startY, kortEl);
  }
}
function armDrag(id, startX, startY, kortEl) {
  _dragOrdre = { id, startX, startY, x: startX, y: startY, moved: false, ghostEl: null, kortEl };
  document.addEventListener('pointermove', dragOrdreMove);
  document.addEventListener('pointerup', dragOrdreEnd);
  _dragScrollRAF = setInterval(dragAutoScroll, 16);
}
function dragOrdreMove(e) {
  if (!_dragOrdre) return;
  e.preventDefault();
  _dragOrdre.x = e.clientX; _dragOrdre.y = e.clientY;
  const dx = e.clientX - _dragOrdre.startX, dy = e.clientY - _dragOrdre.startY;
  if (!_dragOrdre.moved && Math.hypot(dx, dy) > 8) {
    _dragOrdre.moved = true;
    const o = S.ordrer.find(x => x.id === _dragOrdre.id);
    const si = statusInfo(o?.ordreStatus);
    const g = document.createElement('div');
    g.className = 'drag-ghost';
    g.style.borderColor = si.border;
    g.style.background = si.bg;
    g.style.color = si.txt;
    g.textContent = '📅 ' + (o ? (erLeveranse(o) ? leveranseTittel(o) : ordreLabel(o)) : 'Ordre'); // textContent: en leveransetittel er fritekst og skal IKKE være HTML-escapet (ordreLabel esc()-er)
    document.body.appendChild(g);
    _dragOrdre.ghostEl = g;
    document.body.style.userSelect = 'none';
    _dragOrdre.kortEl?.classList.add('dragger');
  }
  if (_dragOrdre.moved) {
    _dragOrdre.ghostEl.style.left = e.clientX + 'px';
    _dragOrdre.ghostEl.style.top = e.clientY + 'px';
    document.querySelectorAll('.cal-slot.drag-over').forEach(s => s.classList.remove('drag-over'));
    const slot = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cal-slot');
    if (slot) slot.classList.add('drag-over');
  }
}
function dragAutoScroll() {
  if (!_dragOrdre || !_dragOrdre.moved) return;
  const EDGE = 90, MAX_SPEED = 16;
  const y = _dragOrdre.y, h = window.innerHeight;
  if (y < EDGE)          window.scrollBy(0, -MAX_SPEED * (1 - y / EDGE));
  else if (y > h - EDGE) window.scrollBy(0,  MAX_SPEED * (1 - (h - y) / EDGE));
}
function dragOrdreEnd(e) {
  document.removeEventListener('pointermove', dragOrdreMove);
  document.removeEventListener('pointerup', dragOrdreEnd);
  if (_dragScrollRAF) { clearInterval(_dragScrollRAF); _dragScrollRAF = null; }
  if (!_dragOrdre) return;
  const { id, moved, ghostEl, kortEl } = _dragOrdre;
  if (ghostEl) ghostEl.remove();
  kortEl?.classList.remove('dragger');
  document.body.style.userSelect = '';
  document.querySelectorAll('.cal-slot.drag-over').forEach(s => s.classList.remove('drag-over'));
  if (moved) {
    const slot = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cal-slot');
    const o = S.ordrer.find(x => x.id === id);
    if (slot && o && kalenderUtenAdminArk(o)) {
      // Leveranse eller «kun ekstrautstyr»: bare kalendertiden endres (målrettet skriving). «Sted» er Time på biltilsynet, som bare gjelder biler, og Admin-ark røres aldri (chassis.nr kan være samme som en bil).
      const dato = slot.dataset.dato, tid = slot.dataset.tid;
      const lovet = leveranseSettKalender(o, dato, tid, 'Flyttet til kalender (dra): ' + dato + ' ' + tid);
      renderAll();
      lovet.then(ok => { if (!ok) renderAll(); });
    } else if (slot && o) {
      o.kalenderDato = slot.dataset.dato;
      o.kalenderTid  = slot.dataset.tid;
      logChange(o, 'Flyttet til kalender (dra): ' + o.kalenderDato + ' ' + o.kalenderTid);
      save(id); renderAll();
      openKalenderStedModal(id);
    }
  }
  _dragOrdre = null;
}

let kalenderStedOrdreId = null;
// Steder brukt før på tvers av alle ordre (Time på biltilsynet-feltet), pluss noen faste
// grunnleggende forslag - bygges på nytt hver gang modalen åpnes, siden lista vokser etter
// hvert som flere ordre får satt et sted.
function kalenderStedForslag() {
  const faste = ['Skien', 'Drammen', 'Notodden', 'Tønsberg', 'Arendal'];
  const brukt = S.ordrer.map(o => (o.tidBiltilsynetSted||'').trim()).filter(Boolean);
  const alle = [...faste, ...brukt];
  const sett = new Map(); // case-ufølsom dedup, beholder først-sette skrivemåte
  alle.forEach(s => { const key = s.toLowerCase(); if (!sett.has(key)) sett.set(key, s); });
  return [...sett.values()].sort((a,b) => a.localeCompare(b,'no'));
}

// Åpnes rett etter at en ordre er dratt/sluppet i kalenderen - foreslår sted (samme felt
// som Time på biltilsynet) basert på steder brukt før, siden kalender-drag ellers ikke
// sier noe om HVOR bilen skal (bedt om av brukeren 2026-09-02).
function openKalenderStedModal(id) {
  kalenderStedOrdreId = id;
  const o = S.ordrer.find(x => x.id === id);
  document.getElementById('kalStedInput').value = o?.tidBiltilsynetSted || '';
  renderKalStedForslag();
  openModal('kalenderSted');
}
// Egen forslagsliste (klikkbare "chips") i stedet for nettleserens innebygde <datalist> -
// datalist har vist seg upålitelig på tvers av nettlesere/mobil (spesielt iPhone, der
// forslagene ofte ikke vises i det hele tatt) - bygges på nytt for hvert tastetrykk,
// filtrert på det som allerede er skrevet, som en enkel type-ahead.
// brukFilter=false (standard - ved åpning/fokus) viser HELE lista uansett hva feltet
// allerede inneholder (f.eks. forhåndsutfylt fra et sted satt fra før) - filtrerer man
// alltid ned til det som står der fra start, blir resten av forslagene usynlige helt
// til feltet tømmes manuelt først. Kun selve tastetrykk (oninput) skal faktisk filtrere.
function renderKalStedForslag(brukFilter) {
  const el = document.getElementById('kalStedForslagListe');
  if (!el) return;
  const sokTekst = brukFilter ? (document.getElementById('kalStedInput')?.value || '').toLowerCase().trim() : '';
  const forslag = kalenderStedForslag().filter(s => !sokTekst || s.toLowerCase().includes(sokTekst));
  el.innerHTML = forslag.map(s => `<button type="button" class="btn sm" style="padding:4px 10px;font-size:12px" onclick="velgKalSted('${esc(s).replace(/'/g,"\\'")}')">${esc(s)}</button>`).join('') || '<span class="small muted">Ingen tidligere steder matcher</span>';
}
function velgKalSted(sted) {
  document.getElementById('kalStedInput').value = sted;
  renderKalStedForslag();
}
// Time på biltilsynet for en bil-ordre UTEN chassis.nr (Admin-ark kan ikke kobles, se bekreftKalenderSted,
// fjernFraKalender og bekreftFlytt). save() skriver IKKE tid_biltilsynet* (ordreToDb har dem ikke), så før
// 2026-11-30 ble en slik time aldri lagret i databasen (borte etter F5, og ingen påminnelse), og varslet-
// flaggene ble aldri nullstilt. Målrettet update som adminArkLagreFelter(): de tre feltene pluss BEGGE
// varslet-flaggene til false, så en ny/flyttet time gir et friskt varsel N min før og kvelden før.
// Flaggene skrives bevisst ALDRI via save()/ordreToDb: en gammel lokal kopi ville da kunne sette et flagg
// cron nettopp satte til true tilbake til false, og gi samme push to ganger.
async function lagreBiltilsynTidPaaOrdre(o) {
  const oppdatering = {
    tid_biltilsynet: o.tidBiltilsynet || null,
    tid_biltilsynet_tid: o.tidBiltilsynetTid || null,
    tid_biltilsynet_sted: o.tidBiltilsynetSted || '',
    biltilsyn_varslet: false,
    biltilsyn_kveld_varslet: false
  };
  ignorerRealtimeFor.add(o.id);
  setTimeout(()=>ignorerRealtimeFor.delete(o.id), 10000);
  const { error } = await db.from('ordrer').update(oppdatering).eq('id', o.id);
  if (error) {
    console.error('Kunne ikke lagre time på biltilsynet på ordre:', error.message);
    visToast('Kunne ikke lagre time på biltilsynet: ' + error.message);
    return false;
  }
  return true;
}
async function bekreftKalenderSted() {
  const o = S.ordrer.find(x => x.id === kalenderStedOrdreId); if (!o) return;
  const sted = document.getElementById('kalStedInput').value.trim();
  if (o.chassis) {
    // Gjenbruker adminArkLagreFelter() (samme funksjon Admin-ark-cellene selv bruker) -
    // den finner/oppretter riktig admin_ark-rad OG speiler tid_biltilsynet/
    // tid_biltilsynet_tid/tid_biltilsynet_sted + kalender_dato/kalender_tid tilbake til
    // selve ordren, se kommentaren i admin-ark.js. Kalenderens dato/tid (allerede satt
    // av selve draget) sendes inn som Time bekreftet sin dato/tid, slik at en time satt
    // via dra-og-slipp i Oversikten blir identisk med én satt i Admin-arket - synlig og
    // redigerbar begge steder (bedt om av brukeren 2026-09-02).
    await adminArkLagreFelter({chassisNr: o.chassis, _erOrdre: true}, {
      timeBekreftet: o.kalenderDato || '',
      timeBekreftetTid: o.kalenderTid || '',
      timeBekreftetSted: sted
    });
  } else {
    // Ingen chassis.nr utfylt ennå - adminArkLagreFelter() sitt gjenoppslag av ordren
    // (samsvarerChassis) feiler STILLE når chassis er tomt (krever ikke-tomme verdier
    // på begge sider), som gjorde at verken ordren eller Admin-arket faktisk ble
    // oppdatert for slike ordre. Setter feltene direkte på ordren i stedet - Admin-
    // arket kan uansett ikke kobles til uten et chassis.nr å matche mot.
    o.tidBiltilsynet = o.kalenderDato || '';
    o.tidBiltilsynetTid = o.kalenderTid || '';
    o.tidBiltilsynetSted = sted;
    logChange(o, 'Time på biltilsynet satt fra kalender: ' + o.tidBiltilsynet + ' ' + o.tidBiltilsynetTid + (sted?' '+sted:''));
    save(o.id);
    await lagreBiltilsynTidPaaOrdre(o);
    visToast('Sted lagret på ordren. Legg til chassis.nr for at det også skal vises i Admin-arket.');
  }
  renderAll();
  if (activeOrdreId===kalenderStedOrdreId) buildOrdreDetail();
  if (document.getElementById('admin')?.classList.contains('active')) renderAdminArk();
  closeModal('kalenderSted');
}

let _openCalMenu = null;
function toggleCalMenu(id) {
  const el = document.getElementById('calMenu_'+id);
  if (!el) return;
  const isOpen = el.style.display !== 'none';
  closeCalMenu();
  if (!isOpen) { el.style.display = 'block'; _openCalMenu = id; }
}
function closeCalMenu() {
  if (_openCalMenu) {
    const el = document.getElementById('calMenu_'+_openCalMenu);
    if (el) el.style.display = 'none';
    _openCalMenu = null;
  }
}
document.addEventListener('click', closeCalMenu);

// Må også tømme "Time på biltilsynet"-feltene på selve ordren (og Admin-arkets Time
// bekreftet, om ordren har chassis) - ikke bare kalenderDato/kalenderTid. Disse speiler
// hverandre begge veier (se adminArkLagreFelter() i admin-ark.js og bekreftKalenderSted()
// over), så å bare tømme kalender-feltene her lot den gamle datoen bli stående igjen i
// Admin-arket/på ordren, som kunne speile den tilbake til kalenderen senere (rapportert av
// Henrik: datoen "ble liggende" etter fjerning).
async function fjernFraKalender(id) {
  const o = S.ordrer.find(x => x.id === id); if (!o) return;
  if (kalenderUtenAdminArk(o)) {
    // Leveranse eller «kun ekstrautstyr»: bare kalendertiden fjernes. Chassis.nr kan være samme som en bil, så Admin-ark røres ikke.
    const ok = await leveranseSettKalender(o, '', '', 'Fjernet fra kalender');
    renderOversikt();
    if (activeOrdreId === id) buildOrdreDetail();
    if (ok) visToast(`${ordreLabelFullTekst(o)} tatt ut av kalenderen`); // toasten bruker textContent: rå tittel (leveransetittel for en leveranse)
    return;
  }
  logChange(o, 'Fjernet fra kalender');
  if (o.chassis) {
    await adminArkLagreFelter({chassisNr: o.chassis, _erOrdre: true}, {
      timeBekreftet: '', timeBekreftetTid: '', timeBekreftetSted: ''
    });
  } else {
    o.kalenderDato = ''; o.kalenderTid = '';
    o.tidBiltilsynet = ''; o.tidBiltilsynetTid = ''; o.tidBiltilsynetSted = '';
    save(id);
    await lagreBiltilsynTidPaaOrdre(o);
  }
  renderOversikt();
  if (activeOrdreId === id) buildOrdreDetail();
  if (document.getElementById('admin')?.classList.contains('active')) renderAdminArk();
  visToast(`${ordreLabel(o)} tatt ut av kalenderen`);
}

function openFlyttKalender(id) {
  flyttOrdreId = id;
  const o = S.ordrer.find(x => x.id === id);
  if (o && o.kalenderDato) {
    document.getElementById('fl_dato').value = o.kalenderDato;
    document.getElementById('fl_tid').value  = o.kalenderTid || '09:00';
  }
  openModal('flytt');
}

