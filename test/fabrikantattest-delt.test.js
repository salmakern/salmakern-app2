// Fabrikantattesten er delt mellom per-ordre-attesten (genFabrikantattestPDF) og modell-attesten på «Tester og attester»
// (2026-12-15): krav-rad-logikken og tegningen ble flyttet ut i fabrikantattestKravRaderVises / fabrikantattestAndreEndringer /
// fabrikantattestSaerligAnmerkning / tegnFabrikantattestPDF. Denne testen beviser at per-ordre-attesten tegner NØYAKTIG det samme
// som før: den gamle js/vegvesen-dokumenter.js (kopi fra main 1594994 i test/fixtures/vegvesen-dokumenter-for-tester-attester.js)
// og den nye kjøres side om side med en falsk pdf-lib som logger hvert tegnekall, for alle modeller og Nytt/Brukt.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { lagFalskPdfLib, falskFetch } from './helpers/falsk-pdflib.js';

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAMMEL = readFileSync(path.join(rot, 'test/fixtures/vegvesen-dokumenter-for-tester-attester.js'), 'utf8');
const NY = readFileSync(path.join(rot, 'js/vegvesen-dokumenter.js'), 'utf8');

// Fast klokke (datoen tegnes på attesten).
class FastDato extends Date { constructor(...a) { if (a.length) super(...a); else super(2026, 11, 15, 10, 0, 0); } static now() { return new FastDato().getTime(); } }

function last(kode) {
  const { PDFLib, logg } = lagFalskPdfLib();
  const sandbox = { console, Math, Date: FastDato, JSON, Array, Object, String, Number, Boolean, Set, Map, Promise, RegExp, PDFLib, fetch: falskFetch(),
    erLeveranse: (o) => !!o && o.ordretype === 'leveranse' };
  vm.createContext(sandbox);
  vm.runInContext(kode, sandbox);
  // const på toppnivå er ikke synlig på sandbox-objektet (CLAUDE.md, «Node vm-særtrekk»).
  sandbox.__modeller = vm.runInContext('VEGVESEN_MODELLER', sandbox);
  return { sandbox, logg };
}

const MODELLER = [
  ['KIA', 'EV9'], ['KGM', 'Rexton'], ['Land Rover', 'Defender 110'], ['Land Rover', 'Discovery 5'], ['Mercedes-Benz', 'GLS'],
  ['Mercedes-Benz', 'Geländewagen'], ['Volkswagen', 'ID. Buzz'], ['Toyota', 'Land Cruiser 250'],
];
function ordre(merke, modell, over = {}) {
  return {
    id: 'ord_TEST', merke, modell, type: 'TESTTYPE', variant: 'TESTVAR', versjon: 'TESTVER', chassis: 'TESTWXYZ0000000A1',
    typegodkjenning: 'e4*2018/858*TEST', egenvektCoc: 2450.5, vekter: { totalvekt: { a: '3150' }, vogntog: { a: '5650' } },
    ombygging: { nyttKjoretoy: true }, utstyrSjekkliste: [], ...over,
  };
}
const SCENARIER = [];
MODELLER.forEach(([merke, modell]) => {
  SCENARIER.push([`${merke} ${modell} - Nytt`, ordre(merke, modell)]);
  SCENARIER.push([`${merke} ${modell} - Brukt`, ordre(merke, modell, { ombygging: { bruktKjoretoy: true } })]);
});
SCENARIER.push(['Defender med AD og 5-seter bak', ordre('Land Rover', 'Defender 110', { utstyrSjekkliste: [{ punkt: 'AD', ok: true }, { punkt: '5-seter bak', ok: true }] })]);
SCENARIER.push(['Vogntog «-» (ikke aktuelt)', ordre('KIA', 'EV9', { vekter: { totalvekt: { a: '3150' }, vogntog: { a: '-' } } })]);
SCENARIER.push(['Tomme vekter og tom typegodkjenning', ordre('KGM', 'Rexton', { vekter: {}, typegodkjenning: '', egenvektCoc: null })]);

describe('per-ordre-Fabrikantattesten tegner nøyaktig det samme som før delingen', () => {
  SCENARIER.forEach(([navn, o]) => {
    it(navn, async () => {
      const g = last(GAMMEL), n = last(NY);
      await g.sandbox.genFabrikantattestPDF(JSON.parse(JSON.stringify(o)), 3100, 5600, 2525);
      await n.sandbox.genFabrikantattestPDF(JSON.parse(JSON.stringify(o)), 3100, 5600, 2525);
      expect(g.logg.length).toBeGreaterThan(40);
      expect(n.logg).toEqual(g.logg);
    });
  });

  it('kontroll: sammenligningen merker en ekte forskjell (annen endring av totalvekt gir ulik logg)', async () => {
    const g = last(GAMMEL), n = last(NY);
    await g.sandbox.genFabrikantattestPDF(ordre('KIA', 'EV9'), 3100, 5600, 2525);
    await n.sandbox.genFabrikantattestPDF(ordre('KIA', 'EV9'), 3000, 5600, 2525);
    expect(n.logg).not.toEqual(g.logg);
  });
});

describe('de delte hjelperne', () => {
  const { sandbox: s } = last(NY);
  const vm_ = (navn) => s.__modeller.find((m) => m.navn === navn);
  it('F7 utelates bare for Brukt', () => {
    expect(s.fabrikantattestKravRaderVises(vm_('KIA EV9'), false).some((r) => r[0] === 'F7')).toBe(true);
    expect(s.fabrikantattestKravRaderVises(vm_('KIA EV9'), true).some((r) => r[0] === 'F7')).toBe(false);
  });
  it('Rexton Brukt: Høyde først, uten totalvekt/vogntogvekt; Nytt og andre modeller urørt', () => {
    const rader = [['Egenvekt'], ['Tillatt totalvekt'], ['Tillatt vogntogvekt'], ['Karosserikode']];
    expect(s.fabrikantattestAndreEndringer(rader, vm_('KGM Rexton'), true).map((r) => r[0])).toEqual(['Høyde', 'Egenvekt', 'Karosserikode']);
    expect(s.fabrikantattestAndreEndringer(rader, vm_('KGM Rexton'), false)).toBe(rader);
    expect(s.fabrikantattestAndreEndringer(rader, vm_('KIA EV9'), true).map((r) => r[0])).toEqual(['Egenvekt', 'Tillatt totalvekt', 'Tillatt vogntogvekt', 'Karosserikode']);
  });
  it('særlig anmerkning: tekst for EV9, avhenger av AD for Defender', () => {
    expect(s.fabrikantattestSaerligAnmerkning(vm_('KIA EV9'), {})).toMatch(/seteryggene/);
    expect(s.fabrikantattestSaerligAnmerkning(vm_('Land Rover Defender'), { utstyrSjekkliste: [{ punkt: 'AD', ok: true }] })).toMatch(/TS 034244/);
    expect(s.fabrikantattestSaerligAnmerkning(vm_('Land Rover Defender'), { utstyrSjekkliste: [] })).toMatch(/TS 095866/);
  });
});
