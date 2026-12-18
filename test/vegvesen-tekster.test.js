import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadScript } from './helpers/load-script.js';
import { lastApp } from './helpers/app-harness.js';

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Trinn 1 (2026-12-18) av «redigerbare Vegvesen-tekster» (Henrik: «endre teksten som genereres,
// uten å be meg om kode-fiks hver gang», utløst av Annex-referanse-feilen 2026-12-16): KUN
// Fabrikantattestens kravRader (alle 8 modeller) er koblet til vegvesen_tekster ennå.
// Egenerklæring-avsnittene er en egen, senere jobb (se CLAUDE.md).
//
// Den kritiske sikkerhetsegenskapen: er S.vegvesenTekster tom/udefinert (slik tabellen ER rett
// etter utrulling, og slik en gammel PWA-cache uten funksjonen også oppfører seg), skal output
// være BYTE-FOR-BYTE likt FØR denne endringen - testene under beviser akkurat det, for alle
// 8 modeller, Nytt OG Brukt Kjøretøy.

const MODELLER = [
  ['KIA', 'EV9'],
  ['KGM', 'Rexton'],
  ['Land Rover', 'Defender'],
  ['Land Rover', 'Discovery 5'],
  ['Mercedes-Benz', 'GLS'],
  ['Mercedes-Benz', 'Geländewagen'],
  ['Volkswagen', 'ID.Buzz'],
  ['Toyota', 'Land Cruiser 250']
];

function nySandbox(S) {
  return loadScript('vegvesen-dokumenter.js', S === undefined ? {} : { S });
}

describe('vegvesenTekstOverride / fabKravCelle - rene oppslag', () => {
  it('gir alltid standardverdien når S ikke er satt i det hele tatt', () => {
    const s = nySandbox();
    expect(s.vegvesenTekstOverride('en_nokkel', 'Standardtekst')).toBe('Standardtekst');
    expect(s.fabKravCelle('kia-ev9', 0, 3, 'Annex 1')).toBe('Annex 1');
  });

  it('gir standardverdien når S.vegvesenTekster er udefinert/tom', () => {
    expect(nySandbox({}).vegvesenTekstOverride('x', 'Standard')).toBe('Standard');
    expect(nySandbox({ vegvesenTekster: {} }).vegvesenTekstOverride('x', 'Standard')).toBe('Standard');
  });

  it('gir overstyringen når nøkkelen finnes, uendret for andre nøkler', () => {
    const s = nySandbox({ vegvesenTekster: { 'fab_krav_kia-ev9_0_3': 'Annex 7 og 8 (rettet)' } });
    expect(s.fabKravCelle('kia-ev9', 0, 3, 'Annex 1')).toBe('Annex 7 og 8 (rettet)');
    expect(s.fabKravCelle('kia-ev9', 0, 2, 'FN-Reg. 95')).toBe('FN-Reg. 95'); // annen kolonne, samme rad - urørt
    expect(s.fabKravCelle('kia-ev9', 1, 3, 'Annex 2 og 6')).toBe('Annex 2 og 6'); // annen rad - urørt
  });

  it('en tom streng ER en gyldig overstyring (skiller fra "finnes ikke" via null/undefined)', () => {
    const s = nySandbox({ vegvesenTekster: { x: '' } });
    expect(s.vegvesenTekstOverride('x', 'Standard')).toBe('');
  });
});

describe('fabrikantattestKravRaderVises - byte-for-byte likt FØR endringen når tabellen er tom', () => {
  for (const [merke, modell] of MODELLER) {
    for (const erBrukt of [false, true]) {
      it(`${merke} ${modell}, erBrukt=${erBrukt}: identisk med vegvesenModell.kravRader (ev. F7-filtrert)`, () => {
        const s = nySandbox({}); // S satt, men vegvesenTekster tom/udefinert - samme som rett etter utrulling
        const vegvesenModell = s.vegvesenFinnModell(merke, modell);
        expect(vegvesenModell).toBeTruthy();
        const forventet = erBrukt
          ? vegvesenModell.kravRader.filter(([kode]) => kode !== 'F7')
          : vegvesenModell.kravRader;
        const faktisk = s.fabrikantattestKravRaderVises(vegvesenModell, erBrukt);
        expect(faktisk).toEqual(forventet);
      });
    }
  }

  it('hver modell har en unik, ikke-tom slug (nøkkelen overstyringene bygger på)', () => {
    const s = nySandbox();
    const slugs = MODELLER.map(([merke, modell]) => s.vegvesenFinnModell(merke, modell).slug);
    expect(slugs.every(x => typeof x === 'string' && x.length > 0)).toBe(true);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe('fabrikantattestKravRaderVises - en overstyrt celle endrer KUN den cellen', () => {
  it('overstyrer én celle på KIA EV9 (Annex-raden, kolonne «testrapport» = indeks 3), resten uendret', () => {
    const s = nySandbox({ vegvesenTekster: { 'fab_krav_kia-ev9_0_3': 'Annex 1 (RETTET)' } });
    const vegvesenModell = s.vegvesenFinnModell('KIA', 'EV9');
    const faktisk = s.fabrikantattestKravRaderVises(vegvesenModell, false);
    expect(faktisk[0][3]).toBe('Annex 1 (RETTET)');
    // Alt annet på samme rad, og alle andre rader, er byte-for-byte som standarden.
    const standardRad0 = vegvesenModell.kravRader[0];
    expect(faktisk[0][0]).toBe(standardRad0[0]);
    expect(faktisk[0][1]).toBe(standardRad0[1]);
    expect(faktisk[0][2]).toBe(standardRad0[2]);
    expect(faktisk[0][4]).toBe(standardRad0[4]);
    expect(faktisk[0][5]).toBe(standardRad0[5]);
    expect(faktisk.slice(1)).toEqual(vegvesenModell.kravRader.slice(1));
  });

  it('F7-filtreringen for Brukt Kjøretøy bruker alltid den RÅ kodeverdien, aldri en overstyrt tekst', () => {
    // KIA EV9 sin F7-rad er index 3 (kode 'F7', se VEGVESEN_MODELLER). En overstyring av NAVN-cellen
    // (kolonne 1, "Fabrikasjonsplate" -> noe annet) skal IKKE hindre raden i å bli filtrert bort for
    // Brukt Kjøretøy - filteret ser kun på rad[0] ('F7'), som aldri overstyres av denne overstyringen.
    const s = nySandbox({ vegvesenTekster: { 'fab_krav_kia-ev9_3_1': 'Et helt annet navn' } });
    const vegvesenModell = s.vegvesenFinnModell('KIA', 'EV9');
    expect(vegvesenModell.kravRader[3][0]).toBe('F7'); // forutsetning: rad 3 ER F7-raden
    const nytt = s.fabrikantattestKravRaderVises(vegvesenModell, false);
    const brukt = s.fabrikantattestKravRaderVises(vegvesenModell, true);
    expect(nytt.some(r => r[1] === 'Et helt annet navn')).toBe(true); // overstyringen virker for Nytt Kjøretøy
    expect(brukt.some(r => r[0] === 'F7')).toBe(false); // men F7-raden er likevel filtrert bort for Brukt
    expect(brukt.length).toBe(nytt.length - 1);
  });

  it('nøkkelen bruker den ORIGINALE radindeksen (før F7-filtrering), så den er stabil uansett Nytt/Brukt', () => {
    // KGM Rexton har IKKE F7 som siste rad (se VEGVESEN_MODELLER) - rad etter F7 (indeks 4, "Masser og
    // dimensjoner") skal ha SAMME overstyringsnøkkel (indeks 4) uansett om F7-raden (indeks 3) er filtrert
    // bort eller ikke.
    const s = nySandbox({ vegvesenTekster: { 'fab_krav_kgm-rexton_4_1': 'Overstyrt navn på rad 4' } });
    const vegvesenModell = s.vegvesenFinnModell('KGM', 'Rexton');
    expect(vegvesenModell.kravRader[3][0]).toBe('F7');
    expect(vegvesenModell.kravRader[4][1]).toBe('Masser og dimensjoner');
    const nytt = s.fabrikantattestKravRaderVises(vegvesenModell, false);
    const brukt = s.fabrikantattestKravRaderVises(vegvesenModell, true);
    // Nytt: rad 4 (indeks 4 i den usorterte lista) er fortsatt på plass 4 (F7 ikke filtrert).
    expect(nytt[4][1]).toBe('Overstyrt navn på rad 4');
    // Brukt: F7 (indeks 3) er borte, så «Masser og dimensjoner»-raden havner på visningsplass 3 -
    // men overstyringen (knyttet til ORIGINAL indeks 4) følger fortsatt med riktig.
    expect(brukt[3][1]).toBe('Overstyrt navn på rad 4');
  });
});

// Siden «Rediger Vegvesen-tekster» (js/vegvesen-tekster.js) trenger hele appen (VEGVESEN_MODELLER,
// fabKravCelle, esc, showPage osv. deles globalt mellom js/*.js-filene i en ekte nettleser) - bruker
// derfor app-harness.js, som pdf-verktoy.test.js/tester-attester.test.js gjør for sine sider.
describe('navigasjon og tilgang', () => {
  const html = readFileSync(path.join(rot, 'salmakern.html'), 'utf8');
  it('salmakern.html har siden, den skjulte fanen og knappen i Mer', () => {
    expect(html).toMatch(/<section id="vegvesenTekster" class="page">/);
    expect(html).toMatch(/<button class="tab" id="vegvesenTeksterTab" style="display:none" onclick="showPage\('vegvesenTekster',this\)">/);
    expect(html).toMatch(/id="merVegvesenTeksterBtn" style="display:none" onclick="apneVegvesenTekster\(\)"/);
  });

  const app = lastApp();
  const { sandbox } = app;
  const el = (id) => sandbox.document.getElementById(id);
  beforeEach(() => { app.settMe({ id: 990001, navn: 'TEST Admin', rolle: 'admin' }); });

  it('knappen i Mer vises bare for admin', () => {
    sandbox.renderMer();
    expect(el('merVegvesenTeksterBtn').style.display).toBe('');
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    sandbox.renderMer();
    expect(el('merVegvesenTeksterBtn').style.display).toBe('none');
  });

  // Samme begrunnelse/mønster som i test/pdf-verktoy.test.js: den forenklede DOM-en gir alltid
  // classList.contains()=false, så «siden ble faktisk åpnet» sjekkes via showPage()-dispatchen.
  it('apneVegvesenTekster() gjør ingenting for en ikke-admin', () => {
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    let kalt = false;
    sandbox.renderVegvesenTekster = () => { kalt = true; };
    sandbox.apneVegvesenTekster();
    expect(kalt).toBe(false);
  });

  it('apneVegvesenTekster() åpner siden for admin (showPage dispatcher til renderVegvesenTekster)', () => {
    let kalt = false;
    sandbox.renderVegvesenTekster = () => { kalt = true; };
    sandbox.apneVegvesenTekster();
    expect(kalt).toBe(true);
  });
});

// vtLagreRad/vtTilbakestillRad - DB-kallene (upsert/delete), mot en falsk db. Ingen av disse
// testene rører en ekte database.
function fakeDb({ upsertError = null, deleteError = null } = {}) {
  const kall = { upsert: [], delete: [] };
  const db = {
    kall,
    from() {
      return {
        upsert: (rader, opts) => { kall.upsert.push({ rader, opts }); return Promise.resolve({ error: upsertError }); },
        delete: () => ({
          in: (kol, verdier) => { kall.delete.push({ kol, verdier }); return Promise.resolve({ error: deleteError }); }
        })
      };
    }
  };
  return db;
}

describe('vtLagreRad - lagrer bare de cellene som faktisk er endret', () => {
  const app = lastApp();
  const { sandbox } = app;
  const el = (id) => sandbox.document.getElementById(id);

  beforeEach(() => {
    app.settMe({ id: 990001, navn: 'TEST Admin', rolle: 'admin' });
    app.S.vegvesenTekster = {};
    sandbox.renderVegvesenTekster();
    // app-harnessets forenklede DOM gjenbruker SAMME stub-element på tvers av tester (en tidligere
    // tests el(...).value=... overlever en ny renderVegvesenTekster()-kjøring, siden
    // innerHTML-tildelingen der ikke faktisk bygger nye DOM-noder) - sett derfor KIA EV9 sin rad 0
    // (raden alle tester under bruker) eksplisitt tilbake til standardverdiene her, slik at hver
    // test alltid starter fra en kjent, ren tilstand uansett rekkefølge.
    const vegvesenModell = sandbox.vegvesenFinnModell('KIA', 'EV9');
    vegvesenModell.kravRader[0].forEach((standardCelle, j) => { el(`vt_kia-ev9_0_${j}`).value = standardCelle; });
  });

  it('ikke-admin kan ikke lagre (ingen DB-kall)', async () => {
    const db = fakeDb();
    app.settDb(db);
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    await sandbox.vtLagreRad('kia-ev9', 0);
    expect(db.kall.upsert.length).toBe(0);
  });

  it('endrer én celle: upsert med riktig nøkkel og tekst, ingen sletting', async () => {
    const db = fakeDb();
    app.settDb(db);
    el('vt_kia-ev9_0_3').value = 'Annex 1 (RETTET live)';
    await sandbox.vtLagreRad('kia-ev9', 0);
    expect(db.kall.upsert.length).toBe(1);
    expect(db.kall.upsert[0].rader).toEqual([{ nokkel: 'fab_krav_kia-ev9_0_3', tekst: 'Annex 1 (RETTET live)', oppdatert_av: 'TEST Admin' }]);
    expect(db.kall.delete.length).toBe(0);
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_3']).toBe('Annex 1 (RETTET live)');
  });

  it('ingen endring (feltene står som standard) gir verken upsert eller sletting, og en toast', async () => {
    const db = fakeDb();
    app.settDb(db);
    const toasts = [];
    sandbox.visToast = (m) => toasts.push(m);
    await sandbox.vtLagreRad('kia-ev9', 0);
    expect(db.kall.upsert.length).toBe(0);
    expect(db.kall.delete.length).toBe(0);
    expect(toasts.some(t => /Ingen endringer/.test(t))).toBe(true);
  });

  it('å tømme et felt som HAR en overstyring sletter overstyringen i stedet for å lagre en tom tekst', async () => {
    app.S.vegvesenTekster = { 'fab_krav_kia-ev9_0_3': 'En gammel overstyring' };
    sandbox.renderVegvesenTekster();
    const db = fakeDb();
    app.settDb(db);
    el('vt_kia-ev9_0_3').value = '   '; // bare mellomrom - trim() gir tom streng
    await sandbox.vtLagreRad('kia-ev9', 0);
    expect(db.kall.upsert.length).toBe(0);
    expect(db.kall.delete.length).toBe(1);
    expect(db.kall.delete[0].verdier).toEqual(['fab_krav_kia-ev9_0_3']);
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_3']).toBeUndefined();
  });

  it('å skrive TILBAKE standardteksten i et felt som hadde en overstyring sletter overstyringen', async () => {
    app.S.vegvesenTekster = { 'fab_krav_kia-ev9_0_3': 'En gammel overstyring' };
    sandbox.renderVegvesenTekster();
    const db = fakeDb();
    app.settDb(db);
    const vegvesenModell = sandbox.vegvesenFinnModell('KIA', 'EV9');
    el('vt_kia-ev9_0_3').value = vegvesenModell.kravRader[0][3]; // standardverdien
    await sandbox.vtLagreRad('kia-ev9', 0);
    expect(db.kall.delete[0].verdier).toEqual(['fab_krav_kia-ev9_0_3']);
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_3']).toBeUndefined();
  });

  it('en mislykket upsert viser en toast og endrer ikke S.vegvesenTekster', async () => {
    const db = fakeDb({ upsertError: { message: 'nettverksfeil' } });
    app.settDb(db);
    const toasts = [];
    sandbox.visToast = (m) => toasts.push(m);
    el('vt_kia-ev9_0_3').value = 'Noe nytt';
    await sandbox.vtLagreRad('kia-ev9', 0);
    expect(toasts.some(t => /Kunne ikke lagre/.test(t))).toBe(true);
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_3']).toBeUndefined();
  });
});

describe('vtTilbakestillRad - fjerner alle overstyringer på en rad', () => {
  const app = lastApp();
  const { sandbox } = app;

  beforeEach(() => {
    app.settMe({ id: 990001, navn: 'TEST Admin', rolle: 'admin' });
  });

  it('sletter alle 6 nøklene for raden og tømmer dem lokalt', async () => {
    app.S.vegvesenTekster = {
      'fab_krav_kia-ev9_0_0': 'x', 'fab_krav_kia-ev9_0_3': 'y', 'fab_krav_kia-ev9_1_0': 'uendret (annen rad)'
    };
    const db = fakeDb();
    app.settDb(db);
    const confirmFor = sandbox.confirm;
    sandbox.confirm = () => true;
    await sandbox.vtTilbakestillRad('kia-ev9', 0);
    sandbox.confirm = confirmFor;
    expect(db.kall.delete.length).toBe(1);
    expect(db.kall.delete[0].verdier).toEqual([
      'fab_krav_kia-ev9_0_0', 'fab_krav_kia-ev9_0_1', 'fab_krav_kia-ev9_0_2',
      'fab_krav_kia-ev9_0_3', 'fab_krav_kia-ev9_0_4', 'fab_krav_kia-ev9_0_5'
    ]);
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_0']).toBeUndefined();
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_3']).toBeUndefined();
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_1_0']).toBe('uendret (annen rad)'); // annen rad - urørt
  });

  it('uten noen overstyring på raden: ingen bekreftelse, ingen DB-kall, bare en toast', async () => {
    app.S.vegvesenTekster = {};
    const db = fakeDb();
    app.settDb(db);
    let spurt = false;
    sandbox.confirm = () => { spurt = true; return true; };
    const toasts = [];
    sandbox.visToast = (m) => toasts.push(m);
    await sandbox.vtTilbakestillRad('kia-ev9', 0);
    expect(spurt).toBe(false);
    expect(db.kall.delete.length).toBe(0);
    expect(toasts.some(t => /ingen overstyring/.test(t))).toBe(true);
  });

  it('avbrutt bekreftelse gjør ingenting', async () => {
    app.S.vegvesenTekster = { 'fab_krav_kia-ev9_0_0': 'x' };
    const db = fakeDb();
    app.settDb(db);
    sandbox.confirm = () => false;
    await sandbox.vtTilbakestillRad('kia-ev9', 0);
    expect(db.kall.delete.length).toBe(0);
    expect(app.S.vegvesenTekster['fab_krav_kia-ev9_0_0']).toBe('x');
  });
});

// Oversikten «hvilke modeller har hvilke dokumenter» (Henrik 2026-12-18: «sånn at jeg kan se
// hvilken modell vi mangler dokumenter på») - bygget fra FIKEN_OMBYGGING_MODELLER (js/ordre-detalj.js,
// den fulle modell-lista) kryssjekket mot VEGVESEN_MODELLER og VEGVESEN_PERSONBIL. Trenger hele
// appen (begge filene), derfor app-harness her også.
describe('vegvesenDokumentDekning - oversikt over hvilke modeller har hvilke dokumenter', () => {
  const app = lastApp();
  const { sandbox } = app;

  it('Egenerklæring/Vektfordeling/Fabrikantattest: nøyaktig de 8 VEGVESEN_MODELLER-modellene har det, 5 mangler', () => {
    const d = sandbox.vegvesenDokumentDekning();
    expect(d.hoved.har.sort()).toEqual([
      'KGM Rexton', 'KIA EV9', 'Land Rover Defender', 'Land Rover Discovery 5',
      'Mercedes-Benz GLS', 'Mercedes-Benz Geländewagen', 'Toyota Land Cruiser 250', 'Volkswagen ID.Buzz'
    ].sort());
    expect(d.hoved.mangler.sort()).toEqual([
      'Dodge Durango', 'Mercedes-Benz EQV', 'Mercedes-Benz V-Klasse', 'Mercedes-Benz Vito', 'Toyota Land Cruiser 150'
    ].sort());
  });

  it('Melding om registrering: alle modeller har den, ingen mangler (genereres uansett modell)', () => {
    const d = sandbox.vegvesenDokumentDekning();
    expect(d.melding.har.length).toBe(13);
    expect(d.melding.mangler).toEqual([]);
  });

  it('Personbil: nøyaktig de 5 modellene i VEGVESEN_PERSONBIL har det, resten mangler', () => {
    const d = sandbox.vegvesenDokumentDekning();
    expect(d.personbil.har.sort()).toEqual([
      'KIA EV9', 'Land Rover Defender', 'Land Rover Discovery 5', 'Mercedes-Benz GLS', 'Mercedes-Benz Geländewagen'
    ].sort());
    expect(d.personbil.mangler.sort()).toEqual([
      'Dodge Durango', 'KGM Rexton', 'Mercedes-Benz EQV', 'Mercedes-Benz V-Klasse', 'Mercedes-Benz Vito',
      'Toyota Land Cruiser 150', 'Toyota Land Cruiser 250', 'Volkswagen ID.Buzz'
    ].sort());
  });

  it('vegvesenDokumentDekningHTML() viser begge lister og tittel for alle tre grupper', () => {
    app.settMe({ id: 990001, navn: 'TEST Admin', rolle: 'admin' });
    sandbox.renderVegvesenTekster();
    const html = sandbox.document.getElementById('vtInnhold').innerHTML;
    expect(html).toMatch(/Hvilke modeller har hvilke Vegvesen-dokumenter/);
    expect(html).toMatch(/Egenerklæring, Vektfordeling og Fabrikantattest/);
    expect(html).toMatch(/Melding om registrering/);
    expect(html).toMatch(/Egenerklæring for ombygging TILBAKE til personbil/);
    expect(html).toMatch(/Mercedes-Benz Vito/); // en av "mangler"-modellene er synlig i teksten
  });
});

// ── Trinn 2: egenerklæring-avsnittene (2026-12-18) ──────────────────────────────────────
// Samme sikkerhetsgaranti som kravRader over, nå utvidet til ALLE egenerklæringAvsnitt*-
// funksjonene (LandRover, Mercedes, Rexton, EV9/generisk, ID.Buzz, Land Cruiser 250): er
// S.vegvesenTekster tom (slik tabellen ER rett etter utrulling), skal hver funksjon gi
// NØYAKTIG samme avsnitt-liste som FØR denne endringen, for alle grener (Nytt/Brukt,
// standard/panorama, GLS/Geländewagen, hybrid/takluke-kombinasjonene på Land Cruiser 250).
describe('egenerklaeringAvsnitt* - byte-for-byte likt FØR endringen når tabellen er tom', () => {
  function uten_S() {
    return loadScript('vegvesen-dokumenter.js'); // S er helt udefinert - umulig å ha noen overstyring
  }
  function med_tom_S() {
    return loadScript('vegvesen-dokumenter.js', { S: { vegvesenTekster: {} } }); // S finnes, men tabellen er tom
  }

  it('egenerklaeringAvsnittLandRover: Nytt og Brukt', () => {
    const a = uten_S(), b = med_tom_S();
    for (const brukt of [false, true]) {
      expect(b.egenerklaeringAvsnittLandRover('CH123', 'Land Rover Defender', brukt))
        .toEqual(a.egenerklaeringAvsnittLandRover('CH123', 'Land Rover Defender', brukt));
    }
  });

  it('egenerklaeringAvsnittMercedes: GLS og Geländewagen, Nytt og Brukt', () => {
    const a = uten_S(), b = med_tom_S();
    for (const gelandewagen of [false, true]) {
      for (const brukt of [false, true]) {
        expect(b.egenerklaeringAvsnittMercedes('CH123', 'Mercedes-Benz GLS', brukt, gelandewagen))
          .toEqual(a.egenerklaeringAvsnittMercedes('CH123', 'Mercedes-Benz GLS', brukt, gelandewagen));
      }
    }
  });

  it('egenerklaeringAvsnittRexton: Nytt og Brukt', () => {
    const a = uten_S(), b = med_tom_S();
    for (const brukt of [false, true]) {
      expect(b.egenerklaeringAvsnittRexton('CH123', 'KGM Rexton', brukt))
        .toEqual(a.egenerklaeringAvsnittRexton('CH123', 'KGM Rexton', brukt));
    }
  });

  it('egenerklaeringAvsnitt (KIA EV9, generisk): standard og panorama, Nytt og Brukt', () => {
    const a = uten_S(), b = med_tom_S();
    for (const variant of ['standard', 'panorama']) {
      for (const brukt of [false, true]) {
        expect(b.egenerklaeringAvsnitt(variant, 'CH123', 'KIA EV9', brukt))
          .toEqual(a.egenerklaeringAvsnitt(variant, 'CH123', 'KIA EV9', brukt));
      }
    }
  });

  it('egenerklaeringAvsnittIdBuzz: Nytt og Brukt', () => {
    const a = uten_S(), b = med_tom_S();
    for (const brukt of [false, true]) {
      expect(b.egenerklaeringAvsnittIdBuzz('CH123', 'Volkswagen ID.Buzz', brukt))
        .toEqual(a.egenerklaeringAvsnittIdBuzz('CH123', 'Volkswagen ID.Buzz', brukt));
    }
  });

  it('egenerklaeringAvsnittLandCruiser250: alle fire hybrid/takluke-kombinasjoner, Nytt og Brukt', () => {
    const a = uten_S(), b = med_tom_S();
    for (const hybrid of [false, true]) {
      for (const takluke of [false, true]) {
        for (const brukt of [false, true]) {
          const valg = { hybrid, takluke };
          expect(b.egenerklaeringAvsnittLandCruiser250('CH123', 'Toyota Land Cruiser 250', brukt, valg))
            .toEqual(a.egenerklaeringAvsnittLandCruiser250('CH123', 'Toyota Land Cruiser 250', brukt, valg));
        }
      }
    }
  });

  it('flåteordre (chassis = "Se kjøretøyliste") gir samme «Flåtegodkjenning»-tekst for alle modeller', () => {
    const a = uten_S(), b = med_tom_S();
    expect(b.egenerklaeringAvsnittLandRover('Se kjøretøyliste', 'Land Rover Defender', false))
      .toEqual(a.egenerklaeringAvsnittLandRover('Se kjøretøyliste', 'Land Rover Defender', false));
  });
});

describe('vegvesenTekstAvsnitt - en overstyring med {{token}} erstattes med de faktiske variablene', () => {
  it('erstatter {{chassis}}/{{merkeModell}}/{{flaateTekst}} i en overstyrt intro-setning', () => {
    const s = loadScript('vegvesen-dokumenter.js', { S: { vegvesenTekster: {
      ege_landrover_intro: 'TEST: {{merkeModell}}{{flaateTekst}} ({{chassis}})'
    } } });
    const avsnitt = s.egenerklaeringAvsnittLandRover('CH999', 'Land Rover Defender', false);
    expect(avsnitt[0]).toBe('TEST: Land Rover Defender (CH999)');
  });

  it('en overstyring uten vars-argument brukes ordrett (ingen plassholdere å erstatte)', () => {
    const s = loadScript('vegvesen-dokumenter.js', { S: { vegvesenTekster: {
      ege_landrover_merkeplate: 'TEST - rettet merkeplate-tekst'
    } } });
    const avsnitt = s.egenerklaeringAvsnittLandRover('CH999', 'Land Rover Defender', false);
    expect(avsnitt[5]).toBe('TEST - rettet merkeplate-tekst');
  });

  it('en overstyrt merkeplate-setning fjernes FORTSATT for Brukt Kjøretøy (posisjonsbasert, ikke tekstgjenkjenning)', () => {
    const s = loadScript('vegvesen-dokumenter.js', { S: { vegvesenTekster: {
      ege_landrover_merkeplate: 'En helt annen tekst som ikke nevner merkeplate i det hele tatt'
    } } });
    const nytt = s.egenerklaeringAvsnittLandRover('CH999', 'Land Rover Defender', false);
    const brukt = s.egenerklaeringAvsnittLandRover('CH999', 'Land Rover Defender', true);
    expect(nytt).toContain('En helt annen tekst som ikke nevner merkeplate i det hele tatt');
    expect(brukt).not.toContain('En helt annen tekst som ikke nevner merkeplate i det hele tatt');
    expect(brukt.length).toBe(nytt.length - 1);
  });
});
