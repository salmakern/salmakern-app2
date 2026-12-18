// «Tester og attester» (js/tester-attester.js, 2026-12-15): siden for Styrketest, Airbagtest, Fabrikantattest og Vektfordeling
// per modell. Hele appen i testriggen, falsk database og Storage (ingenting sendes noe sted), falsk pdf-lib som logger hva som
// tegnes. Skjemaet «tegnes» ved at feltene i den stubbede DOM-en får verdiene fra skjemaet (fyllDom), slik en ekte nettleser gjør.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { lastApp } from './helpers/app-harness.js';
import { lagFalskPdfLib, falskFetch } from './helpers/falsk-pdflib.js';

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = lastApp();
const { sandbox } = app;
const EKTE = { visToast: sandbox.visToast, confirm: sandbox.confirm, filHent: sandbox.filHent, komprimer: sandbox.komprimer };
const el = (id) => sandbox.document.getElementById(id);

function lagFalskDb() {
  const rader = [];
  const lagring = { opplastet: [], slettet: [] };
  const feil = { insert: null, update: null };
  function from(tabell) {
    const q = { op: 'select', filtre: [], verdi: null };
    const treff = (r) => q.filtre.every(([k, v]) => r[k] === v);
    const kopi = (x) => JSON.parse(JSON.stringify(x));
    function utfor() {
      if (tabell !== 'modell_dokumenter') return { data: [], error: null };
      if (q.op === 'insert') {
        if (feil.insert) return { data: null, error: { message: feil.insert } };
        const r = { opprettet_at: '2026-12-15T10:00:00Z', oppdatert_at: '2026-12-15T10:00:00Z', pdf_storage_path: null, ...kopi(q.verdi) };
        rader.unshift(r);
        return { data: [kopi(r)], error: null };
      }
      if (q.op === 'update') {
        if (feil.update) return { data: null, error: { message: feil.update } };
        const t = rader.filter(treff);
        t.forEach((r) => Object.assign(r, kopi(q.verdi)));
        return { data: t.map(kopi), error: null };
      }
      if (q.op === 'delete') {
        const t = rader.filter(treff);
        t.forEach((r) => rader.splice(rader.indexOf(r), 1));
        return { data: t.map(kopi), error: null };
      }
      return { data: rader.map(kopi), error: null };
    }
    const b = {
      select() { return b; }, order() { return b; },
      insert(v) { q.op = 'insert'; q.verdi = v; return b; },
      update(v) { q.op = 'update'; q.verdi = v; return b; },
      delete() { q.op = 'delete'; return b; },
      eq(k, v) { q.filtre.push([k, v]); return b; },
      then(res, rej) { return Promise.resolve(utfor()).then(res, rej); },
    };
    return b;
  }
  const storage = {
    from: (bucket) => ({
      upload: async (sti, blob, o) => { lagring.opplastet.push({ bucket, sti, type: o && o.contentType }); return { error: null }; },
      remove: async (stier) => { lagring.slettet.push(...stier.map((s) => bucket + '/' + s)); return { error: null }; },
      getPublicUrl: (sti) => ({ data: { publicUrl: `https://test.supabase.co/storage/v1/object/public/${bucket}/${sti}` } }),
      createSignedUrls: async () => ({ data: [], error: null }),
    }),
  };
  const rpc = () => ({ then: (res) => Promise.resolve({ data: null, error: null }).then(res) });
  return { db: { from, storage, rpc }, rader, lagring, feil };
}

let falsk, pdf, toasts, bekreft;
beforeEach(() => {
  app.settMe({ id: 990001, navn: 'TEST Admin', rolle: 'admin' });
  falsk = lagFalskDb();
  app.settDb(falsk.db);
  pdf = lagFalskPdfLib();
  sandbox.PDFLib = pdf.PDFLib;
  sandbox.fetch = falskFetch();
  sandbox.filHent = (url) => sandbox.fetch(url);
  sandbox.komprimer = async (f) => ({ falskBlob: f.name });
  sandbox.Blob = class { constructor(deler, o) { this.deler = deler; this.type = o && o.type; } };
  toasts = [];
  sandbox.visToast = (m) => toasts.push(String(m));
  bekreft = [];
  sandbox.confirm = (m) => { bekreft.push(String(m)); return true; };
  app.kjor("taDokumenter = []; taLasteFeil = null; taSkjema = null; taAktivType = 'styrketest'; _taIGang.clear();");
});
afterEach(() => { Object.assign(sandbox, EKTE); app.settDb(null); app.settMe(null); });

