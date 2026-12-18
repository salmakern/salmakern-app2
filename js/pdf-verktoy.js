// ════════════════════════════════════════════════════
// PDF-VERKTØY (2026-12-16) — bare admin, egen side nådd fra Mer → Administrasjon.
// ════════════════════════════════════════════════════
// Et generelt verktøy for å slå sammen flere PDF-er/bilder til én, fjerne/omorganisere sider,
// tegne/skrive/signere på en side, og konvertere bilde→PDF eller PDF-side→bilde. BEVISST
// uavhengig av ordre/database: jobber bare med filer admin laster opp fra enheten og laster
// ned selv — ingen Supabase Storage, ingen ny tabell, ingen kobling til noen ordre.
//
// PDFLib (pdf-lib, lastet globalt i salmakern.html) bygger/endrer selve PDF-strukturen (slå
// sammen, fjerne sider, legge til bilder/annoteringer). pdf.js (js/vendor/pdf.min.js +
// pdf.worker.min.js, lastet LAT først når siden åpnes, se sikrePdfJs()) trengs i tillegg for å
// RENDRE eksisterende PDF-sider til et <canvas> — noe pdf-lib ikke kan — til miniatyrer,
// tegneflaten og PDF→bilde-eksport.
//
// Datamodell: pvKilder (hver opplastet fil) + pvSider (FLAT, ordnet liste over sider på tvers
// av alle filer — rekkefølgen her ER rekkefølgen i resultatet). Både «slå sammen» (flere filers
// sider i én liste), «fjern/del opp» (fjern enkeltsider fra lista) og «bilde→PDF» (et bilde ER
// én side i lista) bygger på nøyaktig samme liste, derav pvByggResultatPdf() som ene og alene
// funksjonen som lager sluttresultatet.
// ════════════════════════════════════════════════════

let pvKilder = [];   // { id, navn, type:'pdf'|'bilde', bytes (Uint8Array, kun pdf), fil (File, kun bilde), pdfjsDoc (kun pdf) }
let pvSider = [];    // { id, kildeId, type:'pdf'|'bilde', sideIndex (0-basert, kun pdf), annotasjonDataUrl }
let pvNesteId = 1;
let pvTegneSideId = null;
let pvTegneModusNaa = 'penn';
let pvTegneHistorikk = []; // [{type:'strek', punkter:[[x,y],...], farge} | {type:'tekst', x, y, tekst, farge}]

function pvNyId() { return 'pv' + (pvNesteId++); }

async function sikrePdfJs() {
  if (typeof pdfjsLib === 'undefined') await lastSkript('js/vendor/pdf.min.js');
  if (pdfjsLib.GlobalWorkerOptions.workerSrc !== 'js/vendor/pdf.worker.min.js') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/vendor/pdf.worker.min.js';
  }
}

function apnePdfVerktoy() {
  if (!me || me.rolle !== 'admin') return;
  showPage('pdfVerktoy', document.getElementById('pdfVerktoyTab'));
}
function pvTilbakeTilMer() {
  const merTab = [...document.querySelectorAll('.tab')].find(b => /'mer'/.test(b.getAttribute ? (b.getAttribute('onclick') || '') : ''));
  if (merTab) showPage('mer', merTab);
}
function renderPdfVerktoy() {
  pvRenderGrid();
}

// ── Filtype og opplasting ────────────────────────────────────────────────────────────────────
function pvFiltype(fil) {
  if (!fil) return null;
  if (fil.type === 'application/pdf' || /\.pdf$/i.test(fil.name || '')) return 'pdf';
  if ((fil.type || '').startsWith('image/')) return 'bilde';
  return null;
}

async function pvLeggTilFiler(filelist) {
  const filer = Array.from(filelist || []);
  if (!filer.length) return;
  await sikrePdfJs();
  for (const fil of filer) {
    const type = pvFiltype(fil);
    try {
      if (type === 'pdf') await pvLeggTilPdf(fil);
      else if (type === 'bilde') await pvLeggTilBilde(fil);
      else visToast(`${fil.name}: ikke en PDF eller et bilde, hoppet over`);
    } catch (e) {
      console.error('pv: kunne ikke laste', fil.name, e);
      visToast(`Kunne ikke laste ${fil.name}: ${e.message || e}`);
    }
  }
  pvRenderGrid();
}

