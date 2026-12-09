// «Ingen rabatt» per modell fra Forhandlerportalen (portal_produkter.ingen_rabatt, migrasjon 20261209100000, Henrik 2026-12-09):
// hengerfeste 521 skal ha 0 % på KIA EV9, men vanlig rabatt på de 11 andre modellene som også har 521 som tillegg.
// 1) Server (ingenRabattNumre i supabase/functions/fiken-fakturer/index.ts) og klient (ingenRabattNumreKlient i js/ordre-detalj.js) er
//    to kopier av samme regel: her kjøres SAMME scenarier mot begge, og de må gi likt svar (og det forventede).
// 2) fakturaSjekk: en «ingen rabatt»-linje trenger ingen sats, så den gir verken «ingen avtalt rabatt» eller «kategori står tomt».
// Selve rabatten på Fiken-kladden er dekket i test/fiken-fakturer-rabatt.test.js, spørsmålet i test/fakturering-sporr-om-rabatt.test.js.
import { describe, it, expect, afterAll } from 'vitest';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverKilde = readFileSync(path.resolve(__dirname, '../supabase/functions/fiken-fakturer/index.ts'), 'utf8').replace(/\r\n/g, '\n');
const ordreDetaljKode = readFileSync(path.resolve(__dirname, '../js/ordre-detalj.js'), 'utf8');

// Trekk ut typen og funksjonen fra index.ts (uten resten av edge-funksjonen) og importer dem som en egen TS-modul.
const start = serverKilde.indexOf('type PortalProduktRad');
const slutt = serverKilde.indexOf('\n}\n', serverKilde.indexOf('function ingenRabattNumre(')) + 3;
if (start < 0 || slutt < 3) throw new Error('fant ikke ingenRabattNumre i fiken-fakturer/index.ts - oppdater testen');
const tmpFil = path.resolve(__dirname, `_ingen_rabatt_server_${Date.now()}.ts`);
writeFileSync(tmpFil, serverKilde.slice(start, slutt) + '\nexport { ingenRabattNumre }\n');
afterAll(() => { try { unlinkSync(tmpFil); } catch { /* borte */ } });
const { ingenRabattNumre } = await import(/* @vite-ignore */ pathToFileURL(tmpFil).href);

function klientEnv() {
  const sandbox = {
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Set, Map, Promise, RegExp,
    document: { addEventListener() {}, getElementById() { return null; } },
    window: { addEventListener() {} },
    S: { ordrer: [], fikenKundeAlias: [], fikenKundeRabatt: [], portalKundeRabatt: [] },
    activeOrdreId: null, me: null, db: null,
    save() {}, planleggLocalSpeiling() {},
  };
  vm.createContext(sandbox);
  vm.runInContext(ordreDetaljKode, sandbox, { filename: 'ordre-detalj.js' });
  return sandbox;
}

const variant = (portal_id, modell_slug, nr) => ({ portal_id, type: 'variant', modell_slug, variant_portal_id: null, fiken_nummer: nr, ingen_rabatt: false });
const tillegg = (portal_id, modell_slug, v, nr, ingen) => ({ portal_id, type: 'tillegg', modell_slug, variant_portal_id: v, fiken_nummer: nr, ...(ingen === undefined ? {} : { ingen_rabatt: ingen }) });
// Utsnitt av produksjonen 9.12 (521 er tillegg på Standard ombygging for 12 modeller), med EV9 krysset av slik Henrik vil.
const MODELLER = [['kia-ev9', '500'], ['kgm-rexton', '2400'], ['land-rover-defender-110', '1400'], ['land-rover-discovery-5', '200'], ['mercedes-eqv', '1600'],
  ['mercedes-g', '300'], ['mercedes-gls', '400'], ['mercedes-vito', '1500'], ['mercedes-vklasse', '1700'], ['toyota-lc-150', '2900'],
  ['toyota-lc-250', '2500'], ['vw-id-buzz-kort', '1800']];
const PORTAL = MODELLER.flatMap(([slug, nr]) => [variant('v-' + slug, slug, nr), tillegg('heng-' + slug, slug, 'v-' + slug, '521', slug === 'kia-ev9')]);

