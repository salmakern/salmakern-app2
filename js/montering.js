// ════════════════════════════════════════════════════
// MONTERINGSVEILEDNINGER (2026-11-23, Henrik: ansatte skal kunne se hvordan ting
// er montert/satt sammen under en ombygging - per modell, bilder + tekst)
// ════════════════════════════════════════════════════
// Hører hjemme i SALMAKERN-APPEN selv (ikke Forhandlerportalen) - dette er for Telemark
// Salmakerverksteds EGNE ansatte som allerede bruker denne appen daglig, ikke for
// forhandlerne. Egen fane «Montering» (synlig for alle innloggede, admin ser
// redigeringsknapper) + en snarvei rett fra ordredetaljen («Montering»-kortet, se
// monteringKortHTML() under) som åpner veiledningen(e) som matcher ordrens modell.
//
// Datastruktur (speiler utstyr_maler/lager_oppskrifter-mønsteret, se CLAUDE.md "Etablerte
// mønstre" og js/ansatte-utstyr.js): ÉN jsonb-liste i den samme singleton-raden
// innstillinger (id=1), kolonne monteringsveiledninger (migrasjon
// supabase/migrations/20261123100000_monteringsveiledninger.sql - kjørt, bekreftet 2026-11-28;
// skrives via RPC-en lagre_monteringsveiledninger fra 20261128100000_tillat_tom_liste_markering.sql,
// se filene for rollback/rekkefølge). Lagres med en EGEN, MÅLRETTET skriving (saveMontering-
// sveiledninger() under) - ALDRI via den generelle saveInnstillinger() i ansatte-
// utstyr.js - av nøyaktig samme grunn som saveGPS()/saveDagensPin()/saveTimesatsKr() der:
// en annen admins nylig lagrede veiledning skal aldri kunne overskrives av en utdatert
// lokal kopi fra en helt urelatert lagring et annet sted i appen.
//
// Hver veiledning:
//   { id: 'mv<nr>', modell: 'KIA EV9', tittel: 'Standard ombygging' (valgfri undertittel,
//     f.eks. flere veiledninger for samme modell - "Standard" vs. "180 graders seter"),
//     steg: [ { tittel, tekst, bilder: [url, ...], video: null } ],
//     oppdatertAv, oppdatertAt }
// `modell` er FRI TEKST matchet mot ordrens merke+modell med nøyaktig samme to-veis
// delstreng-matching som oppskriftMatcherOrdre() (js/lager.js) bruker for lager-
// oppskrifter - se monteringMatcherOrdre() under.
// `video` er et RESERVERT felt for hvert steg - IKKE i bruk ennå (ingen opplasting, ingen
// visning). Scaffold for en senere video-visning Henrik ikke har tatt stilling til ennå
// (bedt om å IKKE bygge video-opplasting i denne omgang) - strukturen tåler at feltet
// fylles inn senere uten en ny migrasjon.
//
// Bilder lagres i SAMME Storage-bøtte som ordre-bilder ('bilder', allerede i FIL_BOTTER i
// core.js og dermed dekket av de signerte fil-lenkene - se CLAUDE.md "Filer i Storage
// vises via signerte lenker"), under en egen sti `monteringsveiledning/<veiledning-id>/...`
// som ikke overlapper med noen ordre-id. Viser/åpner dem ALLTID via filBildeAttr()/
// openLightbox() - ALDRI en rå src/href til den lagrede (offentlige) adressen.
//
// Admin-only: opprette/redigere/slette veiledninger og steg, laste opp/slette bilder.
// Alle innloggede ansatte: lese (fane «Montering» + snarveien fra ordredetaljen).
// Dette er en UI-begrensning (samme nivå som utstyr-maler/drivstoff-satser) - selve RLS-en
// på `innstillinger` lar alle innloggede skrive (se CLAUDE.md "Kort PIN kan ikke finnes...":
// "Fortsatt åpent: alle innloggede ansatte ... har full tilgang (også sletting) til
// innstillinger"), ingen ny eller strammere regel innføres her.
//
// Rører ALDRI fakturering/Fiken/produktnummer/priser - ren tekst+bilde-referanse.

