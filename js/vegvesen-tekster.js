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

function renderVegvesenTekster() {
  const el = document.getElementById('vtInnhold');
  if (!el) return;
  el.innerHTML = VEGVESEN_MODELLER.map(vtModellHTML).join('');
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
