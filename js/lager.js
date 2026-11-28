// ════════════════════════════════════════════════════
// VARELAGER
// ════════════════════════════════════════════════════
let aktivVareId = null;

function fmtAntall(n) {
  n = Number(n)||0;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/,'');
}

function erLavBeholdning(v) {
  return v.minAntall > 0 && v.antall <= v.minAntall && !v.bestilt;
}

// Lav beholdning øverst, deretter egen (manuelt satt) rekkefølge innad i hver gruppe
function sorterLagerVarer(a, b) {
  const lavA = erLavBeholdning(a), lavB = erLavBeholdning(b);
  if (lavA !== lavB) return lavA ? -1 : 1;
  return (a.rekkefolge||0) - (b.rekkefolge||0) || a.navn.localeCompare(b.navn,'no');
}

// Flytter en vare opp/ned i sin kategori (retning: -1 opp, 1 ned). Normaliserer
// rekkefølge til nåværende visningsposisjon først, slik at flyttingen alltid gir
// en synlig endring uansett hvilken rekkefølge-verdi varene hadde fra før.
// Henter FERSK rekkefølge/antall/bestilt for gruppen fra databasen rett før den regner ut
// den nye rekkefølgen, i stedet for kun å stole på det denne nettleserfanen tilfeldigvis har
// liggende lokalt - gjør vinduet der to admin som omorganiserer SAMME kategori helt samtidig
// kan overskrive hverandre MYE mindre (vurdert 2026-10-22). Kan ikke gjøres helt
// "atomisk" som de andre fiksene samme dag - dette er to reelle, motstridende ønsker om
// rekkefølge på samme tid, ikke data som forsvinner, så det finnes ingen fasit-løsning som
// alltid gir "riktig" resultat for begge.
async function flyttVare(id, retning) {
  if (!aktivKategori) return;
  const idsIGruppen = (S.lagervarer||[]).filter(v => (v.kategori||'Uten kategori')===aktivKategori && (v.modell||'')===(aktivModell||'')).map(v=>v.id);
  if (db && idsIGruppen.length) {
    const { data, error } = await db.from('lagervarer').select('id, rekkefolge, antall, bestilt').in('id', idsIGruppen);
    if (error) console.error('Kunne ikke hente fersk rekkefølge, bruker lokal kopi:', error.message);
    else data.forEach(r => {
      const v = S.lagervarer.find(x=>x.id===r.id);
      if (v) { v.rekkefolge = Number(r.rekkefolge)||0; v.antall = Number(r.antall)||0; v.bestilt = !!r.bestilt; }
    });
  }
  const gruppevarer = (S.lagervarer||[]).filter(v => (v.kategori||'Uten kategori')===aktivKategori && (v.modell||'')===(aktivModell||'')).sort(sorterLagerVarer);
  const i = gruppevarer.findIndex(v=>v.id===id);
  const j = i + retning;
  if (i<0 || j<0 || j>=gruppevarer.length) return;
  if (erLavBeholdning(gruppevarer[i]) !== erLavBeholdning(gruppevarer[j])) return; // ikke flytt over lav/ikke-lav-skillet
  gruppevarer.forEach((v, idx) => { v.rekkefolge = idx; });
  const tmp = gruppevarer[i].rekkefolge; gruppevarer[i].rekkefolge = gruppevarer[j].rekkefolge; gruppevarer[j].rekkefolge = tmp;
  // Én samlet upsert i stedet for én update-kall per vare - mange samtidige
  // enkeltkall til Supabase viste seg upålitelig (noen av dem forsvant stille).
  if (db) db.from('lagervarer').upsert(gruppevarer.map(v=>({id:v.id, rekkefolge:v.rekkefolge})), {onConflict:'id'})
    .then(r=>{if(r.error) console.error('Rekkefølge-oppdatering feilet:', r.error.message);});
  renderKategoriDetalj();
}

function oppdaterLagerVarselBadge() {
  const el = document.getElementById('lagerVarselBadge');
  if (!el) return;
  const varer = S.lagervarer||[];
  const lave = varer.filter(erLavBeholdning);
  const modeller = new Set(varer.map(v=>v.modell).filter(Boolean)).size;
  // Forslag til bestilling (automatisk cron, se migrasjon 20261120090000) - bare admin godkjenner dem, så bare admin trenger å se at noen venter.
  const forslag = (typeof erLagerAdmin === 'function' && erLagerAdmin()) ? (S.lagerBestillinger||[]).filter(b=>b.status==='forslag').length : 0;
  const deler = [
    `${varer.length} vare${varer.length===1?'':'r'}`,
    modeller ? `${modeller} modell${modeller===1?'':'er'}` : null,
    lave.length ? `<span style="color:#fca5a5">${lave.length} under minimum</span>` : null,
    forslag ? `<span style="color:#f59e0b">${forslag} forslag venter godkjenning</span>` : null
  ].filter(Boolean);
  el.innerHTML = deler.join(' · ');
}

let aktivKategori = null;
let aktivModell = null; // satt når man er inne i en modells underkategorier (f.eks. "EV9"), ellers null

// Delt av renderLagerListe() (flate kategorier uten modell) og renderModellDetalj()
// (underkategorier for én modell) - samme boks-utseende begge steder.
function kategoriBoksHTML(kat, varerIKat, onclickAttr) {
  const lavtIKat = varerIKat.filter(erLavBeholdning).length;
  const sumEnheter = varerIKat.reduce((s,v)=>s+(Number(v.antall)||0),0);
  const sumMin = varerIKat.reduce((s,v)=>s+(Number(v.minAntall)||0),0);
  const pct = sumMin>0 ? sumEnheter/sumMin*100 : 100;            // til farge
  const fyllPct = sumMin>0 ? Math.max(4, Math.min(100, pct)) : 100; // til bredde
  const stripeFarge = sumMin===0 ? '#3f3f46' : (pct<=100 ? '#ef4444' : (pct<150 ? '#facc15' : '#22c55e'));
  return `<div class="box" style="cursor:pointer;border-color:${lavtIKat?'rgba(239,68,68,.3)':'#27272a'}" onclick="${onclickAttr}">
    <div class="row">
      <b>${esc(kat)}</b>
      ${lavtIKat?`<span class="pill bad" style="margin:0;font-size:11px">${lavtIKat} lavt</span>`:'<span style="color:#a1a1aa">›</span>'}
    </div>
    <div class="small muted" style="margin-top:2px">${varerIKat.length} vare${varerIKat.length===1?'':'r'} · ${fmtAntall(sumEnheter)} enheter</div>
    <div style="margin-top:9px;height:4px;border-radius:999px;background:#0f0f12;overflow:hidden">
      <div style="height:100%;width:${fyllPct}%;background:${stripeFarge};border-radius:999px"></div>
    </div>
    ${sumMin>0?`<div class="small muted" style="margin-top:4px;font-size:11px">${Math.round(pct)}% av samlet minimum (${fmtAntall(sumMin)})</div>`:''}
  </div>`;
}
function modellBoksHTML(modell, varerIModell) {
  const antallKat = new Set(varerIModell.map(v=>v.kategori||'Uten kategori')).size;
  const lavt = varerIModell.filter(erLavBeholdning).length;
  const sumEnheter = varerIModell.reduce((s,v)=>s+(Number(v.antall)||0),0);
  const sumMin = varerIModell.reduce((s,v)=>s+(Number(v.minAntall)||0),0);
  const pct = sumMin>0 ? sumEnheter/sumMin*100 : 100;
  const fyllPct = sumMin>0 ? Math.max(4, Math.min(100, pct)) : 100;
  const stripeFarge = sumMin===0 ? '#3f3f46' : (pct<=100 ? '#ef4444' : (pct<150 ? '#facc15' : '#22c55e'));
  return `<div class="box" style="cursor:pointer;border-color:${lavt?'rgba(239,68,68,.3)':'#27272a'}" onclick="visModellDetalj('${esc(modell).replace(/'/g,"\\'")}')">
    <div class="row">
      <b>${esc(modell)}</b>
      ${lavt?`<span class="pill bad" style="margin:0;font-size:11px">${lavt} lavt</span>`:'<span style="color:#a1a1aa">›</span>'}
    </div>
    <div class="small muted" style="margin-top:2px">${antallKat} underkategori${antallKat===1?'':'er'} · ${varerIModell.length} vare${varerIModell.length===1?'':'r'} · ${fmtAntall(sumEnheter)} enheter</div>
    <div style="margin-top:9px;height:4px;border-radius:999px;background:#0f0f12;overflow:hidden">
      <div style="height:100%;width:${fyllPct}%;background:${stripeFarge};border-radius:999px"></div>
    </div>
    ${sumMin>0?`<div class="small muted" style="margin-top:4px;font-size:11px">${Math.round(pct)}% av samlet minimum</div>`:''}
  </div>`;
}

function renderLagerListe() {
  oppdaterLagerVarselBadge();
  const el = document.getElementById('lagerListe');
  const sok = (document.getElementById('lagerSokInput')?.value||'').toLowerCase().trim();
  let varer = (S.lagervarer||[]).slice().sort(sorterLagerVarer);

  const dlKat = document.getElementById('lagerKategoriListe');
  if (dlKat) {
    const alleKat = [...new Set((S.lagervarer||[]).map(v=>v.kategori).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'no'));
    dlKat.innerHTML = alleKat.map(k=>`<option value="${esc(k)}">`).join('');
  }
  const dlModell = document.getElementById('lagerModellListe');
  if (dlModell) {
    const alleModeller = [...new Set((S.lagervarer||[]).map(v=>v.modell).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'no'));
    dlModell.innerHTML = alleModeller.map(m=>`<option value="${esc(m)}">`).join('');
  }

  if (sok) {
    // Ved søk: vis treffene direkte, uten å måtte inn i en kategori/modell
    varer = varer.filter(v => v.navn.toLowerCase().includes(sok) || (v.kategori||'').toLowerCase().includes(sok) || (v.modell||'').toLowerCase().includes(sok) || (v.tegningsnummer||'').toLowerCase().includes(sok));
    el.innerHTML = varer.length
      ? `<div class="small muted" style="margin-bottom:10px">${varer.length} treff på «${esc(sok)}»</div><div class="lager-grid">${varer.map(v => vareBoksHTML(v, false, true)).join('')}</div>`
      : `<div class="box" style="text-align:center;padding:24px">
           <div class="muted small">Ingen varer matcher «${esc(sok)}»</div>
           <button class="btn sm red" style="margin-top:10px" onclick="apneNyVare()">+ Opprett «${esc(sok)}» som ny vare</button>
         </div>`;
    return;
  }

  if (!varer.length) { el.innerHTML = '<div class="card"><div class="muted small">Ingen varer i lageret ennå</div></div>'; return; }

  // To nivåer: varer MED modell (f.eks. "EV9") grupperes først på modell - trykker du inn
  // på en modell, ser du KUN dens underkategorier (kategori-feltet). Varer UTEN modell
  // (generelle deler som ikke hører til én bestemt bil) vises som før, direkte som flate
  // kategori-bokser.
  const medModell = varer.filter(v => v.modell);
  const utenModell = varer.filter(v => !v.modell);

  const modellGrupper = {};
  medModell.forEach(v => { (modellGrupper[v.modell] = modellGrupper[v.modell] || []).push(v); });
  const modeller = Object.keys(modellGrupper).sort((a,b)=>a.localeCompare(b,'no'));

  const katGrupper = {};
  utenModell.forEach(v => { const k = v.kategori || 'Uten kategori'; (katGrupper[k] = katGrupper[k] || []).push(v); });
  const kategorier = Object.keys(katGrupper).sort((a,b)=> a==='Uten kategori'?1 : b==='Uten kategori'?-1 : a.localeCompare(b,'no'));

  const seksjon = (tittel, antall, innhold, forste) => `
    <div style="display:flex;align-items:center;gap:11px;margin:${forste?'14px':'22px'} 0 9px">
      <span style="font-size:10.5px;letter-spacing:.14em;color:#71717a">${tittel}</span>
      <span style="font-size:11px;color:#52525b">${antall}</span>
      <span style="flex:1;height:1px;background:#27272a"></span>
    </div>
    <div class="lager-grid">${innhold}</div>`;

  const hint = (!modeller.length && kategorier.length)
    ? `<div class="box" style="margin-top:14px;padding:11px 14px">
         <div class="small muted">Fyll inn <b>Modell</b> på en vare for å gruppere den under en bilmodell med egne underkategorier.</div>
       </div>` : '';

  el.innerHTML = hint +
    (modeller.length ? seksjon('MODELLER', modeller.length, modeller.map(m=>modellBoksHTML(m, modellGrupper[m])).join(''), true) : '') +
    (kategorier.length ? seksjon('KATEGORIER', kategorier.length, kategorier.map(kat=>kategoriBoksHTML(kat, katGrupper[kat], `visKategoriDetalj('','${esc(kat).replace(/'/g,"\\'")}')`)).join(''), !modeller.length) : '');
}

function vareBoksHTML(v, kanFlytte, visKontekst) {
  const lavt = erLavBeholdning(v);
  const bestilt = !!v.bestilt;
  const harMin = v.minAntall > 0;
  // Hvor langt under minimum: gir "mangler 6" i stedet for bare "lavt"
  const mangler = harMin && v.antall < v.minAntall ? v.minAntall - v.antall : 0;
  const pct = harMin ? (Number(v.antall)||0) / v.minAntall * 100 : 100;
  const fyllPct = harMin ? Math.max(3, Math.min(100, pct)) : 100;
  const stripeFarge = !harMin ? '#3f3f46' : (lavt ? '#ef4444' : (pct < 150 ? '#facc15' : '#22c55e'));

  return `<div class="box" style="position:relative;padding:14px;display:flex;flex-direction:column;gap:11px;border-color:${lavt?'rgba(239,68,68,.35)':(bestilt?'rgba(34,197,94,.3)':'#27272a')}">
    ${kanFlytte?`<div style="position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:2px;z-index:1">
      <button onclick="event.stopPropagation();flyttVare('${v.id}',-1)" title="Flytt opp"
        style="background:#18181b;border:1px solid #27272a;color:#a1a1aa;border-radius:8px 8px 4px 4px;width:26px;height:19px;font-size:9px;line-height:1;padding:0;cursor:pointer">▲</button>
      <button onclick="event.stopPropagation();flyttVare('${v.id}',1)" title="Flytt ned"
        style="background:#18181b;border:1px solid #27272a;color:#a1a1aa;border-radius:4px 4px 8px 8px;width:26px;height:19px;font-size:9px;line-height:1;padding:0;cursor:pointer">▼</button>
    </div>`:''}

    <div onclick="visVareDetalj('${v.id}')" style="cursor:pointer;display:flex;flex-direction:column;gap:8px;${kanFlytte?'padding-right:34px':''}">
      <div style="min-width:0">
        <b style="font-size:15px">${esc(v.navn)}</b>
        ${visKontekst && (v.modell || v.kategori)
          ? `<div class="small" style="font-size:11px;color:#8f8f96;margin-top:2px">${[v.modell, v.kategori].filter(Boolean).map(esc).join(' › ')}</div>`
          : ''}
        ${v.tegningsnummer?`<div class="small muted" style="font-size:11.5px">${esc(v.tegningsnummer)}</div>`:''}
      </div>
      <div style="display:flex;align-items:baseline;gap:7px;flex-wrap:wrap">
        <span style="font-size:27px;font-weight:800;letter-spacing:-.6px;line-height:1;color:${lavt?'#fca5a5':'#f4f4f5'}">${fmtAntall(v.antall)}</span>
        <span class="muted" style="font-size:13px">${esc(v.enhet)}</span>
        ${bestilt?'<span class="pill ok" style="margin:0;font-size:11px;padding:3px 9px">✓ Bestilt</span>'
          :(mangler?`<span class="pill bad" style="margin:0;font-size:11px;padding:3px 9px">mangler ${fmtAntall(mangler)}</span>`:'')}
      </div>
      ${harMin?`<div>
        <div style="height:4px;border-radius:999px;background:#0f0f12;overflow:hidden">
          <div style="height:100%;width:${fyllPct}%;background:${stripeFarge};border-radius:999px"></div>
        </div>
        <div class="small muted" style="font-size:10.5px;margin-top:3px">min ${fmtAntall(v.minAntall)} ${esc(v.enhet)}</div>
      </div>`:''}
    </div>

    <div style="display:flex;gap:7px">
      <button onclick="event.stopPropagation();fyllPaLager('${v.id}')"
        style="flex:1;background:#18181b;border:1px solid #27272a;color:#4ade80;border-radius:14px;padding:9px;font-size:13px;cursor:pointer">+ Fyll på</button>
      <button onclick="event.stopPropagation();taUtFraLager('${v.id}')"
        style="flex:1;background:#18181b;border:1px solid #27272a;color:#fca5a5;border-radius:14px;padding:9px;font-size:13px;cursor:pointer">− Ta ut</button>
    </div>
  </div>`;
}