const SCENARIER = [
  ['EV9 fritekst (500 + 521)', PORTAL, null, ['500', '521'], ['521']],
  ...MODELLER.filter(([s]) => s !== 'kia-ev9').map(([slug, nr]) => [`${slug} (${nr} + 521): vanlig rabatt`, PORTAL, null, [nr, '521'], []]),
  ['EV9 via slug, bare 521', PORTAL, 'kia-ev9', ['521'], ['521']],
  ['Rexton via slug, bare 521', PORTAL, 'kgm-rexton', ['521'], []],
  ['ingen modell (bare 521)', PORTAL, null, ['521'], []],
  ['ingen portal-rader', [], null, ['500', '521'], []],
  ['ukjent slug', PORTAL, 'finnes-ikke', ['521'], []],
  ['felt mangler', [variant('v', 'kia-ev9', '500'), tillegg('h', 'kia-ev9', 'v', '521')], null, ['500', '521'], []],
  ['streng "true" er ikke true', [variant('v', 'kia-ev9', '500'), tillegg('h', 'kia-ev9', 'v', '521', 'true')], null, ['500', '521'], []],
  ['løsning med true teller ikke', [variant('v', 'kia-ev9', '500'), { ...tillegg('h', 'kia-ev9', 'v', '521', true), type: 'losning' }], null, ['500', '521'], []],
  ['per variant: true under 500, false under 524 - 524 på fakturaen',
    [variant('v1', 'kia-ev9', '500'), tillegg('h1', 'kia-ev9', 'v1', '521', true), variant('v2', 'kia-ev9', '524'), tillegg('h2', 'kia-ev9', 'v2', '521', false)], null, ['524', '521'], []],
  ['per variant: samme, 500 på fakturaen',
    [variant('v1', 'kia-ev9', '500'), tillegg('h1', 'kia-ev9', 'v1', '521', true), variant('v2', 'kia-ev9', '524'), tillegg('h2', 'kia-ev9', 'v2', '521', false)], null, ['500', '521'], ['521']],
  ['uenige kandidater, bare slug: ingen gjetning',
    [variant('v1', 'kia-ev9', '500'), tillegg('h1', 'kia-ev9', 'v1', '521', true), variant('v2', 'kia-ev9', '524'), tillegg('h2', 'kia-ev9', 'v2', '521', false)], 'kia-ev9', ['521'], []],
  ['to modeller på fakturaen (EV9 + Rexton): uenige, ingen gjetning', PORTAL, null, ['500', '2400', '521'], []],
  ['tillegg på en ANNEN modell enn ordrens teller ikke', PORTAL, null, ['2400', '521'], []],
  ['flere tillegg: bare det merkede', [...PORTAL, tillegg('t502', 'kia-ev9', 'v-kia-ev9', '502', false)], null, ['500', '521', '502'], ['521']],
];

describe('ingenRabattNumre (server) og ingenRabattNumreKlient (klient) gir samme svar', () => {
  const env = klientEnv();
  for (const [navn, rader, slug, nr, forventet] of SCENARIER) {
    it(navn, () => {
      const server = [...ingenRabattNumre(rader, slug, new Set(nr))].sort();
      const klient = [...env.ingenRabattNumreKlient(rader, slug, new Set(nr))].sort();
      expect(server).toEqual([...forventet].sort());
      expect(klient).toEqual(server);
    });
  }
});

describe('linjeKategoriKlient: «ingen rabatt» går foran den globale kategorien', () => {
  const env = klientEnv();
  it('nummeret i settet gir ingen_rabatt, også over modulsystem/ombygging', () => {
    const sett = new Set(['521']);
    expect(env.linjeKategoriKlient('521', { navn: 'Montering av tillhengerfeste' }, sett)).toBe('ingen_rabatt');
    expect(env.linjeKategoriKlient(' 521 ', { kategori: 'modulsystem' }, sett)).toBe('ingen_rabatt');
    expect(env.linjeKategoriKlient('500', { navn: 'Varebilombygging av KIA EV9' }, sett)).toBe('ombygging');
  });
  it('uten sett (eldre kall) er alt som før', () => {
    expect(env.linjeKategoriKlient('521', { navn: 'Montering av tillhengerfeste' })).toBe('ekstra');
    expect(env.linjeKategoriKlient('521', { kategori: 'modulsystem' })).toBe('modulsystem');
  });
});

