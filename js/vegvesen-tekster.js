// ════════════════════════════════════════════════════
// REDIGER VEGVESEN-TEKSTER (2026-12-18) — admin-only side for å overstyre ordlyden i
// Fabrikantattestens krav-tabell per modell (trinn 1 av «redigerbare Vegvesen-tekster»,
// se CLAUDE.md). Egenerklæring-avsnittene er IKKE koblet til denne siden ennå.
//
// All logikk for HVA som faktisk overstyres (vegvesenTekstOverride/fabKravCelle, og selve
// F7-filtreringen for Brukt Kjøretøy) ligger i js/vegvesen-dokumenter.js - denne filen er
// BARE admin-grensesnittet (vise/lagre/tilbakestille), og rører aldri PDF-genereringen
// direkte. VEGVESEN_MODELLER og fabKravCelle gjenbrukes direkte (global scope, lastes før
// denne filen i salmakern.html).
// ════════════════════════════════════════════════════

function apneVegvesenTekster() {
  if (!me || me.rolle !== 'admin') return;
  showPage('vegvesenTekster', document.getElementById('vegvesenTeksterTab'));
}
function vtTilbakeTilMer() {
  const merTab = [...document.querySelectorAll('.tab')].find(b => /'mer'/.test(b.getAttribute ? (b.getAttribute('onclick') || '') : ''));
  if (merTab) showPage('mer', merTab);
}

// ── Oversikt: hvilke modeller har hvilke Vegvesen-dokumenter (2026-12-18, Henrik: «sånn at
// jeg kan se hvilken modell vi mangler dokumenter på») ──────────────────────────────────
// Bygget fra selve datastrukturene (FIKEN_OMBYGGING_MODELLER i js/ordre-detalj.js,
// VEGVESEN_MODELLER og VEGVESEN_PERSONBIL i js/vegvesen-dokumenter.js) - IKKE en hardkodet
// liste, så den holder seg automatisk riktig når en modell legges til/fjernes.
// FIKEN_OMBYGGING_MODELLER er den fulle lista over modeller appen fakturerer ombygging for
// (sannheten om hvilke modeller som faktisk finnes/bygges); VEGVESEN_MODELLER har bare de
// som har mal+geometri for Egenerklæring/Vektfordeling/Fabrikantattest.
const VT_MODELLNAVN_FRA_FIKEN_SLUG = {
  'kia-ev9': 'KIA EV9', 'land-rover-discovery-5': 'Land Rover Discovery 5', 'land-rover-defender-110': 'Land Rover Defender',
  'mercedes-g': 'Mercedes-Benz Geländewagen', 'mercedes-gls': 'Mercedes-Benz GLS', 'mercedes-vito': 'Mercedes-Benz Vito',
  'mercedes-eqv': 'Mercedes-Benz EQV', 'mercedes-vklasse': 'Mercedes-Benz V-Klasse', 'vw-id-buzz-kort': 'Volkswagen ID.Buzz',
  'kgm-rexton': 'KGM Rexton', 'toyota-lc-150': 'Toyota Land Cruiser 150', 'toyota-lc-250': 'Toyota Land Cruiser 250',
  'dodge-durango': 'Dodge Durango'
};
function vtAlleModellnavn() {
  return (typeof FIKEN_OMBYGGING_MODELLER !== 'undefined' ? FIKEN_OMBYGGING_MODELLER : [])
    .map(m => VT_MODELLNAVN_FRA_FIKEN_SLUG[m.slug] || m.slug);
}
// Melding om registrering genereres for ALLE modeller (trenger ingen modell-spesifikk mal,
// se vegvesenGenererOgLagre) - derfor ingen "mangler"-liste for den.
function vegvesenDokumentDekning() {
  const alle = vtAlleModellnavn();
  const harHoved = navn => !!vegvesenFinnModell('', navn);
  const harPersonbil = navn => !!(typeof VEGVESEN_PERSONBIL !== 'undefined' && VEGVESEN_PERSONBIL[navn]);
  return {
    hoved: { tittel: 'Egenerklæring, Vektfordeling og Fabrikantattest', har: alle.filter(harHoved), mangler: alle.filter(n => !harHoved(n)) },
    melding: { tittel: 'Melding om registrering', har: alle, mangler: [] },
    personbil: { tittel: 'Egenerklæring for ombygging TILBAKE til personbil', har: alle.filter(harPersonbil), mangler: alle.filter(n => !harPersonbil(n)) }
  };
}
function vtDekningGruppeHTML(gruppe) {
  return `<div style="margin-bottom:10px">
    <div style="font-weight:600;margin-bottom:3px">${esc(gruppe.tittel)}</div>
    <div class="small" style="color:#4ade80">✓ Har: ${gruppe.har.length ? esc(gruppe.har.join(', ')) : '(ingen)'}</div>
    ${gruppe.mangler.length ? `<div class="small" style="color:#f87171">✕ Mangler: ${esc(gruppe.mangler.join(', '))}</div>` : ''}
  </div>`;
}
function vegvesenDokumentDekningHTML() {
  const d = vegvesenDokumentDekning();
  return `<div class="card" style="margin-bottom:12px">
    <div class="h" style="margin-bottom:8px">Hvilke modeller har hvilke Vegvesen-dokumenter</div>
    ${vtDekningGruppeHTML(d.hoved)}
    ${vtDekningGruppeHTML(d.melding)}
    ${vtDekningGruppeHTML(d.personbil)}
  </div>`;
}