const skjema = () => app.kjor('taSkjema');
// Simulerer at skjemaet er tegnet: hvert felt i DOM-en har verdien fra skjemaet, pluss endringene i over.
function fyllDom(over = {}) {
  const s = skjema();
  el('ta_modell').value = over.modell !== undefined ? over.modell : s.modell;
  sandbox.taAlleFelt(s.type).forEach((f) => {
    const v = f.k in over ? over[f.k] : s.data[f.k];
    el('ta_f_' + f.k).value = v == null ? '' : String(v);
  });
}
const tegnetTekst = () => pdf.logg.filter((l) => l[0] === 'tekst').map((l) => l[2]);
const tegnetSammen = () => tegnetTekst().join(' ').replace(/\s+/g, ' ');

describe('belastningen skilleveggen skal ha (styrketest, fase 1)', () => {
  it('mp 600: 2.943 N / 300 kg (type 1) og 1.766 N / 180 kg (type 2) - som i Styrketest VW ID.Buzz', () => {
    const v = sandbox.styrkeTestVerdier('600');
    expect([v.type1.newton, v.type1.kg, v.type2.newton, v.type2.kg]).toEqual([2943, 300, 1766, 180]);
  });
  it('mp 740 og 850: Newton avrundet, kg = faktor x mp', () => {
    const a = sandbox.styrkeTestVerdier(740), b = sandbox.styrkeTestVerdier('850');
    expect([a.type1.newton, a.type1.kg, a.type2.newton, a.type2.kg]).toEqual([3630, 370, 2178, 222]);
    expect([b.type1.newton, b.type1.kg, b.type2.newton, b.type2.kg]).toEqual([4169, 425, 2502, 255]);
  });
  it('komma, desimaler og ugyldig mp', () => {
    expect(sandbox.styrkeTestVerdier('745,5').type2.kg).toBe(223.65);
    expect(sandbox.styrkeTestVerdier('')).toBe(null);
    expect(sandbox.styrkeTestVerdier('0')).toBe(null);
    expect(sandbox.styrkeTestVerdier('-5')).toBe(null);
    expect(sandbox.styrkeTestVerdier('6oo')).toBe(null);
  });
  it('vises stort og tydelig når totalvekt/egenvekt skrives (uten lagring): mp = totalvekt - egenvekt + 50 kg margin, rundet opp til nærmeste 50', () => {
    sandbox.taNy('styrketest');
    el('ta_f_totalvekt').value = '3100';
    el('ta_f_egenvekt').value = '2500';
    sandbox.taOppdaterNyttelast();
    expect(el('ta_f_mp').value).toBe('650'); // 3100-2500=600, +50=650 (allerede et 50-tall)
    const html = el('ta_belastning').innerHTML;
    expect(html).toContain('DU SKAL BELASTE SKILLEVEGGEN MED MINST');
    expect(html).toContain('325 kg');
    expect(html).toContain('195 kg');
    expect(html).toContain('3.188 N');
    expect(falsk.rader.length).toBe(0);
  });
  it('margin + avrunding: 615 -> +50 = 665 -> rundes OPP til 700 (aldri ned, selv om 650 er nærmere)', () => {
    sandbox.taNy('styrketest');
    el('ta_f_totalvekt').value = '3085';
    el('ta_f_egenvekt').value = '2470';
    sandbox.taOppdaterNyttelast();
    expect(el('ta_f_mp').value).toBe('700');
  });
  it('mp-feltet er skrivebeskyttet (regnes ut, skrives ikke inn)', () => {
    sandbox.taNy('styrketest');
    const html = el('testerInnhold').innerHTML;
    expect(html).toMatch(/id="ta_f_mp"[^>]*disabled/);
    expect(html).not.toMatch(/id="ta_f_mp"[^>]*oninput/);
    expect(html).toMatch(/id="ta_f_totalvekt"[^>]*oninput="taOppdaterNyttelast\(\)"/);
    expect(html).toMatch(/id="ta_f_egenvekt"[^>]*oninput="taOppdaterNyttelast\(\)"/);
  });
  it('komma-desimaler i input håndteres, men avrundingen gir alltid et helt 50-tall; ufullstendig gir tomt mp-felt', () => {
    sandbox.taNy('styrketest');
    el('ta_f_totalvekt').value = '3100,5';
    el('ta_f_egenvekt').value = '2525,25';
    sandbox.taOppdaterNyttelast();
    // 3100,5 - 2525,25 = 575,25; +50 = 625,25; rundes OPP til nærmeste 50 -> 650 (desimalene forsvinner i avrundingen)
    expect(el('ta_f_mp').value).toBe('650');
    el('ta_f_egenvekt').value = '';
    sandbox.taOppdaterNyttelast();
    expect(el('ta_f_mp').value).toBe('');
  });
  it('uten mp (ingen totalvekt/egenvekt utfylt ennå): en forklaring i stedet for tall', () => {
    expect(sandbox.taBelastningHTML('')).toContain('Skriv inn tillatt totalvekt og egenvekt');
  });
  it('taMangler: totalvekt og egenvekt er påkrevd (ikke lenger mp direkte)', () => {
    const uten = sandbox.taMangler('styrketest', 'TEST', { dato: '2026-12-15', saknr: '2026-001', bilmerke: 'KIA', chassis: 'X' });
    expect(uten).toContain('Tillatt totalvekt (kg)');
    expect(uten).toContain('Egenvekt (kg)');
    expect(uten).not.toContain('Maksimum nyttelast mp (kg) - totalvekt minus egenvekt, + 50 kg margin, rundet opp til nærmeste 50');
  });
  it('taMangler: egenvekt over totalvekt (negativ nyttelast) gir en tydelig feil', () => {
    const m = sandbox.taMangler('styrketest', 'TEST', { dato: '2026-12-15', saknr: '2026-001', bilmerke: 'KIA', chassis: 'X', totalvekt: '2500', egenvekt: '3100' });
    expect(m).toContain('Tillatt totalvekt og egenvekt må gi en nyttelast over 0');
  });
});