// Modell-oversikt (underkategoriene til én modell, f.eks. "EV9") - selve
// varelisten for hver underkategori vises fortsatt av renderKategoriDetalj().
function visModellDetalj(modell) {
  aktivModell = modell;
  document.getElementById('lagerListeView').style.display = 'none';
  document.getElementById('modellDetaljView').style.display = 'block';
  document.getElementById('kategoriDetaljView').style.display = 'none';
  document.getElementById('vareDetaljView').style.display = 'none';
  const sokInput = document.getElementById('modellDetaljSokInput');
  if (sokInput) sokInput.value = '';
  renderModellDetalj();
  window.scrollTo(0, 0);
}

function tilbakeFraModellDetalj() {
  aktivModell = null;
  document.getElementById('modellDetaljView').style.display = 'none';
  tilbakeLagerListe();
}

function renderModellDetalj() {
  if (!aktivModell) return;
  document.getElementById('modellDetaljTittel').textContent = aktivModell;
  const varer = (S.lagervarer||[]).filter(v => v.modell === aktivModell);
  const el = document.getElementById('modellKategoriListe');
  if (!varer.length) {
    el.innerHTML = `<div class="box" style="text-align:center;padding:24px">
      <div class="muted small">Ingen varer i denne modellen ennå</div>
      <button class="btn sm red" style="margin-top:10px" onclick="apneNyVareIKategori()">+ Legg til første vare</button>
    </div>`;
    return;
  }
  const laveIModell = varer.filter(erLavBeholdning);
  const modellVarsel = laveIModell.length ? `
    <div class="box" style="display:flex;align-items:center;gap:12px;margin-bottom:12px;border-color:rgba(239,68,68,.35)">
      <span style="flex-shrink:0;width:32px;height:32px;border-radius:999px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.4);color:#fca5a5;display:flex;align-items:center;justify-content:center;font-weight:800">!</span>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700;color:#fca5a5;font-size:13.5px">${laveIModell.length} vare${laveIModell.length===1?'':'r'} under minimum</div>
        <div class="small muted">Fordelt på ${new Set(laveIModell.map(v=>v.kategori||'Uten kategori')).size} underkategori${new Set(laveIModell.map(v=>v.kategori||'Uten kategori')).size===1?'':'er'}</div>
      </div>
    </div>` : '';

  const sok = (document.getElementById('modellDetaljSokInput')?.value||'').toLowerCase().trim();
  if (sok) {
    const treff = varer.filter(v => v.navn.toLowerCase().includes(sok) || (v.kategori||'').toLowerCase().includes(sok) || (v.tegningsnummer||'').toLowerCase().includes(sok));
    el.innerHTML = modellVarsel + (treff.length
      ? `<div class="small muted" style="margin-bottom:10px">${treff.length} treff på «${esc(sok)}»</div><div class="lager-grid">${treff.map(v => vareBoksHTML(v, false, true)).join('')}</div>`
      : `<div class="box" style="text-align:center;padding:24px"><div class="muted small">Ingen varer matcher «${esc(sok)}»</div></div>`);
    return;
  }

  const grupper = {};
  varer.forEach(v => { const k = v.kategori || 'Uten kategori'; (grupper[k] = grupper[k] || []).push(v); });
  const kategorier = Object.keys(grupper).sort((a,b)=> a==='Uten kategori'?1 : b==='Uten kategori'?-1 : a.localeCompare(b,'no'));
  const modellEsc = esc(aktivModell).replace(/'/g,"\\'");
  el.innerHTML = modellVarsel + `<div class="lager-grid">${kategorier.map(kat=>kategoriBoksHTML(kat, grupper[kat], `visKategoriDetalj('${modellEsc}','${esc(kat).replace(/'/g,"\\'")}')`)).join('')}</div>`;
}

function visKategoriDetalj(modell, kat) {
  aktivModell = modell || null;
  aktivKategori = kat;
  document.getElementById('lagerListeView').style.display = 'none';
  document.getElementById('modellDetaljView').style.display = 'none';
  document.getElementById('kategoriDetaljView').style.display = 'block';
  document.getElementById('vareDetaljView').style.display = 'none';
  const tilbakeBtn = document.getElementById('kategoriDetaljTilbakeBtn');
  if (tilbakeBtn) tilbakeBtn.textContent = aktivModell ? '← ' + aktivModell : '← Alle kategorier';
  const sokInput = document.getElementById('kategoriDetaljSokInput');
  if (sokInput) sokInput.value = '';
  renderKategoriDetalj();
  window.scrollTo(0, 0);
}

// Går tilbake til modellens underkategori-liste hvis vi kom derfra, ellers rett til
// hovedoversikten - se visKategoriDetalj() som setter aktivModell riktig i utgangspunktet.
function tilbakeFraKategoriDetalj() {
  aktivKategori = null;
  document.getElementById('kategoriDetaljView').style.display = 'none';
  if (aktivModell) {
    document.getElementById('modellDetaljView').style.display = 'block';
    renderModellDetalj();
  } else {
    tilbakeLagerListe();
  }
}

function renderKategoriDetalj() {
  if (!aktivKategori) return;
  document.getElementById('kategoriDetaljTittel').textContent = aktivModell ? `${aktivModell} – ${aktivKategori}` : aktivKategori;
  const varer = (S.lagervarer||[]).filter(v => (v.kategori || 'Uten kategori') === aktivKategori && (v.modell||'') === (aktivModell||'')).sort(sorterLagerVarer);
  const lave = varer.filter(erLavBeholdning);
  const el = document.getElementById('kategoriVareListe');

  if (!varer.length) {
    el.innerHTML = `<div class="box" style="text-align:center;padding:24px">
      <div class="muted small">Ingen varer i denne kategorien ennå</div>
      <button class="btn sm red" style="margin-top:10px" onclick="apneNyVareIKategori()">+ Legg til første vare</button>
    </div>`;
    return;
  }

  const varsel = lave.length ? `
    <div class="box" style="display:flex;align-items:center;gap:12px;margin-bottom:12px;border-color:rgba(239,68,68,.35)">
      <span style="flex-shrink:0;width:32px;height:32px;border-radius:999px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.4);color:#fca5a5;display:flex;align-items:center;justify-content:center;font-weight:800">!</span>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700;color:#fca5a5;font-size:13.5px">${lave.length} vare${lave.length===1?'':'r'} under minimum</div>
        <div class="small muted">${lave.slice(0,3).map(v=>esc(v.navn)).join(', ')}${lave.length>3?` +${lave.length-3} til`:''}</div>
      </div>
      <div style="display:flex;gap:7px;flex-shrink:0">
        <button class="btn sm" onclick="apneBestillingslisteForKategori('${esc(aktivModell||'').replace(/'/g,"\\'")}','${esc(aktivKategori).replace(/'/g,"\\'")}')">📋 Bestillingsliste</button>
        <button class="btn sm" onclick="settKategoriBestilt('${esc(aktivKategori).replace(/'/g,"\\'")}','${esc(aktivModell||'').replace(/'/g,"\\'")}');renderKategoriDetalj()">✓ Merk bestilt</button>
      </div>
    </div>` : '';

  const sok = (document.getElementById('kategoriDetaljSokInput')?.value||'').toLowerCase().trim();
  const visVarer = sok ? varer.filter(v => v.navn.toLowerCase().includes(sok) || (v.tegningsnummer||'').toLowerCase().includes(sok)) : varer;
  const treffTekst = sok ? `<div class="small muted" style="margin-bottom:10px">${visVarer.length} treff på «${esc(sok)}»</div>` : '';
  const grid = visVarer.length
    ? `<div class="lager-grid">${visVarer.map(v => vareBoksHTML(v, !sok)).join('')}</div>`
    : `<div class="box" style="text-align:center;padding:24px"><div class="muted small">Ingen varer matcher «${esc(sok)}»</div></div>`;

  el.innerHTML = varsel + treffTekst + grid;
}

function apneNyVareIKategori() {
  apneNyVare();
  if (aktivModell) document.getElementById('nyVareModell').value = aktivModell;
  if (aktivKategori && aktivKategori !== 'Uten kategori') document.getElementById('nyVareKategori').value = aktivKategori;
}

// Modell er, akkurat som kategori, bare et tekstfelt delt av flere varer - "å endre navn"
// betyr å oppdatere modell-feltet på alle varene som har den, samlet sett. Ulikt kategori
// finnes det ingen "Uten modell"-fallback å falle tilbake på (varer uten modell regnes som
// felles for alle modeller, se renderLagerListe()) - et tomt navn ville derfor stille
// flyttet alle varene ut av MODELLER-seksjonen og inn som delte deler, så det avbrytes i
// stedet for å utføres.
function redigerModellNavn() {
  if (!aktivModell) return;
  const nyttNavn = prompt('Nytt navn på modellen:', aktivModell);
  if (nyttNavn === null) return;
  const trimmet = nyttNavn.trim();
  if (!trimmet) { alert('Modellnavnet kan ikke være tomt.'); return; }
  const gammelModell = aktivModell;
  const varer = (S.lagervarer||[]).filter(v => v.modell === gammelModell);
  varer.forEach(v => { v.modell = trimmet; });
  // Ett samlet kall for alle varene i modellen i stedet for ett update-kall per vare
  // (samme upålitelighets-mønster som flyttVare()/registrerLagerEndring() løste likt).
  if (db && varer.length) db.from('lagervarer').upsert(varer.map(v=>({id:v.id, modell:trimmet})), {onConflict:'id'})
    .then(r=>{if(r.error) console.error('Modell-oppdatering feilet:', r.error.message);});

  // Oppskrifter (lagerOppskrifter) og utstyr-maler har HVER SIN EGEN "biltype"-tekst for
  // samme modell - ingen fremmednøkkel til lagervarer.modell, bare vanligvis samme tekst.
  // Uten denne oppdateringen ville de blitt stående igjen under det gamle navnet, usynlige
  // fra det nye (reell bug rapportert av Henrik 2026-09-25: omdøpte ID BUZZ i Lager, ni
  // oppskrifter forsvant fra visningen fordi biltype fortsatt sa det gamle navnet).
  const oppskrifter = (S.lagerOppskrifter||[]).filter(o => o.biltype === gammelModell);
  oppskrifter.forEach(o => { o.biltype = trimmet; });
  if (db && oppskrifter.length) db.from('lager_oppskrifter').upsert(oppskrifter.map(o=>({id:o.id, biltype:trimmet})), {onConflict:'id'})
    .then(r=>{if(r.error) console.error('Oppskrift-biltype-oppdatering feilet:', r.error.message);});

  const maler = (S.utstyrMaler||[]).filter(m => m.biltype === gammelModell);
  if (maler.length) {
    maler.forEach(m => { m.biltype = trimmet; });
    saveUtstyrMaler(); // via RPC-en lagre_utstyr_maler (aldri lenger den generelle upserten)
  }

  aktivModell = trimmet;
  renderModellDetalj();
}

// Kategori er bare et tekstfelt delt av flere varer - "å endre navn" betyr å
// oppdatere kategori-feltet på alle varene som har den, samlet sett.
function redigerKategoriNavn() {
  if (!aktivKategori) return;
  const naavaerende = aktivKategori === 'Uten kategori' ? '' : aktivKategori;
  const nyttNavn = prompt('Nytt navn på kategorien:', naavaerende);
  if (nyttNavn === null) return;
  const trimmet = nyttNavn.trim();
  const gammelKategori = aktivKategori;
  const varer = (S.lagervarer||[]).filter(v => (v.kategori||'Uten kategori') === gammelKategori && (v.modell||'') === (aktivModell||''));
  varer.forEach(v => { v.kategori = trimmet; });
  // Ett samlet kall for alle varene i kategorien i stedet for ett update-kall per vare
  // (samme upålitelighets-mønster som flyttVare()/registrerLagerEndring() løste likt).
  if (db && varer.length) db.from('lagervarer').upsert(varer.map(v=>({id:v.id, kategori:trimmet})), {onConflict:'id'})
    .then(r=>{if(r.error) console.error('Kategori-oppdatering feilet:', r.error.message);});
  aktivKategori = trimmet || 'Uten kategori';
  renderKategoriDetalj();
}

function apneNyVare() {
  document.getElementById('nyVareModalTittel').textContent = 'Ny vare';
  document.getElementById('redigerVareId').value = '';
  document.getElementById('nyVareNavn').value = '';
  document.getElementById('nyVareModell').value = '';
  document.getElementById('nyVareKategori').value = '';
  document.getElementById('nyVareTegningsnummer').value = '';
  document.getElementById('nyVareLeverandor').value = '';
  document.getElementById('nyVareKostpris').value = '';
  if (typeof fyllHylleValg === 'function') fyllHylleValg(null);
  document.getElementById('nyVareForventet').value = '';
  document.getElementById('nyVareForventetWrap').style.display = 'block';
  document.getElementById('nyVareAntallLabel').textContent = 'Mottatt antall';
  document.getElementById('nyVareAntall').value = '0';
  document.getElementById('nyVareAntall').disabled = false;
  document.getElementById('nyVareEnhet').value = 'stk';
  document.getElementById('nyVareMinAntall').value = '0';
  document.getElementById('nyVareNotat').value = '';
  openModal('nyVareModal');
}