let monteringAktivId = null; // veiledning-id åpen i detaljvisningen, null = listevisning

// Escaper for FRI TEKST som skal inn i en onclick-streng (bakstrek FØRST - ellers dobles
// den neste runde - så apostrof, linjeskift blir mellomrom). Samme mønster/begrunnelse som
// _onclickStr i js/skal-paa-bilen.js: den eldre konvensjonen esc(x).replace(/'/g,"\\'")
// rører ALDRI bakstrek, og en modelltekst som tilfeldigvis slutter på "\" ga der SyntaxError
// (dødt knapp) eller verre (se CLAUDE.md "KIA EV9: 180-spørsmål og dørbeskyttere").
// Brukt KUN når fri tekst (f.eks. ordrens merke+modell) må med i en onclick-streng - id-er
// (veiledning-id, steg-indeks) er alltid trygge å sette inn direkte.
function _mvOnclickStr(s) { return esc(String(s == null ? '' : s)).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]+/g, ' '); }

// ────────────────────────────────────────────────
// LAGRING
// ────────────────────────────────────────────────
// Målrettet update av KUN denne kolonnen - se fil-headeren over for hvorfor (saveGPS()-
// mønsteret). ignorerRealtimeInnstillinger/-Timer er delt med resten av innstillinger-
// lagringen (definert i core.js), samme 10-sekunders vindu som de andre målrettede
// lagringene bruker for å unngå å behandle sin egen skriving som en ekstern endring.
function saveMonteringsveiledninger() {
  planleggLocalSpeiling();
  if (!db) return;
  ignorerRealtimeInnstillinger = true;
  clearTimeout(ignorerRealtimeInnstillingerTimer);
  ignorerRealtimeInnstillingerTimer = setTimeout(() => { ignorerRealtimeInnstillinger = false; }, 10000);
  // Via RPC (migrasjon 20261128100000_tillat_tom_liste_markering.sql), ikke en direkte update:
  // beskyttelsestriggeren på innstillinger reverserte ellers STILLE en lagring som sletter den
  // SISTE veiledningen (ikke-tom -> tom liste). RPC-en setter markeringen app.tillat_tom_liste.
  db.rpc('lagre_monteringsveiledninger', { p_liste: S.monteringsveiledninger || [] })
    .then(r => { if (r.error) console.error('Monteringsveiledning-lagring feil:', r.error.message); });
}
function monteringMerkOppdatert(g) {
  g.oppdatertAv = (me && me.navn) || g.oppdatertAv || '';
  g.oppdatertAt = new Date().toISOString();
}

// ────────────────────────────────────────────────
// MATCHING MOT EN ORDRE (samme to-veis delstreng-mønster som oppskriftMatcherOrdre() i
// js/lager.js - en veiledning med modell="EV9" matcher en ordre med merke+modell
// "KIA EV9", og omvendt)
// ────────────────────────────────────────────────
function monteringMatcherOrdre(g, o) {
  if (!g || !g.modell) return false;
  const ordreTekst = (typeof merkeModell === 'function' ? merkeModell(o) : `${o.merke || ''} ${o.modell || ''}`.trim()).toLowerCase();
  if (!ordreTekst) return false;
  const mv = String(g.modell).toLowerCase();
  return ordreTekst.includes(mv) || mv.includes(ordreTekst);
}
function monteringForOrdre(o) {
  return (S.monteringsveiledninger || []).filter(g => monteringMatcherOrdre(g, o))
    .sort((a, b) => (a.tittel || '').localeCompare(b.tittel || '', 'no'));
}