// core.js: den egne, ikke-kritiske spørringen etter merkede rader (S.portalIngenRabattIder), brukt av fakturaSjekk.
describe('core.js: hentPortalIngenRabattIder / settPortalIngenRabattIder', () => {
  function coreEnv() {
    const sandbox = {
      console: { ...console, error() {} }, Math, Date, JSON, Array, Object, String, Number, Boolean, Set, Map, Promise, RegExp,
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      window: { addEventListener() {}, location: { hostname: 'localhost' } },
      document: { addEventListener() {}, getElementById() { return null; }, createElement() { return { style: {}, classList: { add() {}, remove() {} }, appendChild() {} }; }, body: { appendChild() {} }, head: { appendChild() {} } },
      location: { hostname: 'localhost' }, setInterval() {}, clearInterval() {}, setTimeout() {}, clearTimeout() {}, fetch: undefined,
    };
    vm.createContext(sandbox);
    vm.runInContext(readFileSync(path.resolve(__dirname, '../js/core.js'), 'utf8'), sandbox, { filename: 'core.js' });
    vm.runInContext('function _getS(){ return S; } function _setDb(v){ db = v; }', sandbox);
    return sandbox;
  }
  it('spør bare etter rader med ingen_rabatt = true og lagrer id-ene som et sett', async () => {
    const env = coreEnv();
    const kall = [];
    env._setDb({ from: (t) => ({ select: (k) => ({ eq: async (kol, v) => { kall.push([t, k, kol, v]); return { data: [{ portal_id: 'heng-kia-ev9' }], error: null }; } }) }) });
    env.settPortalIngenRabattIder(await env.hentPortalIngenRabattIder());
    expect(kall).toEqual([['portal_produkter', 'portal_id', 'ingen_rabatt', true]]);
    expect([...env._getS().portalIngenRabattIder]).toEqual(['heng-kia-ev9']);
  });
  it('feil (f.eks. kolonnen finnes ikke ennå) gir et tomt sett, aldri et kast', async () => {
    const env = coreEnv();
    env._setDb({ from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { message: 'column does not exist' } }) }) }) });
    env.settPortalIngenRabattIder(await env.hentPortalIngenRabattIder());
    expect(env._getS().portalIngenRabattIder.size).toBe(0);
    env._setDb({ from: () => { throw new Error('ingen db'); } });
    env.settPortalIngenRabattIder(await env.hentPortalIngenRabattIder());
    expect(env._getS().portalIngenRabattIder.size).toBe(0);
  });
});

describe('fakturaSjekk med «ingen rabatt» per modell', () => {
  function oppsett({ merketEv9 = true } = {}) {
    const env = klientEnv();
    env.S.portalProdukter = PORTAL.map(({ ingen_rabatt, ...r }) => r); // som innlastingen: uten kolonnen
    env.S.portalIngenRabattIder = new Set(merketEv9 ? ['heng-kia-ev9'] : []);
    env.S.fikenKundeAlias = [{ alias: 'TEST Kunde AS', fiken_contact_id: 1 }];
    return env;
  }
  const ordre = (nr, over = {}) => ({
    id: 'ord_1', merke: 'TEST', modell: 'TEST', kunde: 'TEST Kunde AS', ordreStatus: 'klar_henting', ombygging: {},
    fikenLinjer: [{ produktnummer: nr, antall: 1, pris: 1, mva: 'high', rabatt: 20 }, { produktnummer: '521', antall: 1, pris: 1, mva: 'high' }],
    ...over,
  });
  const koder = (s) => s.grunner.map((g) => g.kode);

  it('EV9: 521 uten frosset rabatt og ingen avtalt rabatt - ingen advarsel (521 trenger ingen sats)', () => {
    expect(koder(oppsett().fakturaSjekk(ordre('500')))).not.toContain('ingen_avtalt_rabatt');
  });
  it('Rexton: samme - advarselen står (521 trenger ekstrautstyr-satsen)', () => {
    expect(koder(oppsett().fakturaSjekk(ordre('2400')))).toContain('ingen_avtalt_rabatt');
  });
  it('EV9 uten avkrysning i portalen: advarselen står som før', () => {
    expect(koder(oppsett({ merketEv9: false }).fakturaSjekk(ordre('500')))).toContain('ingen_avtalt_rabatt');
  });
  it('EV9 med en rabattrad der ekstrautstyr står NULL: ikke rød (bare 521 ville trengt den)', () => {
    const env = oppsett();
    env.S.fikenKundeRabatt = [{ fiken_contact_id: 1, rabatt_ombygging: 20, rabatt_ekstra_utstyr: null }];
    expect(koder(env.fakturaSjekk(ordre('500')))).not.toContain('rabatt_kategori_mangler');
  });
  it('Rexton med samme rabattrad: rød som før (serveren avviser)', () => {
    const env = oppsett();
    env.S.fikenKundeRabatt = [{ fiken_contact_id: 1, rabatt_ombygging: 20, rabatt_ekstra_utstyr: null }];
    expect(koder(env.fakturaSjekk(ordre('2400')))).toContain('rabatt_kategori_mangler');
  });
  it('EV9 via portalModellSlug uten ombyggingslinje: 521 alene gir ingen advarsel', () => {
    const o = ordre('500', { portalModellSlug: 'kia-ev9' }); o.fikenLinjer = [o.fikenLinjer[1]];
    expect(koder(oppsett().fakturaSjekk(o))).not.toContain('ingen_avtalt_rabatt');
  });
  it('mangler S.portalIngenRabattIder (gammel innlasting): som før, ingen feil', () => {
    const env = oppsett(); delete env.S.portalIngenRabattIder;
    expect(koder(env.fakturaSjekk(ordre('500')))).toContain('ingen_avtalt_rabatt');
  });
});