const VT_KOLONNER = ['Kode', 'Navn', 'Kravnivå', 'Testrapport', 'Testnr/kilde', 'Utarbeidet av'];

function vtNokkel(slug, radIndeks, kolIndeks) { return `fab_krav_${slug}_${radIndeks}_${kolIndeks}`; }
function vtHarOverstyring(slug, radIndeks, kolIndeks) {
  return !!(S.vegvesenTekster && (vtNokkel(slug, radIndeks, kolIndeks) in S.vegvesenTekster));
}

function vtRadHTML(vegvesenModell, standardRad, radIndeks) {
  const celler = standardRad.map((standardCelle, j) => {
    const verdi = fabKravCelle(vegvesenModell.slug, radIndeks, j, standardCelle);
    const overstyrt = vtHarOverstyring(vegvesenModell.slug, radIndeks, j);
    return `<div style="flex:1 1 130px;min-width:110px">
      <div class="small muted" style="font-size:10px;white-space:nowrap">${esc(VT_KOLONNER[j])}${overstyrt ? ' <span style="color:#f59e0b">● overstyrt</span>' : ''}</div>
      <input id="vt_${esc(vegvesenModell.slug)}_${radIndeks}_${j}" value="${esc(verdi)}"
        style="width:100%;background:#27272a;color:#f4f4f5;border:1px solid ${overstyrt ? '#f59e0b' : '#3f3f46'};border-radius:8px;padding:5px 7px;font-size:12px;box-sizing:border-box">
    </div>`;
  }).join('');
  return `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:flex-end;padding:9px 0;border-bottom:1px solid #27272a">
    ${celler}
    <div style="display:flex;gap:4px;padding-bottom:1px">
      <button class="btn sm" onclick="vtLagreRad('${esc(vegvesenModell.slug)}',${radIndeks})" title="Lagre denne raden">💾 Lagre</button>
      <button class="btn sm red" onclick="vtTilbakestillRad('${esc(vegvesenModell.slug)}',${radIndeks})" title="Tilbakestill til standardteksten i koden">↺ Standard</button>
    </div>
  </div>`;
}

function vtModellHTML(vegvesenModell) {
  const antallOverstyrt = vegvesenModell.kravRader.reduce((sum, rad, i) => sum + rad.filter((_, j) => vtHarOverstyring(vegvesenModell.slug, i, j)).length, 0);
  const radHTML = vegvesenModell.kravRader.map((rad, i) => vtRadHTML(vegvesenModell, rad, i)).join('');
  return `<details class="card" style="margin-bottom:10px">
    <summary style="cursor:pointer;font-weight:600">${esc(vegvesenModell.navn)}${antallOverstyrt ? ` <span class="small" style="color:#f59e0b;font-weight:400">(${antallOverstyrt} overstyrt${antallOverstyrt===1?'':'e'})</span>` : ''}</summary>
    <div style="margin-top:10px">${radHTML}</div>
  </details>`;
}