// Kortet i ordredetaljen (buildOrdreDetail, js/ordre-detalj.js) - snarvei rett til
// veiledningen(e) som matcher DENNE bilens modell, uten å måtte lete i «Montering»-fanen
// selv. Admin får i tillegg en snarvei til å opprette én for modellen hvis ingen finnes.
function monteringKortHTML(o) {
  const erAdmin = me && me.rolle === 'admin';
  const treff = monteringForOrdre(o);
  const modellTekst = (typeof merkeModell === 'function' ? merkeModell(o) : `${o.merke || ''} ${o.modell || ''}`.trim());
  return `<div class="card">
    <div class="h">Monteringsveiledning</div>
    ${treff.length
      ? `<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">${treff.map(g => `
          <button class="btn sm" style="text-align:left" onclick="apneMonteringFraOrdre('${g.id}')">📖 ${esc(g.modell)}${g.tittel ? ' – ' + esc(g.tittel) : ''}</button>`).join('')}</div>`
      : `<div class="muted small" style="margin-top:6px">Ingen monteringsveiledning registrert${modellTekst ? ' for ' + esc(modellTekst) : ''} ennå.</div>`}
    ${erAdmin && !treff.length && modellTekst ? `<button class="btn sm" style="margin-top:8px;width:100%" onclick="apneNyMonteringModal('${_mvOnclickStr(modellTekst)}')">+ Opprett veiledning for ${esc(modellTekst)}</button>` : ''}
  </div>`;
}
// Bytter til fanen «Montering» og åpner akkurat denne veiledningen - samme teknikk som
// lager.js/arkiv-mer.js bruker for å hoppe til en annen fane programmatisk (showPage med
// fanens id-element som "knapp", siden det ikke finnes noe ekte klikk å sende med).
function apneMonteringFraOrdre(id) {
  const fane = document.getElementById('monteringTab');
  if (typeof showPage === 'function' && fane) showPage('montering', fane);
  apneMontering(id);
}

// ────────────────────────────────────────────────
// SIDE-ROUTING (fanen «Montering»)
// ────────────────────────────────────────────────
function renderMontering() {
  if (monteringAktivId) renderMonteringDetalj(); else renderMonteringListe();
}
function apneMontering(id) {
  monteringAktivId = id;
  const listeView = document.getElementById('monteringListeView');
  const detaljView = document.getElementById('monteringDetaljView');
  if (listeView) listeView.style.display = 'none';
  if (detaljView) detaljView.style.display = 'block';
  renderMonteringDetalj();
  window.scrollTo(0, 0);
}
function tilbakeMonteringListe() {
  monteringAktivId = null;
  const listeView = document.getElementById('monteringListeView');
  const detaljView = document.getElementById('monteringDetaljView');
  if (detaljView) detaljView.style.display = 'none';
  if (listeView) listeView.style.display = 'block';
  renderMonteringListe();
}

function renderMonteringModellDatalist() {
  const el = document.getElementById('monteringModellDatalist'); if (!el) return;
  el.innerHTML = (typeof alleKjenteModeller === 'function' ? alleKjenteModeller() : []).map(m => `<option value="${esc(m)}">`).join('');
}

function renderMonteringListe() {
  const el = document.getElementById('monteringListe'); if (!el) return;
  const erAdmin = me && me.rolle === 'admin';
  const btnWrap = document.getElementById('monteringNyBtnWrap');
  if (btnWrap) btnWrap.innerHTML = erAdmin ? `<button class="btn red" onclick="apneNyMonteringModal()">+ Ny veiledning</button>` : '';
  renderMonteringModellDatalist();
  // Ikke overskriv søkefeltet mens det er fokusert (samme hensyn som lagerSokInput/ordreSok).
  const sokEl = document.getElementById('monteringSokInput');
  const sok = (sokEl?.value || '').toLowerCase().trim();
  const alle = S.monteringsveiledninger || [];
  const liste = alle
    .filter(g => !sok || String(g.modell || '').toLowerCase().includes(sok) || String(g.tittel || '').toLowerCase().includes(sok))
    .sort((a, b) => String(a.modell || '').localeCompare(String(b.modell || ''), 'no') || String(a.tittel || '').localeCompare(String(b.tittel || ''), 'no'));
  if (!liste.length) {
    el.innerHTML = `<div class="muted small">${alle.length ? 'Ingen treff' : 'Ingen monteringsveiledninger registrert ennå' + (erAdmin ? ' - trykk «+ Ny veiledning» over' : '')}</div>`;
    return;
  }
  el.innerHTML = `<div class="grid g3">${liste.map(g => {
    const forsteBilde = (g.steg || []).flatMap(s => s.bilder || [])[0];
    const antallSteg = (g.steg || []).length;
    return `<div class="card" style="cursor:pointer;padding:0;overflow:hidden" onclick="apneMontering('${g.id}')">
      ${forsteBilde
        ? `<div style="aspect-ratio:16/9;overflow:hidden;background:#0f0f12"><img ${filBildeAttr(forsteBilde)} style="width:100%;height:100%;object-fit:cover;display:block"></div>`
        : `<div style="aspect-ratio:16/9;background:#0f0f12;display:flex;align-items:center;justify-content:center;font-size:28px">📖</div>`}
      <div style="padding:12px">
        <div style="font-weight:700">${esc(g.modell)}</div>
        ${g.tittel ? `<div class="muted small" style="margin-top:2px">${esc(g.tittel)}</div>` : ''}
        <div class="muted small" style="margin-top:4px">${antallSteg} steg</div>
      </div>
    </div>`;
  }).join('')}</div>`;
}

function renderMonteringDetalj() {
  const el = document.getElementById('monteringDetaljInnhold'); if (!el) return;
  const g = (S.monteringsveiledninger || []).find(x => x.id === monteringAktivId);
  if (!g) { tilbakeMonteringListe(); return; }
  const erAdmin = me && me.rolle === 'admin';
  const steg = g.steg || [];
  el.innerHTML = `
    <div class="card">
      <div class="row" style="align-items:flex-start;flex-wrap:wrap;gap:8px">
        <div style="min-width:0">
          <div class="h">${esc(g.modell)}</div>
          ${g.tittel ? `<div class="muted small" style="margin-top:2px">${esc(g.tittel)}</div>` : ''}
          ${g.oppdatertAv ? `<div class="muted small" style="margin-top:6px">Sist oppdatert av ${esc(g.oppdatertAv)}${g.oppdatertAt ? ' · ' + fmtDatoKort(String(g.oppdatertAt).slice(0, 10)) : ''}</div>` : ''}
        </div>
        ${erAdmin ? `<div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn sm" onclick="apneRedigerMonteringInfoModal('${g.id}')">✎ Rediger</button>
          <button class="btn sm" style="background:#3f0000;border-color:#7f1d1d;color:#fca5a5" onclick="slettMontering('${g.id}')">🗑 Slett</button>
        </div>` : ''}
      </div>
    </div>
    ${steg.length
      ? steg.map((s, i) => erAdmin ? monteringStegAdminHTML(g, s, i, steg.length) : monteringStegVisHTML(g, s, i)).join('')
      : `<div class="card"><div class="muted small">Ingen steg lagt til ennå${erAdmin ? ' - trykk «+ Nytt steg» under' : '.'}</div></div>`}
    ${erAdmin ? `<button class="btn sm" style="width:100%" onclick="leggTilMonteringSteg('${g.id}')">+ Nytt steg</button>` : ''}
  `;
}

// Lesevisning (alle ansatte) - rent informativ, ingen redigerbare felt.
function monteringStegVisHTML(g, s, i) {
  const bilder = s.bilder || [];
  return `<div class="card" style="margin-bottom:10px">
    <div class="h" style="font-size:15px">Steg ${i + 1}${s.tittel ? ': ' + esc(s.tittel) : ''}</div>
    ${s.tekst ? `<div class="small" style="margin-top:6px;white-space:pre-wrap">${esc(s.tekst)}</div>` : ''}
    ${bilder.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin-top:10px">
      ${bilder.map((url, bi) => `<div class="photo-box" style="cursor:zoom-in" onclick="openLightbox('mvimg_${g.id}_${i}_${bi}')"><img id="mvimg_${g.id}_${i}_${bi}" ${filBildeAttr(url)}></div>`).join('')}
    </div>` : ''}
  </div>`;
}