function apneRedigerVare() {
  const v = (S.lagervarer||[]).find(x=>x.id===aktivVareId); if (!v) return;
  document.getElementById('nyVareModalTittel').textContent = 'Rediger vare';
  document.getElementById('redigerVareId').value = v.id;
  document.getElementById('nyVareNavn').value = v.navn;
  document.getElementById('nyVareModell').value = v.modell||'';
  document.getElementById('nyVareKategori').value = v.kategori||'';
  document.getElementById('nyVareTegningsnummer').value = v.tegningsnummer||'';
  document.getElementById('nyVareLeverandor').value = v.leverandor||'';
  document.getElementById('nyVareKostpris').value = v.kostpris==null ? '' : v.kostpris;
  if (typeof fyllHylleValg === 'function') fyllHylleValg(v.hylleId);
  document.getElementById('nyVareForventetWrap').style.display = 'none';
  document.getElementById('nyVareAntallLabel').textContent = 'Antall på lager';
  document.getElementById('nyVareAntall').value = v.antall;
  document.getElementById('nyVareAntall').disabled = true; // antall endres via Fyll på/Ta ut, ikke her
  document.getElementById('nyVareEnhet').value = v.enhet||'stk';
  document.getElementById('nyVareMinAntall').value = v.minAntall||0;
  document.getElementById('nyVareNotat').value = v.notat||'';
  openModal('nyVareModal');
}

function lagreVare() {
  const navn = document.getElementById('nyVareNavn').value.trim();
  if (!navn) { alert('Skriv inn et navn på varen'); return; }
  const redigerId  = document.getElementById('redigerVareId').value;
  const modell     = document.getElementById('nyVareModell').value.trim();
  const kategori   = document.getElementById('nyVareKategori').value.trim();
  const tegningsnummer = document.getElementById('nyVareTegningsnummer').value.trim();
  const leverandor = document.getElementById('nyVareLeverandor').value.trim();
  const kostprisRaw = document.getElementById('nyVareKostpris').value;
  const kostpris = kostprisRaw === '' ? null : Number(kostprisRaw);
  const enhet      = document.getElementById('nyVareEnhet').value.trim() || 'stk';
  const minAntall  = Number(document.getElementById('nyVareMinAntall').value) || 0;
  const notat      = document.getElementById('nyVareNotat').value.trim();
  // Hylle: bare hylder som finnes (en kollega kan ha slettet hylla mens skjemaet sto åpent) - ellers ingen hylle i stedet for en brutt referanse.
  const hylleRaw   = document.getElementById('nyVareHylle')?.value || '';
  const hylleId    = (S.lagerHyller||[]).some(h=>h.id===hylleRaw) ? hylleRaw : null;

  if (redigerId) {
    const v = (S.lagervarer||[]).find(x=>x.id===redigerId); if (!v) return;
    v.navn = navn; v.modell = modell; v.kategori = kategori; v.tegningsnummer = tegningsnummer; v.leverandor = leverandor; v.kostpris = kostpris; v.enhet = enhet; v.minAntall = minAntall; v.notat = notat; v.hylleId = hylleId;
    if (db) db.from('lagervarer').update({navn, modell, kategori, tegningsnummer, leverandor, kostpris, enhet, min_antall:minAntall, notat, hylle_id:hylleId}).eq('id', v.id)
      .then(r=>{if(r.error) console.error('Lagervare-oppdatering feilet:', r.error.message);});
    closeModal('nyVareModal');
    renderVareDetalj();
  } else {
    const antall = Number(document.getElementById('nyVareAntall').value) || 0;
    const forventet = Number(document.getElementById('nyVareForventet').value) || 0;
    const mangler = forventet > antall ? forventet - antall : 0;
    let notatMedAvvik = notat;
    if (mangler > 0) {
      const manglerTekst = `Forventet ${fmtAntall(forventet)}, mottatt ${fmtAntall(antall)} (mangler ${fmtAntall(mangler)} ${enhet})`;
      notatMedAvvik = notat ? notat + ' — ' + manglerTekst : manglerTekst;
    }
    const id = 'vare_' + Date.now();
    const vare = { id, navn, modell, kategori, tegningsnummer, leverandor, kostpris, antall, enhet, minAntall, notat:notatMedAvvik, hylleId, createdAt:new Date().toISOString() };
    S.lagervarer = S.lagervarer || [];
    S.lagervarer.push(vare);
    if (db) db.from('lagervarer').insert({id, navn, modell, kategori, tegningsnummer, leverandor, kostpris, antall, enhet, min_antall:minAntall, notat:notatMedAvvik, hylle_id:hylleId})
      .then(r=>{if(r.error) console.error('Lagervare-lagring feilet:', r.error.message);});
    if (mangler > 0) varselMangelfullLevering({navn, enhet}, forventet, antall, mangler);
    closeModal('nyVareModal');
    // Oppdater den visningen man faktisk står i - "+ Ny vare" kan trykkes fra
    // hovedoversikten, fra en modell (uten underkategori valgt ennå) og inne fra en
    // underkategori (apneNyVareIKategori()), og da må riktig av de tre oppdateres, ikke
    // den skjulte hovedoversikten (samme fiks som lagreLagerEndring() har for samme problem).
    if (document.getElementById('kategoriDetaljView')?.style.display === 'block') renderKategoriDetalj();
    else if (document.getElementById('modellDetaljView')?.style.display === 'block') renderModellDetalj();
    else renderLagerListe();
  }
}

function slettVare() {
  const v = (S.lagervarer||[]).find(x=>x.id===aktivVareId); if (!v) return;
  if (!confirm(`Slette "${v.navn}" fra varelageret? Historikken beholdes, men varen forsvinner fra listen.`)) return;
  S.lagervarer = (S.lagervarer||[]).filter(x=>x.id!==v.id);
  if (db) db.from('lagervarer').delete().eq('id', v.id)
    .then(r=>{if(r.error) console.error('Sletting av lagervare feilet:', r.error.message);});
  tilbakeLagerListe();
}

function visVareDetalj(id) {
  aktivVareId = id;
  document.getElementById('lagerListeView').style.display = 'none';
  document.getElementById('kategoriDetaljView').style.display = 'none';
  document.getElementById('vareDetaljView').style.display = 'block';
  document.getElementById('vareDetaljTilbakeBtn').textContent = aktivKategori ? '← ' + (aktivModell ? aktivModell+' – '+aktivKategori : aktivKategori) : '← Alle varer';
  renderVareDetalj();
  window.scrollTo(0, 0);
}

function tilbakeFraVareDetalj() {
  aktivVareId = null;
  if (aktivKategori) {
    document.getElementById('vareDetaljView').style.display = 'none';
    document.getElementById('kategoriDetaljView').style.display = 'block';
    renderKategoriDetalj();
  } else {
    tilbakeLagerListe();
  }
}

function tilbakeLagerListe() {
  aktivVareId = null;
  aktivKategori = null;
  aktivModell = null;
  oppskriftAktivModell = null;
  document.getElementById('lagerListeView').style.display = 'block';
  document.getElementById('modellDetaljView').style.display = 'none';
  document.getElementById('kategoriDetaljView').style.display = 'none';
  document.getElementById('vareDetaljView').style.display = 'none';
  document.getElementById('oppskriftModellerView').style.display = 'none';
  document.getElementById('oppskriftModellDetaljView').style.display = 'none';
  document.getElementById('materialbehovView').style.display = 'none';
  renderLagerListe();
}

function renderVareDetalj() {
  const v = (S.lagervarer||[]).find(x=>x.id===aktivVareId);
  if (!v) { tilbakeLagerListe(); return; }
  document.getElementById('vareDetaljNavn').textContent = v.navn;
  const hylleForVare = v.hylleId ? (S.lagerHyller||[]).find(h=>h.id===v.hylleId) : null;
  document.getElementById('vareDetaljUndertekst').textContent = [v.modell, v.kategori, v.tegningsnummer, hylleForVare ? 'Hylle ' + hylleForVare.kode : null].filter(Boolean).join(' · ');
  const innkjopBoks = document.getElementById('vareInnkjopBoks');
  const innkjopEl = document.getElementById('vareDetaljInnkjop');
  if (innkjopBoks && innkjopEl) {
    const harInnkjop = v.leverandor || v.kostpris != null;
    innkjopBoks.style.display = harInnkjop ? 'block' : 'none';
    innkjopEl.textContent = [
      v.leverandor || null,
      v.kostpris != null ? `${v.kostpris.toLocaleString('no')} kr/${v.enhet}` : null
    ].filter(Boolean).join(' · ');
  }
  document.getElementById('vareDetaljAntall').textContent = fmtAntall(v.antall);
  document.getElementById('vareDetaljEnhet').textContent = v.enhet;
  const lavtLager = v.minAntall > 0 && v.antall <= v.minAntall;
  document.getElementById('vareLavLagerVarsel').innerHTML = lavtLager
    ? `<span style="color:${v.bestilt?'#4ade80':'#f87171'}">${v.bestilt?'✓ Bestilt':'⚠ Lav beholdning'} (varsler ved ${fmtAntall(v.minAntall)} ${esc(v.enhet)})</span>
       <button class="btn sm" style="margin-left:8px;padding:2px 8px;font-size:11px" onclick="settVareBestilt('${v.id}',${!v.bestilt})">${v.bestilt?'Fjern bestilt-merking':'✓ Merk som bestilt'}</button>`
    : '';
  const boks = document.getElementById('vareAntallBoks');
  const antEl = document.getElementById('vareDetaljAntall');
  if (boks) boks.style.borderColor = lavtLager ? 'rgba(239,68,68,.35)' : '#27272a';
  if (antEl) antEl.style.color = lavtLager ? '#fca5a5' : '#f4f4f5';
  const notatBoks = document.getElementById('vareNotatBoks');
  const notatEl = document.getElementById('vareDetaljNotat');
  if (notatBoks && notatEl) {
    notatBoks.style.display = v.notat ? 'block' : 'none';
    notatEl.textContent = v.notat || '';
  }

  const historikk = (S.lagerhistorikk||[]).filter(h=>h.vareId===v.id).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
  const el = document.getElementById('vareHistorikkListe');
  el.innerHTML = historikk.length ? historikk.slice(0,50).map(h => {
    const positiv = h.endring > 0;
    const o = h.ordreId ? S.ordrer.find(x=>x.id===h.ordreId) : null;
    const tid = h.createdAt ? new Date(h.createdAt).toLocaleString('no-NO',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
    return `<div class="box" style="margin-bottom:6px;padding:11px 13px;display:flex;gap:12px;align-items:flex-start">
      <span style="flex-shrink:0;min-width:46px;text-align:center;padding:4px 8px;border-radius:10px;font-weight:800;font-size:14px;
        background:${positiv?'rgba(34,197,94,.12)':'rgba(239,68,68,.12)'};color:${positiv?'#4ade80':'#f87171'}">${positiv?'+':''}${fmtAntall(h.endring)}</span>
      <div style="flex:1;min-width:0">
        <div style="font-size:13.5px">${esc(h.ansattNavn||'—')}<span class="muted small"> · ${tid}</span></div>
        ${h.kommentar?`<div class="small muted" style="margin-top:2px">${esc(h.kommentar)}</div>`:''}
        ${o?`<span class="pill" style="margin:5px 0 0;font-size:11px;padding:3px 10px">${ordreLabel(o)}</span>`:''}
      </div>
    </div>`;
  }).join('') : '<div class="box" style="text-align:center;padding:20px"><div class="muted small">Ingen historikk ennå</div></div>';
}

function fyllPaLager(vareId) {
  const id = vareId || aktivVareId; if (!id) return;
  const v = (S.lagervarer||[]).find(x=>x.id===id); if (!v) return;
  document.getElementById('lagerEndringTittel').textContent = 'Fyll på lager';
  document.getElementById('lagerEndringUndertekst').textContent = `${v.navn} · ${fmtAntall(v.antall)} ${v.enhet} på lager`;
  document.getElementById('lagerEndringVareId').value = id;
  document.getElementById('lagerEndringFortegn').value = '1';
  document.getElementById('lagerEndringAntall').value = '';
  document.getElementById('lagerEndringKommentar').value = '';
  document.getElementById('lagerEndringForventet').value = '';
  document.getElementById('lagerEndringForventetWrap').style.display = 'block';
  document.getElementById('lagerEndringAntallLabel').textContent = 'Mottatt antall';
  openModal('lagerEndringModal');
}
function taUtFraLager(vareId) {
  const id = vareId || aktivVareId; if (!id) return;
  const v = (S.lagervarer||[]).find(x=>x.id===id); if (!v) return;
  document.getElementById('lagerEndringTittel').textContent = 'Ta ut fra lager';
  document.getElementById('lagerEndringUndertekst').textContent = `${v.navn} · ${fmtAntall(v.antall)} ${v.enhet} på lager`;
  document.getElementById('lagerEndringVareId').value = id;
  document.getElementById('lagerEndringFortegn').value = '-1';
  document.getElementById('lagerEndringAntall').value = '';
  document.getElementById('lagerEndringKommentar').value = '';
  document.getElementById('lagerEndringForventetWrap').style.display = 'none';
  document.getElementById('lagerEndringAntallLabel').textContent = 'Antall';
  openModal('lagerEndringModal');
}
function lagreLagerEndring() {
  const vareId    = document.getElementById('lagerEndringVareId').value;
  const fortegn   = Number(document.getElementById('lagerEndringFortegn').value) || 1;
  const antallRaw = Number(document.getElementById('lagerEndringAntall').value);
  let   kommentar = document.getElementById('lagerEndringKommentar').value.trim();
  const forventetRaw = fortegn>0 ? (Number(document.getElementById('lagerEndringForventet').value) || 0) : 0;
  if (!antallRaw || antallRaw <= 0) { alert('Skriv inn et antall større enn 0'); return; }
  const v = (S.lagervarer||[]).find(x=>x.id===vareId); if (!v) return;
  const endring = fortegn * antallRaw;
  if (endring < 0 && v.antall + endring < 0) {
    alert(`Kan ikke ta ut ${fmtAntall(antallRaw)} ${v.enhet} - det er kun ${fmtAntall(v.antall)} igjen på lager.`);
    return;
  }
  // Kom det mindre enn forventet? Noter det i historikken og varsle, slik at
  // noen kan følge opp med leverandøren om resten av leveransen.
  const mangler = forventetRaw > antallRaw ? forventetRaw - antallRaw : 0;
  if (mangler > 0) {
    const manglerTekst = `Forventet ${fmtAntall(forventetRaw)}, mottatt ${fmtAntall(antallRaw)} (mangler ${fmtAntall(mangler)} ${v.enhet})`;
    kommentar = kommentar ? kommentar + ' — ' + manglerTekst : manglerTekst;
  }
  registrerLagerEndring(v, endring, endring>0?'inn':'ut', null, kommentar);
  if (mangler > 0) varselMangelfullLevering(v, forventetRaw, antallRaw, mangler);
  closeModal('lagerEndringModal');
  // Oppdater den visningen man faktisk står i
  if (document.getElementById('vareDetaljView')?.style.display === 'block') renderVareDetalj();
  else if (document.getElementById('kategoriDetaljView')?.style.display === 'block') renderKategoriDetalj();
  else renderLagerListe();
}

function varselMangelfullLevering(v, forventet, mottatt, mangler) {
  edgeFetch('send-push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'mangelfull_levering', vareNavn: v.navn, forventet, mottatt, mangler, enhet: v.enhet })
  }, { stille: true }).catch(e => console.warn('Mangelfull leverings-varsel feilet:', e));
}