describe('navigasjon og tilgang', () => {
  const html = readFileSync(path.join(rot, 'salmakern.html'), 'utf8');
  it('salmakern.html: siden, den skjulte fanen, knappen i Mer og script-taggen mot slutten', () => {
    expect(html).toMatch(/<section id="tester" class="page">/);
    expect(html).toMatch(/<button class="tab" id="testerTab" style="display:none" onclick="showPage\('tester',this\)">/);
    expect(html).toMatch(/id="merTesterBtn" style="display:none" onclick="apneTesterAttester\(\)"/);
    const scripts = [...html.matchAll(/<script src="js\/([^"]+)"><\/script>/g)].map((m) => m[1]);
    // pdf-verktoy.js (2026-12-16) lastes etter tester-attester.js - se egen navigasjonstest i test/pdf-verktoy.test.js.
    // vegvesen-tekster.js (2026-12-18) lastes etter pdf-verktoy.js - se egen navigasjonstest i test/vegvesen-tekster.test.js.
    expect(scripts[scripts.length - 1]).toBe('vegvesen-tekster.js');
    expect(scripts[scripts.length - 2]).toBe('pdf-verktoy.js');
    expect(scripts[scripts.length - 3]).toBe('tester-attester.js');
  });
  it('sw.js: CACHE er bumpet (minst v139)', () => {
    const v = Number(/const CACHE = 'salmakern-v(\d+)'/.exec(readFileSync(path.join(rot, 'sw.js'), 'utf8'))[1]);
    expect(v).toBeGreaterThanOrEqual(139);
  });
  it('knappen i Mer vises bare for admin', () => {
    sandbox.renderMer();
    expect(el('merTesterBtn').style.display).toBe('');
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    sandbox.renderMer();
    expect(el('merTesterBtn').style.display).toBe('none');
  });
  it('showPage(«tester») tegner siden', () => {
    falsk.rader.push({ id: 'mdok_1765790000001', type: 'styrketest', modell: 'TEST - KIA EV9', status: 'kladd', data: {} });
    app.kjor('taDokumenter = null;');
    sandbox.showPage('tester', el('testerTab'));
    expect(el('testerInnhold').innerHTML).toContain('Laster');
  });
  it('ikke admin: ingenting vises, og apneTesterAttester gjør ingenting', () => {
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    sandbox.renderTesterAttester();
    expect(el('testerInnhold').innerHTML).toContain('Bare admin');
  });
  it('lista: fire faner med antall, og fritekst escapes', () => {
    app.kjor(`taDokumenter = [{ id: 'mdok_1765790000001', type: 'styrketest', modell: '<img src=x onerror=alert(1)>', status: 'ferdig', pdf_storage_path: 'mdok_1765790000001/a.pdf', data: { saknr: '2026-001', dato: '2026-12-15' } },
      { id: 'mdok_1765790000002', type: 'airbagtest', modell: 'TEST - EV9', status: 'kladd', data: {} }];`);
    sandbox.renderTesterAttester();
    const h = el('testerInnhold').innerHTML;
    expect(h).toContain('Styrketest (1)');
    expect(h).toContain('Airbagtest (1)');
    expect(h).toContain('Fabrikantattest (0)');
    expect(h).toContain('Vektfordeling (0)');
    expect(h).not.toContain('<img src=x');
    expect(h).toContain('&lt;img src=x');
    expect(h).toContain('15-12-2026');
    expect(h).toContain('📄 PDF');
    expect(h).toContain('modell-dokumenter/mdok_1765790000001/a.pdf');
    expect(h).toContain('Kopier til ny kladd');
  });
});