async function pvLeggTilPdf(fil) {
  const bytes = new Uint8Array(await fil.arrayBuffer());
  // pdf.js kan overta/tømme bufferet den får (sendes til en Worker) - gi den en KOPI, så
  // bytes (brukt av pdf-lib senere, i pvByggResultatPdf) forblir intakt.
  const pdfjsDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const kildeId = pvNyId();
  pvKilder.push({ id: kildeId, navn: fil.name, type: 'pdf', bytes, pdfjsDoc });
  for (let i = 0; i < pdfjsDoc.numPages; i++) {
    pvSider.push({ id: pvNyId(), kildeId, type: 'pdf', sideIndex: i, annotasjonDataUrl: null });
  }
}

async function pvLeggTilBilde(fil) {
  const kildeId = pvNyId();
  pvKilder.push({ id: kildeId, navn: fil.name, type: 'bilde', fil });
  pvSider.push({ id: pvNyId(), kildeId, type: 'bilde', annotasjonDataUrl: null });
}

function pvDragOverSone(ev) { ev.preventDefault(); const el = document.getElementById('pvDropSone'); if (el) el.style.borderColor = '#3b82f6'; }
function pvDragLeaveSone() { const el = document.getElementById('pvDropSone'); if (el) el.style.borderColor = '#52525b'; }
function pvDropFiler(ev) {
  ev.preventDefault();
  pvDragLeaveSone();
  pvLeggTilFiler(ev.dataTransfer.files);
}

// ── Sidelisten: rekkefølge, fjerning, nullstilling ───────────────────────────────────────────
function pvFlyttSide(dragId, slippId) {
  if (!dragId || dragId === slippId) return;
  const fra = pvSider.findIndex(s => s.id === dragId);
  const til = pvSider.findIndex(s => s.id === slippId);
  if (fra < 0 || til < 0) return;
  const [flyttet] = pvSider.splice(fra, 1);
  pvSider.splice(til, 0, flyttet);
  pvRenderGrid();
}

function pvFjernSide(sideId) {
  pvSider = pvSider.filter(s => s.id !== sideId);
  pvRenderGrid();
}

function pvNullstill() {
  pvKilder = [];
  pvSider = [];
  const tegneView = document.getElementById('pvTegneView');
  if (tegneView) tegneView.style.display = 'none';
  pvTegneSideId = null;
  pvRenderGrid();
}