// ── Egenerklæring-avsnitt (trinn 2, 2026-12-18) ─────────────────────────────────────────
// Hver rad under er ETT avsnitt (vegvesenTekstAvsnitt-nøkkel i js/vegvesen-dokumenter.js).
// Bevisst INGEN forhåndsutfylt standardtekst her (den ville måttet gjentas ordrett fra koden,
// med reell risiko for at de to driver fra hverandre over tid) - et TOMT felt betyr «bruk
// standardteksten i koden», akkurat som et tomt felt i krav-tabellen over. Henrik ser den
// faktiske, gjeldende teksten i det genererte dokumentet (slik han allerede gjorde da han
// fant Annex-feilen); her skriver han bare inn en NY tekst når noe faktisk skal rettes.
// vars: tokens som kan brukes i overstyringen for dette avsnittet (chassis/merkeModell/
// flåtetekst settes inn automatisk av koden, se vegvesenTekstAvsnitt).
const VT_EGE_GRUPPER = [
  { gruppe: 'Land Rover Defender og Discovery 5 (deler tekst)', rader: [
    ['ege_landrover_intro', 'Innledning (hvilken bil ombyggingen gjelder)', '{{merkeModell}}, {{chassis}}, {{flaateTekst}}'],
    ['ege_landrover_bekreftelse', 'Bekreftelse (Bilforskriften, originale fester)'],
    ['ege_landrover_demontering', 'Demontering av seterad, støtdempertårn, skillevegg'],
    ['ege_landrover_teppe', 'Teppe og takbraketter («statskassen»)'],
    ['ege_landrover_jevnt_fordelt', 'Jevnt fordelt last (direktiv 2021/535)'],
    ['ege_landrover_merkeplate', 'Merkeplate trinn 2 (vises KUN for Nytt Kjøretøy)'],
    ['ege_landrover_fabrikantattest_henvisning', 'Henvisning til Fabrikantattest'],
    ['ege_landrover_forretningshemmelighet', 'Forretningshemmelighet (siste setning)']
  ] },
  { gruppe: 'Mercedes-Benz GLS og Geländewagen (deler tekst, noen avsnitt egne per modell)', rader: [
    ['ege_mercedes_intro', 'Innledning (hvilken bil ombyggingen gjelder)', '{{merkeModell}}, {{chassis}}, {{flaateTekst}}'],
    ['ege_mercedes_bekreftelse', 'Bekreftelse (Bilforskriften, originale fester)'],
    ['ege_mercedes_gls_demontering', 'Demontering av seterad - KUN GLS (andre og tredje seterad)'],
    ['ege_mercedes_gelandewagen_demontering', 'Demontering av seterad - KUN Geländewagen (andre seterad)'],
    ['ege_mercedes_gls_teppe', 'Teppe («statskassen») - KUN GLS'],
    ['ege_mercedes_gelandewagen_teppe', 'Teppe («statskassen») - KUN Geländewagen'],
    ['ege_mercedes_jevnt_fordelt', 'Jevnt fordelt last (direktiv 2021/535)'],
    ['ege_mercedes_gelandewagen_reservehjul', '«Bilen er veid uten reservehjul» - KUN Geländewagen'],
    ['ege_mercedes_merkeplate', 'Merkeplate trinn 2 (vises KUN for Nytt Kjøretøy)'],
    ['ege_mercedes_fabrikantattest_henvisning', 'Henvisning til Fabrikantattest'],
    ['ege_mercedes_forretningshemmelighet', 'Forretningshemmelighet (siste setning)']
  ] },
  { gruppe: 'KGM Rexton', rader: [
    ['ege_rexton_intro', 'Innledning (hvilken bil ombyggingen gjelder)', '{{merkeModell}}, {{chassis}}, {{flaateTekst}}'],
    ['ege_rexton_bekreftelse', 'Bekreftelse (karosseri-inngrep, originale fester)'],
    ['ege_rexton_demontering', 'Demontering av andre seterad, skillevegg'],
    ['ege_rexton_teppe', 'Teppe og skumsats («statskassen»)'],
    ['ege_rexton_inngrep', 'Inngrepet (Star Bilskade), ikke airbager i 2. seterad'],
    ['ege_rexton_jevnt_fordelt', 'Jevnt fordelt last (direktiv 2021/535)'],
    ['ege_rexton_merkeplate_nytt', 'Fabrikasjonsplate - KUN Nytt Kjøretøy'],
    ['ege_rexton_dokumentasjon_brukt', '«Dokumentasjon ligger vedlagt» - KUN Brukt Kjøretøy'],
    ['ege_rexton_fabrikantattest_henvisning', 'Henvisning til Fabrikantattest'],
    ['ege_rexton_personbil_mulighet', 'Originale sete-/beltefester urørt (personbil senere)'],
    ['ege_rexton_forretningshemmelighet', 'Forretningshemmelighet (siste setning)']
  ] },
  { gruppe: 'KIA EV9', rader: [
    ['ege_ev9_intro', 'Innledning (hvilken bil ombyggingen gjelder)', '{{merkeModell}}, {{chassis}}, {{flaateTekst}}'],
    ['ege_ev9_bekreftelse', 'Bekreftelse (Bilforskriften, originale fester)'],
    ['ege_ev9_demontering_standard', 'Demontering av seterad/klimakanaler - KUN standardvariant (uten Panorama)'],
    ['ege_ev9_demontering_panorama', 'Demontering av seterad/klimakanaler/sjalusi - KUN Panorama-variant'],
    ['ege_ev9_teppe', 'Teppe («statskassen»)'],
    ['ege_ev9_jevnt_fordelt', 'Jevnt fordelt last (direktiv 2021/535)'],
    ['ege_ev9_merkeplate', 'Merkeplate trinn 2 (vises KUN for Nytt Kjøretøy)'],
    ['ege_ev9_fabrikantattest_henvisning', 'Henvisning til Fabrikantattest'],
    ['ege_ev9_forretningshemmelighet', 'Forretningshemmelighet (siste setning)']
  ] },
  { gruppe: 'Volkswagen ID.Buzz', rader: [
    ['ege_idbuzz_intro', 'Innledning (hvilken bil ombyggingen gjelder)', '{{merkeModell}}, {{chassis}}, {{flaateTekst}}'],
    ['ege_idbuzz_apning', 'Bekreftelse (Bilforskriften, originale fester)'],
    ['ege_idbuzz_demontering', 'Demontering av seterad, skillevegg'],
    ['ege_idbuzz_teppe', 'Teppe («statskassen»)'],
    ['ege_idbuzz_jevnt_fordelt', 'Jevnt fordelt last (direktiv 2021/535)'],
    ['ege_idbuzz_merkeplate', 'Merkeplate trinn 2 (vises KUN for Nytt Kjøretøy)'],
    ['ege_idbuzz_fabrikantattest_henvisning', 'Henvisning til Fabrikantattest'],
    ['ege_idbuzz_forretningshemmelighet', 'Forretningshemmelighet (siste setning)']
  ] },
  { gruppe: 'Toyota Land Cruiser 250', rader: [
    ['ege_lc250_intro', 'Innledning (hvilken bil ombyggingen gjelder)', '{{merkeModell}}, {{chassis}}, {{flaateTekst}}'],
    ['ege_lc250_apning_vanlig', 'Bekreftelse - KUN uten Hybrid'],
    ['ege_lc250_apning_hybrid', 'Bekreftelse (karosseri-inngrep) - KUN med Hybrid'],
    ['ege_lc250_demontering_vanlig', 'Demontering av seterad/klimakanaler - KUN uten Takluke'],
    ['ege_lc250_demontering_takluke', 'Demontering av seterad/klimakanaler/glasstak - KUN med Takluke'],
    ['ege_lc250_teppe_statskassen', 'Teppe («statskassen»)'],
    ['ege_lc250_inngrep', 'Inngrepet (Star Bilskade) - KUN med Hybrid'],
    ['ege_lc250_sideairbag', 'Sideairbager/skillevegg - dokumentasjon vedlagt'],
    ['ege_lc250_skillevegg_styrke', 'Skilleveggens styrke (direktiv 2018/858)'],
    ['ege_lc250_ikke_airbager', '«Ikke airbager i 2. seteraden»'],
    ['ege_lc250_jevnt_fordelt', 'Jevnt fordelt last (direktiv 2021/535)'],
    ['ege_lc250_merkeplate', 'Merkeplate trinn 2 (vises KUN for Nytt Kjøretøy)'],
    ['ege_lc250_fabrikantattest_henvisning', 'Henvisning til Fabrikantattest'],
    ['ege_lc250_forretningshemmelighet', 'Forretningshemmelighet (siste setning)']
  ] }
];