describe('styrketest: to faser fra kladd til ferdig PDF', () => {
  async function lagKladd() {
    sandbox.taNy('styrketest');
    fyllDom({ modell: 'TEST - VW ID. Buzz', bilmerke: 'Volkswagen', typekode: 'EB', kommersieltNavn: 'ID.Buzz', antallDorer: '5',
      lengde: '4712', bredde: '1985', hoyde: '1909', totalvekt: '3100', egenvekt: '2500', chassis: 'TESTWXYZ0000000B1' });
    sandbox.taOppdaterNyttelast(); // mp = (totalvekt - egenvekt) + 50, rundet opp til nærmeste 50 = 650, slik en ekte bruker opplever det
    expect(await sandbox.taLagreKladd()).toBe(true);
    return skjema().id;
  }
  it('fase 1: «Lagre kladd» lager en rad med status kladd og mp, uten resultatfeltene', async () => {
    const id = await lagKladd();
    expect(id).toMatch(/^mdok_\d{13}$/);
    const r = falsk.rader[0];
    expect([r.type, r.status, r.modell, r.data.mp, r.opprettet_av]).toEqual(['styrketest', 'kladd', 'TEST - VW ID. Buzz', '650', 'TEST Admin']);
    expect(r.data.beskrivelse).toBe(app.kjor('STYRKE_BESKRIVELSE_STD'));
    expect(r.data.maksDeformasjon).toBe('300');
    expect(r.data.saknr).toBe('2026-005'); // arkivgulv 2026-004 + 1, se TA_SAKNR_ARKIV_GULV
  });
  it('uten modell lagres ingenting', async () => {
    sandbox.taNy('styrketest');
    fyllDom({ modell: '  ' });
    expect(await sandbox.taLagreKladd()).toBe(false);
    expect(falsk.rader.length).toBe(0);
    expect(toasts.join()).toContain('modell');
  });
  it('«Fullfør» før testen er gjort: stopper med liste over det som mangler, ingen PDF', async () => {
    await lagKladd();
    fyllDom();
    await sandbox.taFullfor();
    expect(toasts.join('\n')).toContain('Test type 1: belastning brukt i testen (kg)');
    expect(falsk.lagring.opplastet.length).toBe(0);
    expect(falsk.rader[0].status).toBe('kladd');
  });
  it('bilder kan bare lastes opp etter at kladden er lagret', async () => {
    sandbox.taNy('styrketest');
    fyllDom({ modell: 'TEST' });
    await sandbox.taLastOppBilder('type1', { files: [{ name: 'a.jpg' }] });
    expect(falsk.lagring.opplastet.length).toBe(0);
    expect(toasts.join()).toContain('Lagre kladden først');
  });
  it('fase 2: resultater og bilder, så «Fullfør og lag PDF» gir ferdig rad med PDF i den private bøtta', async () => {
    const id = await lagKladd();
    fyllDom();
    await sandbox.taLastOppBilder('type1', { files: [{ name: 'a.jpg' }, { name: 'b.jpg' }, { name: 'c.jpg' }] });
    fyllDom();
    await sandbox.taLastOppBilder('type2', { files: Array.from({ length: 9 }, (_, i) => ({ name: `t2_${i}.jpg` })) });
    expect(falsk.rader[0].data.bilder.type1.length).toBe(3);
    expect(falsk.rader[0].data.bilder.type2.length).toBe(9);
    expect(falsk.lagring.opplastet.filter((o) => o.bucket === 'modell-dokumenter' && o.sti.startsWith(id + '/bilder/')).length).toBe(12);
    fyllDom({ belastning1: '335', deformasjon1: '14', belastning2: '270', deformasjon2: '68' });
    await sandbox.taFullfor();
    const r = falsk.rader[0];
    expect(r.status).toBe('ferdig');
    expect(r.pdf_storage_path).toMatch(new RegExp('^' + id + '/\\d+_Styrketest_-_TEST_-_VW_ID._Buzz_-_2026-005\\.pdf$')); // arkivgulv 2026-004 + 1
    const pdfOpp = falsk.lagring.opplastet.find((o) => o.type === 'application/pdf');
    expect(pdfOpp.bucket).toBe('modell-dokumenter');
    expect(pdfOpp.sti).toBe(r.pdf_storage_path);
    expect(skjema()).toBe(null);
    expect(bekreft.length).toBe(0); // ingen advarsel: belastningen er over minimum
    // Innholdet
    const t = tegnetSammen();
    expect(t).toContain('Test Rapport');
    expect(t).toContain('Testing av styrke på skillevegg i bil');
    expect(t).toContain('Bilmerke: Volkswagen Type: EB Kommersielt navn: ID.Buzz Antall dører: 5');
    expect(t).toContain('Dimensjoner (standard versjon): Lengde: 4712 mm. Bredde: 1985 mm. Høyde: 1909 mm.');
    expect(t).toContain('Maksimum nyttelast(mp): 650 kg');
    expect(t).toContain('Understellnummeret på kjøretøy som ble brukt i testen: TESTWXYZ0000000B1');
    expect(t).toContain('Test verdi Newton = 3.188 N Test verdi Kg = 325 kg');
    expect(t).toContain('Test verdi Newton = 1.913 N Test verdi Kg = 195 kg');
    expect(t).toContain('Belastning brukt i testen 335 kg. Største deformering målt til 14mm.');
    expect(t).toContain('Minimum belastning 325 kg. Maksimum deformering 300mm.');
    expect(t).toContain('Belastning brukt i testen 270 kg. Største deformering målt til 68mm.');
    expect(t).toContain('Minimum belastning 195 kg. Maksimum deformering 300mm.');
    expect(t).toContain('Jan Børre Sigurdsen');
    expect(t).toContain('E-post: post@salmaker.as');
    // Sidetallet på side 1 er antall sider til slutt; bildene står etter teksten (den falske skriften er litt bredere enn
    // Helvetica, så teksten kan gå over to sider her; med ekte pdf-lib får hele teksten plass på side 1, sett som PDF).
    const sisteSide = Math.max(...pdf.logg.map((l) => l[1]));
    expect(pdf.logg.find((l) => l[0] === 'tekst' && /^1 av \d+$/.test(l[2]))).toEqual(expect.arrayContaining(['tekst', 1, `1 av ${sisteSide}`]));
    const jpg = pdf.logg.filter((l) => l[0] === 'bilde' && l[2] === 'jpg');
    expect(jpg.length).toBe(12);
    const sisteTekstside = Math.max(...pdf.logg.filter((l) => l[0] === 'tekst' && !/^Test type [12]:$/.test(l[2])).map((l) => l[1]));
    expect(jpg.every((l) => l[1] > sisteTekstside)).toBe(true);
  });
  it('boilerplate-tekstene står ORDRETT (sammenlignet med Styrketest VW ID.Buzz.pdf)', async () => {
    await lagKladd();
    fyllDom({ belastning1: '335', deformasjon1: '14', belastning2: '270', deformasjon2: '68' });
    await sandbox.taFullfor();
    const t = tegnetSammen();
    [
      'Bilen er ombygd til varebil klasse 2, og derfor kun to seter foran - baksetene er fjernet. Bak setene foran er det montert en skillevegg for å beskytte fører og passasjer mot gods i varerommet. Testen skal bekrefte at skilleveggen tilfredsstiller kravene i henhold til direktiv 2018/858 punkt 3.4.2.',
      'Stempel 1000 x 1000mm. Stempelet skal plasseres på midten av skilleveggen, men kan tilpasses dersom denne er noe mindre. Stempelet som er brukt i denne testen er 880 x 1000mm. Trykket skal påføres så raskt som mulig uten å overstige 2 sekunder, og holdes i minimum 10 sekunder. Testen er utført på skilleveggen etter at den komplette innredningen er montert i bilen.',
      'Ligningen er: F = 0,5 x mp x g. Force = 0,5 x max payload x acceleration of gravity 9,81m/s²',
      'Stempel 50 x 50mm. Stempelet skal kun plasseres i sikkerhetssonene. Trykket skal påføres så raskt som mulig uten å overstige 2 sekunder, og holdes i minimum 10 sekunder. Dersom skilleveggen har et hullmønster skal testen utføres kryssene på dette. Testen er utført på skilleveggen etter at den komplette innredningen er montert i bilen.',
      'Ligningen er: F = 0,3 x mp x g. Force = 0,3 x max payload x acceleration of gravity 9,81m/s²',
      'Skilleveggen bestod testen og er derfor godkjent i henhold til direktiv 2018/858 punkt 3.4.2. Bilder av testresultatet ligger vedlagt.',
    ].forEach((setning) => expect(t).toContain(setning));
  });
  it('belastning under minimum: spør før PDF-en lages, og Avbryt gjør ingenting', async () => {
    await lagKladd();
    sandbox.confirm = (m) => { bekreft.push(String(m)); return false; };
    fyllDom({ belastning1: '250', deformasjon1: '14', belastning2: '270', deformasjon2: '400' });
    await sandbox.taFullfor();
    expect(bekreft[0]).toContain('Test type 1: belastningen (250 kg) er under minimum 325 kg.');
    expect(bekreft[0]).toContain('Test type 2: deformeringen (400 mm) er over maksimum 300 mm.');
    expect(falsk.lagring.opplastet.some((o) => o.type === 'application/pdf')).toBe(false);
    expect(falsk.rader[0].status).toBe('kladd');
  });
  it('konklusjonen kan endres (en test som ikke bestod)', async () => {
    await lagKladd();
    fyllDom({ belastning1: '250', deformasjon1: '14', belastning2: '270', deformasjon2: '68', konklusjon: 'Skilleveggen bestod IKKE testen.' });
    await sandbox.taFullfor();
    expect(tegnetSammen()).toContain('Skilleveggen bestod IKKE testen.');
    expect(tegnetSammen()).not.toContain('Skilleveggen bestod testen og er derfor godkjent');
  });
  it('raden er allerede ferdig (en annen fane): PDF-en som ble lastet opp, fjernes igjen', async () => {
    const id = await lagKladd();
    fyllDom({ belastning1: '335', deformasjon1: '14', belastning2: '270', deformasjon2: '68' });
    // Kladden lagres først i taFullfor; la den siste oppdateringen (status ferdig) treffe 0 rader.
    const ekteFrom = falsk.db.from;
    let oppdateringer = 0;
    falsk.db.from = (t) => {
      const b = ekteFrom(t);
      const update = b.update;
      b.update = (v) => { if (v.status === 'ferdig') { oppdateringer++; b.eq = () => b; b.then = (res) => Promise.resolve({ data: [], error: null }).then(res); } return update(v); };
      return b;
    };
    await sandbox.taFullfor();
    expect(oppdateringer).toBe(1);
    const pdfSti = falsk.lagring.opplastet.find((o) => o.type === 'application/pdf').sti;
    expect(falsk.lagring.slettet).toContain('modell-dokumenter/' + pdfSti);
    expect(falsk.rader.find((r) => r.id === id).status).toBe('kladd');
  });
});