// Redigeringsvisning (admin) - tittel/tekst som felt, bilder med slett-knapp + opplasting,
// pluss flytt opp/ned og fjern steg. ▲▼ gjenbruker samme idé som "endrer rekkefølgen i
// kategorien" i js/lager.js (kategoriDetalj).
function monteringStegAdminHTML(g, s, i, antall) {
  const bilder = s.bilder || [];
  return `<div class="card" style="margin-bottom:10px">
    <div class="row" style="align-items:flex-start;gap:8px;flex-wrap:wrap">
      <div class="felt-wrap" style="flex:1;min-width:180px">
        <label>Steg ${i + 1}: Tittel</label>
        <input value="${esc(s.tittel || '')}" onchange="settMonteringStegFelt('${g.id}',${i},'tittel',this.value)">
      </div>
      <div style="display:flex;gap:4px;flex-shrink:0;align-self:flex-end;padding-bottom:4px">
        ${i > 0 ? `<button class="btn sm" onclick="flyttMonteringSteg('${g.id}',${i},-1)" title="Flytt opp">▲</button>` : ''}
        ${i < antall - 1 ? `<button class="btn sm" onclick="flyttMonteringSteg('${g.id}',${i},1)" title="Flytt ned">▼</button>` : ''}
        <button class="btn sm" style="background:#3f0000;border-color:#7f1d1d;color:#fca5a5" onclick="fjernMonteringSteg('${g.id}',${i})" title="Fjern steg">✕</button>
      </div>
    </div>
    <div class="felt-wrap" style="margin-top:8px">
      <label>Beskrivelse</label>
      <textarea rows="3" onchange="settMonteringStegFelt('${g.id}',${i},'tekst',this.value)">${esc(s.tekst || '')}</textarea>
    </div>
    <div class="small muted" style="margin-top:10px">Bilder</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(90px,1fr));gap:8px;margin-top:6px">
      ${bilder.map((url, bi) => `<div class="photo-box" onclick="openLightbox('mvimg_${g.id}_${i}_${bi}')">
          <img id="mvimg_${g.id}_${i}_${bi}" ${filBildeAttr(url)}>
          <div class="hover-del" onclick="event.stopPropagation()">
            <button onclick="slettMonteringBilde('${g.id}',${i},${bi})" title="Slett">🗑</button>
          </div>
        </div>`).join('')}
      <label class="photo-box" style="cursor:pointer">
        <div style="font-size:22px">📷</div><div>+ Bilde</div>
        <input type="file" accept="image/*" multiple style="display:none" onchange="lastOppMonteringBilde(event,'${g.id}',${i})">
      </label>
    </div>
    <div class="muted small" style="margin-top:8px">🎥 Video kan legges til her senere (ikke bygget ennå)</div>
  </div>`;
}