// Endrer beholdning for én vare og logger det i historikken. Sendes et lagerBatch-
// objekt (fra lagerBatchNy()) inn, samles database-skrivingene opp der i stedet for
// å sendes hver for seg med en gang - kalleren flusher dem samlet etterpå med
// lagerBatchFlush(). Mange samtidige enkeltkall til Supabase har vist seg upålitelige
// i denne appen før (noen forsvinner stille) - se flyttVare() som løste det likt for
// rekkefølge-oppdatering. Uten batch (vanlig enkelt-vare-endring) lagres som før, med
// en gang.
// altSkrevetServerside: true når kalleren allerede har skrevet BÅDE beholdning og historikk
// atomisk selv (lager_trekk_oppskrift/lager_angre_oppskrift_trekk, 2026-11-05) - da gjør
// denne funksjonen KUN den lokale, optimistiske oppdateringen og sideeffektene (badge,
// lav-lager-varsel, push), uten å skrive til databasen på nytt (ville dobbeltskrevet).
function registrerLagerEndring(v, endring, type, ordreId, kommentar, batchId, lagerBatch, oppskriftId, altSkrevetServerside) {
  const varLavFor = v.minAntall > 0 && (Number(v.antall)||0) <= v.minAntall;
  // Lokal, optimistisk oppdatering for umiddelbar visning - selve databaseskrivingen under
  // er nå en ATOMISK tilvekst, ikke avhengig av at denne lokale verdien er korrekt.
  v.antall = (Number(v.antall)||0) + endring;
  const erLavNa = v.minAntall > 0 && v.antall <= v.minAntall;
  // Nullstill "bestilt"-merking lokalt når varen fylles opp over grensen igjen (databasen
  // gjør den ekte, atomiske versjonen av akkurat denne logikken selv - se
  // endre_lagervare_antall_batch()).
  if (!erLavNa && v.bestilt) v.bestilt = false;

  const hId = 'lh_' + Date.now() + '_' + Math.floor(Math.random()*1000);
  const hist = { id:hId, vareId:v.id, vareNavn:v.navn, endring, type, ordreId:ordreId||null, batchId:batchId||null, oppskriftId:oppskriftId||null, ansattNavn: me?me.navn:'', kommentar:kommentar||'', createdAt:new Date().toISOString() };
  S.lagerhistorikk = S.lagerhistorikk || [];
  S.lagerhistorikk.unshift(hist);

  if (!altSkrevetServerside) {
    // Selve beholdnings-endringen skrives nå som en ATOMISK tilvekst i databasen
    // (endre_lagervare_antall_batch, se migrasjonen 20261022160000) i stedet for å skrive
    // denne øktens lokalt beregnede ABSOLUTTVERDI - to uavhengige endringer på samme vare tett
    // i tid (f.eks. manuelt uttak på én ordre og et automatisk oppskrift-trekk på en annen,
    // begge mot samme delte lagervare) kunne ellers overskrive hverandre og la feil
    // sluttantall bli stående (funnet 2026-10-22, samme rotårsak som
    // dokumenter-/endringer-/fikenLinjer-kappløpet).
    const vareDelta = {vareId:v.id, endring};
    const historikkInnsetting = {id:hId, vare_id:v.id, vare_navn:v.navn, endring, type, ordre_id:ordreId||null, batch_id:batchId||null, oppskrift_id:oppskriftId||null, ansatt_navn: me?me.navn:'', kommentar:kommentar||''};
    if (lagerBatch) {
      lagerBatch.vareDeltaer.push(vareDelta);
      lagerBatch.historikkInnsettinger.push(historikkInnsetting);
    } else if (db) {
      db.rpc('endre_lagervare_antall_batch', { p_endringer: [vareDelta] })
        .then(r=>{if(r.error) console.error('Lagerbeholdning-oppdatering feilet:', r.error.message);});
      db.from('lagerhistorikk').insert(historikkInnsetting)
        .then(r=>{if(r.error) console.error('Lagerhistorikk-lagring feilet:', r.error.message);});
    }
  }
  oppdaterLagerVarselBadge();
  renderGlobalLavLagerVarsel();

  // Send push kun i det øyeblikket varen krysser under grensen, ikke hver gang den er lav
  if (erLavNa && !varLavFor) {
    edgeFetch('send-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'lav_lager', vareNavn: v.navn, antall: v.antall, enhet: v.enhet, minAntall: v.minAntall })
    }, { stille: true }).catch(e => console.warn('Lav lager-varsel feilet:', e));
  }
  return hist;
}

// Se registrerLagerEndring() sin kommentar - samler opp flere varers endringer for én
// samlet upsert/insert i stedet for ett Supabase-kall per vare i en oppskrift.
function lagerBatchNy() {
  return { vareDeltaer: [], historikkInnsettinger: [] };
}
async function lagerBatchFlush(lagerBatch) {
  if (!db || !lagerBatch) return;
  if (lagerBatch.vareDeltaer.length) {
    // Atomisk tilvekst for alle varene i batchen i ÉTT kall (samme funksjon som
    // registrerLagerEndring() sin enkelt-vare-variant bruker, se migrasjonen
    // 20261022160000) - ikke en absoluttverdi-upsert basert på nettleserens lokale kopi.
    const { error } = await db.rpc('endre_lagervare_antall_batch', { p_endringer: lagerBatch.vareDeltaer });
    if (error) console.error('Lagerbeholdning-batch-oppdatering feilet:', error.message);
  }
  if (lagerBatch.historikkInnsettinger.length) {
    const { error } = await db.from('lagerhistorikk').insert(lagerBatch.historikkInnsettinger);
    if (error) console.error('Lagerhistorikk-batch-lagring feilet:', error.message);
  }
}

// Marker en enkelt vare som bestilt (skjuler den fra lav-lager-varselet til den fylles opp igjen)
function settVareBestilt(vareId, val) {
  const v = (S.lagervarer||[]).find(x=>x.id===vareId); if (!v) return;
  // En vare med en åpen bestilling (Lager > Bestillinger) er bestilt til bestillingen er mottatt eller kansellert - flagget følger den.
  if (!val && typeof harApenBestilling === 'function' && harApenBestilling(v.id)) { visToast('Varen har en åpen bestilling. Motta eller kanseller den under Bestillinger.'); return; }
  v.bestilt = !!val;
  if (db) db.from('lagervarer').update({bestilt:v.bestilt}).eq('id', v.id)
    .then(r=>{if(r.error) console.error('Bestilt-oppdatering feilet:', r.error.message);});
  oppdaterLagerVarselBadge();
  renderGlobalLavLagerVarsel();
  if (document.getElementById('vareDetaljView')?.style.display === 'block') renderVareDetalj();
}

// Marker FLERE varer som bestilt samtidig med ÉN samlet databaseoppdatering i stedet for ett
// kall per vare (samme batch-mønster som lagerBatchFlush() over) - brukt av
// settKategoriBestilt/bestillAvhukede/bestillAltFraListe under, IKKE av enkelt-knappen i
// vareDetalj (den bruker fortsatt settVareBestilt() direkte - kun én vare, ingen løkke).
// Funnet i gjennomgang av "appen føles treig" 2026-10-08: å merke flere varer bestilt
// samtidig ga før én nettverksrunde per vare, i stedet for én samlet.
async function settVarerBestiltBatch(ids, val) {
  const oppdaterte = ids.map(id => (S.lagervarer||[]).find(x=>x.id===id)).filter(Boolean);
  oppdaterte.forEach(v => { v.bestilt = !!val; });
  if (db && oppdaterte.length) {
    const { error } = await db.from('lagervarer').upsert(oppdaterte.map(v=>({id:v.id, bestilt:v.bestilt})), {onConflict:'id'});
    if (error) console.error('Bestilt-batch-oppdatering feilet:', error.message);
  }
  oppdaterLagerVarselBadge();
  renderGlobalLavLagerVarsel();
  if (document.getElementById('vareDetaljView')?.style.display === 'block') renderVareDetalj();
}
// Marker alle lave, ikke-bestilte varer i en kategori (innenfor en gitt modell, om satt)
// som bestilt samlet - modell trengs for å ikke blande sammen samme kategorinavn brukt av
// flere modeller (f.eks. "Modul-system" for både EV9 og en annen modell).
function settKategoriBestilt(kategori, modell) {
  const varer = (S.lagervarer||[]).filter(v => (v.kategori||'Uten kategori') === kategori && (v.modell||'') === (modell||'') && v.minAntall > 0 && v.antall <= v.minAntall && !v.bestilt);
  settVarerBestiltBatch(varer.map(v=>v.id), true);
}

// ════════════════════════════════════════════════════
// BESTILLINGSLISTE — samler alle lave varer i én liste, gruppert per modell+kategori.
// Kan også begrenses til én bestemt underkategori (bestillingslisteFilter) - satt av
// apneBestillingslisteForKategori(), brukt til å laste ned/skrive ut en egen
// bestillingsliste-PDF per underkategori (f.eks. for å sende til riktig leverandør) i
// stedet for alltid den store samlelisten. Virker automatisk for enhver ny underkategori
// som lages, siden det bare filtrerer på modell+kategori-verdiene, ikke en fast liste.
// ════════════════════════════════════════════════════
let bestillingslisteFilter = null; // null = alt, ellers {modell, kategori}

function laveVarerForBestilling() {
  return (S.lagervarer||[]).filter(v => v.minAntall > 0 && v.antall <= v.minAntall && !v.bestilt);
}

function bestillingslisteGruppert() {
  const grupper = {};
  let varer = laveVarerForBestilling();
  if (bestillingslisteFilter) {
    varer = varer.filter(v => (v.kategori||'Uten kategori') === bestillingslisteFilter.kategori && (v.modell||'') === (bestillingslisteFilter.modell||''));
  }
  varer.forEach(v => {
    const nokkel = v.modell ? `${v.modell} – ${v.kategori||'Uten kategori'}` : (v.kategori || 'Uten kategori');
    (grupper[nokkel] = grupper[nokkel] || []).push(v);
  });
  return grupper;
}

// Hovedinngangen fra Lager-oversikten og de globale lav-lager-varslene - viser ALT.
function apneBestillingslisteGlobal() {
  bestillingslisteFilter = null;
  visBestillingsliste();
}

// Fra en underkategori-side (kategoriDetaljView) - viser KUN denne underkategorien, slik
// at man kan laste den ned/skrive den ut for seg selv.
function apneBestillingslisteForKategori(modell, kategori) {
  bestillingslisteFilter = { modell: modell||'', kategori };
  visBestillingsliste();
}

function visBestillingsliste() {
  const grupper = bestillingslisteGruppert();
  const antall = Object.values(grupper).reduce((s,a)=>s+a.length, 0);
  const el = document.getElementById('bestillingslisteInnhold');

  const tittelEl = document.getElementById('bestillingslisteTittel');
  const undertekstEl = document.getElementById('bestillingslisteUndertekst');
  if (tittelEl && undertekstEl) {
    if (bestillingslisteFilter) {
      const navn = bestillingslisteFilter.modell ? `${bestillingslisteFilter.modell} – ${bestillingslisteFilter.kategori}` : bestillingslisteFilter.kategori;
      tittelEl.textContent = 'Bestillingsliste – ' + navn;
      undertekstEl.textContent = `Kun varer under lav-grensen i denne underkategorien.`;
    } else {
      tittelEl.textContent = 'Bestillingsliste';
      undertekstEl.textContent = 'Alle varer under lav-grensen, gruppert per kategori.';
    }
  }

  el.innerHTML = antall ? `
    <div class="box" style="display:flex;align-items:center;gap:13px;margin-bottom:12px;border-color:rgba(239,68,68,.35)">
      <span style="flex-shrink:0;width:36px;height:36px;border-radius:999px;background:rgba(239,68,68,.16);border:1px solid rgba(239,68,68,.4);color:#fca5a5;display:flex;align-items:center;justify-content:center;font-weight:800">!</span>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700;color:#fca5a5">${antall} vare${antall===1?'':'r'} under minimum</div>
        <div class="small muted">Fordelt på ${Object.keys(grupper).length} kategori${Object.keys(grupper).length===1?'':'er'}</div>
      </div>
    </div>` + Object.entries(grupper).map(([kat, varer]) => `
      <div class="box" style="padding:0;overflow:hidden;margin-bottom:9px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px 14px;border-bottom:1px solid #27272a">
          <b style="font-size:14px">${esc(kat)}</b>
          <div style="display:flex;gap:7px;align-items:center;flex-shrink:0">
            <span class="pill bad" style="margin:0;font-size:11px;padding:3px 10px">${varer.length}</span>
            <button class="btn sm" style="padding:4px 10px;font-size:11.5px"
              onclick="settKategoriBestilt('${esc(varer[0].kategori||'Uten kategori').replace(/'/g,"\\'")}','${esc(varer[0].modell||'').replace(/'/g,"\\'")}');visBestillingsliste()">✓ Bestilt</button>
          </div>
        </div>
        ${varer.map(v=>`
          <div style="display:flex;align-items:center;gap:12px;padding:11px 14px;border-top:1px solid #ffffff08">
            <input type="checkbox" class="bestill-chk" data-vare-id="${v.id}"
              style="width:17px;height:17px;accent-color:#22c55e;flex-shrink:0;cursor:pointer">
            <div style="flex:1;min-width:0">
              <div style="font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(v.navn)}</div>
              ${v.tegningsnummer?`<div class="small muted" style="font-size:11.5px">${esc(v.tegningsnummer)}</div>`:''}
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:13px;color:#fca5a5;font-weight:700">${fmtAntall(v.antall)} / ${fmtAntall(v.minAntall)}</div>
              <div class="small muted" style="font-size:11px">${esc(v.enhet)}</div>
            </div>
          </div>`).join('')}
      </div>`).join('')
    : '<div class="box" style="text-align:center;padding:26px"><div style="font-size:26px;margin-bottom:6px">✓</div><div class="muted small">Ingen varer er under lav-grensen akkurat nå.</div></div>';

  document.getElementById('bestillingslisteHandlinger').style.display = antall ? 'flex' : 'none';
  openModal('bestillingslisteModal');
}

