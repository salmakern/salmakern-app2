// fiken-nummer-brukt (Henger igjen s09-026/s04-003, 2026-12-02): de «faste» numrene kommer nå fra portal_produkter (varianter med rolle
// og produkter med «velges når»), med en minimal reserveliste (21, 521, 2000) for numre appens kode bruker uten at portalen styrer dem.
// 1) logikk.ts lastes direkte. 2) index.ts kjøres mot falsk Deno og falsk fetch (PostgREST). Fiksturen er portal_produkter slik den
// faktisk så ut 2026-12-02 (lesende spørring, bare rader med rolle/«velges når» eller et nummer fra den gamle lista).
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { RESERVE_NUMRE, appRelevantePortalRader, portalKildeFeil, fasteGrunner } from '../supabase/functions/fiken-nummer-brukt/logikk.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FUNKSJON = path.resolve(__dirname, '../supabase/functions/fiken-nummer-brukt');
const kilde = readFileSync(path.join(FUNKSJON, 'index.ts'), 'utf8').replace(/\r\n/g, '\n');
const PORTAL = JSON.parse(readFileSync(path.resolve(__dirname, 'fixtures/portal-produkter-faste-2026-12-02.json'), 'utf8'));
const kopi = (x) => JSON.parse(JSON.stringify(x));

// Den gamle, håndskrevne lista (index.ts før 2026-12-02), kopiert hit som fasit for «ingen regresjon».
const GAMLE_FASTE_NUMRE = ['21', '501', '502', '521', '500', '524', '200', '229', '1400', '1415', '300', '318', '400', '417', '1500', '1600', '1700',
  '1800', '1812', '2400', '2401', '2000', '2500', '2900', '308', '302', '306', '309', '401', '402', '403', '404', '405', '1801', '201', '202', '204', '205'];