describe('ferdige dokumenter er arkivert', () => {
  beforeEach(() => {
    falsk.rader.push({ id: 'mdok_1765790000009', type: 'styrketest', modell: 'TEST - EV9', status: 'ferdig', pdf_storage_path: 'mdok_1765790000009/x.pdf',
      data: { mp: '740', saknr: '2026-004', dato: '2026-12-01', bilder: { type1: [{ url: 'https://test.supabase.co/storage/v1/object/public/modell-dokumenter/mdok_1765790000009/bilder/a.jpg' }], type2: [] } } });
    app.kjor('taDokumenter = null;');
    return app.kjor('taHentDokumenter()');
  });
  it('åpnes låst: felt er sperret, ingen «Lagre kladd»/«Fullfør», men PDF og «Kopier til ny kladd»', () => {
    sandbox.taApne('mdok_1765790000009');
    const h = el('testerInnhold').innerHTML;
    expect(h).toContain('disabled');
    expect(h).not.toContain('taLagreKladd()');
    expect(h).not.toContain('taFullfor()');
    expect(h).toContain('Åpne PDF');
    expect(h).toContain("taKopierTilKladd('mdok_1765790000009')");
  });
  it('kan ikke lagres eller slettes fra appen', async () => {
    sandbox.taApne('mdok_1765790000009');
    expect(await sandbox.taLagreKladd()).toBe(false);
    await sandbox.taSlettKladd('mdok_1765790000009');
    expect(falsk.rader.length).toBe(1);
  });
  it('«Kopier til ny kladd»: samme felt og bilder, ny dato og nytt sak.nr (neste i serien)', () => {
    sandbox.taKopierTilKladd('mdok_1765790000009');
    const s = skjema();
    expect([s.id, s.status, s.modell, s.data.mp]).toEqual([null, 'kladd', 'TEST - EV9', '740']);
    expect(s.data.bilder.type1.length).toBe(1);
    expect(s.data.dato).toBe(sandbox.taDatoIso());
    const aar = new Date().getFullYear();
    expect(s.data.saknr).toBe(aar === 2026 ? '2026-005' : `${aar}-001`);
  });
});