function vtEgeRadHTML(nokkel, navn, varsHint) {
  const verdi = (S.vegvesenTekster && S.vegvesenTekster[nokkel]) || '';
  const overstyrt = !!verdi;
  return `<div style="padding:8px 0;border-bottom:1px solid #27272a">
    <div class="small muted">${esc(navn)}${overstyrt ? ' <span style="color:#f59e0b">● overstyrt</span>' : ''}${varsHint ? ` <span style="opacity:.7">— tokens: ${esc(varsHint)}</span>` : ''}</div>
    <textarea id="vtege_${esc(nokkel)}" rows="2" placeholder="Tomt = bruker standardteksten i koden"
      style="width:100%;margin-top:3px;background:#27272a;color:#f4f4f5;border:1px solid ${overstyrt ? '#f59e0b' : '#3f3f46'};border-radius:8px;padding:6px 8px;font-size:12px;box-sizing:border-box;resize:vertical">${esc(verdi)}</textarea>
    <div style="margin-top:4px;display:flex;gap:4px">
      <button class="btn sm" onclick="vtEgeLagre('${esc(nokkel)}')">💾 Lagre</button>
      <button class="btn sm red" onclick="vtEgeTilbakestill('${esc(nokkel)}')">↺ Standard</button>
    </div>
  </div>`;
}
function vtEgeGruppeHTML(g) {
  const antallOverstyrt = g.rader.filter(([nokkel]) => S.vegvesenTekster && S.vegvesenTekster[nokkel]).length;
  return `<details class="card" style="margin-bottom:10px">
    <summary style="cursor:pointer;font-weight:600">${esc(g.gruppe)}${antallOverstyrt ? ` <span class="small" style="color:#f59e0b;font-weight:400">(${antallOverstyrt} overstyrt${antallOverstyrt===1?'':'e'})</span>` : ''}</summary>
    <div style="margin-top:10px">${g.rader.map(([nokkel, navn, varsHint]) => vtEgeRadHTML(nokkel, navn, varsHint)).join('')}</div>
  </details>`;
}
async function vtEgeLagre(nokkel) {
  if (!(me && me.rolle === 'admin')) return;
  const el = document.getElementById(`vtege_${nokkel}`);
  if (!el) return;
  if (!db) { visToast('Ikke koblet til Supabase'); return; }
  const verdi = el.value.trim();
  const harOverstyringNaa = !!(S.vegvesenTekster && S.vegvesenTekster[nokkel]);
  try {
    if (!verdi) {
      if (!harOverstyringNaa) { visToast('Ingen endring - feltet er tomt (bruker standardteksten).'); return; }
      const { error } = await db.from('vegvesen_tekster').delete().eq('nokkel', nokkel);
      if (error) throw error;
      if (S.vegvesenTekster) delete S.vegvesenTekster[nokkel];
      visToast('Overstyring fjernet - bruker standardteksten igjen.', 'ok');
    } else {
      if (harOverstyringNaa && S.vegvesenTekster[nokkel] === verdi) { visToast('Ingen endring å lagre.'); return; }
      const { error } = await db.from('vegvesen_tekster').upsert([{ nokkel, tekst: verdi, oppdatert_av: me?.navn || null }], { onConflict: 'nokkel' });
      if (error) throw error;
      S.vegvesenTekster = S.vegvesenTekster || {};
      S.vegvesenTekster[nokkel] = verdi;
      visToast('Avsnittet er lagret.', 'ok');
    }
    renderVegvesenTekster();
  } catch (e) {
    console.error('Kunne ikke lagre egenerklæring-avsnitt:', e);
    visToast('Kunne ikke lagre: ' + e.message);
  }
}
async function vtEgeTilbakestill(nokkel) {
  if (!(me && me.rolle === 'admin')) return;
  if (!(S.vegvesenTekster && S.vegvesenTekster[nokkel])) { visToast('Dette avsnittet har ingen overstyring å tilbakestille.'); return; }
  if (!confirm('Tilbakestille dette avsnittet til standardteksten i koden?')) return;
  if (!db) { visToast('Ikke koblet til Supabase'); return; }
  try {
    const { error } = await db.from('vegvesen_tekster').delete().eq('nokkel', nokkel);
    if (error) throw error;
    delete S.vegvesenTekster[nokkel];
    visToast('Tilbakestilt til standardtekst.', 'ok');
    renderVegvesenTekster();
  } catch (e) {
    console.error('Kunne ikke tilbakestille egenerklæring-avsnitt:', e);
    visToast('Kunne ikke tilbakestille: ' + e.message);
  }
}
function vtEgeSeksjonHTML() {
  return `<div class="card" style="margin-bottom:12px">
    <div class="h">Egenerklæring - avsnitt per modell</div>
    <div class="small muted" style="margin-top:4px">Et tomt felt bruker standardteksten i koden - skriv inn ny tekst kun for avsnittet som faktisk skal rettes. Noen avsnitt gjelder bare én variant (f.eks. Panorama eller Geländewagen) - de andre avsnittene på samme modell er urørt av det valget.</div>
  </div>` + VT_EGE_GRUPPER.map(vtEgeGruppeHTML).join('');
}