// ────────────────────────────────────────────────
// ADMIN: OPPRETT/REDIGER/SLETT VEILEDNING
// ────────────────────────────────────────────────
function apneNyMonteringModal(forhandsvalgtModell) {
  ['mvEditId', 'mvModell', 'mvTittel'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
  const tittelLbl = document.getElementById('mvTittelLabel'); if (tittelLbl) tittelLbl.textContent = 'Ny monteringsveiledning';
  if (forhandsvalgtModell) { const m = document.getElementById('mvModell'); if (m) m.value = forhandsvalgtModell; }
  renderMonteringModellDatalist();
  openModal('nyMontering');
}
function apneRedigerMonteringInfoModal(id) {
  const g = (S.monteringsveiledninger || []).find(x => String(x.id) === String(id)); if (!g) return;
  document.getElementById('mvEditId').value = g.id;
  document.getElementById('mvModell').value = g.modell || '';
  document.getElementById('mvTittel').value = g.tittel || '';
  const tittelLbl = document.getElementById('mvTittelLabel'); if (tittelLbl) tittelLbl.textContent = 'Rediger veiledning';
  renderMonteringModellDatalist();
  openModal('nyMontering');
}
function lagreMonteringInfo() {
  const modell = (document.getElementById('mvModell').value || '').trim();
  const tittel = (document.getElementById('mvTittel').value || '').trim();
  const editId = document.getElementById('mvEditId').value;
  if (!modell) { alert('Modell er påkrevd'); return; }
  S.monteringsveiledninger = S.monteringsveiledninger || [];
  if (editId) {
    const g = S.monteringsveiledninger.find(x => String(x.id) === String(editId));
    if (!g) { closeModal('nyMontering'); return; }
    g.modell = modell; g.tittel = tittel;
    monteringMerkOppdatert(g);
    saveMonteringsveiledninger();
    closeModal('nyMontering');
    renderMonteringDetalj();
  } else {
    const g = { id: 'mv' + (++S.nextId), modell, tittel, steg: [] };
    monteringMerkOppdatert(g);
    S.monteringsveiledninger.push(g);
    saveMonteringsveiledninger();
    closeModal('nyMontering');
    apneMontering(g.id);
  }
}
async function slettMontering(id) {
  const g = (S.monteringsveiledninger || []).find(x => x.id === id); if (!g) return;
  if (!confirm(`Slette monteringsveiledningen for «${g.modell}»${g.tittel ? ' (' + g.tittel + ')' : ''}? Dette kan ikke angres.`)) return;
  await slettMonteringStorageFiler(id);
  S.monteringsveiledninger = (S.monteringsveiledninger || []).filter(x => x.id !== id);
  saveMonteringsveiledninger();
  tilbakeMonteringListe();
}
// Best-effort opprydding av bildene i Storage når hele veiledningen slettes - samme
// list-så-remove-mønster som slettOrdreStorageFiler() i ordre-diverse.js. Feiler
// listingen/slettingen (uten nett, midlertidig Storage-feil), slettes likevel selve
// veiledningen fra listen - bilder som blir liggende igjen i Storage er en kostnad å ta
// opp senere, ikke en grunn til å nekte sletting av selve veiledningen.
async function slettMonteringStorageFiler(guideId) {
  if (!db) return;
  try {
    const { data: filer, error } = await db.storage.from('bilder').list(`monteringsveiledning/${guideId}`);
    if (error || !filer?.length) return;
    const { error: rmErr } = await db.storage.from('bilder').remove(filer.map(f => `monteringsveiledning/${guideId}/${f.name}`));
    if (rmErr) console.warn('Kunne ikke slette monteringsbilder for', guideId, ':', rmErr.message);
  } catch (e) { console.warn('Feil ved sletting av monteringsbilder:', e); }
}

// ────────────────────────────────────────────────
// ADMIN: STEG
// ────────────────────────────────────────────────
function leggTilMonteringSteg(guideId) {
  const g = (S.monteringsveiledninger || []).find(x => x.id === guideId); if (!g) return;
  g.steg = g.steg || [];
  // video: reservert felt for en senere video-visning, se fil-headeren - ikke i bruk ennå.
  g.steg.push({ tittel: '', tekst: '', bilder: [], video: null });
  monteringMerkOppdatert(g);
  saveMonteringsveiledninger();
  renderMonteringDetalj();
}
async function fjernMonteringSteg(guideId, idx) {
  const g = (S.monteringsveiledninger || []).find(x => x.id === guideId); if (!g || !g.steg?.[idx]) return;
  if (!confirm('Fjerne dette steget? Bildene i steget slettes også.')) return;
  const steg = g.steg[idx];
  if (db) {
    for (const url of (steg.bilder || [])) {
      const filnavn = String(url).split('/bilder/')[1];
      if (filnavn) { try { await db.storage.from('bilder').remove([filnavn]); } catch (e) { console.warn('Kunne ikke slette monteringsbilde:', e); } }
    }
  }
  g.steg.splice(idx, 1);
  monteringMerkOppdatert(g);
  saveMonteringsveiledninger();
  renderMonteringDetalj();
}
function flyttMonteringSteg(guideId, idx, retning) {
  const g = (S.monteringsveiledninger || []).find(x => x.id === guideId); if (!g || !g.steg) return;
  const nyIdx = idx + retning;
  if (nyIdx < 0 || nyIdx >= g.steg.length) return;
  const tmp = g.steg[idx]; g.steg[idx] = g.steg[nyIdx]; g.steg[nyIdx] = tmp;
  monteringMerkOppdatert(g);
  saveMonteringsveiledninger();
  renderMonteringDetalj();
}
function settMonteringStegFelt(guideId, idx, felt, verdi) {
  const g = (S.monteringsveiledninger || []).find(x => x.id === guideId); if (!g || !g.steg?.[idx]) return;
  g.steg[idx][felt] = verdi;
  monteringMerkOppdatert(g);
  saveMonteringsveiledninger();
  // Ingen full re-rendering her - onchange fyrer først når feltet mister fokus (samme
  // hensyn som sf() på ordredetaljens tekstfelt), og ingenting annet på siden trenger å
  // oppdateres med en gang.
}

// Opplasting av bilde(r) til ett steg - samme komprimerings-/bøtte-mønster som
// lastOppFoto()/lastOppBildeManglendeDel() i ordre-diverse.js, men uten base64-fallback:
// dette er admin-only referansemateriale (ikke en ordre som MÅ lagres et sted), og en
// base64-kopi i en jsonb-kolonne alle ansatte laster ned ville blåst opp innstillinger-
// raden unødig. Feiler opplastingen, vises en toast og admin kan prøve igjen når nettet er
// tilbake - ingenting skrives.
async function lastOppMonteringBilde(e, guideId, idx) {
  const files = Array.from(e?.target?.files || []);
  if (!files.length) return;
  const g = (S.monteringsveiledninger || []).find(x => x.id === guideId);
  if (!g || !g.steg?.[idx]) { if (e?.target) e.target.value = ''; return; }
  const steg = g.steg[idx];
  steg.bilder = steg.bilder || [];
  let lastetOpp = 0;
  for (const file of files) {
    if (!db) { visToast('Ikke koblet til Supabase - kan ikke laste opp bilde'); break; }
    try {
      const komprimert = await komprimer(file, 1600, 0.82);
      const filnavn = `monteringsveiledning/${guideId}/${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await db.storage.from('bilder').upload(filnavn, komprimert, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
      if (error) { console.warn('Storage feil (monteringsbilde):', error.message); visToast('Opplasting feilet: ' + error.message); continue; }
      const { data } = db.storage.from('bilder').getPublicUrl(filnavn);
      steg.bilder.push(data.publicUrl);
      lastetOpp++;
    } catch (err) { console.warn('Storage unntak (monteringsbilde):', err); visToast('Opplasting feilet'); }
  }
  if (e?.target) e.target.value = '';
  if (lastetOpp) {
    monteringMerkOppdatert(g);
    saveMonteringsveiledninger();
  }
  renderMonteringDetalj();
}
async function slettMonteringBilde(guideId, idx, bildeIdx) {
  const g = (S.monteringsveiledninger || []).find(x => x.id === guideId); if (!g || !g.steg?.[idx]) return;
  const steg = g.steg[idx];
  const url = (steg.bilder || [])[bildeIdx]; if (url == null) return;
  if (db && String(url).startsWith('http')) {
    const filnavn = String(url).split('/bilder/')[1];
    if (filnavn) { try { await db.storage.from('bilder').remove([filnavn]); } catch (e) { console.warn('Kunne ikke slette monteringsbilde:', e); } }
  }
  steg.bilder = steg.bilder.filter((_, i) => i !== bildeIdx);
  monteringMerkOppdatert(g);
  saveMonteringsveiledninger();
  renderMonteringDetalj();
}