// ── Visning (miniatyrgrid) ────────────────────────────────────────────────────────────────────
function pvRenderGrid() {
  const grid = document.getElementById('pvSiderGrid');
  if (!grid) return;
  const linje = document.getElementById('pvVerktoyLinje');
  if (linje) linje.style.display = pvSider.length ? 'block' : 'none';
  const info = document.getElementById('pvAntallInfo');
  if (info) info.textContent = pvSider.length ? `${pvSider.length} side${pvSider.length === 1 ? '' : 'r'}` : '';
  grid.innerHTML = '';
  pvSider.forEach((side, idx) => {
    const kilde = pvKilder.find(k => k.id === side.kildeId);
    const boks = document.createElement('div');
    boks.draggable = true;
    boks.style.cssText = 'position:relative;width:140px;border:1px solid #3f3f46;border-radius:8px;background:#18181b;padding:6px;cursor:grab';
    boks.ondragstart = ev => { ev.dataTransfer.setData('text/plain', side.id); ev.dataTransfer.effectAllowed = 'move'; };
    boks.ondragover = ev => { ev.preventDefault(); boks.style.outline = '2px solid #3b82f6'; };
    boks.ondragleave = () => { boks.style.outline = 'none'; };
    boks.ondrop = ev => { ev.preventDefault(); boks.style.outline = 'none'; pvFlyttSide(ev.dataTransfer.getData('text/plain'), side.id); };

    const indre = document.createElement('div');
    indre.style.cssText = 'width:100%;aspect-ratio:1/1.4;overflow:hidden;border-radius:6px;background:#27272a;display:flex;align-items:center;justify-content:center';
    boks.appendChild(indre);
    pvTegnThumb(side, indre);

    const navn = document.createElement('div');
    navn.className = 'small muted';
    navn.style.cssText = 'margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    navn.title = kilde ? kilde.navn : '';
    navn.textContent = `${idx + 1}. ${kilde ? kilde.navn : ''}${side.type === 'pdf' ? ' (s.' + (side.sideIndex + 1) + ')' : ''}`;
    boks.appendChild(navn);

    const knapper = document.createElement('div');
    knapper.style.cssText = 'display:flex;gap:4px;margin-top:4px;flex-wrap:wrap';
    const btnTegn = document.createElement('button');
    btnTegn.className = 'btn sm'; btnTegn.style.cssText = 'padding:3px 7px;font-size:11px';
    btnTegn.textContent = '✏ Tegn'; btnTegn.onclick = () => pvApneTegneView(side.id);
    knapper.appendChild(btnTegn);
    if (side.type === 'pdf') {
      const btnBilde = document.createElement('button');
      btnBilde.className = 'btn sm'; btnBilde.style.cssText = 'padding:3px 7px;font-size:11px';
      btnBilde.textContent = '🖼 Til bilde'; btnBilde.onclick = () => pvLastNedSomBilde(side.id);
      knapper.appendChild(btnBilde);
    }
    const btnFjern = document.createElement('button');
    btnFjern.className = 'btn sm red'; btnFjern.style.cssText = 'padding:3px 7px;font-size:11px';
    btnFjern.textContent = '✕'; btnFjern.title = 'Fjern siden'; btnFjern.onclick = () => pvFjernSide(side.id);
    knapper.appendChild(btnFjern);
    boks.appendChild(knapper);

    if (side.annotasjonDataUrl) {
      const merke = document.createElement('div');
      merke.textContent = '✏';
      merke.title = 'Har tegning/tekst lagt til';
      merke.style.cssText = 'position:absolute;top:4px;right:4px;background:#1d4ed8;color:#fff;border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:11px';
      boks.appendChild(merke);
    }
    grid.appendChild(boks);
  });
}

async function pvTegnThumb(side, container) {
  if (side.type === 'bilde') {
    const kilde = pvKilder.find(k => k.id === side.kildeId);
    if (!kilde) return;
    const img = document.createElement('img');
    img.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain';
    img.src = URL.createObjectURL(kilde.fil);
    container.appendChild(img);
    return;
  }
  const kilde = pvKilder.find(k => k.id === side.kildeId);
  if (!kilde || !kilde.pdfjsDoc) return;
  try {
    const page = await kilde.pdfjsDoc.getPage(side.sideIndex + 1);
    const vp0 = page.getViewport({ scale: 1 });
    const scale = 130 / vp0.width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    canvas.style.cssText = 'max-width:100%;max-height:100%';
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    container.innerHTML = '';
    container.appendChild(canvas);
  } catch (e) {
    console.error('pv: kunne ikke tegne miniatyr', e);
    container.textContent = 'Kan ikke vise';
  }
}

// ── Bygg resultat (slå sammen / fjern sider / bilde→PDF - samme funksjon for alle tre) ──────
async function pvByggResultatPdf() {
  const { PDFDocument } = PDFLib;
  const ut = await PDFDocument.create();
  for (const side of pvSider) {
    const kilde = pvKilder.find(k => k.id === side.kildeId);
    if (!kilde) continue;
    let nySide;
    if (side.type === 'bilde') {
      const bytes = new Uint8Array(await kilde.fil.arrayBuffer());
      const erPng = /png/i.test(kilde.fil.type) || /\.png$/i.test(kilde.fil.name);
      const bilde = erPng ? await ut.embedPng(bytes) : await ut.embedJpg(bytes);
      nySide = ut.addPage([bilde.width, bilde.height]);
      nySide.drawImage(bilde, { x: 0, y: 0, width: bilde.width, height: bilde.height });
    } else {
      const kildePdf = await PDFDocument.load(kilde.bytes);
      const [kopiert] = await ut.copyPages(kildePdf, [side.sideIndex]);
      nySide = ut.addPage(kopiert);
    }
    if (side.annotasjonDataUrl) {
      const annotBytes = pvDataUrlTilBytes(side.annotasjonDataUrl);
      const annotBilde = await ut.embedPng(annotBytes);
      const { width, height } = nySide.getSize();
      nySide.drawImage(annotBilde, { x: 0, y: 0, width, height });
    }
  }
  return ut;
}