describe('logikk: faste numre fra portalen + reserve', () => {
  it('reservelista er bare 21, 521 og 2000', () => {
    expect(Object.keys(RESERVE_NUMRE).sort()).toEqual(['2000', '21', '521']);
  });

  it('ALLE numrene fra den gamle lista gjenkjennes fortsatt (portal eller reserve), ingen tom', () => {
    const g = fasteGrunner(GAMLE_FASTE_NUMRE, PORTAL);
    for (const nr of GAMLE_FASTE_NUMRE) expect(g[nr].length, nr).toBeGreaterThan(0);
  });

  it('de 35 som ikke er i reserven kommer fra portalen, og portalen har ingen app-relevante numre utenom den gamle lista', () => {
    const fraPortal = new Set(appRelevantePortalRader(PORTAL).map((r) => r.fiken_nummer));
    const ikkeReserve = GAMLE_FASTE_NUMRE.filter((n) => !RESERVE_NUMRE[n]);
    expect(ikkeReserve).toHaveLength(35);
    for (const nr of ikkeReserve) expect(fraPortal.has(nr), nr).toBe(true);
    for (const nr of fraPortal) expect(GAMLE_FASTE_NUMRE.includes(nr), nr).toBe(true);
    for (const nr of Object.keys(RESERVE_NUMRE)) expect(fraPortal.has(nr), nr).toBe(false);
  });

  it('reserve-numrene gir den gamle teksten «Fast i bestillingsappens kode: ...»', () => {
    const g = fasteGrunner(['21', '521', '2000'], PORTAL);
    expect(g['21']).toEqual(['Fast i bestillingsappens kode: Drivstoff (fast fakturalinje)']);
    expect(g['521']).toHaveLength(1);
    expect(g['521'][0]).toMatch(/^Fast i bestillingsappens kode: Hengerfeste/);
    expect(g['2000'][0]).toMatch(/Durango/);
  });

  it('hengerfeste (521) i portalen UTEN rolle/«velges når» telles ikke som portal-fast (appen leser det ikke derfra)', () => {
    expect(PORTAL.filter((r) => r.fiken_nummer === '521').length).toBeGreaterThan(1);
    expect(appRelevantePortalRader(PORTAL).some((r) => r.fiken_nummer === '521')).toBe(false);
  });

  it('rolle og «velges når» gir hver sin tekst med modell og navn', () => {
    const g = fasteGrunner(['500', '2401', '502'], PORTAL);
    expect(g['500']).toEqual(['Fra Forhandlerportalen, brukes av bestillingsappen som ombygging for kia-ev9: Standard ombygging']);
    expect(g['2401'][0]).toMatch(/ombygging \(Lafinto\) for kgm-rexton/);
    expect(g['502']).toEqual(['Fra Forhandlerportalen, velges av bestillingsappen fra sjekklista (kia-ev9): Tillegg for 180 graders stoler']);
    const medNavn = fasteGrunner(['500'], [{ fiken_nummer: '500', app_rolle: 'ombygging', modell_navn: 'KIA EV9', modell_slug: 'kia-ev9', navn: 'Std' }]);
    expect(medNavn['500'][0]).toMatch(/for KIA EV9: Std$/);
  });

  it('et vanlig tillegg uten rolle og uten «velges når» er IKKE fast (ellers varsler den på alt i portalen)', () => {
    const rader = [...kopi(PORTAL), { fiken_nummer: '777', type: 'tillegg', modell_slug: 'kia-ev9', navn: 'Noe', app_rolle: null, velges_nar: [] }];
    expect(fasteGrunner(['777'], rader)['777']).toEqual([]);
  });

  it('ukjente tall og tomme «velges når»-tekster gir ingenting; ukjent rolle teller ikke', () => {
    const rader = [{ fiken_nummer: '888', app_rolle: 'noe_annet', velges_nar: ['', '  '] }];
    expect(fasteGrunner(['888', '999'], rader)).toEqual({ '888': [], '999': [] });
  });

  it('samme grunn to ganger tas med én gang', () => {
    const r = { fiken_nummer: '501', modell_slug: 'kia-ev9', navn: 'Takluke', velges_nar: ['Panorama glasstak'] };
    expect(fasteGrunner(['501'], [r, kopi(r)])['501']).toHaveLength(1);
  });

  it('portalKildeFeil: grønn for den ekte fiksturen; feil når roller eller «velges når» mangler helt (regresjonen 20.11-1.12)', () => {
    expect(portalKildeFeil(PORTAL)).toBeNull();
    expect(portalKildeFeil([])).toMatch(/rolle/);
    const utenVelges = kopi(PORTAL).map((r) => ({ ...r, velges_nar: [] }));
    expect(portalKildeFeil(utenVelges)).toMatch(/velges når/);
    const utenRolle = kopi(PORTAL).map((r) => ({ ...r, app_rolle: null }));
    expect(portalKildeFeil(utenRolle)).toMatch(/rolle/);
  });
});

// ---- index.ts mot falsk Deno + falsk PostgREST ----
const tmp = [];
afterEach(() => { while (tmp.length) { try { unlinkSync(tmp.pop()); } catch { /* borte */ } } });