// Merker bare varene brukeren faktisk har huket av. I praksis bestiller man fra
// én leverandør av gangen, ikke hele listen samtidig.
function bestillAvhukede() {
  const ids = [...document.querySelectorAll('.bestill-chk:checked')].map(c => c.dataset.vareId);
  if (!ids.length) { visToast('Huk av varene du har bestilt'); return; }
  settVarerBestiltBatch(ids, true);
  renderLagerListe();
  visToast(`${ids.length} vare${ids.length===1?'':'r'} merket som bestilt`);
  visBestillingsliste();
}

function bestillingslisteSomTekst() {
  const grupper = bestillingslisteGruppert();
  const dato = new Date().toLocaleDateString('no');
  let tekst = `Bestillingsliste – ${dato}\n\n`;
  Object.entries(grupper).forEach(([kat, varer]) => {
    tekst += `${kat}:\n`;
    varer.forEach(v => { tekst += `- ${v.navn}${v.tegningsnummer?` (${v.tegningsnummer})`:''} (${fmtAntall(v.antall)} av ${fmtAntall(v.minAntall)} ${v.enhet} igjen)\n`; });
    tekst += '\n';
  });
  return tekst.trim();
}

function kopierBestillingsliste() {
  const tekst = bestillingslisteSomTekst();
  navigator.clipboard.writeText(tekst)
    .then(()=>visToast('Bestillingsliste kopiert'))
    .catch(()=>visToast('Klarte ikke å kopiere'));
}