describe('sak.nr, sletting og bilder', () => {
  it('neste sak.nr deles mellom styrketest og airbagtest, og teller bare i år', () => {
    app.kjor(`taDokumenter = [{ type: 'airbagtest', data: { saknr: '2026-011' } }, { type: 'styrketest', data: { saknr: '2026-003' } },
      { type: 'styrketest', data: { saknr: '2025-040' } }, { type: 'styrketest', data: { saknr: 'tull' } }];`);
    expect(sandbox.taForeslaSaknr(new Date(2026, 5, 1))).toBe('2026-012');
    expect(sandbox.taForeslaSaknr(new Date(2027, 0, 2))).toBe('2027-001');
  });
  it('slett kladd: raden og bildene som ingen annen rad peker på, forsvinner; delte bilder blir stående', async () => {
    const B = 'https://test.supabase.co/storage/v1/object/public/modell-dokumenter/';
    falsk.rader.push(
      { id: 'mdok_1765790000001', type: 'airbagtest', modell: 'TEST A', status: 'kladd', data: { bilder: { alle: [{ url: B + 'mdok_1765790000001/bilder/egen.jpg' }, { url: B + 'mdok_1765790000002/bilder/delt.jpg' }] } } },
      { id: 'mdok_1765790000002', type: 'airbagtest', modell: 'TEST B', status: 'ferdig', pdf_storage_path: 'x.pdf', data: { bilder: { alle: [{ url: B + 'mdok_1765790000002/bilder/delt.jpg' }] } } });
    app.kjor('taDokumenter = null;');
    await app.kjor('taHentDokumenter()');
    await sandbox.taSlettKladd('mdok_1765790000001');
    expect(falsk.rader.map((r) => r.id)).toEqual(['mdok_1765790000002']);
    expect(falsk.lagring.slettet).toEqual(['modell-dokumenter/mdok_1765790000001/bilder/egen.jpg']);
  });
  it('fjern bilde: tas ut av lista og filen slettes', async () => {
    sandbox.taNy('airbagtest');
    fyllDom({ modell: 'TEST - EV9' });
    await sandbox.taLagreKladd();
    fyllDom();
    await sandbox.taLastOppBilder('alle', { files: [{ name: 'a.jpg' }, { name: 'b.jpg' }] });
    const forste = skjema().data.bilder.alle[0].url;
    fyllDom();
    await sandbox.taFjernBilde('alle', 0);
    expect(falsk.rader[0].data.bilder.alle.length).toBe(1);
    expect(falsk.lagring.slettet).toEqual(['modell-dokumenter/' + forste.split('/modell-dokumenter/')[1]]);
  });
  it('ulagrede endringer: spør før skjemaet forlates', () => {
    sandbox.taNy('styrketest');
    fyllDom({ modell: 'TEST endret' });
    sandbox.confirm = (m) => { bekreft.push(String(m)); return false; };
    sandbox.taLukkSkjema();
    expect(bekreft[0]).toContain('ikke er lagret');
    expect(skjema()).not.toBe(null);
  });
});