async function last({ portal = PORTAL, oppskrifter = [], ordrer = [], feilPaa = null, hemmelighet = 'hemmelig' } = {}) {
  const kall = [];
  globalThis.Deno = {
    env: { get: (k) => ({ FIKEN_SYNC_SECRET: hemmelighet, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc' }[k]) },
  };
  let handler;
  globalThis.Deno.serve = (fn) => { handler = fn; };
  const tabeller = { portal_produkter: portal, lager_oppskrifter: oppskrifter, ordrer };
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    const tabell = u.pathname.replace('/rest/v1/', '');
    kall.push(u.pathname + u.search);
    if (feilPaa === tabell) return new Response('nede', { status: 500 });
    const alle = tabeller[tabell] ?? [];
    const offset = Number(u.searchParams.get('offset') || 0);
    const limit = Number(u.searchParams.get('limit') || 1000);
    return new Response(JSON.stringify(alle.slice(offset, offset + limit)), { status: 200 });
  };
  const lim = "import { fasteGrunner, portalKildeFeil, type PortalRad } from './logikk.ts'";
  if (!kilde.includes(lim)) throw new Error('fant ikke import-linjen i index.ts - oppdater testen');
  const kode = kilde.replace(lim, `import { fasteGrunner, portalKildeFeil } from ${JSON.stringify(pathToFileURL(path.join(FUNKSJON, 'logikk.ts')).href)}`);
  const fil = path.join(FUNKSJON, `_test_${Date.now()}_${Math.random().toString(36).slice(2)}.ts`);
  tmp.push(fil);
  writeFileSync(fil, kode);
  await import(/* @vite-ignore */ pathToFileURL(fil).href);
  const kjor = async (body, headers = { 'x-sync-secret': 'hemmelig' }) => {
    const res = await handler(new Request('https://f/fiken-nummer-brukt', { method: 'POST', headers, body: JSON.stringify(body) }));
    return { status: res.status, data: await res.json() };
  };
  return { kjor, kall };
}

describe('index.ts (hele funksjonen)', () => {
  it('alle de gamle faste numrene gir minst én grunn, og kildene telles', async () => {
    const { kjor, kall } = await last();
    const { status, data } = await kjor({ productNumbers: GAMLE_FASTE_NUMRE });
    expect(status).toBe(200);
    expect(data.ok).toBe(true);
    for (const nr of GAMLE_FASTE_NUMRE) expect(data.brukt[nr].length, nr).toBeGreaterThan(0);
    expect(data.kilder).toEqual({ portalProdukter: PORTAL.length, oppskrifter: 0, ikkeFakturerteOrdrer: 0 });
    const pp = kall.find((k) => k.startsWith('/rest/v1/portal_produkter'));
    expect(pp).toContain('order=portal_id.asc'); // tabellen har ingen id-kolonne
    expect(pp).toContain('fiken_nummer=not.is.null');
    expect(kall.find((k) => k.startsWith('/rest/v1/ordrer'))).toContain('order=id.asc');
  });

  it('et nummer som ikke brukes noe sted gir tom liste (som før)', async () => {
    const { kjor } = await last();
    const { data } = await kjor({ productNumbers: ['12345'] });
    expect(data.brukt).toEqual({ '12345': [] });
  });

  it('oppskrifter (også «500, 502») og ikke fakturerte ordrer gir grunner som før, i tillegg til portalen', async () => {
    const { kjor } = await last({
      oppskrifter: [{ id: 1, navn: 'Ombygging 108 grader seter', fiken_produktnummer: '500, 502' }],
      ordrer: [{ id: 'ord_1', regnr: 'AB12345', kunde: 'TEST - Kunde', fiken_linjer: [{ produktnummer: '777' }, { produktnummer: ' 21 ' }] }],
    });
    const { data } = await kjor({ productNumbers: ['500', '502', '777', '21'] });
    expect(data.brukt['500']).toEqual([
      'Fra Forhandlerportalen, brukes av bestillingsappen som ombygging for kia-ev9: Standard ombygging',
      'Lager-oppskrift «Ombygging 108 grader seter»',
    ]);
    expect(data.brukt['502']).toHaveLength(2);
    expect(data.brukt['777']).toEqual(['Ordre AB12345 (TEST - Kunde), ikke fakturert ennå']);
    expect(data.brukt['21']).toEqual(['Fast i bestillingsappens kode: Drivstoff (fast fakturalinje)', 'Ordre AB12345 (TEST - Kunde), ikke fakturert ennå']);
  });

  it('portal_produkter kan ikke leses: 502 (portalen viser «kunne ikke sjekke»), aldri et stille «ikke i bruk»', async () => {
    const { kjor } = await last({ feilPaa: 'portal_produkter' });
    const { status, data } = await kjor({ productNumbers: ['500'] });
    expect(status).toBe(502);
    expect(data.ok).toBe(false);
  });

  it('tom portal_produkter eller tapte «velges når»: 502 med forklaring', async () => {
    for (const portal of [[], kopi(PORTAL).map((r) => ({ ...r, velges_nar: [] }))]) {
      const { kjor } = await last({ portal });
      const { status, data } = await kjor({ productNumbers: ['501'] });
      expect(status).toBe(502);
      expect(data.error).toMatch(/Hent produkter fra portalen/);
    }
  });

  it('hemmelighet og validering er uendret', async () => {
    const { kjor } = await last();
    expect((await kjor({ productNumbers: ['500'] }, { 'x-sync-secret': 'feil' })).status).toBe(401);
    expect((await kjor({ productNumbers: [] })).status).toBe(400);
    expect((await kjor({ productNumbers: Array(51).fill('1') })).status).toBe(400);
  });
});