function pvDataUrlTilBytes(dataUrl) {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function pvLastNedBlob(blob, navn) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = navn;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function pvLastNedResultat() {
  if (!pvSider.length) { visToast('Ingen sider å laste ned'); return; }
  try {
    const ut = await pvByggResultatPdf();
    const bytes = await ut.save();
    pvLastNedBlob(new Blob([bytes], { type: 'application/pdf' }), 'pdf-verktoy-' + new Date().toISOString().slice(0, 10) + '.pdf');
  } catch (e) {
    console.error('pv: kunne ikke lage PDF', e);
    visToast('Kunne ikke lage PDF-en: ' + (e.message || e));
  }
}

async function pvLastNedSomBilde(sideId) {
  const side = pvSider.find(s => s.id === sideId);
  if (!side || side.type !== 'pdf') return;
  const kilde = pvKilder.find(k => k.id === side.kildeId);
  if (!kilde) return;
  try {
    const page = await kilde.pdfjsDoc.getPage(side.sideIndex + 1);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    canvas.toBlob(blob => pvLastNedBlob(blob, kilde.navn.replace(/\.pdf$/i, '') + '-side' + (side.sideIndex + 1) + '.png'), 'image/png');
  } catch (e) {
    console.error('pv: kunne ikke lage bilde', e);
    visToast('Kunne ikke lage bildet: ' + (e.message || e));
  }
}

// ── Tegne/skrive/signere på én side ─────────────────────────────────────────────────────────
async function pvApneTegneView(sideId) {
  const side = pvSider.find(s => s.id === sideId);
  if (!side) return;
  const kilde = pvKilder.find(k => k.id === side.kildeId);
  if (!kilde) return;
  pvTegneSideId = sideId;
  pvTegneHistorikk = [];
  pvTegneModus('penn');

  const basis = document.getElementById('pvTegneBasis');
  const lag = document.getElementById('pvTegneLag');
  let w, h;
  try {
    if (side.type === 'bilde') {
      const img = new Image();
      await new Promise((res, feil) => { img.onload = res; img.onerror = feil; img.src = URL.createObjectURL(kilde.fil); });
      w = Math.min(img.width, 700);
      h = Math.round(img.height * (w / img.width));
      basis.width = w; basis.height = h;
      basis.getContext('2d').drawImage(img, 0, 0, w, h);
    } else {
      const page = await kilde.pdfjsDoc.getPage(side.sideIndex + 1);
      const vp0 = page.getViewport({ scale: 1 });
      const scale = Math.min(700 / vp0.width, 1.6);
      const viewport = page.getViewport({ scale });
      w = viewport.width; h = viewport.height;
      basis.width = w; basis.height = h;
      await page.render({ canvasContext: basis.getContext('2d'), viewport }).promise;
    }
  } catch (e) {
    console.error('pv: kunne ikke åpne tegneflaten', e);
    visToast('Kunne ikke åpne siden for tegning: ' + (e.message || e));
    return;
  }
  lag.width = w; lag.height = h;
  const ctx = lag.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  if (side.annotasjonDataUrl) {
    const img = new Image();
    await new Promise(res => { img.onload = res; img.src = side.annotasjonDataUrl; });
    ctx.drawImage(img, 0, 0, w, h);
  }
  document.getElementById('pvTegneView').style.display = 'block';
  document.getElementById('pvTegneView').scrollIntoView({ behavior: 'smooth' });
  pvOppsettTegning(lag);
}

function pvLukkTegneView() {
  const el = document.getElementById('pvTegneView');
  if (el) el.style.display = 'none';
  pvTegneSideId = null;
}

function pvTegneModus(modus) {
  pvTegneModusNaa = modus;
  const btnPenn = document.getElementById('pvBtnPenn');
  const btnTekst = document.getElementById('pvBtnTekst');
  if (btnPenn) btnPenn.style.outline = modus === 'penn' ? '2px solid #3b82f6' : 'none';
  if (btnTekst) btnTekst.style.outline = modus === 'tekst' ? '2px solid #3b82f6' : 'none';
}

function pvOppsettTegning(lag) {
  const ctx = lag.getContext('2d');
  let tegner = false;
  let punkter = [];
  lag.onpointerdown = ev => {
    if (pvTegneModusNaa === 'tekst') { pvLeggTilTekstboks(ev); return; }
    tegner = true;
    punkter = [[ev.offsetX, ev.offsetY]];
    lag.setPointerCapture(ev.pointerId);
  };
  lag.onpointermove = ev => {
    if (!tegner) return;
    punkter.push([ev.offsetX, ev.offsetY]);
    const n = punkter.length;
    if (n < 2) return;
    ctx.strokeStyle = document.getElementById('pvPennFarge').value;
    ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(punkter[n - 2][0], punkter[n - 2][1]);
    ctx.lineTo(punkter[n - 1][0], punkter[n - 1][1]);
    ctx.stroke();
  };
  const avslutt = () => {
    if (!tegner) return;
    tegner = false;
    if (punkter.length > 1) pvTegneHistorikk.push({ type: 'strek', punkter, farge: document.getElementById('pvPennFarge').value });
  };
  lag.onpointerup = avslutt;
  lag.onpointercancel = avslutt;
}

function pvLeggTilTekstboks(ev) {
  const tekst = window.prompt('Tekst:');
  if (!tekst) return;
  const lag = document.getElementById('pvTegneLag');
  const ctx = lag.getContext('2d');
  const farge = document.getElementById('pvPennFarge').value;
  ctx.fillStyle = farge;
  ctx.font = '20px Arial';
  ctx.fillText(tekst, ev.offsetX, ev.offsetY);
  pvTegneHistorikk.push({ type: 'tekst', x: ev.offsetX, y: ev.offsetY, tekst, farge });
}

function pvTegnOmHistorikk() {
  const lag = document.getElementById('pvTegneLag');
  const ctx = lag.getContext('2d');
  ctx.clearRect(0, 0, lag.width, lag.height);
  for (const h of pvTegneHistorikk) {
    if (h.type === 'strek') {
      ctx.strokeStyle = h.farge; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      h.punkter.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
      ctx.stroke();
    } else if (h.type === 'tekst') {
      ctx.fillStyle = h.farge; ctx.font = '20px Arial';
      ctx.fillText(h.tekst, h.x, h.y);
    }
  }
}

function pvAngreSiste() {
  if (!pvTegneHistorikk.length) return;
  pvTegneHistorikk.pop();
  pvTegnOmHistorikk();
}

function pvTomTegning() {
  pvTegneHistorikk = [];
  const lag = document.getElementById('pvTegneLag');
  lag.getContext('2d').clearRect(0, 0, lag.width, lag.height);
}

function pvLagreTegning() {
  const side = pvSider.find(s => s.id === pvTegneSideId);
  if (!side) return;
  const lag = document.getElementById('pvTegneLag');
  side.annotasjonDataUrl = pvTegneHistorikk.length ? lag.toDataURL('image/png') : null;
  visToast('Lagret på siden');
  pvLukkTegneView();
  pvRenderGrid();
}

// ── Testhjelpere (node vm-riggen ser ikke `let` på toppnivå som sandbox-egenskaper) ─────────
function _pvTestState() { return { pvKilder, pvSider }; }
function _pvTestSettSider(sider) { pvSider = sider; }
function _pvTestSettKilder(kilder) { pvKilder = kilder; }