describe('airbagtest', () => {
  it('fritekst og bilder; [bilmerke], [testdato] og [bildesider] fylles inn', async () => {
    sandbox.taNy('airbagtest');
    fyllDom({ modell: 'TEST - KIA EV9', bilmerke: 'KIA', typekode: 'MV1', kommersieltNavn: 'EV9', antallDorer: '5', lengde: '5015', bredde: '1980', hoyde: '1780',
      chassis: 'TESTWXYZ0000000C1', testdato: '2024-09-25' });
    await sandbox.taLagreKladd();
    fyllDom();
    await sandbox.taLastOppBilder('alle', { files: Array.from({ length: 5 }, (_, i) => ({ name: `a${i}.jpg` })) });
    fyllDom();
    await sandbox.taFullfor();
    expect(falsk.rader[0].status).toBe('ferdig');
    const t = tegnetSammen();
    expect(t).toContain('Testing av utløsning av sideairbager i bil');
    expect(t).toContain('som er montert av produsenten KIA.');
    expect(t).toContain('Denne testen ble utført 25. september 2024.');
    expect(t).toContain('Testen ble også dokumentert med bilder, se side 2.');
    expect(t).not.toContain('[');
    expect(tegnetTekst()).toContain('1 av 2');
    expect(pdf.logg.filter((l) => l[0] === 'bilde' && l[2] === 'jpg').length).toBe(5);
  });
  it('påkrevd: testing, resultat og konklusjon', () => {
    const m = sandbox.taMangler('airbagtest', 'TEST', { dato: '2026-12-15', saknr: '2026-001', bilmerke: 'KIA', chassis: 'X', testing: '', resultat: ' ', konklusjon: '' });
    expect(m.some((x) => x.startsWith('Testing'))).toBe(true);
    expect(m.some((x) => x.startsWith('Resultat'))).toBe(true);
    expect(m.some((x) => x.startsWith('Konklusjon'))).toBe(true);
  });
});