function renderVegvesenTekster() {
  const el = document.getElementById('vtInnhold');
  if (!el) return;
  el.innerHTML = vegvesenDokumentDekningHTML() + VEGVESEN_MODELLER.map(vtModellHTML).join('') + vtEgeSeksjonHTML();
}

// Lagrer ÉN rad (opptil 6 celler) om gangen. En celle som er tom ELLER lik standardteksten
// (vegvesenModell.kravRader[radIndeks][j], IKKE det som sto i feltet før lagring) regnes som
// «ingen overstyring» og sletter en eventuell eksisterende overstyring i stedet for å lagre en
// overflødig rad som uansett ville gitt samme output - holder tabellen sparsom, se migrasjonen.
async function vtLagreRad(slug, radIndeks) {
  if (!(me && me.rolle === 'admin')) return;
  const vegvesenModell = VEGVESEN_MODELLER.find(m => m.slug === slug);
  const standardRad = vegvesenModell && vegvesenModell.kravRader[radIndeks];
  if (!standardRad) return;
  if (!db) { visToast('Ikke koblet til Supabase'); return; }

  const lagre = [], slett = [];
  standardRad.forEach((standardCelle, j) => {
    const el = document.getElementById(`vt_${slug}_${radIndeks}_${j}`);
    if (!el) return;
    const nokkel = vtNokkel(slug, radIndeks, j);
    const verdi = el.value.trim();
    const harOverstyringNaa = vtHarOverstyring(slug, radIndeks, j);
    if (!verdi || verdi === standardCelle) {
      if (harOverstyringNaa) slett.push(nokkel);
    } else if (!harOverstyringNaa || S.vegvesenTekster[nokkel] !== verdi) {
      lagre.push({ nokkel, tekst: verdi, oppdatert_av: me?.navn || null });
    }
  });
  if (!lagre.length && !slett.length) { visToast('Ingen endringer å lagre på denne raden.'); return; }

  try {
    if (lagre.length) {
      const { error } = await db.from('vegvesen_tekster').upsert(lagre, { onConflict: 'nokkel' });
      if (error) throw error;
    }
    if (slett.length) {
      const { error } = await db.from('vegvesen_tekster').delete().in('nokkel', slett);
      if (error) throw error;
    }
    S.vegvesenTekster = S.vegvesenTekster || {};
    lagre.forEach(r => { S.vegvesenTekster[r.nokkel] = r.tekst; });
    slett.forEach(n => { delete S.vegvesenTekster[n]; });
    visToast('Raden er lagret.', 'ok');
    renderVegvesenTekster();
  } catch (e) {
    console.error('Kunne ikke lagre Vegvesen-tekst:', e);
    visToast('Kunne ikke lagre: ' + e.message);
  }
}

async function vtTilbakestillRad(slug, radIndeks) {
  if (!(me && me.rolle === 'admin')) return;
  const alleredeStandard = [0,1,2,3,4,5].every(j => !vtHarOverstyring(slug, radIndeks, j));
  if (alleredeStandard) { visToast('Denne raden har ingen overstyring å tilbakestille.'); return; }
  if (!confirm('Tilbakestille denne raden til standardteksten i koden?')) return;
  if (!db) { visToast('Ikke koblet til Supabase'); return; }
  const nokler = [0,1,2,3,4,5].map(j => vtNokkel(slug, radIndeks, j));
  try {
    const { error } = await db.from('vegvesen_tekster').delete().in('nokkel', nokler);
    if (error) throw error;
    nokler.forEach(n => { if (S.vegvesenTekster) delete S.vegvesenTekster[n]; });
    visToast('Tilbakestilt til standardtekst.', 'ok');
    renderVegvesenTekster();
  } catch (e) {
    console.error('Kunne ikke tilbakestille Vegvesen-tekst:', e);
    visToast('Kunne ikke tilbakestille: ' + e.message);
  }
}