// Åpner et rent, utskriftsvennlig ark og trigger utskriftsdialogen direkte -
// ingen PDF-nedlasting nødvendig, bruker skriver rett fra nettleseren.
// Felles ark for både utskrift og PDF - samme mal, så de aldri kommer i utakt.
function bestillingslisteArkHTML() {
  const grupper = bestillingslisteGruppert();
  const antallVarer = Object.values(grupper).reduce((s,v)=>s+v.length,0);
  const dato = new Date().toLocaleDateString('nb-NO', {day:'numeric', month:'long', year:'numeric'});
  const LOGO = 'logoer/logo-lys-bakgrunn.png';
  const omfangTekst = bestillingslisteFilter
    ? (bestillingslisteFilter.modell ? `${bestillingslisteFilter.modell} – ${bestillingslisteFilter.kategori}` : bestillingslisteFilter.kategori)
    : "Salmaker'n · varelager";

  const innhold = Object.entries(grupper).map(([kat, varer]) => `
    <h2>${esc(kat)} <span class="kat-antall">${varer.length} vare${varer.length===1?'':'r'}</span></h2>
    <table>
      <tr class="hode">
        <td class="boks-hode"></td>
        <td>Vare</td>
        <td class="antall">På lager / minimum</td>
      </tr>
      ${varer.map(v=>`
        <tr>
          <td class="boks"></td>
          <td>${esc(v.navn)}${v.tegningsnummer?` <span class="tegn">${esc(v.tegningsnummer)}</span>`:''}</td>
          <td class="antall"><b>${fmtAntall(v.antall)}</b> / ${fmtAntall(v.minAntall)} ${esc(v.enhet)}</td>
        </tr>`).join('')}
    </table>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>Bestillingsliste ${dato}</title>
    <style>
      *{box-sizing:border-box}
      body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;background:#fff;padding:32px;max-width:760px;margin:0 auto}
      .topp{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #cc0000;padding-bottom:14px;margin-bottom:6px}
      .topp img{height:52px;object-fit:contain}
      h1{font-size:22px;font-weight:bold;color:#cc0000;margin:0}
      .undertittel{font-size:12.5px;color:#666;margin-top:3px}
      .topp-h{text-align:right}
      .dato{font-size:13px;color:#555}
      .antall-varsel{font-weight:bold;font-size:14px;margin-top:3px}
      h2{font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#cc0000;
         border-bottom:1px solid #e5e5e5;padding-bottom:5px;margin:26px 0 2px;
         display:flex;justify-content:space-between;align-items:baseline}
      .kat-antall{font-size:11px;letter-spacing:0;text-transform:none;color:#999;font-weight:normal}
      table{width:100%;border-collapse:collapse}
      td{padding:8px 4px;border-bottom:1px dotted #d4d4d8;font-size:14px;vertical-align:middle}
      td.boks{width:26px}
      td.boks::before{content:'';display:block;width:16px;height:16px;border:1.5px solid #1a1a1a;border-radius:3px}
      td.antall{text-align:right;color:#555;white-space:nowrap;font-size:13px}
      tr.hode td{font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:#8a8a8a;
                 border-bottom:1.5px solid #1a1a1a;padding-bottom:4px}
      tr.hode td.boks-hode::before{content:none}
      .tegn{color:#999;font-size:12px}
      .signaturer{display:flex;gap:28px;margin-top:44px;page-break-inside:avoid}
      .sign{flex:1}
      .sign-linje{height:36px;border-bottom:1px solid #1a1a1a}
      .sign-lbl{font-size:12px;color:#666;margin-top:6px}
      .bunn{margin-top:28px;padding-top:10px;border-top:1px solid #e5e5e5;font-size:11px;color:#999;text-align:center}
      @media print{ body{padding:0} h2{page-break-after:avoid} tr{page-break-inside:avoid} }
    </style></head>
    <body>
      <div class="topp">
        <img src="${LOGO}" alt="Salmaker'n">
        <div class="topp-h">
          <h1>Bestillingsliste</h1>
          <div class="undertittel">${esc(omfangTekst)}</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">
        <span class="dato">${dato}</span>
        <span class="antall-varsel">${antallVarer} vare${antallVarer===1?'':'r'} under minimum</span>
      </div>
      ${innhold || '<p style="color:#666">Ingen varer er under lav-grensen akkurat nå.</p>'}
      <div class="signaturer">
        <div class="sign"><div class="sign-linje"></div><div class="sign-lbl">Bestilt av</div></div>
        <div class="sign"><div class="sign-linje"></div><div class="sign-lbl">Dato</div></div>
      </div>
      <div class="bunn">Generert fra Salmaker'n · ${dato}</div>
    </body></html>`;
}

// Åpner arket i eget vindu og trigger utskriftsdialogen. Venter på logoen først,
// ellers mangler den i PDF-en - samme mønster som genPDF().
function apneBestillingslisteArk() {
  const vindu = window.open('', '_blank');
  if (!vindu) { visToast('Nettleseren blokkerte vinduet – tillat popup og prøv igjen'); return; }
  vindu.document.write(bestillingslisteArkHTML());
  vindu.document.close();

  let skrevetUt = false;
  const skrivUt = () => { if (skrevetUt) return; skrevetUt = true; vindu.focus(); vindu.print(); };
  const bilder = [...vindu.document.images];
  if (!bilder.length) skrivUt();
  else {
    let lastet = 0;
    const ferdig = () => { if (++lastet >= bilder.length) skrivUt(); };
    bilder.forEach(img => img.complete ? ferdig() : (img.addEventListener('load', ferdig), img.addEventListener('error', ferdig)));
  }
  setTimeout(skrivUt, 4000);
}

function skrivUtBestillingsliste() { apneBestillingslisteArk(); }

function lastNedBestillingslistePDF() {
  visToast('Velg «Lagre som PDF» i utskriftsdialogen');
  apneBestillingslisteArk();
}

function bestillAltFraListe() {
  const varer = laveVarerForBestilling();
  if (!varer.length) return;
  if (!confirm(`Merk alle ${varer.length} varer på listen som bestilt?`)) return;
  settVarerBestiltBatch(varer.map(v=>v.id), true);
  renderLagerListe();
  closeModal('bestillingslisteModal');
}

// Globalt lav-lager-varsel i toppmenyen, synlig uansett hvilken side man er på
function renderGlobalLavLagerVarsel() {
  const el = document.getElementById('globalLavLagerVarsel');
  if (!el) return;
  const paaLagerSiden = document.getElementById('lager')?.classList.contains('active');
  if (!me || me.rolle !== 'admin' || !paaLagerSiden) { el.style.display = 'none'; el.innerHTML = ''; return; }
  const lave = (S.lagervarer||[]).filter(v => v.minAntall > 0 && v.antall <= v.minAntall && !v.bestilt);
  if (!lave.length) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'block';
  const navn = lave.slice(0,3).map(v=>esc(v.navn)).join(', ') + (lave.length>3?` +${lave.length-3} til`:'');
  el.innerHTML = `<div onclick="apneBestillingslisteGlobal()" style="cursor:pointer;background:#450a0a;border:1px solid #ef4444cc;border-radius:16px;padding:12px 14px;margin-top:8px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
    <span style="flex-shrink:0;width:32px;height:32px;border-radius:999px;background:#7f1d1d;color:#fca5a5;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px">!</span>
    <div style="flex:1;min-width:0">
      <div style="color:#fca5a5;font-weight:700;font-size:13px">${lave.length} vare${lave.length===1?'':'r'} under minimum</div>
      <div class="small muted" style="margin-top:1px">${navn}</div>
    </div>
    <span class="small" style="color:#fca5a5;flex-shrink:0;white-space:nowrap">Åpne bestillingsliste →</span>
  </div>`;
}

// Naviger til Lager-fanen og rett inn i varen fra varselet, uansett hvilken side man star pa
function gaaTilVareFraVarsel(vareId) {
  showPage('lager', document.getElementById('lagerTab'));
  visVareDetalj(vareId);
}

// ════════════════════════════════════════════════════
// LAGER-OPPSKRIFTER
// ════════════════════════════════════════════════════
// Admin skal IKKE kunne opprette/redigere/slette oppskrifter (bedt om av Henrik
// 2026-10-01 - motsatt av det vanlige mønsteret, men eksplisitt ønsket sånn). Ansatt og
// godkjenner beholder tilgangen uendret. Sjekkes BÅDE i UI (knapper skjules) og inni hver
// funksjon (reell sperre).
function oppskriftKanEndre() { return !!(me && me.rolle !== 'admin'); }

let oppskriftAktivModell = null;

function refreshOppskriftVisning() {
  if (oppskriftAktivModell && document.getElementById('oppskriftModellDetaljView')?.style.display !== 'none') {
    renderOppskriftModellDetalj();
  } else if (document.getElementById('oppskriftModellerView')?.style.display !== 'none') {
    renderOppskriftModellerListe();
  }
}

function visOppskriftModeller() {
  oppskriftAktivModell = null;
  document.getElementById('lagerListeView').style.display = 'none';
  document.getElementById('kategoriDetaljView').style.display = 'none';
  document.getElementById('vareDetaljView').style.display = 'none';
  document.getElementById('oppskriftModellDetaljView').style.display = 'none';
  document.getElementById('oppskriftModellerView').style.display = 'block';
  renderOppskriftModellerListe();
  window.scrollTo(0, 0);
}

function visMaterialbehov() {
  document.getElementById('lagerListeView').style.display = 'none';
  document.getElementById('modellDetaljView').style.display = 'none';
  document.getElementById('kategoriDetaljView').style.display = 'none';
  document.getElementById('vareDetaljView').style.display = 'none';
  document.getElementById('oppskriftModellerView').style.display = 'none';
  document.getElementById('oppskriftModellDetaljView').style.display = 'none';
  document.getElementById('materialbehovView').style.display = 'block';
  renderMaterialbehov();
  window.scrollTo(0, 0);
}

// Materialbehov (s09-003, del 2 - Henrik: "kun det som blir huket av") - summerer KUN
// faktiske uttak gjort via en huket oppskrift (lagerhistorikk.oppskriftId satt, se
// registrerLagerEndring/toggleOppskriftPaaOrdre) på ordrer som fortsatt er "i arbeid"
// (ikke arkivert, og alt unntatt status 'hentet'). Viser altså hvor mye av hver del som allerede er bundet
// opp i biler som står i verkstedet nå - bevisst IKKE alt som bare matcher modellen
// (oppskriftMatcherOrdre), siden valgfritt tilleggsutstyr ikke nødvendigvis blir valgt.
function renderMaterialbehov() {
  const el = document.getElementById('materialbehovListe'); if (!el) return;
  // En lukket (arkivert) ordre er ferdig uansett status: en leveranse har andre statuser enn Hentet, og en admin kan lukke en ordre i en annen status (overstyring), så uten
  // arkiv-sjekken ble delene til hver slik lukket ordre telt som «bundet opp i aktive ordrer» for alltid (funnet 2026-11-19).
  const aktiveOrdreIder = new Set((S.ordrer||[]).filter(o => o.status !== 'arkivert' && o.ordreStatus !== 'hentet').map(o => o.id));
  const behovPerVare = {};
  (S.lagerhistorikk||[]).forEach(h => {
    if (!h.oppskriftId || !h.ordreId || !aktiveOrdreIder.has(h.ordreId) || h.endring >= 0) return;
    behovPerVare[h.vareId] = (behovPerVare[h.vareId] || 0) + (-h.endring);
  });
  const rader = Object.entries(behovPerVare)
    .map(([vareId, trengt]) => ({ v: (S.lagervarer||[]).find(x => x.id === vareId), trengt }))
    .filter(r => r.v)
    .sort((a, b) => b.trengt - a.trengt || a.v.navn.localeCompare(b.v.navn, 'no'));
  if (!rader.length) {
    el.innerHTML = '<div class="box" style="text-align:center;padding:24px"><div class="muted small">Ingen deler er bundet opp i pågående arbeid ennå - huk av en oppskrift på en ordre for å se den her.</div></div>';
    return;
  }
  // Ingen "mangel"-sammenligning mot antall på lager her med vilje - trengt er en SUM av
  // allerede trukne uttak (de skjedde idet oppskriften ble huket av), så antall på lager
  // har allerede disse trukket fra. trengt > antall ville derfor IKKE bety en reell
  // mangel/fremtidig underskudd, bare at samme vare er brukt mye på tvers av flere aktive
  // ordrer - en slik sammenligning ville sett ut som et varsel uten å faktisk være ett.
  el.innerHTML = `<div class="lager-grid">${rader.map(({v, trengt}) => `
    <div class="box" style="cursor:pointer" onclick="visVareDetalj('${v.id}')">
      <b style="font-size:15px">${esc(v.navn)}</b>
      ${v.modell || v.kategori ? `<div class="small" style="font-size:11px;color:#8f8f96;margin-top:2px">${[v.modell, v.kategori].filter(Boolean).map(esc).join(' › ')}</div>` : ''}
      <div style="display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;margin-top:8px">
        <span style="font-size:22px;font-weight:800;letter-spacing:-.5px">${fmtAntall(trengt)}</span>
        <span class="muted" style="font-size:12px">${esc(v.enhet)} bundet opp i aktive ordrer</span>
      </div>
      <div class="small muted" style="margin-top:4px">${fmtAntall(v.antall)} ${esc(v.enhet)} på lager nå</div>
    </div>`).join('')}</div>`;
}

function renderOppskriftModellerListe() {
  const el = document.getElementById('oppskriftModellerListe');
  const modeller = [...new Set([...alleKjenteModeller(), ...(S.lagerOppskrifter||[]).map(o=>o.biltype).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'no'));
  if (!modeller.length) { el.innerHTML = '<div class="card"><div class="muted small">Ingen modeller ennå. Lag en utstyr-mal med en biltype under Mer først.</div></div>'; return; }
  el.innerHTML = `<div class="grid g3">${modeller.map(m => {
    const oppskrifter = (S.lagerOppskrifter||[]).filter(o=>o.biltype===m);
    const antallDeler = new Set(oppskrifter.flatMap(o => (o.ingredienser||[]).map(i=>i.vareId))).size;
    return `<div class="box" style="cursor:pointer" onclick="visOppskriftModell('${esc(m).replace(/'/g,"\\'")}')">
      <div class="row"><b>${esc(m)}</b><span style="color:#a1a1aa">›</span></div>
      <div class="small muted" style="margin-top:2px">${
        oppskrifter.length
          ? `${oppskrifter.length} oppskrift${oppskrifter.length===1?'':'er'} · ${antallDeler} deler totalt`
          : 'Ingen oppskrift ennå'
      }</div>
    </div>`;
  }).join('')}</div>`;
}

function visOppskriftModell(modell) {
  oppskriftAktivModell = modell;
  document.getElementById('oppskriftModellerView').style.display = 'none';
  document.getElementById('oppskriftModellDetaljView').style.display = 'block';
  renderOppskriftModellDetalj();
  window.scrollTo(0, 0);
}

function tilbakeFraOppskriftModell() {
  document.getElementById('oppskriftModellDetaljView').style.display = 'none';
  visOppskriftModeller();
}

function renderOppskriftModellDetalj() {
  const modell = oppskriftAktivModell; if (!modell) return;
  document.getElementById('oppskriftModellTittel').textContent = modell;
  const oppskrifter = (S.lagerOppskrifter||[]).filter(o=>o.biltype===modell)
    .sort((a,b)=> (a.type||'ombygging').localeCompare(b.type||'ombygging') || a.navn.localeCompare(b.navn,'no'));

  // Generell oversikt: alle deler brukt i minst én oppskrift for modellen, uavhengig av hvilken
  const delerMap = {};
  oppskrifter.forEach(o => (o.ingredienser||[]).forEach(i => {
    const v = (S.lagervarer||[]).find(x=>x.id===i.vareId); if (!v) return;
    (delerMap[i.vareId] = delerMap[i.vareId] || {navn:v.navn, enhet:v.enhet, bruk:[]}).bruk.push({navn:o.navn, antall:i.antall});
  }));
  const generellEl = document.getElementById('oppskriftModellGenerellOversikt');
  const delerListe = Object.values(delerMap).sort((a,b)=>a.navn.localeCompare(b.navn,'no'));
  generellEl.innerHTML = delerListe.length ? delerListe.map(d => `
    <div class="box" style="margin-bottom:5px;padding:8px 10px">
      <b>${esc(d.navn)}</b>
      <div class="small muted" style="margin-top:2px">${d.bruk.map(b=>`${fmtAntall(b.antall)} ${esc(d.enhet)} – ${esc(b.navn)}`).join(', ')}</div>
    </div>`).join('') : '<div class="muted small">Ingen deler lagt til på noen oppskrift ennå</div>';

  const TYPE_LABEL = {ombygging:'Ombygging', ekstra_utstyr:'Ekstra utstyr'};
  const oppskriftBoksHTML = o => {
    const deler = (o.ingredienser||[]).map(i => {
      const v = (S.lagervarer||[]).find(x=>x.id===i.vareId);
      return v ? `<span class="pill" style="margin:0;font-size:11.5px;padding:3px 10px">${fmtAntall(i.antall)} ${esc(v.enhet)} · ${esc(v.navn)}</span>` : null;
    }).filter(Boolean);
    return `<div class="box" style="margin-bottom:7px;padding:13px 14px">
      <div class="row">
        <b>${esc(o.navn)}</b>
        <div style="display:flex;gap:6px;align-items:center;flex-shrink:0">
          <span class="pill" style="margin:0;font-size:11px;padding:3px 10px">${(o.ingredienser||[]).length} deler</span>
          ${oppskriftKanEndre() ? `<button class="btn sm" onclick="apneRedigerOppskrift('${o.id}')">✎</button>
          <button class="btn sm red" onclick="slettOppskrift('${o.id}')">🗑</button>` : ''}
        </div>
      </div>
      ${deler.length
        ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:9px">${deler.join('')}</div>`
        : '<div class="small muted" style="margin-top:6px">Ingen deler lagt til</div>'}
    </div>`;
  };
  // To egne seksjoner (Ombygging/Ekstra utstyr) - samme inndeling som avkrysningslistene
  // på selve ordren, se renderOrdreLagerbruk() i lager.js, slik at det er tydelig hvilken
  // liste en ny oppskrift havner i.
  const seksjonHTML = (type, modellEsc) => {
    const treff = oppskrifter.filter(o => (o.type||'ombygging')===type);
    return `<div class="card" style="margin-top:12px">
      <div class="row">
        <div class="h">${TYPE_LABEL[type]}</div>
        ${oppskriftKanEndre() ? `<button class="btn sm red" onclick="apneNyOppskrift('${modellEsc}','${type}')">+ Ny oppskrift</button>` : ''}
      </div>
      ${treff.length
        ? treff.map(oppskriftBoksHTML).join('')
        : `<div class="muted small" style="margin-top:8px">Ingen ${TYPE_LABEL[type].toLowerCase()}-oppskrifter for denne modellen ennå</div>`}
    </div>`;
  };
  const modellEsc = esc(modell).replace(/'/g,"\\'");
  document.getElementById('oppskriftVariantListeKort').innerHTML =
    seksjonHTML('ombygging', modellEsc) + seksjonHTML('ekstra_utstyr', modellEsc);
}

let oppskriftVisAlleVarer = false;

// Filtrerer på Modell (ikke Kategori) - matcher det som velges i "Modell"-feltet på
// oppskriften mot lagervarer.modell. Grupperingen under (per v.kategori) viser dermed
// automatisk ALLE underkategoriene for modellen (Modul-system, Kasse, Plater, osv.) som
// egne bolker i velgeren, slik at man kan huke av deler fra flere underkategorier i én
// og samme oppskrift - se lagervarer.modell/kategori i renderLagerListe()/renderModellDetalj().
function fyllOppskriftVareListe(forhaandsvalgt) {
  forhaandsvalgt = forhaandsvalgt || {};
  const biltype = document.getElementById('oppskriftBiltype').value;
  const el = document.getElementById('oppskriftIngrediensListe');
  let varer = (S.lagervarer||[]).slice();
  // Varer UTEN modell satt regnes som felles for alle modeller (f.eks. en "Skruer"-
  // kategori som brukes på tvers) - tas alltid med i tillegg til den valgte modellens egne.
  const iModell = biltype ? varer.filter(v => !v.modell || v.modell.toLowerCase() === biltype.toLowerCase()) : [];
  const brukAlle = oppskriftVisAlleVarer || !biltype || !iModell.length;
  varer = (brukAlle ? varer : iModell).sort((a,b)=>a.navn.localeCompare(b.navn,'no'));

  if (!varer.length) {
    el.innerHTML = '<div class="muted small">Ingen varer i lageret ennå. Legg til varer under Lager først.</div>';
    return;
  }

  // Hver underkategori vises som en nedtrekkbar boks ("X av Y valgt") i stedet for alltid
  // synlig - samme mønster/funksjoner som Ombygging/Ekstra utstyr-listene på ordren
  // (toggleOppskriftDropdown()/lukkAlleOppskriftDropdowns() lenger opp i denne filen).
  // Trenger ikke gjenopprette åpen-tilstand ved re-render slik den andre bruken gjør,
  // siden avkrysning her ikke trigger noen re-render av hele listen.
  el.innerHTML = `
    ${(!brukAlle || (biltype && iModell.length)) ? `<div class="small" style="margin-bottom:6px">
      <a href="#" onclick="event.preventDefault();oppskriftVisAlleVarer=!oppskriftVisAlleVarer;fyllOppskriftVareListe(lesOppskriftIngredienser());" style="color:#f87171">
        ${oppskriftVisAlleVarer ? '↩ Vis kun varer i "'+esc(biltype)+'"-modellen' : '+ Vis alle varer i lageret (ikke bare "'+esc(biltype)+'")'}
      </a>
    </div>` : ''}
    ${(() => {
      const grupper = {};
      varer.forEach(v => { const k = v.kategori || 'Uten kategori'; (grupper[k] = grupper[k] || []).push(v); });
      return Object.entries(grupper).map(([kat, katVarer], idx) => {
        const valgtIKat = katVarer.filter(v => forhaandsvalgt[v.id] != null).length;
        const ddId = 'oppskriftKatDD_' + idx + '_' + kat.replace(/[^a-zA-Z0-9]/g,'_');
        return `<div class="felt-wrap oppskrift-dd-wrap" style="margin-bottom:10px">
          <div onclick="toggleOppskriftDropdown(event,'${ddId}')" style="width:100%;padding:9px 12px;border-radius:12px;background:#27272a;color:#f4f4f5;border:1px solid ${valgtIKat?'#ef4444':'#3f3f46'};font-size:13px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px">
            <span>${esc(kat)} — <span id="${ddId}_teller">${valgtIKat} av ${katVarer.length}</span> valgt</span>
            <span style="flex-shrink:0;color:#a1a1aa">▾</span>
          </div>
          <div class="oppskrift-dd-liste" id="${ddId}">
            ${katVarer.map(v => {
              const valgt = forhaandsvalgt[v.id] != null;
              return `<label style="display:flex;align-items:center;gap:9px;padding:9px 12px;border-bottom:1px solid #ffffff08">
                <input type="checkbox" class="oppskrift-vare-chk" data-vare-id="${v.id}" ${valgt?'checked':''}
                  onchange="this.nextElementSibling.style.display=this.checked?'inline-block':'none';oppdaterOppskriftKatTeller('${ddId}')"
                  style="width:16px;height:16px;accent-color:#ef4444;flex-shrink:0">
                <input type="number" class="oppskrift-vare-antall" min="0" step="any" value="${valgt?forhaandsvalgt[v.id]:1}"
                  style="width:64px;display:${valgt?'inline-block':'none'};flex-shrink:0">
                <span style="font-size:13px;flex:1;min-width:0">${esc(v.navn)} <span class="muted small">(${esc(v.enhet)})</span></span>
              </label>`;
            }).join('')}
          </div>
        </div>`;
      }).join('');
    })()}
  `;
}

// Oppdaterer "X av Y valgt"-teksten og rammefargen på trigger-raden når en avkrysning
// endres inni en underkategori-dropdown i oppskrift-vare-velgeren.
function oppdaterOppskriftKatTeller(ddId) {
  const dd = document.getElementById(ddId); if (!dd) return;
  const alle = dd.querySelectorAll('.oppskrift-vare-chk');
  const valgt = dd.querySelectorAll('.oppskrift-vare-chk:checked');
  const teller = document.getElementById(ddId + '_teller');
  if (teller) teller.textContent = `${valgt.length} av ${alle.length}`;
  const trigger = dd.previousElementSibling;
  if (trigger) trigger.style.borderColor = valgt.length ? '#ef4444' : '#3f3f46';
}

function lesOppskriftIngredienser() {
  const valgt = {};
  document.querySelectorAll('#oppskriftIngrediensListe .oppskrift-vare-chk').forEach(chk => {
    if (chk.checked) valgt[chk.dataset.vareId] = Number(chk.nextElementSibling.value) || 1;
  });
  return valgt;
}

function apneNyOppskrift(forhaandsvalgtModell, forhaandsvalgtType) {
  if (!oppskriftKanEndre()) return;
  if (!(S.lagervarer||[]).length) { alert('Legg til minst én vare i lageret først'); return; }
  document.getElementById('oppskriftModalTittel').textContent = 'Ny oppskrift';
  document.getElementById('redigerOppskriftId').value = '';
  document.getElementById('oppskriftNavn').value = '';
  document.getElementById('oppskriftBiltype').innerHTML = modellSelectOptions(forhaandsvalgtModell||'');
  document.getElementById('oppskriftType').value = forhaandsvalgtType || 'ombygging';
  document.getElementById('oppskriftFikenProduktnummer').value = '';
  document.getElementById('oppskriftKostpris').value = '';
  oppskriftVisAlleVarer = false;
  fyllOppskriftVareListe();
  openModal('nyOppskriftModal');
}

function apneRedigerOppskrift(id) {
  if (!oppskriftKanEndre()) return;
  const o = (S.lagerOppskrifter||[]).find(x=>x.id===id); if (!o) return;
  document.getElementById('oppskriftModalTittel').textContent = 'Rediger oppskrift';
  document.getElementById('redigerOppskriftId').value = o.id;
  document.getElementById('oppskriftNavn').value = o.navn;
  document.getElementById('oppskriftBiltype').innerHTML = modellSelectOptions(o.biltype||'');
  document.getElementById('oppskriftType').value = o.type||'ombygging';
  document.getElementById('oppskriftFikenProduktnummer').value = o.fikenProduktnummer||'';
  document.getElementById('oppskriftKostpris').value = o.kostpris||'';
  oppskriftVisAlleVarer = false;
  const forhaandsvalgt = {};
  (o.ingredienser||[]).forEach(i => forhaandsvalgt[i.vareId] = i.antall);
  fyllOppskriftVareListe(forhaandsvalgt);
  openModal('nyOppskriftModal');
}

function lagreOppskrift() {
  if (!oppskriftKanEndre()) return;
  const navn = document.getElementById('oppskriftNavn').value.trim();
  if (!navn) { alert('Skriv inn et navn på oppskriften'); return; }
  const biltype = document.getElementById('oppskriftBiltype').value.trim();
  const type = document.getElementById('oppskriftType').value;
  const fikenProduktnummer = document.getElementById('oppskriftFikenProduktnummer').value.trim();
  const kostpris = Number(document.getElementById('oppskriftKostpris').value) || 0;
  const editId = document.getElementById('redigerOppskriftId').value;
  const valgt = lesOppskriftIngredienser();
  const ingredienser = Object.entries(valgt).map(([vareId, antall]) => ({vareId, antall})).filter(i => i.antall > 0);
  // Rent arbeid (f.eks. montering) trekker ikke nødvendigvis noe fra lageret - da holder
  // det at oppskriften har et Fiken-produktnummer, den trenger ikke varer i tillegg.
  if (!ingredienser.length && !fikenProduktnummer) { alert('Huk av minst én vare med antall større enn 0, eller fyll inn et Fiken produktnummer (for rent arbeid uten lagervarer)'); return; }

  if (editId) {
    const o = (S.lagerOppskrifter||[]).find(x=>x.id===editId); if (!o) return;
    o.navn = navn; o.biltype = biltype; o.type = type; o.ingredienser = ingredienser; o.fikenProduktnummer = fikenProduktnummer; o.kostpris = kostpris;
    if (db) db.from('lager_oppskrifter').update({navn, biltype, type, ingredienser, fiken_produktnummer:fikenProduktnummer, kostpris}).eq('id', o.id)
      .then(r=>{if(r.error) console.error('Oppskrift-oppdatering feilet:', r.error.message);});
  } else {
    const id = 'oppskrift_' + Date.now();
    const oppskrift = { id, navn, biltype, type, ingredienser, fikenProduktnummer, kostpris, createdAt:new Date().toISOString() };
    S.lagerOppskrifter = S.lagerOppskrifter || [];
    S.lagerOppskrifter.push(oppskrift);
    if (db) db.from('lager_oppskrifter').insert({id, navn, biltype, type, ingredienser, fiken_produktnummer:fikenProduktnummer, kostpris})
      .then(r=>{if(r.error) console.error('Oppskrift-lagring feilet:', r.error.message);});
  }
  closeModal('nyOppskriftModal');
  refreshOppskriftVisning();
  if (activeOrdreId) renderOrdreLagerbruk();
}

function slettOppskrift(id) {
  if (!oppskriftKanEndre()) return;
  const o = (S.lagerOppskrifter||[]).find(x=>x.id===id); if (!o) return;
  if (!confirm(`Slette oppskriften "${o.navn}"?`)) return;
  S.lagerOppskrifter = (S.lagerOppskrifter||[]).filter(x=>x.id!==id);
  if (db) db.from('lager_oppskrifter').delete().eq('id', id)
    .then(r=>{if(r.error) console.error('Sletting av oppskrift feilet:', r.error.message);});
  refreshOppskriftVisning();
  if (activeOrdreId) renderOrdreLagerbruk();
}

// ════════════════════════════════════════════════════
// VARER FRA LAGER PÅ ORDRE
// ════════════════════════════════════════════════════
// En oppskrift matcher en ordre kun på modell (Merke + Modell) - IKKE lenger på variant.
// Ombygging kan bestå av flere uavhengige oppskrifter som gjelder samtidig (f.eks. både
// "Takluke" og "Annet feste i gulvet"), så matching er bevisst bredere enn før - hvilke
// som faktisk gjelder denne bilen hakes av manuelt på ordren, se renderOrdreLagerbruk().
function oppskriftMatcherOrdre(r, o) {
  if (!r.biltype) return false;
  const biltypeTekst = merkeModell(o).toLowerCase();
  if (!biltypeTekst) return false;
  const biltypeR = r.biltype.toLowerCase();
  return biltypeTekst.includes(biltypeR) || biltypeR.includes(biltypeTekst);
}

// Ombygging/Ekstra utstyr-oppskriftene vises som nedtrekkbare avkrysningslister (én per
// type) i stedet for alltid-synlige bokser - noen modeller har opptil 10+ oppskrifter, og
// da blir siden fort veldig lang. Trigger-raden viser bare "X av Y valgt", selve listen
// åpnes/lukkes ved klikk (holder seg åpen mens man haker av flere, lukkes ved klikk
// utenfor) - se toggleOppskriftDropdown()/lukkAlleOppskriftDropdowns() lenger ned.
let apneOppskriftDropdowns = new Set();
function toggleOppskriftDropdown(e, ddId) {
  e.stopPropagation();
  const el = document.getElementById(ddId); if (!el) return;
  const varAllerdeApen = el.style.display === 'block';
  lukkAlleOppskriftDropdowns();
  if (!varAllerdeApen) { el.style.display = 'block'; apneOppskriftDropdowns.add(ddId); }
}
function lukkAlleOppskriftDropdowns() {
  apneOppskriftDropdowns.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
  apneOppskriftDropdowns.clear();
}
document.addEventListener('click', e => {
  if (!e.target.closest('.oppskrift-dd-wrap')) lukkAlleOppskriftDropdowns();
});

// Viser Ombygging- og Ekstra utstyr-oppskrifter som matcher ordrens modell som to
// nedtrekkbare avkrysningslister. Å hake av trekker oppskriftens deler fra lager med en
// gang; å fjerne haken angrer trekket (samme som "↩ Angre" gjorde før) - se
// toggleOppskriftPaaOrdre(). Avkrysset-tilstanden er ikke lagret for seg selv, den er
// avledet fra om det finnes en lagerhistorikk-batch for denne ordren med
// kommentar=oppskriftens navn.
function renderOrdreLagerbruk() {
  const el = document.getElementById('ordreLagerbruk_' + activeOrdreId);
  if (!el) return;
  const o = S.ordrer.find(x=>x.id===activeOrdreId); if (!o) return;
  // Trinn 3: ordrer opprettet etter PRODUKTLISTE_FRA får «Skal på bilen» (js/skal-paa-bilen.js) i stedet for avkrysningen under.
  if (typeof erNyProduktliste === 'function' && erNyProduktliste(o)) {
    el.innerHTML = skalPaaBilenHTML(o);
    synkProduktliste(o).then(() => { if (activeOrdreId === o.id) renderSkalPaaBilen(o.id); }).catch(e => console.error('synkProduktliste:', e));
    return;
  }

  const ordreBatchRader = (S.lagerhistorikk||[]).filter(h=>h.ordreId===o.id && h.batchId);
  // Trekk matches primært via oppskriftId (satt fra og med 2026-09-11). Eldre rader fra
  // før den kolonnen fantes har ingen oppskriftId - de faller tilbake på navn-matching,
  // men mister koblingen hvis oppskriften byttes navn i ettertid (kjent, akseptert
  // begrensning for historiske rader - se migrasjonsfilens kommentar).
  // En oppskrift UTEN ingredienser (rent arbeid, f.eks. montering) rører aldri
  // lagerhistorikk i det hele tatt når den hukes av (se trekkOppskriftForOrdre) -
  // lagerhistorikk-sjekken alene ville derfor ALLTID gitt "ikke huket" for den, uansett
  // hva brukeren nettopp trykket, og boksen hoppet rett tilbake til uhuket ved neste
  // render (bug funnet og rapportert av Henrik 2026-09-24). Faller i så fall tilbake til
  // om oppskriftens eget navn står som egen linje i "Utstyr - Skal ha etter visning" -
  // nøyaktig det samme feltet toggleOppskriftPaaOrdre() allerede skriver til for akkurat
  // denne typen oppskrift (kun "ekstra_utstyr" - "ombygging" skriver aldri dit, se der).
  // Sjekker lagerhistorikk FØRST og alltid (ikke bare når ingredienser>0) - en oppskrift
  // som IDAG har ingredienser:[] kan likevel ha en ekte, historisk batch-rad liggende fra
  // før den ble redigert til å ikke ha noen lenger.
  const erOppskriftHuket = r =>
    ordreBatchRader.some(h => h.oppskriftId ? h.oppskriftId===r.id : h.kommentar===r.navn)
    || (!(r.ingredienser||[]).length && (o.utstyr?.skalHa||'').split('\n').map(l=>l.trim()).includes(r.navn));

  // Samme root-cause-fiks som synkroniserOmbyggingFikenLinjer i ordre-detalj.js: toggle-
  // handleren legger kun til/fjerner Fiken-linjen i selve avkrysningsøyeblikket, så en
  // ordre der en oppskrift ble valgt uavhengig av (eller før) fikenProduktnummer ble satt
  // opp på den oppskriften, ville aldri fått linjen lagt til i etterkant. Kjøres her ved
  // hvert render av lagerbruk-seksjonen, slik at ordren retter seg selv opp - no-op når
  // linjen allerede står riktig (se oppdaterFikenLinjeForOppskrift). KUN "ekstra_utstyr"
  // (samme begrensning som toggleOppskriftPaaOrdre) - "ombygging"-oppskrifter fakturers
  // via de egne Ombygging-boksene (se sfOmbygging), ikke via lagerbruk-oppskrifter.
  (S.lagerOppskrifter||[]).filter(r => r.fikenProduktnummer && (r.type||'ombygging')==='ekstra_utstyr' && oppskriftMatcherOrdre(r, o)).forEach(r => {
    const huket = erOppskriftHuket(r);
    oppskriftProduktnumre(r).forEach(nr => oppdaterFikenLinjeForOppskrift(nr, huket));
  });

  const seksjonHTML = (type, tittel) => {
    const treff = (S.lagerOppskrifter||[]).filter(r => (r.type||'ombygging')===type && oppskriftMatcherOrdre(r, o));
    if (!treff.length) return '';
    const valgt = treff.filter(erOppskriftHuket);
    const rader = treff.map(r => {
      const huket = erOppskriftHuket(r);
      const delerTekst = (r.ingredienser||[]).map(i => {
        const v = (S.lagervarer||[]).find(x=>x.id===i.vareId);
        return v ? `${fmtAntall(i.antall)} ${esc(v.enhet)} ${esc(v.navn)}` : null;
      }).filter(Boolean).join(', ');
      return `<label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;cursor:pointer;border-bottom:1px solid #27272a">
        <input type="checkbox" ${huket?'checked':''} onchange="toggleOppskriftPaaOrdre('${r.id}',this.checked)" style="width:17px;height:17px;accent-color:#ef4444;flex-shrink:0;margin-top:2px">
        <div style="flex:1;min-width:0">
          <div style="font-size:13.5px;font-weight:600">${esc(r.navn)}</div>
          ${delerTekst?`<div class="small muted" style="margin-top:2px">${delerTekst}</div>`:''}
        </div>
      </label>`;
    }).join('');
    const ddId = 'oppskriftDD_' + type;
    return `<div class="felt-wrap oppskrift-dd-wrap" style="margin-bottom:12px">
      <label>${tittel}</label>
      <div onclick="toggleOppskriftDropdown(event,'${ddId}')" style="width:100%;padding:9px 12px;border-radius:12px;background:#27272a;color:#f4f4f5;border:1px solid ${valgt.length?'#ef4444':'#3f3f46'};font-size:13px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px">
        <span>${valgt.length} av ${treff.length} valgt</span>
        <span style="flex-shrink:0;color:#a1a1aa">▾</span>
      </div>
      <div class="oppskrift-dd-liste" id="${ddId}">${rader}</div>
    </div>`;
  };

  const modellTekst = merkeModell(o);
  // «Kun ekstrautstyr» (Henrik 2026-11-17) på en ordre fra før «Skal på bilen» (nye ordrer får «Skal på bilen» uten ombyggingsrad): bare «Ekstra utstyr», så ingen trekker en hel ombygging fra lageret ved et uhell. Er en ombygging-oppskrift
  // likevel allerede trukket på ordren (huket av før avkrysningen ble slått på), vises Ombygging fortsatt, så trekket kan angres.
  const kun = o.kunEkstrautstyr === true; // inline (ikke erKunEkstrautstyr): funksjonen lastes alene i enkelte tester
  const visOmbygging = !kun || (S.lagerOppskrifter||[]).some(r => (r.type||'ombygging')==='ombygging' && oppskriftMatcherOrdre(r, o) && erOppskriftHuket(r));
  const html = (visOmbygging ? seksjonHTML('ombygging', 'Ombygging') : '') + seksjonHTML('ekstra_utstyr', 'Ekstra utstyr');
  el.innerHTML = html || `<div class="muted small">${modellTekst ? `Ingen ${kun ? 'ekstrautstyr-oppskrift' : 'oppskrift'} funnet for "${esc(modellTekst)}". Lag en under Lager-fanen.` : 'Fyll inn Merke og Modell på ordren for å se aktuelle oppskrifter.'}</div>`;
  // Gjenopprett åpen/lukket-tilstand - innerHTML over lager helt nye DOM-elementer, så
  // .felt-dropdown sin CSS-default (display:none) ville ellers lukket en åpen liste hver
  // gang man haker av ÉN vare (toggleOppskriftPaaOrdre kaller denne funksjonen på nytt).
  apneOppskriftDropdowns.forEach(id => { const dd = document.getElementById(id); if (dd) dd.style.display = 'block'; });
}

// Trekkes uansett beholdning, med vilje - en oppskrift brukes ofte på nytt før varene er
// fylt opp igjen (f.eks. rekvirert, men ikke levert ennå), og skal fortsatt registreres/
// trekkes nå - beholdningen går i minus til påfyllingen kommer og retter det opp. Ingen
// sperre eller advarsel her, i motsetning til manuelt uttak i lagreLagerEndring() som ER en
// bevisst engangshandling.
//
// Rettet 5.11 (s90-20261104-7, bekreftet mot ekte data: to ordre/oppskrift-par var alt
// trukket to ganger): selve trekket (beholdning + historikk) gjøres nå ATOMISK og
// IDEMPOTENT i én databasefunksjon (lager_trekk_oppskrift, samme mønster som
// lager_motta_bestilling) i stedet for et lokalt batch-objekt med to separate
// etterfølgende databasekall. Blir derfor async - checkboksen venter nå på et faktisk
// svar fra databasen før den viser seg som huket, i stedet for å oppdatere seg selv
// optimistisk med en gang.
async function trekkOppskriftForOrdre(oppskriftId) {
  const r = (S.lagerOppskrifter||[]).find(x=>x.id===oppskriftId); if (!r) return;
  const o = S.ordrer.find(x=>x.id===activeOrdreId); if (!o) return;
  // Rent arbeid uten lagervarer (f.eks. montering) - ingen lagerendring å gjøre, samme
  // tidlig-retur som før (unngår en helt unødvendig databaserundtur).
  if (!(r.ingredienser||[]).length) { renderOrdreLagerbruk(); return; }
  if (!db) { visToast('Ingen database-tilkobling'); return; }
  const { data, error } = await db.rpc('lager_trekk_oppskrift', { p_ordre_id: o.id, p_oppskrift_id: r.id, p_ansatt: me?.navn || '' });
  if (error) {
    // ALLEREDE_TRUKKET betyr en annen fane/admin (eller et dobbeltklikk) alt har trukket
    // nøyaktig denne - ikke en feil å varsle om, bare tegn opp den faktiske tilstanden.
    if (error.message !== 'ALLEREDE_TRUKKET') visToast('Kunne ikke trekke fra lager: ' + error.message);
    renderOrdreLagerbruk();
    return;
  }
  // Varsler om ingredienser som ikke lenger finnes i lageret (slettet siden oppskriften ble
  // laget) - disse ble tidligere bare hoppet stille over, slik at lagerbeholdningen driftet
  // bort fra virkeligheten uten at noen fikk vite det (funnet 2026-10-14). De andre
  // ingrediensene er allerede trukket server-side; speiler dem lokalt her.
  (r.ingredienser||[]).forEach(i => {
    const v = (S.lagervarer||[]).find(x=>x.id===i.vareId);
    if (!v) return;
    registrerLagerEndring(v, -Math.abs(i.antall), 'ut', o.id, r.navn, data?.batchId, null, r.id, true);
  });
  if (data?.ikkeFunnet) visToast(`${r.navn}: ${data.ikkeFunnet} vare(r) i oppskriften finnes ikke lenger i lageret og ble ikke trukket. Rediger oppskriften under Lager → Oppskrifter.`);
  renderOrdreLagerbruk();
}

// Onchange-handler for avkrysningsboksene i renderOrdreLagerbruk(). Kaller alltid
// renderOrdreLagerbruk() til slutt uansett utfall - både trekkOppskriftForOrdre() og
// angreLagerBatch() kan returnere tidlig via en confirm()-dialog brukeren avbryter, og da
// må boksen tilbakestilles til riktig (fortsatt uendret) tilstand med en gang, ikke bare
// stå igjen visuelt feil til noe annet tilfeldigvis rendrer siden på nytt.
// MÅ vente på BÅDE trekkOppskriftForOrdre() og angreLagerBatch() (begge async - ekte
// databaserundturer siden 2026-11-05, og angreLagerBatch har i tillegg en confirm()-dialog
// helt i starten) før "Skal ha etter visning"-linjen sjekkes rett under - uten await ville
// koden alltid lest DEN GAMLE lagerhistorikk-tilstanden, og dermed trodd oppskriften ikke
// var huket/fortsatt var huket selv om den nettopp ble det motsatte - linjen i Skal ha-
// teksten ble stående feil (opprinnelig bug rapportert av Henrik 2026-09-24, for angre-veien).
async function toggleOppskriftPaaOrdre(oppskriftId, huket) {
  const r = (S.lagerOppskrifter||[]).find(x=>x.id===oppskriftId);
  if (huket) {
    // trekkOppskriftForOrdre() er nå async (ekte databaserundtur, 2026-11-05) - MÅ ventes på
    // av nøyaktig samme grunn som angreLagerBatch() allerede ble ventet på (se kommentaren
    // over): uten await ville "Skal ha etter visning"-sjekken rett under lese lagerhistorikk
    // FØR trekket faktisk er skrevet, og tro oppskriften ikke var huket selv om den nettopp
    // ble det.
    await trekkOppskriftForOrdre(oppskriftId);
  } else {
    const rad = r && (S.lagerhistorikk||[]).find(h=>h.ordreId===activeOrdreId && h.batchId && (h.oppskriftId ? h.oppskriftId===r.id : h.kommentar===r.navn));
    if (rad) await angreLagerBatch(rad.batchId);
  }
  // Kun Ekstra utstyr (ikke Ombygging) legges automatisk inn i "Utstyr – Skal ha etter
  // visning" - sjekker den FAKTISKE tilstanden i lagerhistorikk etterpå (ikke bare
  // "huket"-parameteren), siden trekkOppskriftForOrdre()/angreLagerBatch() kan returnere
  // uten å gjøre noe hvis brukeren avbryter en confirm()-dialog underveis. Unntak: rent
  // arbeid uten lagervarer (f.eks. montering av airbag-tillegg) rører aldri lagerhistorikk
  // i det hele tatt, så da er det ingen confirm()-risiko å sjekke mot - stol på "huket" rett.
  if (r && (r.type||'ombygging')==='ekstra_utstyr') {
    const faktiskHuket = (r.ingredienser||[]).length
      ? (S.lagerhistorikk||[]).some(h=>h.ordreId===activeOrdreId && h.batchId && (h.oppskriftId ? h.oppskriftId===r.id : h.kommentar===r.navn))
      : huket;
    oppdaterSkalHaForOppskrift(r.navn, faktiskHuket);
    oppskriftProduktnumre(r).forEach(nr => oppdaterFikenLinjeForOppskrift(nr, faktiskHuket));
  }
  renderOrdreLagerbruk();
}

// Se toggleOppskriftPaaOrdre() - legger til/fjerner oppskriftens navn som egen linje i
// o.utstyr.skalHa, uten å røre annen tekst som er skrevet inn for hånd. Siden dette er det
// SAMME feltet som allerede vises på ordrekort, i kalenderen og i PDF-rapporten, trengs
// ingen egen kode noe annet sted for at valgt Ekstra utstyr skal synes der også.
// `ordreId` er valgfri (standard: åpen ordre): kalles med id eksplisitt når handlingen kan fullføres etter at brukeren har gått til en annen ordre (autoVelgUtstyrMal etter Bekreft av portal-ordre).
function oppdaterSkalHaForOppskrift(oppskriftNavn, skalStaa, ordreId = activeOrdreId) {
  const o = S.ordrer.find(x=>x.id===ordreId); if (!o) return;
  const linjer = (o.utstyr?.skalHa||'').split('\n').map(l=>l.trim()).filter(Boolean);
  const finnes = linjer.includes(oppskriftNavn);
  if (skalStaa === finnes) return;
  const ny = (skalStaa ? [...linjer, oppskriftNavn] : linjer.filter(l=>l!==oppskriftNavn)).join('\n');
  su(o.id, 'skalHa', ny);
  const textareaEl = document.getElementById('skalHaInput_' + o.id);
  if (textareaEl) textareaEl.value = ny;
}

// Se toggleOppskriftPaaOrdre() - legger fakturalinjen rett i o.fikenLinjer i stedet for
// å gå via fritekstboksen og stole på at noen henter tallet derfra etterpå. Én linje per
// oppskrift (antall 1) - trenger oppskriften flere enheter samtidig, juster antallet
// manuelt i Fakturering-kortet etterpå.
// En oppskrift kan ha FLERE Fiken-produktnumre (Henrik 17.11.2026: «Ombygging 180 graders
// stoler» på EV9 bruker andre deler enn standard ombygging OG skal ha både 500 og 502 på
// fakturaen; feltet står som «500, 502»). Skilles med komma, semikolon eller mellomrom.
// Før dette ble «500, 502» brukt som ETT nummer (en fakturalinje som Fiken avviser).
function oppskriftProduktnumre(r) {
  return [...new Set(String(r?.fikenProduktnummer || '').split(/[\s,;]+/).map(n => n.trim()).filter(Boolean))];
}

async function oppdaterFikenLinjeForOppskrift(produktnummer, skalStaa, ordreId = activeOrdreId) {
  const o = S.ordrer.find(x=>x.id===ordreId); if (!o) return;
  const eksisterende = (o.fikenLinjer||[]).find(l=>l.produktnummer===produktnummer);
  const finnes = !!eksisterende;
  if (skalStaa === finnes) return;
  // Rettet 4.11 (portal-økta, funn fra demobestilling s90-20261031-7): en linje med frosset
  // portalrabatt (satt av leggTilPortalUtstyrLinjer under, s08-048) skal ALDRI fjernes av
  // denne automatiske synkroniseringen - den kalles fra flere steder på HVERT render
  // (synkroniserOmbyggingFikenLinjer ut fra Ombygging-boksen, autoVelgUtstyrMal sin
  // Panorama-logikk) som ikke vet noe om en portal-bestillings avtalte rabatt. Fjernes linjen
  // likevel, mister fakturaen rabatten for godt (nøyaktig det s08-048 skulle hindre - sett i
  // produksjon: en EV9-ordres ombyggingslinje ble fjernet igjen på selve Bekreft-renderingen).
  // Vil man faktisk fjerne en slik linje, gjøres det direkte i Fakturering-kortet.
  if (!skalStaa && eksisterende && typeof eksisterende.rabatt === 'number') return;
  // Skriver nå ATOMISK via oppdater_ordre_fiken_linje() (radlås i databasen) i stedet for
  // å lese/endre/skrive hele fikenLinjer-arrayet fra nettleserens eget minne via den
  // generelle save() - denne funksjonen kalles fra flere automatiske synk-steder (EV9-
  // panorama/4-seter, utstyr-maler, ombygging) som kan kjøre på hver render og dermed
  // overlappe med en annen ansatts manuelle fakturalinje-redigering på samme ordre (funnet
  // 2026-10-22, samme rotårsak som dokumenter-/endringer-kappløpet).
  if (db) {
    const { data, error } = await db.rpc('oppdater_ordre_fiken_linje', {
      p_ordre_id: o.id, p_produktnummer: produktnummer,
      p_linje: skalStaa ? { produktnummer, antall: 1 } : null
    });
    if (error) {
      // s90-20261104-6: feilen VISES (visFikenLinjeFeil i ordre-detalj.js), og kortet tegnes på nytt fra den lokale lista, som ikke er endret
      // (den følger bare databasens svar) - skjermen sier dermed aldri at linjen er lagt til eller fjernet når den ikke er det.
      visFikenLinjeFeil(o, produktnummer, error);
      const elFeil = document.getElementById('fikenLinjer_'+o.id);
      if (elFeil) elFeil.innerHTML = fikenLinjerHTML(o);
      return false;
    }
    o.fikenLinjer = data?.fikenLinjer ?? o.fikenLinjer;
  } else {
    o.fikenLinjer = o.fikenLinjer || [];
    const idx = o.fikenLinjer.findIndex(l=>l.produktnummer===produktnummer);
    if (skalStaa && idx===-1) o.fikenLinjer.push({produktnummer, antall:1});
    else if (!skalStaa && idx!==-1) o.fikenLinjer.splice(idx, 1);
  }
  planleggLocalSpeiling();
  const el = document.getElementById('fikenLinjer_'+o.id);
  if (el) el.innerHTML = fikenLinjerHTML(o);
}

// s08-048 (Henrik 30.10/31.10 kveld, ja gitt): en portal-ordre kan ha produktlinjer fra
// bestillingen (o.portalLinjer - produktnummer, navn, rabatt_prosent FRA PORTALEN, ikke
// Salmaker'ns kundesats i fiken_kunde_rabatt), satt av portal_koble_bestilling (migrasjon
// 20261031170000) og lest av dbToOrdre. Kalles når ordren BEKREFTES (portalBekreftOrdre,
// js/ordre-diverse.js), samme tidspunkt som autoVelgUtstyrMal - IKKE ved opprettelse, siden
// ordren kan stå lenge som "ikke bekreftet" og chassis.nr kan vise seg feil først.
// Hver linje: (1) navnet legges i «Skal ha etter visning» (samme fritekst-mønster som
// oppdaterSkalHaForOppskrift - idempotent, legger aldri til samme tekst to ganger), og
// (2) produktnummeret legges i fiken_linjer MED rabatt_prosent frosset på linjen (fiken-
// fakturer, se supabase/functions/fiken-fakturer/index.ts, bruker DEN rabatten i stedet for
// kundens generelle sats når den finnes). Pris/mva fryses som vanlig av
// oppdater_ordre_fiken_linje() ut fra fiken_priser - rabatten er det ENESTE som kommer fra
// bestillingen her. Idempotent: en linje som allerede finnes (produktnummer) røres ikke,
// så et nytt kall (tapt svar, bekreftet på nytt) gjør ingenting ekstra. Lageruttak er
// bevisst urørt - samme manuelle flyt via "Ekstra utstyr"-oppskriftene som i dag.
// Mangler rabatt_prosent (ikke et endelig tall), sendes linjen UTEN rabatt-nøkkel (rettet
// 2026-11-20; før ble den låst til 0 %, som hoppet over både kundens vanlige sats og NULL-
// sperren i fiken-fakturer). Da får den kundens vanlige kategorisats som en vanlig linje.
async function leggTilPortalUtstyrLinjer(ordreId) {
  const o = S.ordrer.find(x=>x.id===ordreId); if (!o) return;
  const linjer = Array.isArray(o.portalLinjer) ? o.portalLinjer : [];
  for (const linje of linjer) {
    if (!linje?.produktnummer || !linje?.navn) continue;
    oppdaterSkalHaForOppskrift(linje.navn, true, ordreId);
    const finnes = (o.fikenLinjer||[]).some(l=>l.produktnummer===linje.produktnummer);
    if (finnes || !db) continue;
    const harRabattFraPortalen = typeof linje.rabatt_prosent === 'number' && Number.isFinite(linje.rabatt_prosent);
    const { data, error } = await db.rpc('oppdater_ordre_fiken_linje', {
      p_ordre_id: o.id, p_produktnummer: linje.produktnummer,
      p_linje: harRabattFraPortalen
        ? { produktnummer: linje.produktnummer, antall: 1, rabatt: linje.rabatt_prosent }
        : { produktnummer: linje.produktnummer, antall: 1 }
    });
    if (error) {
      console.error('Kunne ikke legge til fakturalinje fra portal-bestilling:', error.message);
      // Rettet 4.11 (portal-økta): en feilet linje var tidligere helt usynlig for den ansatte
      // (bare konsollen) - en ufullstendig faktura kunne da sendes uten at noen merket det.
      visToast(`Kunne ikke legge til fakturalinje ${linje.produktnummer} (${linje.navn}) fra bestillingen - sjekk Fakturering-kortet før fakturering.`, 'feil');
      continue;
    }
    o.fikenLinjer = data?.fikenLinjer ?? o.fikenLinjer;
  }
  planleggLocalSpeiling();
  const el = document.getElementById('fikenLinjer_'+o.id);
  if (el) el.innerHTML = fikenLinjerHTML(o);
}

// Rettet 5.11 (samme fiks som trekkOppskriftForOrdre - se kommentaren der): reverseringen
// (beholdning + sletting av historikk) gjøres nå ATOMISK i databasefunksjonen
// lager_angre_oppskrift_trekk i stedet for et lokalt batch-objekt med to separate
// etterfølgende databasekall. ordreId/oppskriftId hentes fra de lokale historikk-radene selv
// (alle rader i en batch deler samme ordre+oppskrift) - signaturen (batchId) er uendret, så
// kallstedet i toggleOppskriftPaaOrdre trenger ingen endring.
async function angreLagerBatch(batchId) {
  if (!confirm('Angre denne uttrekkingen og legge varene tilbake på lager?')) return;
  const rader = (S.lagerhistorikk||[]).filter(h=>h.batchId===batchId);
  if (!rader.length) { renderOrdreLagerbruk(); return; }
  const { ordreId, oppskriftId } = rader[0];
  if (!db || !ordreId || !oppskriftId) { visToast('Mangler ordre/oppskrift-kobling for denne uttrekkingen'); renderOrdreLagerbruk(); return; }
  const { error } = await db.rpc('lager_angre_oppskrift_trekk', { p_ordre_id: ordreId, p_oppskrift_id: oppskriftId });
  if (error) {
    // IKKE_TRUKKET betyr en annen fane/admin alt har angret denne - ikke en feil å varsle
    // om, bare tegn opp den faktiske tilstanden.
    if (error.message !== 'IKKE_TRUKKET') visToast('Kunne ikke angre: ' + error.message);
    renderOrdreLagerbruk();
    return;
  }
  rader.forEach(h => {
    const v = (S.lagervarer||[]).find(x=>x.id===h.vareId);
    if (v) v.antall = (Number(v.antall)||0) - h.endring;
  });
  S.lagerhistorikk = (S.lagerhistorikk||[]).filter(h=>h.batchId!==batchId);
  oppdaterLagerVarselBadge();
  renderOrdreLagerbruk();
}

// ════════════════════════════════════════════════════
// MODALS
// ════════════════════════════════════════════════════
function openModal(id) { document.getElementById(id).classList.add('show'); }
function closeModal(id) { document.getElementById(id).classList.remove('show'); }
// Delegert på document (ikke querySelectorAll ved script-kjøring) slik at klikk-utenfor-lukker
// virker for ALLE modaler, uansett om HTML-en for dem står før eller etter dette scriptet i dokumentet.
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal')) e.target.classList.remove('show');
});