describe('fabrikantattest (modell-nivå, delt krav-rad-logikk)', () => {
  const grunn = { variant: 'nytt', kravModell: 'KIA EV9', fabrikantNavn: 'KIA Coporation', fabrikantAdresse: 'Linje 1\nLinje 2', typegodkjenning: 'e4*TEST',
    egenvektInn: '2500', egenvektUt: '2525,5', totalvektInn: '3150', totalvektUt: '3100', vogntogInn: '5650', vogntogUt: '5600',
    karosseriInn: 'AC', karosseriUt: 'BB', sitteplasserInn: '6', sitteplasserUt: '2', varerommetUt: '2120mm', kjType: 'MV1', kjChassis: 'TESTWXYZ0000000D1', dato: '2026-12-15' };
  it('Nytt: alle krav-radene (med F7) og de seks «Andre endringer»', () => {
    const inn = sandbox.modellFabrikantattestInn('TEST - KIA EV9', grunn);
    expect(inn.kravRader.some((r) => r[0] === 'F7')).toBe(true);
    expect(inn.endrRader.map((r) => [r[0], r[1], r[2]])).toEqual([
      ['Egenvekt', '2500kg', '2525,50kg'], ['Tillatt totalvekt', '3150kg', '3100kg'], ['Tillatt vogntogvekt', '5650kg', '5600kg'],
      ['Karosserikode', 'AC', 'BB'], ['Antall sitteplasser', '6', '2'], ['Varerommets lengde', '-', '2120mm'],
    ]);
    expect(inn.fabrikant1.adresse).toEqual(['Linje 1', 'Linje 2']);
    expect(inn.erBrukt).toBe(false);
  });
  it('Brukt: F7 utelates; Rexton Brukt får Høyde-raden og mister total-/vogntogvekt', () => {
    expect(sandbox.modellFabrikantattestInn('TEST', { ...grunn, variant: 'brukt' }).kravRader.some((r) => r[0] === 'F7')).toBe(false);
    const rex = sandbox.modellFabrikantattestInn('TEST - Rexton', { ...grunn, variant: 'brukt', kravModell: 'KGM Rexton' });
    expect(rex.endrRader.map((r) => r[0])).toEqual(['Høyde', 'Egenvekt', 'Karosserikode', 'Antall sitteplasser', 'Varerommets lengde']);
  });
  it('Lafinto følger Nytt (F7 med); vogntog «-» står som «-»', () => {
    const inn = sandbox.modellFabrikantattestInn('TEST', { ...grunn, variant: 'lafinto', vogntogInn: '-', vogntogUt: '-' });
    expect(inn.kravRader.some((r) => r[0] === 'F7')).toBe(true);
    expect(inn.endrRader[2]).toEqual(['Tillatt vogntogvekt', '-', '-', 'Egenerklæring', 'Telemark Salmakerverksted']);
  });
  it('PDF-en tegnes med den delte tegnFabrikantattestPDF (FABRIKANTATTEST + modell + krav-radene)', async () => {
    await sandbox.genModellFabrikantattestPDF('TEST - KIA EV9', grunn);
    const t = tegnetTekst();
    expect(t).toContain('FABRIKANTATTEST');
    expect(t).toContain('TEST - KIA EV9');
    expect(t).toContain('Understellnummer:  TESTWXYZ0000000D1');
    expect(t).toContain('Fabrikasjonsplate');
    expect(t).toContain('Skien, 15. desember 2026');
  });
  it('«Krav-tabell fra modell» fyller bare TOMME felt', () => {
    sandbox.taNy('fabrikantattest');
    fyllDom({ kravModell: 'Land Rover Defender', fabrikantNavn: 'Egen tekst', sitteplasserInn: '' });
    sandbox.taFabrikantModellValgt();
    const d = skjema().data;
    expect(d.fabrikantNavn).toBe('Egen tekst');
    expect(d.fabrikantAdresse).toBe('Abbey Road Whitley\nCoventry CV3 4LF\nUnited Kingdom');
    expect(d.saerligAnmerkning).toBe('Støtdempertårn er merket med delenummer: TS 095866');
    expect([d.sitteplasserInn, d.sitteplasserUt, d.varerommetUt]).toEqual(['5', '2', '1600mm']);
    expect(skjema().modell).toBe('Land Rover Defender');
  });
  it('ukjent krav-modell stopper', () => {
    expect(sandbox.taMangler('fabrikantattest', 'TEST', { kravModell: 'Tull', fabrikantNavn: 'X' })).toContain('Krav-tabell fra modell (ukjent modell)');
  });
});

describe('vektfordeling (rent utfyllingsskjema)', () => {
  const d = { P: '3150', P1: '1450', P2: '1800', M: '2525', M1: '1230', M2: '1295', n: '1', a: '3,1', b: '1.48', c: '2.81', d: '2.12',
    nyttelast0: '550', nyttelast1: '475', nyttelast2: '400', chassis: 'TESTWXYZ0000000E1', kjType: 'MV1', dato: '2026-12-15' };
  it('verdiene står slik de er skrevet inn - appen regner ingenting', async () => {
    await sandbox.genModellVektfordelingPDF('TEST - KIA EV9', d);
    const t = tegnetTekst();
    ['3150', '1450', '1800', '2525', '1230', '1295', '1,00', '3,100', '1,480', '2,810', '2,120', '550 kg', '475 kg', '400 kg', 'TESTWXYZ0000000E1'].forEach((v) => expect(t).toContain(v));
    expect(t).toContain('Beregning av jevntfordelt last N1');
    expect(t).toContain('Skien, 15. desember 2026');
  });
  it('alle tallfeltene er påkrevd og må være tall', () => {
    const m = sandbox.taMangler('vektfordeling', 'TEST', { ...d, a: 'ca 3', nyttelast2: '' });
    expect(m).toEqual(['a - akselavstand (m)', 'Nyttelast i varerom, n = 2 (kg)']);
    expect(sandbox.taMangler('vektfordeling', 'TEST', d)).toEqual([]);
  });
});
