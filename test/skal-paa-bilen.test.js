// Trinn 3 av «Én produktliste»: «Skal på bilen» (js/skal-paa-bilen.js), kjørt i hele appen (test/helpers/app-harness.js) med falsk database.
// Syntetiske TEST-data: KIA EV9 med Standard ombygging 500, Takluke 501 («velges når» Panorama glasstak), 180-stoler 502 og to oppskrifter
// for ombyggingen (vanlig og «500, 502» med 180-brakettene), som i den ekte databasen 17.11.
import vm from 'node:vm';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { lastApp } from './helpers/app-harness.js';

const app = lastApp();
const { sandbox, S } = app;
const EKTE_GATE = sandbox.erNyProduktliste;
const EKTE = { visToast: sandbox.visToast, logChange: sandbox.logChange };

function lagDb() {
  const rpc = [];
  const svar = {};
  const db = {
    rpc: (navn, args) => { rpc.push({ navn, args }); const s = svar[navn]; return Promise.resolve(typeof s === 'function' ? s(args) : (s || { data: null, error: null })); },
    from: () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? (res) => Promise.resolve({ data: null, error: null }).then(res) : () => db.from()) }),
  };
  return { db, rpc, svar };
}

const PRODUKTER = [
  { portal_id: 'v500', type: 'variant', modell_slug: 'kia-ev9', fiken_nummer: '500', nummer_status: 'ok', navn: 'Standard ombygging', app_rolle: 'ombygging', velges_nar: [] },
  { portal_id: 'v524', type: 'variant', modell_slug: 'kia-ev9', fiken_nummer: '524', nummer_status: 'ok', navn: 'Ombygging til personbil', app_rolle: 'personbil', velges_nar: [] },
  { portal_id: 't501', type: 'tillegg', modell_slug: 'kia-ev9', variant_portal_id: 'v500', fiken_nummer: '501', nummer_status: 'ok', navn: 'Takluke', app_rolle: null, velges_nar: ['Panorama glasstak'] },
  { portal_id: 't502', type: 'tillegg', modell_slug: 'kia-ev9', variant_portal_id: 'v500', fiken_nummer: '502', nummer_status: 'ok', navn: 'Tillegg for 180 graders stoler', app_rolle: null, velges_nar: ['4-seter bak 180', 'Tillegg for 180 graders stoler'] },
  { portal_id: 'v503', type: 'variant', modell_slug: 'kia-ev9', fiken_nummer: '503', nummer_status: 'ok', navn: 'Heldekkende gulv', app_rolle: null, velges_nar: [] },
];
const OPPSKRIFTER = [
  { id: 'opp_std', navn: 'TEST Standard ombygging', biltype: 'EV9', type: 'ombygging', fikenProduktnummer: '500', portalVariantId: 'v500', ingredienser: [{ vareId: 'vare_T1', antall: 1 }] },
  { id: 'opp_180', navn: 'TEST Ombygging 108 grader seter', biltype: 'EV9', type: 'ombygging', fikenProduktnummer: '500, 502', ingredienser: [{ vareId: 'vare_T2', antall: 1 }] },
  { id: 'opp_501', navn: 'TEST Takluke', biltype: 'EV9', type: 'ekstra_utstyr', fikenProduktnummer: '501', ingredienser: [{ vareId: 'vare_T3', antall: 2 }] },
];

let fake;
beforeEach(() => {
  sandbox.erNyProduktliste = (o) => !!o; // porten «på» for alle ordretyper i testene (datoporten og leveranser testes i «porten» med EKTE_GATE)
  sandbox.visToast = () => {};
  sandbox.logChange = () => {};
  S.portalProdukter = PRODUKTER.map((p) => ({ ...p }));
  S.portalProduktRoller = S.portalProdukter.filter((p) => p.app_rolle);
  S.lagerOppskrifter = OPPSKRIFTER.map((r) => ({ ...r }));
  S.lagervarer = [{ id: 'vare_T1', navn: 'TEST Gulv', antall: 5, enhet: 'stk' }, { id: 'vare_T2', navn: 'TEST Gulv 180', antall: 5, enhet: 'stk' }, { id: 'vare_T3', navn: 'TEST Takluke-ramme', antall: 1, enhet: 'stk' }];
  S.lagerhistorikk = [];
  S.portalModellKobling = [];
  fake = lagDb();
  app.settDb(fake.db);
  app.settMe({ id: 990001, navn: 'TEST Ansatt', rolle: 'admin' });
});
afterEach(() => { Object.assign(sandbox, EKTE); sandbox.erNyProduktliste = EKTE_GATE; app.settMe(null); });

const bil = (over = {}) => {
  const o = sandbox.dbToOrdre({ id: 'ord_TEST_SPB', status: 'aktiv', ordre_status: 'paa_vei', merke: 'KIA', modell: 'EV9', kunde: 'TEST Kunde AS', created_at: '2026-11-18T08:00:00Z', ...over });
  S.ordrer = [o];
  app.settAktivOrdre(o.id);
  return o;
};
const nr = (rader) => rader.filter((r) => !r.fjernet).map((r) => r.nr);

describe('porten', () => {
  it('slått på 2026-11-17T17:20:53Z: ordrer fra før beholder avkrysningen, nye får lista, også leveranser (10.12.2026)', () => {
    expect(sandbox.PRODUKTLISTE_FRA ?? app.kjor('PRODUKTLISTE_FRA')).toBe('2026-11-17T17:20:53Z');
    expect(EKTE_GATE(bil({ created_at: '2026-11-17T08:00:00Z' }))).toBe(false);
    expect(EKTE_GATE(bil({ created_at: '2026-11-18T08:00:00Z' }))).toBe(true);
    expect(EKTE_GATE(bil({ created_at: '2026-11-18T08:00:00Z', ordretype: 'leveranse', leveranse: { merking: 'TEST' } }))).toBe(true);
    // Nettopp laget i appen (ingen created_at ennå): tidspunktet i id-en avgjør.
    const ny = bil(); ny.createdAt = ''; ny.id = 'ord_' + (Date.parse('2026-11-17T17:20:53Z') + 60000);
    expect(EKTE_GATE(ny)).toBe(true);
    ny.id = 'ord_' + (Date.parse('2026-11-17T17:20:53Z') - 60000);
    expect(EKTE_GATE(ny)).toBe(false);
  });
  it('leveranser følger samme datoport: før PRODUKTLISTE_FRA gamle avkrysningen, etter «Skal på bilen» (også ut fra id-en)', () => {
    const lev = (over) => bil({ ordretype: 'leveranse', leveranse: { merking: 'TEST' }, ...over });
    expect(sandbox.erLeveranse(lev({ created_at: '2026-11-17T08:00:00Z' }))).toBe(true);
    expect(EKTE_GATE(lev({ created_at: '2026-11-17T08:00:00Z' }))).toBe(false);
    expect(EKTE_GATE(lev({ created_at: '2026-11-17T17:20:52Z' }))).toBe(false);
    expect(EKTE_GATE(lev({ created_at: '2026-11-17T17:20:53Z' }))).toBe(true);
    expect(EKTE_GATE(lev({ created_at: '2026-12-10T08:34:57Z' }))).toBe(true);
    const ny = lev(); ny.createdAt = ''; ny.id = 'ord_' + (Date.parse('2026-11-17T17:20:53Z') + 60000);
    expect(EKTE_GATE(ny)).toBe(true);
    ny.id = 'ord_' + (Date.parse('2026-11-17T17:20:53Z') - 60000);
    expect(EKTE_GATE(ny)).toBe(false);
  });
});

describe('beregnSkalPaaBilen uten bestilling', () => {
  it('ombygging fra boksen + tillegg fra sjekklista, med «Valgt fordi»', () => {
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }, { punkt: 'Klima i taket', ok: true }] });
    const { rader, varsler } = sandbox.beregnSkalPaaBilen(o);
    expect(nr(rader)).toEqual(['500', '501']);
    expect(rader[0]).toMatchObject({ kilde: 'ombygging', grunn: 'Nytt kjøretøy er huket av' });
    expect(rader[1]).toMatchObject({ kilde: 'sjekkliste', grunn: 'Sjekklista: «Panorama glasstak» er huket av', navn: 'Takluke' });
    expect(rader[0].oppskrift.id).toBe('opp_std');
    expect(rader[1].oppskrift.id).toBe('opp_501');
    expect(varsler).toEqual([]);
  });
  it('sjekklista uten store/små-forskjell, og et punkt som ikke er huket av gir ingenting', () => {
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'panorama GLASSTAK', ok: true }, { punkt: '4-seter bak 180', ok: false }] });
    expect(nr(sandbox.beregnSkalPaaBilen(o).rader)).toEqual(['500', '501']);
  });
  it('180-stoler: oppskriften «500, 502» dekker begge (ingen dobbel gulvpakke)', () => {
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Tillegg for 180 graders stoler', ok: true }] });
    const { rader } = sandbox.beregnSkalPaaBilen(o);
    expect(nr(rader)).toEqual(['500', '502']);
    expect(rader[0].oppskrift.id).toBe('opp_180');
    expect(rader[1].oppskrift).toBeNull();
    expect(rader[1].oppskriftViaNr).toBe('500');
  });
  it('personbil og ingen boks', () => {
    expect(nr(sandbox.beregnSkalPaaBilen(bil({ ombygging: { personbil: true } })).rader)).toEqual(['524']);
    expect(nr(sandbox.beregnSkalPaaBilen(bil()).rader)).toEqual([]);
  });
});

describe('beregnSkalPaaBilen med bestilling', () => {
  it('lista er bestillingen; sjekklista legger ikke til, bare varsler', () => {
    const o = bil({ portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging', rabatt_prosent: 20 }, { produktnummer: '503', navn: 'Heldekkende gulv', rabatt_prosent: 10 }],
      ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
    const { rader, varsler, bestilt } = sandbox.beregnSkalPaaBilen(o);
    expect(bestilt).toBe(true);
    expect(nr(rader)).toEqual(['500', '503']);
    expect(rader.every((r) => r.grunn === 'Bestilt i portalen')).toBe(true);
    expect(rader[0].rolle).toBe('ombygging');
    expect(sandbox.skalPaaBilenHTML(o)).toContain('500 · Ombygging');
    expect(varsler).toHaveLength(1);
    expect(varsler[0]).toMatch(/Panorama glasstak.*501 Takluke.*Bestillingen gjelder/);
  });
});

describe('rettelser', () => {
  it('fjern, angre og legg til', () => {
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }],
      produkt_rettelser: [{ handling: 'fjern', produktnummer: '501', av: 'TEST Ola', at: '2026-11-18T09:00:00Z' }, { handling: 'legg_til', produktnummer: '503', navn: 'Heldekkende gulv', av: 'TEST Kari', at: '2026-11-18T09:05:00Z' }] });
    let { rader } = sandbox.beregnSkalPaaBilen(o);
    expect(rader.find((r) => r.nr === '501')).toMatchObject({ fjernet: true, rettet: { av: 'TEST Ola' } });
    expect(rader.find((r) => r.nr === '503')).toMatchObject({ kilde: 'manuell', fjernet: false });
    expect(rader.find((r) => r.nr === '503').grunn).toMatch(/^Lagt til av TEST Kari/);
    o.produktRettelser.push({ handling: 'angre', produktnummer: '501' }, { handling: 'angre', produktnummer: '503' });
    ({ rader } = sandbox.beregnSkalPaaBilen(o));
    expect(nr(rader)).toEqual(['500', '501']);
  });
  it('rare verdier i rettelser kaster ikke', () => {
    for (const v of [null, {}, 'x', [null, 1, { handling: 'ukjent' }, { handling: 'fjern' }]]) {
      const o = bil({ ombygging: { nyttKjoretoy: true } });
      o.produktRettelser = v;
      expect(() => sandbox.beregnSkalPaaBilen(o)).not.toThrow();
      expect(() => sandbox.skalPaaBilenHTML(o)).not.toThrow();
    }
  });
});

describe('synkProduktliste: lager og fakturalinjer', () => {
  it('før ankomst: fakturalinje for sjekkliste-tillegget, men ingenting trekkes fra lager', async () => {
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'lager_trekk_oppskrift')).toEqual([]);
    expect(fake.rpc.filter((k) => k.navn === 'oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, !!k.args.p_linje])).toEqual([['501', true]]);
  });
  it('ved ankomst: hver oppskrift trekkes én gang; neste synk trekker ikke igjen', async () => {
    const o = bil({ ordre_status: 'ikke_paabegynt', ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
    fake.svar.lager_trekk_oppskrift = () => ({ data: { batchId: 'batch_TEST', ikkeFunnet: 0 }, error: null });
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id).sort()).toEqual(['opp_501', 'opp_std']);
    expect(S.lagerhistorikk.filter((h) => h.ordreId === o.id).length).toBe(2);
    fake.rpc.length = 0;
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'lager_trekk_oppskrift')).toEqual([]);
  });
  it('ALLEREDE_TRUKKET (en annen fane rakk det) er ikke en feil', async () => {
    const o = bil({ ordre_status: 'ikke_paabegynt', ombygging: { nyttKjoretoy: true } });
    const toast = [];
    sandbox.visToast = (t) => toast.push(t);
    fake.svar.lager_trekk_oppskrift = () => ({ data: null, error: { message: 'ALLEREDE_TRUKKET' } });
    await sandbox.synkProduktliste(o);
    expect(toast).toEqual([]);
  });
  it('fjernet etter ankomst: delene legges tilbake bare ved en bevisst handling (tillatAngre)', async () => {
    const o = bil({ ordre_status: 'paabegynt', ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
    S.lagerhistorikk = [{ id: 'h1', vareId: 'vare_T3', endring: -2, ordreId: o.id, oppskriftId: 'opp_501', batchId: 'b1' }, { id: 'h2', vareId: 'vare_T1', endring: -1, ordreId: o.id, oppskriftId: 'opp_std', batchId: 'b2' }];
    o.produktRettelser = [{ handling: 'fjern', produktnummer: '501', av: 'TEST', at: '2026-11-18T10:00:00Z' }];
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'lager_angre_oppskrift_trekk')).toEqual([]);
    await sandbox.synkProduktliste(o, { tillatAngre: true });
    expect(fake.rpc.filter((k) => k.navn === 'lager_angre_oppskrift_trekk').map((k) => k.args.p_oppskrift_id)).toEqual(['opp_501']);
    expect(S.lagerhistorikk.map((h) => h.oppskriftId)).toEqual(['opp_std']);
  });
  it('sjekklistepunkt tatt av igjen: tilleggets fakturalinje fjernes', async () => {
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: false }], fiken_linjer: [{ produktnummer: '501', antall: 1 }] });
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, k.args.p_linje])).toEqual([['501', null]]);
  });
  it('lagt til for hånd og så angret: fakturalinjen fjernes også (nettlesertest 17.11)', async () => {
    const o = bil({ fiken_linjer: [{ produktnummer: '503', antall: 1 }],
      produkt_rettelser: [{ handling: 'legg_til', produktnummer: '503', av: 'TEST', at: '2026-11-18T10:00:00Z' }, { handling: 'angre', produktnummer: '503', av: 'TEST', at: '2026-11-18T10:01:00Z' }] });
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, k.args.p_linje])).toEqual([['503', null]]);
  });
  it('en bestilt linje med rabatt fjernes aldri automatisk', async () => {
    const o = bil({ portal_linjer: [{ produktnummer: '501', navn: 'Takluke' }], fiken_linjer: [{ produktnummer: '501', antall: 1, rabatt: 20 }],
      produkt_rettelser: [{ handling: 'fjern', produktnummer: '501', av: 'TEST', at: '2026-11-18T10:00:00Z' }] });
    await sandbox.synkProduktliste(o, { tillatAngre: true });
    expect(fake.rpc.filter((k) => k.navn === 'oppdater_ordre_fiken_linje')).toEqual([]);
  });
});

describe('produktRettelse og visning', () => {
  it('lagrer via RPC (aldri save), bruker svaret og tegner kortet', async () => {
    // «Heldekkende gulv» står alt i «Skal ha etter visning», så synken (27.11) har ingenting å lagre: én save her ville vært rettelsen selv.
    const o = bil({ ombygging: { nyttKjoretoy: true }, utstyr: { skalHa: 'Heldekkende gulv' } });
    fake.svar.legg_til_ordre_produkt_rettelse = (a) => ({ data: [{ ...a.p_rettelse, av: 'TEST Ansatt', at: '2026-11-18T11:00:00Z' }], error: null });
    let lagret = 0;
    const save = sandbox.save; sandbox.save = () => { lagret++; };
    try { await sandbox.produktRettelse(o.id, 'legg_til', '503', 'Heldekkende gulv', 'v503'); } finally { sandbox.save = save; }
    expect(lagret).toBe(0);
    expect(fake.rpc[0]).toMatchObject({ navn: 'legg_til_ordre_produkt_rettelse', args: { p_ordre_id: o.id, p_rettelse: { handling: 'legg_til', produktnummer: '503' } } });
    expect(nr(sandbox.beregnSkalPaaBilen(o).rader)).toEqual(['500', '503']);
    const html = sandbox.skalPaaBilenHTML(o);
    expect(html).toContain('Skal på bilen');
    expect(html).toContain('Valgt fordi: Lagt til av TEST Ansatt');
    expect(html).toContain('Trekkes ved ankomst');
    S.lagervarer[0].antall = 0;
    expect(sandbox.skalPaaBilenHTML(o)).toContain('1 del mangler på lager');
  });
  it('ordreToDb skriver aldri produkt_rettelser (bare RPC-en gjør det)', () => {
    const o = bil({ produkt_rettelser: [{ handling: 'fjern', produktnummer: '501' }] });
    expect(sandbox.ordreToDb(o)).not.toHaveProperty('produkt_rettelser');
  });
  it('kortet er tegnet uten feil for en ordre uten modell i portalen', () => {
    const o = bil({ merke: 'TEST', modell: 'Ukjent' });
    expect(sandbox.skalPaaBilenHTML(o)).toContain('Ingenting valgt ennå');
    expect(app.consoleFeil).toEqual([]);
  });
});

// «Kun ekstrautstyr (ingen ombygging)» (Henrik 2026-11-17: bruk den nye lista): aldri en ombyggingsrad, ellers som vanlig.
describe('«Skal på bilen» for en «kun ekstrautstyr»-ordre', () => {
  it('ekte port: en ny kun-ekstrautstyr-ordre får den nye lista (porten gjelder likt)', () => {
    expect(EKTE_GATE(bil({ created_at: '2026-11-18T08:00:00Z', kun_ekstrautstyr: true }))).toBe(true);
    expect(EKTE_GATE(bil({ created_at: '2026-11-17T08:00:00Z', kun_ekstrautstyr: true }))).toBe(false);
  });
  it('ingen ombyggingsrad fra boksene (heller ikke personbil), og sjekklista styrer ikke radene (kortet «Har ved ankomst» finnes ikke i en slik ordre, 19.11)', () => {
    const o = bil({ kun_ekstrautstyr: true, ombygging: { nyttKjoretoy: true, personbil: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
    const { rader } = sandbox.beregnSkalPaaBilen(o);
    expect(nr(rader)).toEqual([]);
    expect(rader.some((r) => r.kilde === 'ombygging')).toBe(false);
    // kontroll: samme data uten kun-flagget gir sjekkliste-raden som før
    expect(nr(sandbox.beregnSkalPaaBilen(bil({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] })).rader)).toContain('501');
  });
  it('en bestilt ombygging tas ikke med (med varsel), bestilt ekstrautstyr gjør det', () => {
    const o = bil({ kun_ekstrautstyr: true, portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging' }, { produktnummer: '503', navn: 'Heldekkende gulv' }] });
    const { rader, varsler } = sandbox.beregnSkalPaaBilen(o);
    expect(nr(rader)).toEqual(['503']);
    expect(varsler.join('|')).toMatch(/Kun ekstrautstyr/);
  });
  it('«+ Legg til utstyr» og «Rett» (rettelser) virker som ellers', () => {
    const o = bil({ kun_ekstrautstyr: true, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }],
      produkt_rettelser: [{ handling: 'fjern', produktnummer: '501', av: 'TEST Ola', at: '2026-11-18T09:00:00Z' }, { handling: 'legg_til', produktnummer: '503', navn: 'Heldekkende gulv', av: 'TEST Kari', at: '2026-11-18T09:05:00Z' }] });
    const { rader } = sandbox.beregnSkalPaaBilen(o);
    expect(nr(rader)).toEqual(['503']);
    expect(rader.find((r) => r.nr === '501')).toBeUndefined(); // sjekklista (som ville gitt 501) teller ikke, så det er ingen rad å overstryke
    // kontroll: en vanlig ordre med samme data har den overstrøkne sjekkliste-raden som før
    const vanlig = sandbox.beregnSkalPaaBilen(bil({ utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }], produkt_rettelser: o.produktRettelser }));
    expect(vanlig.rader.find((r) => r.nr === '501').fjernet).toBe(true);
  });
  describe('«Kun ekstrautstyr» slås PÅ mens sjekklista har gitt en rad som delene er trukket for (19.11)', () => {
    const SJEKK = [{ punkt: 'Panorama glasstak', ok: true }];
    const venter = () => new Promise((ok) => setTimeout(ok, 15));
    const trukket = (o) => { S.lagerhistorikk = [{ id: 'h1', ordreId: o.id, oppskriftId: 'opp_501', vareId: 'vare_T3', endring: -2 }]; S.lagervarer.find((v) => v.id === 'vare_T3').antall = 1; };
    const angreKall = () => fake.rpc.filter((k) => k.navn === 'lager_angre_oppskrift_trekk');
    beforeEach(() => { sandbox.buildOrdreDetail = () => {}; sandbox.renderAll = () => {}; sandbox.renderSkalPaaBilen = () => {}; });
    it('delene legges IKKE tilbake på lager (fakturalinjen står, og det er ikke et valg om å fjerne utstyret fra bilen)', async () => {
      const o = bil({ ordre_status: 'paabegynt', utstyr_sjekkliste: SJEKK, fiken_linjer: [{ id: 'fl_1', produktnummer: '501', antall: 1 }] });
      trukket(o);
      expect(nr(sandbox.beregnSkalPaaBilen(o).rader)).toEqual(['501']); // før: sjekklista gir raden
      await sandbox.settKunEkstrautstyr(o.id, true);
      await venter();
      expect(o.kunEkstrautstyr).toBe(true);
      expect(nr(sandbox.beregnSkalPaaBilen(o).rader)).toEqual([]); // etter: sjekklista teller ikke
      expect(angreKall()).toEqual([]);
      expect(S.lagerhistorikk.length).toBe(1);
      expect(S.lagervarer.find((v) => v.id === 'vare_T3').antall).toBe(1);
      expect(o.fikenLinjer.map((l) => l.produktnummer)).toEqual(['501']);
    });
    it('«Rett → Fjern» på en rad lagt til for hånd legger derimot delene tilbake (en bevisst handling, som før)', async () => {
      const o = bil({ kun_ekstrautstyr: true, ordre_status: 'paabegynt', produkt_rettelser: [rett('legg_til', '501', { navn: 'Takluke' })] });
      trukket(o);
      rettelseRpc(o);
      fake.svar.legg_til_ordre_produkt_rettelse = (a) => ({ data: [...o.produktRettelser, { ...a.p_rettelse, av: 'TEST Ansatt', at: '2026-11-18T11:00:00Z' }], error: null });
      await sandbox.produktRettelse(o.id, 'angre', '501', 'Takluke', 't501');
      expect(angreKall().map((k) => k.args.p_oppskrift_id)).toEqual(['opp_501']);
    });
    it('å slå avkrysningen AV igjen er en bevisst handling og kan legge delene tilbake (en rad som sjekklista ikke lenger gir etter at den ble endret)', async () => {
      const o = bil({ kun_ekstrautstyr: true, ordre_status: 'paabegynt', utstyr_sjekkliste: [] });
      S.lagerhistorikk = [{ id: 'h2', ordreId: o.id, oppskriftId: 'opp_501', vareId: 'vare_T3', endring: -2 }]; // trekk uten noen rad som ber om det
      await sandbox.settKunEkstrautstyr(o.id, false);
      await venter();
      expect(o.kunEkstrautstyr).toBe(false);
      expect(angreKall().map((k) => k.args.p_oppskrift_id)).toEqual(['opp_501']);
    });
  });
  it('lager: ingenting før ankomst; ved ankomst trekkes bare ekstrautstyret, aldri ombyggingsoppskriften', async () => {
    // 501 kommer fra «+ Legg til utstyr» (en rettelse): sjekklista styrer ikke radene i en kun-ordre (19.11)
    const o = bil({ kun_ekstrautstyr: true, ombygging: { nyttKjoretoy: true }, produkt_rettelser: [{ handling: 'legg_til', produktnummer: '501', navn: 'Takluke', av: 'TEST Kari', at: '2026-11-18T09:00:00Z' }] });
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'lager_trekk_oppskrift')).toEqual([]);
    expect(fake.rpc.filter((k) => k.navn === 'oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, !!k.args.p_linje])).toEqual([['501', true]]);
    o.ordreStatus = 'ikke_paabegynt';
    fake.svar.lager_trekk_oppskrift = () => ({ data: { batchId: 'batch_TEST', ikkeFunnet: 0 }, error: null });
    await sandbox.synkProduktliste(o);
    expect(fake.rpc.filter((k) => k.navn === 'lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).toEqual(['opp_501']);
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// KIA EV9 (Henrik 18.11): (A) «180 eller ikke?» i kortet, (B) «Dørbeskyttere» (en ombygging-oppskrift uten produktnummer: bare deler,
// ingen fakturalinje) følger med så lenge ordren ikke har ekstra utstyr. Rader med bare deler har kilde 'deler' og oppskriftens id som nøkkel.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
const DOR = { id: 'oppskrift_1790236543257', navn: 'Dørbeskyttere', biltype: 'EV9', type: 'ombygging', ingredienser: [{ vareId: 'vare_T4', antall: 2 }] };
const rett = (handling, nokkel, over = {}) => ({ handling, produktnummer: nokkel, av: 'TEST Kari', at: '2026-11-18T09:00:00Z', ...over });
const angreAv = (nokkel) => ({ handling: 'angre', produktnummer: nokkel });
const ombygg = (over = {}) => bil({ ombygging: { nyttKjoretoy: true }, ...over });
const dorRad = (rader) => rader.find((r) => r.kilde === 'deler');
const SP180 = 'Er dette en 180-bil?';
const rpcKall = (navn) => fake.rpc.filter((k) => k.navn === navn);
const bareNummer = (n) => /^\d+$/.test(String(n));
const MED_PANORAMA = { utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] };
// Svaret en ekte database gir: hele loggen med den nye rettelsen sist (navn og tid settes av databasen).
const rettelseRpc = (o, av = 'TEST Ansatt') => {
  fake.svar.legg_til_ordre_produkt_rettelse = (a) => ({ data: [...(o.produktRettelser || []), { ...a.p_rettelse, av, at: '2026-11-18T11:00:00Z' }], error: null });
};
const trekkSvar = () => { fake.svar.lager_trekk_oppskrift = () => ({ data: { batchId: 'b_T', ikkeFunnet: 0 }, error: null }); };

describe('KIA EV9: 180-spørsmål og dørbeskyttere', () => {
  beforeEach(() => {
    S.lagerOppskrifter = [...OPPSKRIFTER.map((r) => ({ ...r })), { ...DOR }];
    S.lagervarer.push({ id: 'vare_T4', navn: 'TEST Dørbeskytter', antall: 10, enhet: 'stk' });
  });
  afterEach(() => { sandbox.skalPaaBilenLukkSok(); });

  describe('(A) spørsmålet «180 eller ikke?»', () => {
    it('ubesvart: ravgul boks øverst med to knapper, og standardombyggingen (trygg standard)', () => {
      const o = ombygg();
      const { spm180, rader } = sandbox.beregnSkalPaaBilen(o);
      expect(spm180).toMatchObject({ svar: null, nr: '502', navn: 'Tillegg for 180 graders stoler', portalId: 't502' });
      expect(rader.find((r) => r.nr === '500').oppskrift.id).toBe('opp_std');
      expect(nr(rader)).not.toContain('502');
      const html = sandbox.skalPaaBilenHTML(o);
      expect(html).toContain(`${SP180} (Tillegg for 180 graders stoler, 502)`);
      expect(html).toContain("produktRettelse('ord_TEST_SPB','legg_til','502','Tillegg for 180 graders stoler','t502')");
      expect(html).toContain("produktRettelse('ord_TEST_SPB','fjern','502','Tillegg for 180 graders stoler','t502')");
      expect(html).toContain('Ja, 180');
      expect(html).toContain('Nei, standard');
      expect(html.indexOf(SP180)).toBeLessThan(html.indexOf('Valgt fordi')); // øverst i kortet, over radene
    });

    it.each([
      ['ikke EV9', () => bil({ merke: 'Mercedes-Benz', modell: 'GLS', ombygging: { nyttKjoretoy: true } })],
      ['portalbestilling (bestillingen gjelder, appen spør ikke)', () => ombygg({ portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging' }] })],
      ['kun ekstrautstyr', () => ombygg({ kun_ekstrautstyr: true })],
      ['ingen ombyggingsrad (ingen boks huket av)', () => bil()],
      ['bare personbil (ingen ombyggingsrad)', () => bil({ ombygging: { personbil: true } })],
      ['ombyggingen er fjernet fra lista', () => ombygg({ produkt_rettelser: [rett('fjern', '500')] })],
      ['kun ekstrautstyr, selv med ombyggingen lagt til for hånd', () => bil({ kun_ekstrautstyr: true, produkt_rettelser: [rett('legg_til', '500', { navn: 'Standard ombygging' })] })],
    ])('vises ikke: %s', (_navn, lag) => {
      const o = lag();
      expect(sandbox.beregnSkalPaaBilen(o).spm180).toBeNull();
      const html = sandbox.skalPaaBilenHTML(o);
      expect(html).not.toContain(SP180);
      expect(html).not.toContain('180 graders stoler:');
    });

    it('vises ikke uten produkt 502 i portalen, eller når 502 ikke har gyldig nummer', () => {
      S.portalProdukter = S.portalProdukter.filter((p) => p.fiken_nummer !== '502');
      expect(sandbox.beregnSkalPaaBilen(ombygg()).spm180).toBeNull();
      S.portalProdukter = PRODUKTER.map((p) => (p.portal_id === 't502' ? { ...p, fiken_nummer: null, nummer_status: 'mangler' } : { ...p }));
      expect(sandbox.beregnSkalPaaBilen(ombygg()).spm180).toBeNull();
      S.portalProdukter = PRODUKTER.map((p) => (p.portal_id === 't502' ? { ...p, nummer_status: 'ugyldig' } : { ...p }));
      expect(sandbox.beregnSkalPaaBilen(ombygg()).spm180).toBeNull();
      expect(sandbox.skalPaaBilenHTML(ombygg())).not.toContain(SP180);
    });

    it('besvart ja (rettelse): kompakt linje med hvem og når, «Endre», ingen boks, og 180-delene velges', () => {
      const o = ombygg({ produkt_rettelser: [rett('legg_til', '502', { navn: 'Tillegg for 180 graders stoler', av: 'TEST Kari' })] });
      const { spm180, rader } = sandbox.beregnSkalPaaBilen(o);
      expect(spm180).toMatchObject({ svar: 'ja', kilde: 'rettelse', av: 'TEST Kari' });
      expect(nr(rader).filter(bareNummer)).toEqual(['500', '502']);
      expect(rader.find((r) => r.nr === '500').oppskrift.id).toBe('opp_180'); // «500, 502»: ingen dobbel gulvpakke
      expect(rader.find((r) => r.nr === '502')).toMatchObject({ kilde: 'manuell', oppskriftViaNr: '500' });
      const html = sandbox.skalPaaBilenHTML(o);
      expect(html).not.toContain(SP180);
      expect(html).toMatch(/180 graders stoler: <b[^>]*>Ja<\/b>, svart av TEST Kari \d/);
      expect(html).toContain("produktRettelse('ord_TEST_SPB','fjern','502','Tillegg for 180 graders stoler','t502')"); // «Endre» bytter til Nei
      expect(html).toContain('>Endre</button>');
    });

    it('besvart nei (rettelse): standardombyggingen, og «Endre» bytter til ja', () => {
      const o = ombygg({ produkt_rettelser: [rett('fjern', '502', { av: 'TEST Ola' })] });
      const { spm180, rader } = sandbox.beregnSkalPaaBilen(o);
      expect(spm180).toMatchObject({ svar: 'nei', kilde: 'rettelse', av: 'TEST Ola' });
      expect(nr(rader).filter(bareNummer)).toEqual(['500']);
      expect(rader[0].oppskrift.id).toBe('opp_std');
      const html = sandbox.skalPaaBilenHTML(o);
      expect(html).not.toContain(SP180);
      expect(html).toMatch(/180 graders stoler: <b[^>]*>Nei<\/b>, svart av TEST Ola/);
      expect(html).toContain("produktRettelse('ord_TEST_SPB','legg_til','502','Tillegg for 180 graders stoler','t502')");
    });

    it('sjekklista «Tillegg for 180 graders stoler» svarer ja og skjuler spørsmålet (også den eldre teksten)', () => {
      for (const punkt of ['Tillegg for 180 graders stoler', '4-seter bak 180']) {
        const o = ombygg({ utstyr_sjekkliste: [{ punkt, ok: true }] });
        const { spm180, rader } = sandbox.beregnSkalPaaBilen(o);
        expect(spm180).toMatchObject({ svar: 'ja', kilde: 'sjekkliste' });
        expect(rader.find((r) => r.nr === '500').oppskrift.id).toBe('opp_180');
        const html = sandbox.skalPaaBilenHTML(o);
        expect(html).not.toContain(SP180);
        expect(html).toContain('fra sjekklista');
      }
    });

    it('angre tar svaret bort (ubesvart igjen); en rettelse går foran sjekklista; angre etter nei gir sjekklista tilbake', () => {
      expect(sandbox.beregnSkalPaaBilen(ombygg({ produkt_rettelser: [rett('legg_til', '502'), angreAv('502')] })).spm180.svar).toBeNull();
      const sjekk = { utstyr_sjekkliste: [{ punkt: 'Tillegg for 180 graders stoler', ok: true }] };
      const nei = sandbox.beregnSkalPaaBilen(ombygg({ ...sjekk, produkt_rettelser: [rett('fjern', '502')] }));
      expect(nei.spm180).toMatchObject({ svar: 'nei', kilde: 'rettelse' });
      expect(nei.rader.find((r) => r.nr === '502')).toMatchObject({ fjernet: true });
      expect(nei.rader.find((r) => r.nr === '500').oppskrift.id).toBe('opp_std');
      expect(sandbox.beregnSkalPaaBilen(ombygg({ ...sjekk, produkt_rettelser: [rett('fjern', '502'), angreAv('502')] })).spm180).toMatchObject({ svar: 'ja', kilde: 'sjekkliste' });
    });

    it('knappene lagrer vanlige rettelser på 502 via RPC (aldri save)', async () => {
      const o = ombygg();
      rettelseRpc(o);
      await sandbox.produktRettelse(o.id, 'legg_til', '502', 'Tillegg for 180 graders stoler', 't502');
      expect(rpcKall('legg_til_ordre_produkt_rettelse')[0].args).toEqual({ p_ordre_id: o.id, p_rettelse: { handling: 'legg_til', produktnummer: '502', navn: 'Tillegg for 180 graders stoler', portalId: 't502' } });
      expect(sandbox.beregnSkalPaaBilen(o).spm180).toMatchObject({ svar: 'ja', av: 'TEST Ansatt' });
      await sandbox.produktRettelse(o.id, 'fjern', '502', 'Tillegg for 180 graders stoler', 't502');
      expect(sandbox.beregnSkalPaaBilen(o).spm180.svar).toBe('nei');
      expect(sandbox.beregnSkalPaaBilen(o).rader.find((r) => r.nr === '500').oppskrift.id).toBe('opp_std');
    });

    it('etter ankomst: ja trekker 180-delene og legger standarddelene tilbake, nei gjør det motsatte', async () => {
      const o = ombygg({ ordre_status: 'ikke_paabegynt' });
      S.lagerhistorikk = [{ id: 'h1', vareId: 'vare_T1', endring: -1, ordreId: o.id, oppskriftId: 'opp_std', batchId: 'b1' }];
      rettelseRpc(o);
      trekkSvar();
      await sandbox.produktRettelse(o.id, 'legg_til', '502', 'Tillegg for 180 graders stoler', 't502');
      expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).toContain('opp_180');
      expect(rpcKall('lager_angre_oppskrift_trekk').map((k) => k.args.p_oppskrift_id)).toEqual(['opp_std']);
      fake.rpc.length = 0;
      await sandbox.produktRettelse(o.id, 'fjern', '502', 'Tillegg for 180 graders stoler', 't502');
      expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).toContain('opp_std');
      expect(rpcKall('lager_angre_oppskrift_trekk').map((k) => k.args.p_oppskrift_id)).toEqual(['opp_180']);
    });

    it('ubesvart etter ankomst: standarddelene trekkes (ingenting blokkeres)', async () => {
      const o = ombygg({ ordre_status: 'ikke_paabegynt' });
      trekkSvar();
      await sandbox.synkProduktliste(o);
      const trukket = rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id);
      expect(trukket).toContain('opp_std');
      expect(trukket).not.toContain('opp_180');
    });

    it('all fritekst i spørsmålet er HTML-escapet (portalnavn og navnet på den som svarte)', () => {
      S.portalProdukter = PRODUKTER.map((p) => (p.portal_id === 't502' ? { ...p, navn: `Tillegg <b>180</b> "x" 'y'` } : { ...p }));
      const html = sandbox.skalPaaBilenHTML(ombygg());
      expect(html).not.toContain('<b>180</b>');
      expect(html).toContain('&lt;b>180&lt;/b>');
      expect(html).toContain("\\'y\\'"); // apostrofer i onclick-strengen er escapet
      const svart = sandbox.skalPaaBilenHTML(ombygg({ produkt_rettelser: [rett('legg_til', '502', { av: '<img src=x onerror=alert(1)>' })] }));
      expect(svart).not.toContain('<img');
      expect(svart).toContain('&lt;img');
    });
  });

  describe('(B) dørbeskyttere (bare deler)', () => {
    it('ombygging uten ekstra utstyr: raden følger med, med oppskrift, delene og «Valgt fordi», men uten fakturalinje', async () => {
      const o = ombygg();
      const { rader } = sandbox.beregnSkalPaaBilen(o);
      const dor = dorRad(rader);
      expect(dor).toMatchObject({ nr: DOR.id, navn: 'Dørbeskyttere', kilde: 'deler', fjernet: false, grunn: 'KIA EV9 uten ekstra utstyr, bare ombygging' });
      expect(dor.oppskrift.id).toBe(DOR.id);
      expect(rader.filter((r) => r.kilde === 'deler')).toHaveLength(1);
      const html = sandbox.skalPaaBilenHTML(o);
      expect(html).toContain('Dørbeskyttere');
      expect(html).toContain('Kun deler, ingen fakturalinje · Deler');
      expect(html).toContain('Valgt fordi: KIA EV9 uten ekstra utstyr, bare ombygging');
      expect(html).toContain('TEST Dørbeskytter 2');
      expect(html).toContain('Trekkes ved ankomst');
      expect(html).not.toContain(`${DOR.id} ·`); // oppskrifts-id-en vises aldri som et produktnummer
      // Ingen fakturalinje, uansett: bare 500 er en ombyggingsrad, og den styres av boksene.
      const kall = [];
      const orig = sandbox.oppdaterFikenLinjeForOppskrift;
      sandbox.oppdaterFikenLinjeForOppskrift = async (n, skalStaa) => { kall.push([n, skalStaa]); };
      try { await sandbox.synkProduktliste(o, { tillatAngre: true }); } finally { sandbox.oppdaterFikenLinjeForOppskrift = orig; }
      expect(kall.filter(([n]) => !bareNummer(n))).toEqual([]);
      expect(rpcKall('oppdater_ordre_fiken_linje').filter((k) => !bareNummer(k.args.p_produktnummer))).toEqual([]);
    });

    it('ekstra utstyr (en ekstra_utstyr-oppskrift) hindrer dørbeskyttere; fjernes det, kommer de', () => {
      expect(dorRad(sandbox.beregnSkalPaaBilen(ombygg(MED_PANORAMA)).rader)).toBeUndefined();
      const fjernet = ombygg({ ...MED_PANORAMA, produkt_rettelser: [rett('fjern', '501')] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(fjernet).rader)).toMatchObject({ fjernet: false, kilde: 'deler' });
      const tatt = ombygg({ utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: false }] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(tatt).rader)).toBeDefined();
    });

    it('en rad med rolle (her personbil sammen med ombygging) er ikke ekstra utstyr, selv uten oppskrift', () => {
      const o = bil({ ombygging: { nyttKjoretoy: true, personbil: true } });
      const { rader } = sandbox.beregnSkalPaaBilen(o);
      expect(rader.find((r) => r.nr === '524')).toMatchObject({ rolle: 'personbil', oppskrift: null });
      expect(dorRad(rader)).toMatchObject({ kilde: 'deler', fjernet: false });
    });

    it('ekstra utstyr uten oppskrift teller også (forsiktig: tvil hindrer dørbeskyttere)', () => {
      const o = ombygg({ produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
      expect(sandbox.beregnSkalPaaBilen(o).rader.find((r) => r.nr === '503').oppskrift).toBeNull();
      expect(dorRad(sandbox.beregnSkalPaaBilen(o).rader)).toBeUndefined();
    });

    it('180-stoler: kombo-oppskriften «500, 502» er ombygging, så dørbeskyttere følger med; uten kombo-oppskrift teller 502 som ekstra utstyr', () => {
      const ja = ombygg({ produkt_rettelser: [rett('legg_til', '502')] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(ja).rader)).toMatchObject({ kilde: 'deler', fjernet: false });
      S.lagerOppskrifter = S.lagerOppskrifter.filter((r) => r.id !== 'opp_180');
      const utenKombo = sandbox.beregnSkalPaaBilen(ja);
      expect(utenKombo.rader.find((r) => r.nr === '502').oppskrift).toBeNull();
      expect(dorRad(utenKombo.rader)).toBeUndefined();
    });

    it('portalbestilling: gjelder også (rad med bare deler, ikke et fakturert produkt), men ikke med bestilt ekstra utstyr', () => {
      const bare = ombygg({ portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging', rabatt_prosent: 20 }] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(bare).rader)).toMatchObject({ kilde: 'deler', fjernet: false });
      const medUtstyr = ombygg({ portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging' }, { produktnummer: '503', navn: 'Heldekkende gulv' }] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(medUtstyr).rader)).toBeUndefined();
    });

    it('kun ekstrautstyr og personbil har ingen ombyggingsrad, så ingen dørbeskyttere av seg selv', () => {
      expect(dorRad(sandbox.beregnSkalPaaBilen(bil({ kun_ekstrautstyr: true, ombygging: { nyttKjoretoy: true } })).rader)).toBeUndefined();
      expect(dorRad(sandbox.beregnSkalPaaBilen(bil({ ombygging: { personbil: true } })).rader)).toBeUndefined();
      expect(dorRad(sandbox.beregnSkalPaaBilen(bil()).rader)).toBeUndefined();
      // ... men en ansatt kan legge dem til for hånd også der.
      const kun = bil({ kun_ekstrautstyr: true, produkt_rettelser: [rett('legg_til', DOR.id, { navn: 'Dørbeskyttere' })] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(kun).rader)).toMatchObject({ kilde: 'deler', manuell: true });
    });

    it('ikke på andre modeller (heller ikke med en oppskrift med samme navn), og uendret når oppskriften ikke finnes', () => {
      S.lagerOppskrifter.push({ id: 'oppskrift_1790236543999', navn: 'Dørbeskyttere', biltype: 'GLS', type: 'ombygging', ingredienser: [{ vareId: 'vare_T4', antall: 2 }] });
      const gls = bil({ merke: 'Mercedes-Benz', modell: 'GLS', ombygging: { nyttKjoretoy: true } });
      const medOppskrift = sandbox.beregnSkalPaaBilen(gls);
      expect(nr(medOppskrift.rader)).toEqual(['400']);
      expect(medOppskrift.spm180).toBeNull();
      S.lagerOppskrifter = OPPSKRIFTER.map((r) => ({ ...r }));
      const utenOppskrift = sandbox.beregnSkalPaaBilen(ombygg());
      expect(utenOppskrift.rader.filter((r) => r.kilde === 'deler')).toEqual([]); // finnes ikke: ingenting skjer, ingen feil
      expect(nr(utenOppskrift.rader)).toEqual(['500']);
    });

    it('oppskriften må ha riktig type, navn og ingen produktnummer, og passe bilen; flere like gir ingenting', () => {
      const prov = (over) => { S.lagerOppskrifter = [...OPPSKRIFTER.map((r) => ({ ...r })), { ...DOR, ...over }]; return dorRad(sandbox.beregnSkalPaaBilen(ombygg()).rader); };
      expect(prov({})).toBeDefined();
      expect(prov({ navn: '  DØRBESKYTTERE ' })).toBeDefined(); // store/små bokstaver og mellomrom spiller ingen rolle
      expect(prov({ type: 'ekstra_utstyr' })).toBeUndefined();
      expect(prov({ fikenProduktnummer: '504' })).toBeUndefined(); // har et produktnummer: ikke en rad med bare deler
      expect(prov({ biltype: 'GLS' })).toBeUndefined();
      expect(prov({ navn: 'Dørbeskyttere foran' })).toBeUndefined();
      S.lagerOppskrifter = [...OPPSKRIFTER.map((r) => ({ ...r })), { ...DOR }, { ...DOR, id: 'oppskrift_1790236543258' }];
      expect(dorRad(sandbox.beregnSkalPaaBilen(ombygg()).rader)).toBeUndefined();
    });

    it('velgOppskrifter hopper over en rad med bare deler (oppskriften den fikk settes aldri om)', () => {
      const o = ombygg();
      const deler = { nr: DOR.id, navn: 'Dørbeskyttere', kilde: 'deler', fjernet: false, oppskrift: S.lagerOppskrifter.find((r) => r.id === DOR.id) };
      const std = { nr: '500', navn: 'Standard ombygging', kilde: 'ombygging', fjernet: false, portalId: 'v500', rolle: 'ombygging' };
      sandbox.velgOppskrifter(o, [std, deler]);
      expect(deler.oppskrift.id).toBe(DOR.id);
      expect(std.oppskrift.id).toBe('opp_std');
    });

    describe('rettelser (nøkkelen er oppskriftens id)', () => {
      it('fjern: raden står overstrøket med hvem som fjernet den, og angre gir den tilbake', () => {
        const fjernet = sandbox.beregnSkalPaaBilen(ombygg({ produkt_rettelser: [rett('fjern', DOR.id, { av: 'TEST Ola' })] }));
        expect(dorRad(fjernet.rader)).toMatchObject({ fjernet: true, manuell: false, rettet: { av: 'TEST Ola' } });
        expect(fjernet.rader.filter((r) => r.nr === DOR.id)).toHaveLength(1); // aldri en dobbel rad
        const tilbake = sandbox.beregnSkalPaaBilen(ombygg({ produkt_rettelser: [rett('fjern', DOR.id), angreAv(DOR.id)] }));
        expect(dorRad(tilbake.rader)).toMatchObject({ fjernet: false });
        expect(dorRad(tilbake.rader).rettet).toBeUndefined();
      });

      it('lagt til for hånd (også med ekstra utstyr): raden kommer uansett regelen, som «Lagt til av»', () => {
        const o = ombygg({ ...MED_PANORAMA, produkt_rettelser: [rett('legg_til', DOR.id, { av: 'TEST Kari', navn: 'Dørbeskyttere' })] });
        const dor = dorRad(sandbox.beregnSkalPaaBilen(o).rader);
        expect(dor).toMatchObject({ kilde: 'deler', fjernet: false, manuell: true, rettet: { av: 'TEST Kari' } });
        expect(dor.grunn).toMatch(/^Lagt til av TEST Kari/);
        expect(sandbox.beregnSkalPaaBilen(o).rader.filter((r) => r.nr === DOR.id)).toHaveLength(1);
      });

      it('lagt til for hånd og så fjernet: overstrøket rad (ikke borte); fjern som regelen aldri ville gitt: ingen rad', () => {
        const rader = (rettelser) => sandbox.beregnSkalPaaBilen(ombygg({ ...MED_PANORAMA, produkt_rettelser: rettelser })).rader;
        const handFjernet = dorRad(rader([rett('legg_til', DOR.id), rett('fjern', DOR.id, { av: 'TEST Ola' })]));
        expect(handFjernet).toMatchObject({ fjernet: true, manuell: true, rettet: { av: 'TEST Ola' } });
        expect(handFjernet.grunn).toMatch(/^Lagt til av TEST Kari/);
        expect(dorRad(rader([rett('fjern', DOR.id)]))).toBeUndefined();
        expect(dorRad(rader([rett('legg_til', DOR.id), angreAv(DOR.id)]))).toBeUndefined();
        expect(dorRad(rader([rett('legg_til', DOR.id), rett('fjern', DOR.id), angreAv(DOR.id)]))).toBeUndefined();
        expect(dorRad(rader([rett('legg_til', DOR.id), angreAv(DOR.id), rett('fjern', DOR.id)]))).toBeUndefined(); // angre nullstiller «lagt til for hånd»
        expect(dorRad(rader([rett('fjern', DOR.id), rett('legg_til', DOR.id)]))).toMatchObject({ fjernet: false, manuell: true });
      });

      it('ukjente nøkler i loggen lager aldri et Fiken-produkt (ingen «manuell» rad med oppskrifts-id)', () => {
        const o = ombygg({ produkt_rettelser: [rett('legg_til', DOR.id), rett('legg_til', 'oppskrift_9999999999999'), rett('legg_til', 'x')] });
        const { rader } = sandbox.beregnSkalPaaBilen(o);
        expect(rader.filter((r) => r.kilde === 'manuell')).toEqual([]);
        expect(rader.filter((r) => r.kilde === 'deler')).toHaveLength(1);
      });

      it('«Rett»-menyen: Fjern fra bilen / Legg tilbake / Angre med oppskriftens id og navnet som argument', () => {
        const id = 'ord_TEST_SPB_MENY';
        const arg = `'${DOR.id}','Dørbeskyttere'`;
        try {
          sandbox.skalPaaBilenVeksleRett(id, DOR.id);
          const aktiv = sandbox.skalPaaBilenHTML(ombygg({ id }));
          expect(aktiv).toContain(`produktRettelse('${id}','fjern',${arg})`);
          expect(aktiv).not.toContain('Angre (ta bort igjen)');
          const regelFjernet = sandbox.skalPaaBilenHTML(ombygg({ id, produkt_rettelser: [rett('fjern', DOR.id)] }));
          expect(regelFjernet).toContain(`produktRettelse('${id}','angre',${arg})">Legg tilbake`);
          expect(regelFjernet).toContain('Fjernet av TEST Kari');
          const hand = sandbox.skalPaaBilenHTML(ombygg({ id, ...MED_PANORAMA, produkt_rettelser: [rett('legg_til', DOR.id)] }));
          expect(hand).toContain(`produktRettelse('${id}','fjern',${arg})`);
          expect(hand).toContain(`produktRettelse('${id}','angre',${arg})">Angre (ta bort igjen)`);
          const handFjernet = sandbox.skalPaaBilenHTML(ombygg({ id, ...MED_PANORAMA, produkt_rettelser: [rett('legg_til', DOR.id), rett('fjern', DOR.id)] }));
          expect(handFjernet).toContain(`produktRettelse('${id}','legg_til',${arg})">Legg tilbake`);
        } finally { sandbox.skalPaaBilenVeksleRett(id, DOR.id); }
      });

      it('RPC-et får oppskriftens id som produktnummer, og logglinjen bruker navnet (aldri den rå nøkkelen)', async () => {
        const o = ombygg();
        const logg = [];
        sandbox.logChange = (_o, t) => logg.push(t);
        rettelseRpc(o);
        await sandbox.produktRettelse(o.id, 'fjern', DOR.id, 'Dørbeskyttere');
        await sandbox.produktRettelse(o.id, 'angre', DOR.id); // uten navn: slås opp i oppskriftene
        await sandbox.produktRettelse(o.id, 'legg_til', DOR.id, 'Dørbeskyttere', '');
        await sandbox.produktRettelse(o.id, 'fjern', '502', 'Tillegg for 180 graders stoler', 't502');
        expect(rpcKall('legg_til_ordre_produkt_rettelse')[0].args).toEqual({ p_ordre_id: o.id, p_rettelse: { handling: 'fjern', produktnummer: DOR.id, navn: 'Dørbeskyttere', portalId: null } });
        expect(logg).toEqual(['Fjernet Dørbeskyttere fra «Skal på bilen»', 'Angret rettelse på Dørbeskyttere', 'La til Dørbeskyttere på «Skal på bilen»', 'Fjernet 502 fra «Skal på bilen»']);
        expect(logg.join(' ')).not.toContain('oppskrift_');
      });

      it('en feil fra databasen (migrasjonen ikke kjørt ennå) gir en melding og endrer ingenting', async () => {
        const o = ombygg();
        const toast = [];
        sandbox.visToast = (t) => toast.push(t);
        fake.svar.legg_til_ordre_produkt_rettelse = () => ({ data: null, error: { message: 'UGYLDIG_INPUT' } });
        await sandbox.produktRettelse(o.id, 'fjern', DOR.id, 'Dørbeskyttere');
        expect(toast).toEqual(['Kunne ikke lagre rettelsen: UGYLDIG_INPUT']);
        expect(dorRad(sandbox.beregnSkalPaaBilen(o).rader)).toMatchObject({ fjernet: false });
      });
    });

    describe('«+ Legg til utstyr»', () => {
      it('tilbyr «Dørbeskyttere (bare deler)» for EV9 når raden ikke er aktiv, og søket filtrerer', () => {
        const o = ombygg(MED_PANORAMA);
        sandbox.skalPaaBilenApneSok(o.id);
        expect(sandbox.skalPaaBilenHTML(o)).toContain(`produktRettelse('ord_TEST_SPB','legg_til','${DOR.id}','Dørbeskyttere','');skalPaaBilenLukkSok()">Dørbeskyttere (bare deler)</button>`);
        for (const sok of ['dør', 'bare deler']) {
          sandbox.skalPaaBilenSok(o.id, sok);
          expect(sandbox.skalPaaBilenHTML(o)).toContain('Dørbeskyttere (bare deler)');
        }
        for (const sok of ['gulv', 'xyz']) {
          sandbox.skalPaaBilenSok(o.id, sok);
          expect(sandbox.skalPaaBilenHTML(o)).not.toContain('Dørbeskyttere (bare deler)');
        }
      });

      it('tilbys ikke når raden allerede er aktiv, ikke på andre modeller, og ikke uten oppskriften', () => {
        const aktiv = ombygg();
        sandbox.skalPaaBilenApneSok(aktiv.id);
        expect(sandbox.skalPaaBilenHTML(aktiv)).not.toContain('Dørbeskyttere (bare deler)');
        S.lagerOppskrifter.push({ id: 'oppskrift_1790236543999', navn: 'Dørbeskyttere', biltype: 'GLS', type: 'ombygging', ingredienser: [] });
        const gls = bil({ merke: 'Mercedes-Benz', modell: 'GLS', ombygging: { nyttKjoretoy: true } });
        sandbox.skalPaaBilenApneSok(gls.id);
        expect(sandbox.skalPaaBilenHTML(gls)).not.toContain('Dørbeskyttere (bare deler)');
        S.lagerOppskrifter = OPPSKRIFTER.map((r) => ({ ...r }));
        const uten = ombygg(MED_PANORAMA);
        sandbox.skalPaaBilenApneSok(uten.id);
        expect(sandbox.skalPaaBilenHTML(uten)).not.toContain('Dørbeskyttere (bare deler)');
      });

      it('en fjernet rad tilbys igjen', () => {
        const o = ombygg({ produkt_rettelser: [rett('fjern', DOR.id)] });
        sandbox.skalPaaBilenApneSok(o.id);
        expect(sandbox.skalPaaBilenHTML(o)).toContain('Dørbeskyttere (bare deler)');
      });
    });

    describe('lager og fakturering', () => {
      const trukket = (o, ...ider) => ider.map((oppskriftId, i) => ({ id: 'h' + i, vareId: oppskriftId === DOR.id ? 'vare_T4' : 'vare_T1', endring: -1, ordreId: o.id, oppskriftId, batchId: 'b' + i }));

      it('før ankomst trekkes ingenting; ved ankomst trekkes dørbeskyttere én gang (idempotent)', async () => {
        const o = ombygg();
        await sandbox.synkProduktliste(o);
        expect(rpcKall('lager_trekk_oppskrift')).toEqual([]);
        o.ordreStatus = 'ikke_paabegynt';
        trekkSvar();
        await sandbox.synkProduktliste(o);
        expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id).sort()).toEqual(['opp_std', DOR.id]);
        expect(rpcKall('lager_trekk_oppskrift').every((k) => k.args.p_ordre_id === o.id)).toBe(true);
        fake.rpc.length = 0;
        await sandbox.synkProduktliste(o);
        expect(rpcKall('lager_trekk_oppskrift')).toEqual([]);
        expect(rpcKall('lager_angre_oppskrift_trekk')).toEqual([]);
      });

      it('ekstra utstyr som kommer til etter ankomst: delene legges tilbake, men bare ved en bevisst handling', async () => {
        const o = ombygg({ ordre_status: 'paabegynt', ...MED_PANORAMA });
        S.lagerhistorikk = trukket(o, 'opp_std', DOR.id);
        await sandbox.synkProduktliste(o);
        expect(rpcKall('lager_angre_oppskrift_trekk')).toEqual([]);
        await sandbox.synkProduktliste(o, { tillatAngre: true });
        expect(rpcKall('lager_angre_oppskrift_trekk').map((k) => k.args.p_oppskrift_id)).toEqual([DOR.id]);
        expect(S.lagerhistorikk.some((h) => h.oppskriftId === DOR.id)).toBe(false); // dørbeskyttere er lagt tilbake; standard ligger der fortsatt
        expect(S.lagerhistorikk.some((h) => h.oppskriftId === 'opp_std')).toBe(true);
      });

      it('fjernet etter ankomst: delene legges tilbake; lagt tilbake (angre): de trekkes på nytt', async () => {
        const o = ombygg({ ordre_status: 'paabegynt' });
        S.lagerhistorikk = trukket(o, 'opp_std', DOR.id);
        rettelseRpc(o);
        trekkSvar();
        await sandbox.produktRettelse(o.id, 'fjern', DOR.id, 'Dørbeskyttere');
        expect(rpcKall('lager_angre_oppskrift_trekk').map((k) => k.args.p_oppskrift_id)).toEqual([DOR.id]);
        expect(S.lagerhistorikk.some((h) => h.oppskriftId === DOR.id)).toBe(false);
        fake.rpc.length = 0;
        await sandbox.produktRettelse(o.id, 'angre', DOR.id, 'Dørbeskyttere');
        expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).toEqual([DOR.id]);
      });

      it('lagt til for hånd etter ankomst på en bil med ekstra utstyr: delene trekkes, uten fakturalinje', async () => {
        const o = ombygg({ ordre_status: 'paabegynt', ...MED_PANORAMA });
        S.lagerhistorikk = trukket(o, 'opp_std', 'opp_501');
        rettelseRpc(o);
        trekkSvar();
        await sandbox.produktRettelse(o.id, 'legg_til', DOR.id, 'Dørbeskyttere', '');
        expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).toEqual([DOR.id]);
        expect(rpcKall('oppdater_ordre_fiken_linje').filter((k) => !bareNummer(k.args.p_produktnummer))).toEqual([]);
      });

      it('en rettelse som angres rører aldri fakturalinjene med en nøkkel som ikke er et nummer', async () => {
        const o = ombygg({ ...MED_PANORAMA, produkt_rettelser: [rett('legg_til', DOR.id), angreAv(DOR.id)] }); // med ekstra utstyr: ingen rad igjen etter angre
        expect(dorRad(sandbox.beregnSkalPaaBilen(o).rader)).toBeUndefined();
        const kall = [];
        const orig = sandbox.oppdaterFikenLinjeForOppskrift;
        sandbox.oppdaterFikenLinjeForOppskrift = async (n, skalStaa) => { kall.push([n, skalStaa]); };
        try { await sandbox.synkProduktliste(o, { tillatAngre: true }); } finally { sandbox.oppdaterFikenLinjeForOppskrift = orig; }
        expect(kall.filter(([n]) => !bareNummer(n))).toEqual([]);
      });

      it('en rad med bare deler legges aldri på fakturaen, heller ikke når den er lagt til for hånd', async () => {
        const o = ombygg({ ...MED_PANORAMA, produkt_rettelser: [rett('legg_til', DOR.id, { navn: 'Dørbeskyttere' })] });
        const kall = [];
        const orig = sandbox.oppdaterFikenLinjeForOppskrift;
        sandbox.oppdaterFikenLinjeForOppskrift = async (n, skalStaa) => { kall.push([n, skalStaa]); };
        try { await sandbox.synkProduktliste(o, { tillatAngre: true }); } finally { sandbox.oppdaterFikenLinjeForOppskrift = orig; }
        expect(kall.filter(([n]) => !bareNummer(n))).toEqual([]);
        expect(kall.filter(([n, s]) => n === '501' && s === true)).toHaveLength(1); // panorama-tillegget får sin vanlige linje
      });

      it('Fakturering: «Står på bilen, men ikke på fakturaen» tar aldri med dørbeskyttere (ingen fakturalinje å savne)', () => {
        const o = ombygg({ kunde: 'TEST Kunde AS', fiken_linjer: [{ produktnummer: '500', antall: 1 }] });
        expect(dorRad(sandbox.beregnSkalPaaBilen(o).rader)).toBeDefined();
        const { grunner } = sandbox.fakturaSjekk(o);
        expect(grunner.map((g) => g.kode)).not.toContain('liste_mangler_paa_faktura');
        expect(JSON.stringify(grunner)).not.toContain('oppskrift_');
      });
    });
  });

  // ── Rettelser etter den uavhengige gjennomgangen 18.11 ─────────────────────────────────────────────────────────

  describe('spørsmålet gjelder bare KIA EV9 (slug-vernet)', () => {
    it('en annen modell med et produkt 502 og en ombyggingsrad får ikke spørsmålet (bare slug skiller)', () => {
      const gls = bil({ merke: 'Mercedes-Benz', modell: 'GLS', ombygging: { nyttKjoretoy: true } });
      const slug = sandbox.produktlisteModell(gls).slug;
      expect(slug).toBeTruthy();
      expect(slug).not.toBe('kia-ev9');
      S.portalProdukter.push({ portal_id: 'g502', type: 'tillegg', modell_slug: slug, fiken_nummer: '502', nummer_status: 'ok', navn: 'Tillegg for 180 graders stoler', app_rolle: null, velges_nar: [] });
      const { rader, spm180 } = sandbox.beregnSkalPaaBilen(gls);
      expect(sandbox.produktlisteModell(gls).produkter.some((p) => p.fiken_nummer === '502')).toBe(true); // forutsetning: modellen HAR 502 i portalen
      expect(rader.some((r) => !r.fjernet && r.rolle === 'ombygging')).toBe(true); // ... og en ombyggingsrad
      expect(spm180).toBeNull();
      const html = sandbox.skalPaaBilenHTML(gls);
      expect(html).not.toContain(SP180);
      expect(html).not.toContain('180 graders stoler:');
    });
  });

  describe('180-svaret «Nei» mot en sjekkliste som sier 180', () => {
    const varselOm = (o) => sandbox.beregnSkalPaaBilen(o).varsler.filter((v) => /180/.test(v));
    const SJEKK = { utstyr_sjekkliste: [{ punkt: 'Tillegg for 180 graders stoler', ok: true }] };

    it('Nei (rettelse) mens sjekklista er huket av gir et varsel med råd om «Endre», også i kortet', () => {
      const o = ombygg({ ...SJEKK, produkt_rettelser: [rett('fjern', '502')] });
      const v = varselOm(o);
      expect(v).toHaveLength(1);
      expect(v[0]).toMatch(/Sjekklista sier «Tillegg for 180 graders stoler».*Nei.*standarddelene.*502.*ikke på fakturaen.*Endre/);
      expect(sandbox.skalPaaBilenHTML(o)).toContain('⚠ Sjekklista sier «Tillegg for 180 graders stoler»');
      // den eldre teksten i sjekklista teller også, og varselet siterer den
      const gammel = ombygg({ utstyr_sjekkliste: [{ punkt: '4-seter bak 180', ok: true }], produkt_rettelser: [rett('fjern', '502')] });
      expect(varselOm(gammel)[0]).toContain('«4-seter bak 180»');
    });

    it('ingen motsigelse, ingen varsel: nei uten sjekkliste, ja med sjekkliste, angre, sjekkliste uten svar, punkt ikke huket av', () => {
      expect(varselOm(ombygg({ produkt_rettelser: [rett('fjern', '502')] }))).toEqual([]);
      expect(varselOm(ombygg({ ...SJEKK, produkt_rettelser: [rett('legg_til', '502')] }))).toEqual([]);
      expect(varselOm(ombygg({ ...SJEKK, produkt_rettelser: [rett('fjern', '502'), angreAv('502')] }))).toEqual([]);
      expect(varselOm(ombygg(SJEKK))).toEqual([]);
      expect(varselOm(ombygg({ utstyr_sjekkliste: [{ punkt: 'Tillegg for 180 graders stoler', ok: false }], produkt_rettelser: [rett('fjern', '502')] }))).toEqual([]);
    });

    it('selve utfallet er uendret: svaret går fortsatt foran sjekklista (standarddelene, 502 ikke på bilen)', () => {
      const { rader, spm180 } = sandbox.beregnSkalPaaBilen(ombygg({ ...SJEKK, produkt_rettelser: [rett('fjern', '502')] }));
      expect(spm180).toMatchObject({ svar: 'nei', kilde: 'rettelse' });
      expect(rader.find((r) => r.nr === '500').oppskrift.id).toBe('opp_std');
      expect(rader.find((r) => r.nr === '502').fjernet).toBe(true);
    });
  });

  describe('dørbeskyttere og «kun ekstrautstyr»', () => {
    const HAND_500 = rett('legg_til', '500', { navn: 'Standard ombygging' });

    it('selv med Standard ombygging lagt til for hånd gir en kun-ordre ingen dørbeskyttere av seg selv', () => {
      const { rader } = sandbox.beregnSkalPaaBilen(bil({ kun_ekstrautstyr: true, produkt_rettelser: [HAND_500] }));
      expect(rader.find((r) => r.nr === '500')).toMatchObject({ kilde: 'manuell', rolle: 'ombygging', fjernet: false }); // forutsetning: ombyggingsraden finnes
      expect(dorRad(rader)).toBeUndefined();
      // samme ordre uten kun-flagget: regelen gir raden (så det er flagget som skiller)
      expect(dorRad(sandbox.beregnSkalPaaBilen(bil({ produkt_rettelser: [HAND_500] })).rader)).toMatchObject({ kilde: 'deler', fjernet: false });
    });

    it('... men en ansatt kan legge dem til for hånd på en kun-ordre, og angre tar dem bort igjen', () => {
      const med = bil({ kun_ekstrautstyr: true, produkt_rettelser: [HAND_500, rett('legg_til', DOR.id, { navn: 'Dørbeskyttere' })] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(med).rader)).toMatchObject({ kilde: 'deler', manuell: true, fjernet: false });
      med.produktRettelser.push(angreAv(DOR.id));
      expect(dorRad(sandbox.beregnSkalPaaBilen(med).rader)).toBeUndefined();
    });

    it('lager: en kun-ordre med ombyggingen lagt til for hånd trekker ikke dørbeskyttere ved ankomst', async () => {
      const o = bil({ kun_ekstrautstyr: true, ordre_status: 'ikke_paabegynt', produkt_rettelser: [HAND_500] });
      trekkSvar();
      await sandbox.synkProduktliste(o);
      expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).not.toContain(DOR.id);
    });
  });

  describe('dørbeskyttere når portalens produktliste ikke er lastet', () => {
    it('ingen dørbeskyttere av seg selv (tvil hindrer), ingen trekk, men håndtilføyelse virker; lastes lista, kommer de', async () => {
      S.portalProdukter = []; // loadFromSupabase setter [] når portal_produkter ikke lot seg hente
      const o = ombygg({ ordre_status: 'ikke_paabegynt' });
      expect(dorRad(sandbox.beregnSkalPaaBilen(o).rader)).toBeUndefined();
      expect(() => sandbox.skalPaaBilenHTML(o)).not.toThrow();
      trekkSvar();
      await sandbox.synkProduktliste(o);
      expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).not.toContain(DOR.id);
      const hand = ombygg({ produkt_rettelser: [rett('legg_til', DOR.id, { navn: 'Dørbeskyttere' })] });
      expect(dorRad(sandbox.beregnSkalPaaBilen(hand).rader)).toMatchObject({ kilde: 'deler', manuell: true });
      S.portalProdukter = PRODUKTER.map((p) => ({ ...p }));
      expect(dorRad(sandbox.beregnSkalPaaBilen(o).rader)).toMatchObject({ kilde: 'deler', fjernet: false });
    });
  });

  describe('«Rett»-menyen for vanlige rader (alle modeller)', () => {
    const id = 'ord_TEST_SPB_MENY2';
    const med = (apneNr, over) => {
      sandbox.skalPaaBilenVeksleRett(id, apneNr);
      try { return sandbox.skalPaaBilenHTML(ombygg({ id, ...over })); } finally { sandbox.skalPaaBilenVeksleRett(id, apneNr); }
    };

    it('aktiv sjekklisterad: «Fjern fra bilen» (fjern, uten navn-argument), ingen «Angre»', () => {
      const html = med('501', MED_PANORAMA);
      expect(html).toContain(`produktRettelse('${id}','fjern','501')">Fjern fra bilen`);
      expect(html).not.toContain('Angre (ta bort igjen)');
      expect(html).not.toContain('Legg tilbake');
    });

    it('fjernet sjekklisterad: «Legg tilbake» er angre (ikke legg_til), uten navn-argument', () => {
      const html = med('501', { ...MED_PANORAMA, produkt_rettelser: [rett('fjern', '501')] });
      expect(html).toContain(`produktRettelse('${id}','angre','501')">Legg tilbake`);
      expect(html).not.toContain('Fjern fra bilen');
      expect(html).not.toContain(`'legg_til','501'`);
    });

    it('manuelt lagt til rad: «Fjern fra bilen» og «Angre (ta bort igjen)» (angre), uten navn-argument', () => {
      const html = med('503', { produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
      expect(html).toContain(`produktRettelse('${id}','fjern','503')">Fjern fra bilen`);
      expect(html).toContain(`produktRettelse('${id}','angre','503')">Angre (ta bort igjen)`);
    });

    it('ombyggingsraden rettes med boksene (ingen Fjern), og en bestilt rad har forklaringen om rabatten', () => {
      const ombyggingsrad = med('500', {});
      expect(ombyggingsrad).toContain('Ombyggingen endres med Nytt/Brukt/Lafinto/Personbil-boksene over.');
      expect(ombyggingsrad).not.toContain('Fjern fra bilen');
      const bestilt = med('503', { portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging' }, { produktnummer: '503', navn: 'Heldekkende gulv' }] });
      expect(bestilt).toContain(`produktRettelse('${id}','fjern','503')">Fjern fra bilen`);
      expect(bestilt).toContain('Linjen i Fakturering har bestillingens rabatt');
    });
  });

  describe('portalstyrte verdier i onclick (backslash, apostrof, linjeskift) og id-attributter', () => {
    // Kjører HVER onclick/oninput slik nettleseren ville (HTML-dekodet, kompilert og kjørt), med stubber for funksjonene den kan kalle.
    // En verdi som bryter ut av JS-strengen gir enten SyntaxError eller kjører koden (alert).
    const dekod = (s) => s.replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    const kjorOnclicks = (html) => {
      const kall = [], alerts = [], feil = [];
      const ctx = vm.createContext({
        produktRettelse: (...a) => kall.push(['produktRettelse', ...a]),
        skalPaaBilenVeksleRett: (...a) => kall.push(['veksleRett', ...a]),
        skalPaaBilenApneSok: (...a) => kall.push(['apneSok', ...a]),
        skalPaaBilenSok: (...a) => kall.push(['sok', ...a]),
        skalPaaBilenLukkSok: () => {},
        alert: (x) => alerts.push(x),
      });
      let antall = 0;
      for (const m of html.matchAll(/ on(?:click|input)="([^"]*)"/g)) {
        antall++;
        const kode = dekod(m[1]).replace(/this\.value/g, "'x'");
        try { vm.runInContext(kode, ctx); } catch (e) { feil.push(`${e.name}: ${e.message} :: ${kode.slice(0, 110)}`); }
      }
      return { kall, alerts, feil, antall };
    };
    const FARLIGE = ['Slutter med bakslash \\', "\\');alert(1);//", 'Linje\nskift\r\nto', `it's "q" & <b>x</b> \\\\ '`, "a'b\\'c"];
    const sammenSlaatt = (s) => s.replace(/[\r\n\u2028\u2029]+/g, ' '); // linjeskift i en verdi blir ett mellomrom (en rå linjeskift er en SyntaksError i en JS-streng)

    it.each(FARLIGE)('spørsmålet (navn og portal-id for 502) og ordre-id: %j kjører riktig og uten kode utenfra', (farlig) => {
      S.portalProdukter = PRODUKTER.map((p) => (p.portal_id === 't502' ? { ...p, navn: farlig, portal_id: farlig } : { ...p }));
      const id = "ord_X\\'" + 'q';
      const html = sandbox.skalPaaBilenHTML(ombygg({ id }));
      const { kall, alerts, feil, antall } = kjorOnclicks(html);
      expect(antall).toBeGreaterThan(2);
      expect(feil).toEqual([]);
      expect(alerts).toEqual([]);
      const forventet = sammenSlaatt(farlig);
      expect(kall).toContainEqual(['produktRettelse', id, 'legg_til', '502', forventet, forventet]);
      expect(kall).toContainEqual(['produktRettelse', id, 'fjern', '502', forventet, forventet]);
      // besvart: «Endre»
      const besvart = kjorOnclicks(sandbox.skalPaaBilenHTML(ombygg({ id, produkt_rettelser: [rett('legg_til', '502')] })));
      expect(besvart.feil).toEqual([]);
      expect(besvart.alerts).toEqual([]);
      expect(besvart.kall).toContainEqual(['produktRettelse', id, 'fjern', '502', forventet, forventet]);
    });

    it.each(FARLIGE)('«+ Legg til utstyr»-treff (nummer, navn og portal-id): %j', (farlig) => {
      S.portalProdukter = PRODUKTER.map((p) => (p.portal_id === 'v503' ? { ...p, navn: 'Heldekkende ' + farlig, portal_id: farlig } : { ...p }));
      const id = 'ord_TEST_SPB_TREFF';
      const o = ombygg({ id });
      sandbox.skalPaaBilenApneSok(id);
      try {
        sandbox.skalPaaBilenSok(id, '503');
        const { kall, alerts, feil } = kjorOnclicks(sandbox.skalPaaBilenHTML(o));
        expect(feil).toEqual([]);
        expect(alerts).toEqual([]);
        expect(kall).toContainEqual(['produktRettelse', id, 'legg_til', '503', sammenSlaatt('Heldekkende ' + farlig), sammenSlaatt(farlig)]);
      } finally { sandbox.skalPaaBilenLukkSok(); }
    });

    it('produktnummer fra en bestilling (r.nr) i «Rett»-menyen: også med bakstrek og apostrof', () => {
      const id = 'ord_TEST_SPB_NR';
      const nrFarlig = "5'0\\";
      const o = ombygg({ id, portal_linjer: [{ produktnummer: '500', navn: 'Standard ombygging' }, { produktnummer: nrFarlig, navn: 'Rar linje' }] });
      sandbox.skalPaaBilenVeksleRett(id, nrFarlig);
      try {
        const { kall, alerts, feil } = kjorOnclicks(sandbox.skalPaaBilenHTML(o));
        expect(feil).toEqual([]);
        expect(alerts).toEqual([]);
        expect(kall).toContainEqual(['produktRettelse', id, 'fjern', nrFarlig]);
        expect(kall).toContainEqual(['veksleRett', id, nrFarlig]);
      } finally { sandbox.skalPaaBilenVeksleRett(id, nrFarlig); }
    });

    it('portal-id og ordre-id er escapet i både onclick og id-attributtet (ubesvart og besvart spørsmål)', () => {
      S.portalProdukter = PRODUKTER.map((p) => (p.portal_id === 't502' ? { ...p, portal_id: "t5'02<img src=x onerror=alert(1)>" } : { ...p }));
      const id = 'ord_"<i>x';
      for (const over of [{}, { produkt_rettelser: [rett('legg_til', '502')] }]) {
        const html = sandbox.skalPaaBilenHTML(ombygg({ id, ...over }));
        expect(html).not.toContain('<img');
        expect(html).not.toContain('<i>');
        expect(html).toContain('id="spm180_ord_&quot;&lt;i>x"');
        expect(html).toContain("t5\\'02&lt;img src=x onerror=alert(1)>");
        expect(html).toContain("produktRettelse('ord_&quot;&lt;i>x',");
      }
    });
  });

  describe('rester fra en gammel klient: fakturalinje med en oppskrifts-id', () => {
    const REST = { produktnummer: DOR.id, antall: 1 };

    it('synkProduktliste fjerner linjen (bare den) via oppdater_ordre_fiken_linje, uten å røre vanlige linjer', async () => {
      const o = ombygg({ fiken_linjer: [{ produktnummer: '500', antall: 1 }, REST] });
      await sandbox.synkProduktliste(o);
      expect(rpcKall('oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, k.args.p_linje])).toEqual([[DOR.id, null]]);
    });

    it('ingen rester: ingen ekstra kall; og alle slike linjer fjernes (flere oppskrifts-id-er)', async () => {
      await sandbox.synkProduktliste(ombygg({ fiken_linjer: [{ produktnummer: '500', antall: 1 }] }));
      expect(rpcKall('oppdater_ordre_fiken_linje')).toEqual([]);
      await sandbox.synkProduktliste(ombygg({ fiken_linjer: [REST, { produktnummer: 'oppskrift_1790236543999', antall: 1 }] }));
      expect(rpcKall('oppdater_ordre_fiken_linje').map((k) => k.args.p_produktnummer).sort()).toEqual([DOR.id, 'oppskrift_1790236543999']);
    });

    it('Fakturering: en slik linje gir en RØD grunn (kladden lages ikke), og fakturerViaFiken stopper før Fiken kalles', async () => {
      const o = ombygg({ kunde: 'TEST Kunde AS', fiken_linjer: [{ produktnummer: '500', antall: 1 }, REST] });
      const sjekk = sandbox.fakturaSjekk(o);
      expect(sjekk.niva).toBe('rod');
      expect(sjekk.grunner.find((g) => g.kode === 'oppskrift_id_paa_faktura').tekst).toContain(DOR.id);
      const toast = [];
      let kalt = 0;
      const orig = sandbox.kallFikenFakturer;
      sandbox.visToast = (t) => toast.push(t);
      sandbox.kallFikenFakturer = async () => { kalt++; return 'ok'; };
      try { await sandbox.fakturerViaFiken(o.id); } finally { sandbox.kallFikenFakturer = orig; }
      expect(kalt).toBe(0);
      expect(toast.join(' ')).toContain('oppskrifts-id');
      // uten slik linje: ingen slik grunn
      const ren = ombygg({ kunde: 'TEST Kunde AS', fiken_linjer: [{ produktnummer: '500', antall: 1 }] });
      expect(sandbox.fakturaSjekk(ren).grunner.map((g) => g.kode)).not.toContain('oppskrift_id_paa_faktura');
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// «Utstyr - Skal ha etter visning» følger «Skal på bilen» (Henrik 27.11.2026: «navnet på de ulike produktene bli kopiert inn i utstyr skal ha
// etter visning»). Alle aktive rader unntatt selve ombyggingen (rolle satt), med «× N» når antall > 1. Hånd-tekst røres aldri.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
describe('«Skal ha etter visning» følger «Skal på bilen»', () => {
  // Synken skriver med en MÅLRETTET update av bare kolonnen `utstyr` (aldri full save(), gjennomgangen 27.11). `kall` er hver slik update;
  // `kall.length` er antallet lagringer. `saveKall` skal alltid være 0. `svarUpdate` avgjør svaret (kan være et løfte testen selv løser).
  let kall, svarUpdate, saveKall, omtegninger, ektSave, ektBuild, ektAktiv, ektToast, toaster;
  beforeEach(() => {
    kall = []; saveKall = 0; omtegninger = 0; toaster = [];
    svarUpdate = () => ({ data: null, error: null });
    ektSave = sandbox.save; ektBuild = sandbox.buildOrdreDetail; ektAktiv = sandbox.document.activeElement; ektToast = sandbox.visToast;
    sandbox.save = () => { saveKall++; };
    sandbox.visToast = (t) => { toaster.push(t); };
    sandbox.buildOrdreDetail = () => { omtegninger++; };
    const ektFrom = fake.db.from;
    fake.db.from = (t) => (t === 'ordrer'
      ? { update: (p) => ({ eq: (k, v) => { kall.push({ p: JSON.parse(JSON.stringify(p)), k, v }); return Promise.resolve(svarUpdate({ p, k, v })); } }) }
      : ektFrom(t));
    S.lagerOppskrifter = [...OPPSKRIFTER.map((r) => ({ ...r })), { ...DOR }];
    S.lagervarer.push({ id: 'vare_T4', navn: 'TEST Dørbeskytter', antall: 10, enhet: 'stk' });
  });
  afterEach(() => {
    expect(saveKall).toBe(0); // synken gjør aldri en full save()
    sandbox.save = ektSave; sandbox.buildOrdreDetail = ektBuild; sandbox.document.activeElement = ektAktiv; sandbox.visToast = ektToast;
  });
  const synk = (o) => sandbox.synkProduktliste(o);
  const skalHa = (o) => o.utstyr.skalHa;
  const UTEN_PANORAMA = { utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: false }] };
  const medPanorama = () => ({ utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
  // En aktiv rad for samme produkt (501 Takluke) som medPanorama(), men kilde 'manuell' i stedet for 'sjekkliste' - brukes i tester som bare
  // trenger ETT aktivt produkt å synke tekst for, uavhengig av sjekkliste-unntaket under (7.12.2026).
  const medTakluke = () => ({ produkt_rettelser: [rett('legg_til', '501', { navn: 'Takluke' })] });

  // Rettet 7.12.2026 (Henrik, sak funnet via Autostrada Kongsberg AS): «valget er riktig, men de skal ikke stå i utstyr etter visning» - et
  // sjekklistepunkt («Har ved ankomst») som utløser et produkt på «Skal på bilen» sier at BILEN HAR noe fra fabrikk (f.eks. fabrikktakluke), ikke
  // at KUNDEN skal ha noe ekstra etter visningen - de to ble tidligere blandet sammen i samme fritekstfelt. Produktet står fortsatt urørt på
  // «Skal på bilen» (styrer lager og faktura som før, se egen test under).
  // Rettet 16.12.2026 (Henrik: «står det ikke 501 i utstyr etter visning på kia ev9»): EV9s Panorama glasstak (501/Takluke) er en
  // NAVNGITT UNNTAK fra 7.12-regelen under (en egen, eldre avgjørelse fra 2026-09-24, FØR «Skal på bilen» fantes - se js/ansatte-
  // utstyr.js: «må fortsatt havne i utstyr - skal ha etter visning både der og i fiken») - den SKAL stå i «Skal ha etter visning»,
  // ulikt alle andre modellers sjekkliste-styrte produkter (se testen rett under, med GLS, som fortsatt følger 7.12-regelen).
  it('EV9s Panorama glasstak (501/Takluke) er unntatt 7.12-regelen: kommer BÅDE på «Skal på bilen» OG i «Skal ha etter visning»', async () => {
    const o = bil({ ...medPanorama(), utstyr: { skalHa: '' } });
    expect(sandbox.beregnSkalPaaBilen(o).rader).toContainEqual(expect.objectContaining({ nr: '501', navn: 'Takluke', kilde: 'sjekkliste' }));
    await synk(o);
    expect(skalHa(o)).toBe('Takluke');
    expect(o.utstyr.skalHaAuto).toEqual(['Takluke']);
    o.utstyrSjekkliste[0].ok = false;
    await synk(o);
    expect(skalHa(o)).toBe(''); // hukes av igjen: linjen fjernes som enhver annen automatisk linje
    expect(o.utstyr.skalHaAuto).toEqual([]);
  });

  // Den generelle 7.12-regelen (Autostrada Kongsberg AS/Mercedes-Benz Geländewagen): et sjekklistepunkt sier at BILEN HAR noe fra
  // fabrikk (f.eks. fabrikk-airbag), ikke at KUNDEN skal ha noe ekstra etter visningen. Gjelder fortsatt for alle andre modeller/
  // produkter enn EV9s 501 - testet her med GLS sin «Airbag» (402), som i den ekte databasen (ingen portalProdukter-rad for GLS i
  // den delte fixturen øverst i fila, så den legges til lokalt).
  it('andre modellers sjekklistepunkt (f.eks. GLS Airbag 402): kommer på «Skal på bilen», men ALDRI inn i «Skal ha etter visning»', async () => {
    S.portalProdukter.push({ portal_id: 't402', type: 'tillegg', modell_slug: 'mercedes-gls', fiken_nummer: '402', nummer_status: 'ok', navn: 'Airbag 2. seterad', app_rolle: null, velges_nar: ['Airbag'] });
    const o = bil({ merke: 'Mercedes-Benz', modell: 'GLS', utstyr_sjekkliste: [{ punkt: 'Airbag', ok: true }], utstyr: { skalHa: '' } });
    expect(sandbox.beregnSkalPaaBilen(o).rader).toContainEqual(expect.objectContaining({ nr: '402', kilde: 'sjekkliste' }));
    await synk(o);
    expect(skalHa(o)).toBe('');
    expect(o.utstyr).not.toHaveProperty('skalHaAuto');
    expect(kall.length).toBe(0); // ingenting å lagre i utstyr-feltet
  });

  it('sjekklistepunktet (EV9 Panorama) trekker lager og legger fakturalinjen som før, uendret av unntaket over', async () => {
    const o = bil({ ...medPanorama(), ordre_status: 'ikke_paabegynt', utstyr: { skalHa: '' } });
    fake.svar.lager_trekk_oppskrift = () => ({ data: { batchId: 'batch_TEST', ikkeFunnet: 0 }, error: null });
    await synk(o);
    expect(skalHa(o)).toBe('Takluke');
    expect(fake.rpc.some((k) => k.navn === 'lager_trekk_oppskrift')).toBe(true);
    expect(fake.rpc.filter((k) => k.navn === 'oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, !!k.args.p_linje])).toEqual([['501', true]]);
  });

  it('ombyggingsraden (Nytt/Brukt, Personbil) kommer aldri inn; dørbeskyttere (KIA EV9) gjør det', async () => {
    const o = bil({ ombygging: { nyttKjoretoy: true, personbil: true }, utstyr: { skalHa: '' } });
    const rader = sandbox.beregnSkalPaaBilen(o).rader;
    expect(rader.some((r) => r.rolle === 'ombygging')).toBe(true);
    expect(rader.some((r) => r.rolle === 'personbil')).toBe(true);
    await synk(o);
    expect(skalHa(o)).toBe('Dørbeskyttere');
  });

  it('Lafinto, en bestilt ombyggingsvariant (rolle satt), en fjernet rad og en sjekkliste-rad kommer aldri inn', () => {
    const linjer = sandbox.skalHaOnskedeLinjer([
      { nr: '2401', navn: 'Lafinto', kilde: 'ombygging', rolle: 'lafinto' },
      { nr: '500', navn: 'Standard ombygging', kilde: 'bestilling', rolle: 'ombygging' },
      { nr: '503', navn: 'Heldekkende   gulv', kilde: 'bestilling', rolle: null },
      { nr: '504', navn: 'Borte', kilde: 'manuell', rolle: null, fjernet: true },
      { nr: 'x', navn: 'Ombygging uten rolle', kilde: 'ombygging', rolle: null },
      { nr: '501', navn: 'Takluke', kilde: 'sjekkliste', rolle: null },
      { nr: '503', navn: 'Heldekkende gulv', kilde: 'manuell', rolle: null },
    ]);
    expect(linjer).toEqual(['Heldekkende gulv']);
  });

  it('rettelse legg_til gir linjen, fjern tar den bort igjen', async () => {
    const o = bil({ utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
    await synk(o);
    expect(skalHa(o)).toBe('Heldekkende gulv');
    o.produktRettelser = [...o.produktRettelser, rett('fjern', '503')];
    await synk(o);
    expect(skalHa(o)).toBe('');
  });

  it('bestilling (portal og e-post) kommer inn, med antall når antall > 1; ombyggingsvarianten i bestillingen gjør det ikke', async () => {
    const o = bil({ utstyr: { skalHa: '' }, portal_linjer: [
      { produktnummer: '500', navn: 'Standard ombygging', rabatt_prosent: 20 },
      { produktnummer: '503', navn: 'Heldekkende gulv', kilde: 'epost', antall: 2 },
      { produktnummer: '501', navn: 'Takluke', rabatt_prosent: 10 },
    ] });
    await synk(o);
    expect(skalHa(o).split('\n')).toEqual(['Heldekkende gulv × 2', 'Takluke']);
  });

  it('hånd-tekst forsvinner aldri og endres aldri, heller ikke en hånd-linje med samme tekst som et produkt', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: 'Hengerfeste avtalt\nTakluke\n  Ring kunden  ' } });
    await synk(o);
    expect(skalHa(o)).toBe('Hengerfeste avtalt\nTakluke\n  Ring kunden  '); // ingenting endret: «Takluke» sto der for hånd
    expect(kall.length).toBe(0);
    o.produktRettelser = [...o.produktRettelser, rett('legg_til', '503', { navn: 'Heldekkende gulv' })];
    await synk(o);
    expect(skalHa(o)).toBe('Hengerfeste avtalt\nTakluke\nRing kunden\nHeldekkende gulv');
    o.produktRettelser = [...o.produktRettelser, rett('fjern', '503')];
    await synk(o);
    expect(skalHa(o)).toBe('Hengerfeste avtalt\nTakluke\nRing kunden');
  });

  it('en automatisk linje som er slettet for hånd legges ikke inn igjen (før produktet har vært borte og kommer tilbake)', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: '' } });
    await synk(o);
    o.utstyr.skalHa = ''; // slettet i tekstfeltet
    await synk(o);
    await synk(o);
    expect(skalHa(o)).toBe('');
    o.produktRettelser = [rett('fjern', '501')]; await synk(o); // produktet borte fra «Skal på bilen»
    o.produktRettelser = [rett('legg_til', '501', { navn: 'Takluke' })]; await synk(o); // kommer tilbake: behandles som nytt, legges inn igjen
    expect(skalHa(o)).toBe('Takluke');
  });

  it('bekreftelsen nullstilles når synken endrer teksten (og detaljen tegnes på nytt), men ikke når ingenting endret seg', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: '', skalHaBekreftet: true } });
    await synk(o);
    expect(o.utstyr.skalHaBekreftet).toBe(false);
    expect(omtegninger).toBe(1);
    o.utstyr.skalHaBekreftet = true;
    await synk(o);
    await synk(o);
    expect(o.utstyr.skalHaBekreftet).toBe(true);
    expect(omtegninger).toBe(1);
    expect(kall.length).toBe(1);
  });

  it('gjeninntreden: buildOrdreDetail -> renderOrdreLagerbruk -> synkProduktliste finner ingen ny endring (ingen løkke, én lagring)', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: 'For hånd', skalHaBekreftet: true } });
    let indreRunder = 0;
    const ektSynkSkalHa = sandbox.synkSkalHaFraProduktliste;
    sandbox.synkSkalHaFraProduktliste = (...a) => { indreRunder++; return ektSynkSkalHa(...a); };
    sandbox.buildOrdreDetail = () => { omtegninger++; if (omtegninger > 5) throw new Error('løkke'); sandbox.renderOrdreLagerbruk(); };
    try {
      await synk(o);
      for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    } finally { sandbox.synkSkalHaFraProduktliste = ektSynkSkalHa; }
    expect(indreRunder).toBe(2); // den ytre runden og runden fra omtegningen
    expect(omtegninger).toBe(1);
    expect(kall.length).toBe(1);
    expect(skalHa(o)).toBe('For hånd\nTakluke');
    expect(o.utstyr.skalHaBekreftet).toBe(false);
  });

  it('skriver ikke mens noen står i tekstfeltet (ulagret skriving går ikke tapt), og fyller feltet når det er sluppet', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: '' } });
    sandbox.document.activeElement = sandbox.document.getElementById('skalHaInput_' + o.id);
    await synk(o);
    expect(skalHa(o)).toBe('');
    expect(kall.length).toBe(0);
    sandbox.document.activeElement = ektAktiv;
    await synk(o);
    expect(skalHa(o)).toBe('Takluke');
    expect(sandbox.document.getElementById('skalHaInput_' + o.id).value).toBe('Takluke');
  });

  it('en GAMMEL ordre eller leveranse (fra før PRODUKTLISTE_FRA) røres ikke, en ny leveranse følger lista (via synkProduktliste, den ekte inngangen)', async () => {
    // Kontroll: med porten «på» ville samme gamle ordre fått Takluke (beviser at testen under faktisk avhenger av porten).
    const kontroll = bil({ ...medTakluke(), created_at: '2026-11-10T08:00:00Z', utstyr: { skalHa: 'Gammel tekst' } });
    await synk(kontroll);
    expect(skalHa(kontroll)).toBe('Gammel tekst\nTakluke');
    kall.length = 0;
    sandbox.erNyProduktliste = EKTE_GATE;
    const gammel = bil({ ...medTakluke(), created_at: '2026-11-10T08:00:00Z', utstyr: { skalHa: 'Gammel tekst' } });
    await synk(gammel);
    expect(skalHa(gammel)).toBe('Gammel tekst');
    expect(gammel.utstyr).not.toHaveProperty('skalHaAuto');
    const gammelLev = bil({ ordretype: 'leveranse', leveranse: { merking: 'TEST' }, created_at: '2026-11-10T08:00:00Z', utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '501', { navn: 'Takluke' })] });
    await synk(gammelLev);
    expect(skalHa(gammelLev)).toBe('');
    expect(gammelLev.utstyr).not.toHaveProperty('skalHaAuto');
    expect(kall.length).toBe(0);
    // Leveranse etter porten (10.12.2026): «Skal ha etter visning» synkes som for en bil, uten eget unntak.
    const lev = bil({ ordretype: 'leveranse', leveranse: { merking: 'TEST' }, utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '501', { navn: 'Takluke' })] });
    await synk(lev);
    expect(skalHa(lev)).toBe('Takluke');
    expect(lev.utstyr.skalHaAuto).toEqual(['Takluke']);
    expect(kall.length).toBe(1);
  });

  it('skriver med en målrettet update av bare `utstyr` på riktig ordre, markert i ignorerRealtimeFor, aldri save()', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: 'For hånd', hengerfeste: 'nei' } });
    await synk(o);
    expect(kall).toHaveLength(1);
    expect(Object.keys(kall[0].p)).toEqual(['utstyr']);
    expect(kall[0]).toMatchObject({ k: 'id', v: o.id, p: { utstyr: { skalHa: 'For hånd\nTakluke', skalHaAuto: ['Takluke'], hengerfeste: 'nei' } } });
    expect(app.kjor(`ignorerRealtimeFor.has(${JSON.stringify(o.id)})`)).toBe(true);
  });

  it('feilet skriving: minnet er urørt, én beskjed, og neste synk prøver igjen (og lykkes)', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: '', skalHaBekreftet: true } });
    svarUpdate = () => ({ data: null, error: { message: 'TEST nettfeil' } });
    await synk(o);
    expect(kall).toHaveLength(1);
    expect(skalHa(o)).toBe('');
    expect(o.utstyr).not.toHaveProperty('skalHaAuto');
    expect(o.utstyr.skalHaBekreftet).toBe(true);
    expect(omtegninger).toBe(0);
    expect(toaster).toEqual(['Kunne ikke lagre utstyrslista: TEST nettfeil']);
    await synk(o); // feiler igjen: ingen ny beskjed
    expect(kall).toHaveLength(2);
    expect(toaster).toHaveLength(1);
    svarUpdate = () => ({ data: null, error: null });
    await synk(o);
    expect(kall).toHaveLength(3);
    expect(skalHa(o)).toBe('Takluke');
    expect(o.utstyr.skalHaAuto).toEqual(['Takluke']);
    expect(o.utstyr.skalHaBekreftet).toBe(false);
    expect(omtegninger).toBe(1);
  });

  it('et unntak fra db stopper ikke resten av synkProduktliste (lagertrekket kjører fortsatt)', async () => {
    const o = bil({ ...medTakluke(), ordre_status: 'ikke_paabegynt', utstyr: { skalHa: '' } });
    svarUpdate = () => { throw new Error('TEST kastet'); };
    await synk(o);
    expect(skalHa(o)).toBe('');
    expect(fake.rpc.some((k) => k.navn === 'lager_trekk_oppskrift')).toBe(true);
  });

  it('to synk-er av samme ordre samtidig: høyst én skriving om gangen, og den siste tilstanden blir lagret til slutt', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: '' } });
    const ventende = []; let iGang = 0; let maks = 0;
    svarUpdate = () => { iGang++; maks = Math.max(maks, iGang); return new Promise((r) => { ventende.push(() => { iGang--; r({ data: null, error: null }); }); }); };
    const tikk = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
    const forste = synk(o);
    await tikk(3);
    expect(kall).toHaveLength(1);
    // Mens den første skrivingen henger: en rettelse legger til 503, og en ny synk kjører.
    o.produktRettelser = [...o.produktRettelser, rett('legg_til', '503', { navn: 'Heldekkende gulv' })];
    const andre = synk(o);
    await tikk(3);
    expect(kall).toHaveLength(1); // den andre sender ikke en update ved siden av (ordren er merket for en ny runde)
    ventende.shift()();
    await tikk(5);
    expect(kall).toHaveLength(2);
    ventende.shift()();
    await forste; await andre;
    expect(maks).toBe(1);
    expect(kall[1].p.utstyr.skalHa).toBe('Takluke\nHeldekkende gulv');
    expect(skalHa(o)).toBe('Takluke\nHeldekkende gulv');
    expect(o.utstyr.skalHaAuto).toEqual(['Takluke', 'Heldekkende gulv']);
  });

  it('teksten endres lokalt mens skrivingen går: minnet overskrives ikke, og en ny runde tar med den nye teksten', async () => {
    const o = bil({ ...medTakluke(), utstyr: { skalHa: '' } });
    const ventende = [];
    svarUpdate = () => new Promise((r) => { ventende.push(() => r({ data: null, error: null })); });
    const tikk = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
    const p = synk(o);
    await tikk(3);
    o.utstyr.skalHa = 'Skrevet nå';
    ventende.shift()();
    await tikk(5);
    expect(skalHa(o)).toBe('Skrevet nå'); // ikke overskrevet med 'Takluke' fra første skriving
    ventende.shift()();
    await p;
    expect(kall).toHaveLength(2);
    expect(skalHa(o)).toBe('Skrevet nå\nTakluke');
    expect(o.utstyr.skalHaAuto).toEqual(['Takluke']);
  });

  it('et produkt uten navn (navnet blir produktnummeret) kopieres aldri inn: en tall-linje ville blitt lest som fakturalinje', async () => {
    expect(sandbox.skalHaOnskedeLinjer([{ nr: '599', navn: '599', kilde: 'manuell' }, { nr: '598', navn: ' 598 ', kilde: 'manuell' }, { nr: '597', navn: '597 Hylle', kilde: 'manuell' }])).toEqual(['597 Hylle']);
    const o = bil({ utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '599')] });
    expect(sandbox.beregnSkalPaaBilen(o).rader.find((r) => r.nr === '599').navn).toBe('599');
    await synk(o);
    expect(skalHa(o)).toBe('');
    expect(kall).toHaveLength(0);
  });

  it('ingen endring i lista = ingen lagring (vanlig opptegning)', async () => {
    const o = bil({ ...UTEN_PANORAMA, utstyr: { skalHa: 'Noe' } });
    await synk(o); await synk(o);
    expect(kall.length).toBe(0);
    expect(skalHa(o)).toBe('Noe');
  });
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// Den målrettede utstyr-skrivingen og save()-køen (_saveKo i core.js) (27.11, den uavhengige gjennomgangen): toggleUtstyrPunkt og sfOmbygging kaller
// save(id) og RETT etter synkProduktliste i samme synkrone blokk. save() sender raden med den GAMLE utstyr-verdien med en gang; landet den ETTER den
// målrettede skrivingen, sto den gamle verdien igjen i databasen. Her med den EKTE save()/sendLagring og en falsk database der testen selv bestemmer
// rekkefølgen svarene lander i, alltid den verste: står både en update og en upsert ute, lander update-en først. Testen sjekker SLUTTRESULTATET i den
// falske databasen, ikke bare at en ekstra save() ble kalt.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
describe('«Skal ha»-skrivingen koordineres med save()-køen (ingen gammel utstyr-verdi lander sist)', () => {
  let dbRad, ute, landet, ektToast;
  const kopi = (x) => JSON.parse(JSON.stringify(x));
  const tikk = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
  beforeEach(() => {
    ute = []; landet = [];
    ektToast = sandbox.visToast;
    const ektFrom = fake.db.from;
    // Hver forespørsel tar en kopi av innholdet NÅR den sendes (som supabase-js, som serialiserer ved sending), og endrer dbRad først når den lander.
    const send = (type, utstyr) => new Promise((ok) => { const sendt = kopi(utstyr); ute.push({ type, utstyr: sendt, land: () => { dbRad.utstyr = kopi(sendt); landet.push(type); ok({ data: null, error: null }); } }); });
    fake.db.from = (t) => (t === 'ordrer'
      ? {
        upsert: (p) => send('upsert', p.utstyr),
        update: (p) => ({ eq: () => send('update', p.utstyr) }),
      }
      : ektFrom(t));
  });
  // Lander det som fortsatt er ute (en test som feiler midt i skal ikke la en skriving henge og smitte neste test).
  afterEach(async () => { sandbox.visToast = ektToast; try { await landAlt(); } catch { /* rydding */ } });
  // Lander alt som er ute, én om gangen, i verste rekkefølge (update før upsert), til ingenting er ute lenger.
  async function landAlt() {
    for (let runde = 0; runde < 50; runde++) {
      await tikk();
      if (!ute.length) return;
      const i = ute.findIndex((x) => x.type === 'update');
      ute.splice(i >= 0 ? i : 0, 1)[0].land();
    }
    throw new Error('landet aldri ferdig');
  }
  const start = (over) => {
    const o = bil({ utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: false }], ...over });
    dbRad = { utstyr: kopi(o.utstyr) };
    return o;
  };

  // Rettet 16.12.2026: EV9s Panorama glasstak (501) er unntatt 7.12-regelen (se describe «Skal ha etter visning» følger «Skal på
  // bilen»), så toggleUtstyrPunkt SKAL nå ende med en målrettet «Skal ha»-skriving også, etter at sjekkliste-lagringen (upsert) er
  // landet (synkSkalHaFraProduktliste venter på den via save()-køen, se koordineringen over).
  it('toggleUtstyrPunkt (sjekklistepunkt, EV9 Panorama): legger Takluke på «Skal på bilen» OG i «Skal ha etter visning»', async () => {
    const o = start({ utstyr: { skalHa: 'For hånd', skalHaBekreftet: true } });
    sandbox.toggleUtstyrPunkt(o.id, 0); // huker av Panorama glasstak: Takluke kommer på «Skal på bilen»-lista
    expect(sandbox.beregnSkalPaaBilen(o).rader).toContainEqual(expect.objectContaining({ nr: '501', kilde: 'sjekkliste' }));
    expect(ute.map((x) => x.type)).toEqual(['upsert']); // sjekkliste-lagringen sendes synkront; «Skal ha»-skrivingen venter på den
    expect(ute[0].utstyr.skalHa).toBe('For hånd');
    await landAlt();
    expect(o.utstyr.skalHa).toBe('For hånd\nTakluke'); // kopiert inn etter at sjekkliste-lagringen landet
    expect(dbRad.utstyr.skalHa).toBe('For hånd\nTakluke');
    expect(dbRad.utstyr.skalHaBekreftet).toBe(false); // «Skal ha» endret seg => bekreftelsen nullstilles
    expect(landet).toEqual(['upsert', 'update']);
  });

  it('save(id) og synk i samme synkrone blokk, uten noe annet databasekall imellom: den målrettede skrivingen venter på lagringen', async () => {
    const o = start({ utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
    // Fakturalinjen for 503 finnes allerede: synkProduktliste har ingen RPC å vente på før «Skal ha»-synken.
    o.fikenLinjer = [{ id: 'l1', produktnummer: '503', antall: 1 }];
    const rpcFor = fake.rpc.length;
    sandbox.save(o.id);
    const p = sandbox.synkSkalHaFraProduktliste(o, sandbox.beregnSkalPaaBilen(o).rader);
    expect(ute.map((x) => x.type)).toEqual(['upsert']); // update-en er IKKE sendt ved siden av lagringen
    expect(ute[0].utstyr.skalHa).toBe(''); // lagringen bar den gamle verdien
    await landAlt();
    expect(await p).toBe(true);
    expect(landet).toEqual(['upsert', 'update']);
    expect(dbRad.utstyr.skalHa).toBe('Heldekkende gulv');
    expect(dbRad.utstyr.skalHaAuto).toEqual(['Heldekkende gulv']);
    expect(fake.rpc.length).toBe(rpcFor);
  });

  it('save(id) kalt MENS den målrettede skrivingen er ute: én ekstra save() fra minnet retter opp, og databasen ender med den nye verdien', async () => {
    const o = start({ utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
    o.fikenLinjer = [{ id: 'l1', produktnummer: '503', antall: 1 }];
    const p = sandbox.synkSkalHaFraProduktliste(o, sandbox.beregnSkalPaaBilen(o).rader);
    expect(ute.map((x) => x.type)).toEqual(['update']);
    o.utstyr.hengerfeste = 'hengerfeste';
    sandbox.save(o.id); // f.eks. et annet utstyrsfelt som lagres: sendes med en gang med den gamle «Skal ha»
    expect(ute.map((x) => x.type)).toEqual(['update', 'upsert']);
    expect(ute[1].utstyr.skalHa).toBe('');
    await landAlt();
    await p;
    expect(landet).toEqual(['update', 'upsert', 'upsert']); // den gamle lagringen landet sist av de to, så kom oppryddingen
    expect(dbRad.utstyr.skalHa).toBe('Heldekkende gulv');
    expect(dbRad.utstyr.skalHaAuto).toEqual(['Heldekkende gulv']);
    expect(dbRad.utstyr.hengerfeste).toBe('hengerfeste');
  });

  it('ingen lagring av ordren i nærheten (det vanlige): bare den målrettede skrivingen, ingen ekstra save()', async () => {
    const o = start({ utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
    o.fikenLinjer = [{ id: 'l1', produktnummer: '503', antall: 1 }];
    const p = sandbox.synkSkalHaFraProduktliste(o, sandbox.beregnSkalPaaBilen(o).rader);
    await landAlt();
    expect(await p).toBe(true);
    expect(landet).toEqual(['update']);
    expect(dbRad.utstyr.skalHa).toBe('Heldekkende gulv');
  });

  it('teksten endres for hånd (su: save) mens skrivingen er ute: databasen ender med hånd-teksten pluss produktet', async () => {
    const o = start({ utstyr: { skalHa: '' }, produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] });
    o.fikenLinjer = [{ id: 'l1', produktnummer: '503', antall: 1 }];
    const p = sandbox.synkSkalHaFraProduktliste(o, sandbox.beregnSkalPaaBilen(o).rader);
    sandbox.su(o.id, 'skalHa', 'Skrevet nå');
    await landAlt();
    await p;
    expect(o.utstyr.skalHa).toBe('Skrevet nå\nHeldekkende gulv');
    expect(dbRad.utstyr.skalHa).toBe('Skrevet nå\nHeldekkende gulv');
    expect(dbRad.utstyr.skalHaAuto).toEqual(['Heldekkende gulv']);
  });
});

// Leveranser (ordretype 'leveranse', Henrik 10.12.2026: «Bytt likevel, du registrerer manglende produkter i portalen etterpå») bruker «Skal på bilen».
// En leveranse har aldri Ombygging-kortet eller «Har ved ankomst», og dbToOrdre gir standardverdiene: lista starter tom og fylles med «+ Legg til
// utstyr»/«Rett». Leveransens status er aldri «På vei», så den regnes som ankommet (delene trekkes med en gang).
describe('leveranse bruker Skal på bilen', () => {
  const lev = (over = {}) => bil({ ordretype: 'leveranse', ordre_status: 'under_arbeid', leveranse: { merking: 'TEST leveranse' }, ...over });
  beforeEach(() => {
    S.lagerOppskrifter = [...OPPSKRIFTER.map((r) => ({ ...r })), { ...DOR }];
    S.lagervarer.push({ id: 'vare_T4', navn: 'TEST Dørbeskytter', antall: 10, enhet: 'stk' });
  });
  afterEach(() => { sandbox.skalPaaBilenLukkSok(); });

  it('en ny leveranse slik databasen gir den: tom liste (ingen ombygging-, sjekkliste- eller deler-rad), ingen varsler, ingen 180-spørsmål', () => {
    const o = lev();
    expect(sandbox.erLeveranse(o)).toBe(true);
    expect(o.ombygging).toEqual({ nyttKjoretoy: false, bruktKjoretoy: false, lafinto: false, personbil: false }); // dbToOrdre sin standard
    expect(o.utstyrSjekkliste).toEqual([]);
    expect(sandbox.beregnSkalPaaBilen(o)).toMatchObject({ rader: [], varsler: [], bestilt: false, spm180: null });
    // Slik produksjonen faktisk har raden (ombygging lagret med alle fire false, tom sjekkliste): fortsatt tom.
    const somIProd = lev({ ombygging: { nyttKjoretoy: false, bruktKjoretoy: false, lafinto: false, personbil: false }, utstyr_sjekkliste: [] });
    expect(sandbox.beregnSkalPaaBilen(somIProd).rader).toEqual([]);
    const html = sandbox.skalPaaBilenHTML(o);
    expect(html).toContain('Ingenting valgt ennå. Legg til utstyret med «+ Legg til utstyr».');
    expect(html).not.toContain('Huk av Nytt/Brukt');
    expect(html).not.toContain('Delene trekkes fra lageret når bilen settes til'); // under_arbeid regnes som ankommet
  });

  it('tomheten er en datatilstand, ikke en kodegaranti: beregnSkalPaaBilen har ingen egen leveranse-sjekk og leser o.ombygging/sjekklista som for en bil', () => {
    // Kan ikke skje i appen (leveransen har ingen Ombygging-boks eller sjekkliste, og 0 av 3 leveranser i produksjonen hadde noe der 10.12.2026),
    // men testen viser hva koden faktisk gjør, så ingen tror noe annet.
    const o = lev({ ombygging: { nyttKjoretoy: true }, utstyr_sjekkliste: [{ punkt: 'Panorama glasstak', ok: true }] });
    expect(nr(sandbox.beregnSkalPaaBilen(o).rader)).toEqual(['500', '501']);
  });

  it('«+ Legg til utstyr» (legg_til): én rad med oppskrift, fakturalinje, og delene trekkes med en gang (leveransen regnes som ankommet)', async () => {
    const o = lev({ produkt_rettelser: [rett('legg_til', '501', { navn: 'Takluke' })] });
    const { rader } = sandbox.beregnSkalPaaBilen(o);
    expect(rader).toHaveLength(1);
    expect(rader[0]).toMatchObject({ nr: '501', navn: 'Takluke', kilde: 'manuell', fjernet: false, rolle: null });
    expect(rader[0].oppskrift.id).toBe('opp_501');
    trekkSvar();
    await sandbox.synkProduktliste(o);
    expect(rpcKall('oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, !!k.args.p_linje])).toEqual([['501', true]]);
    expect(rpcKall('lager_trekk_oppskrift').map((k) => [k.args.p_ordre_id, k.args.p_oppskrift_id])).toEqual([[o.id, 'opp_501']]);
    expect(S.lagerhistorikk.filter((h) => h.ordreId === o.id && h.oppskriftId === 'opp_501')).toHaveLength(1);
    fake.rpc.length = 0;
    await sandbox.synkProduktliste(o);
    expect(rpcKall('lager_trekk_oppskrift')).toEqual([]); // ikke dobbelt
  });

  it('«Rett → Fjern» etter trekk: delene legges tilbake bare ved en bevisst handling, og fakturalinjen fjernes', async () => {
    const o = lev({ produkt_rettelser: [rett('legg_til', '501', { navn: 'Takluke' }), rett('fjern', '501')], fiken_linjer: [{ produktnummer: '501', antall: 1 }] });
    S.lagerhistorikk = [{ id: 'h1', vareId: 'vare_T3', endring: -2, ordreId: o.id, oppskriftId: 'opp_501', batchId: 'b1' }];
    await sandbox.synkProduktliste(o);
    expect(rpcKall('lager_angre_oppskrift_trekk')).toEqual([]);
    expect(rpcKall('oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, k.args.p_linje])).toEqual([['501', null]]);
    await sandbox.synkProduktliste(o, { tillatAngre: true });
    expect(rpcKall('lager_angre_oppskrift_trekk').map((k) => k.args.p_oppskrift_id)).toEqual(['opp_501']);
  });

  it('en «velges når»-fakturalinje lagt på for hånd uten rad fjernes ikke på en leveranse (ingen sjekkliste), men på en bil', async () => {
    const o = lev({ fiken_linjer: [{ produktnummer: '501', antall: 1 }] });
    await sandbox.synkProduktliste(o);
    expect(rpcKall('oppdater_ordre_fiken_linje')).toEqual([]);
    // Kontroll: samme data på en bil fjerner linjen (sjekklista styrer der).
    const b = bil({ fiken_linjer: [{ produktnummer: '501', antall: 1 }] });
    await sandbox.synkProduktliste(b);
    expect(rpcKall('oppdater_ordre_fiken_linje').map((k) => [k.args.p_produktnummer, k.args.p_linje])).toEqual([['501', null]]);
  });

  it('KIA EV9: ingen 180-spørsmål og ingen dørbeskyttere på en leveranse (ingen rad får rolle ombygging), også med et produkt lagt til', async () => {
    for (const o of [lev(), lev({ produkt_rettelser: [rett('legg_til', '503', { navn: 'Heldekkende gulv' })] })]) {
      expect(sandbox.produktlisteModell(o).slug).toBe('kia-ev9');
      expect(sandbox.ev9DorbeskytterOppskrift(o)?.id).toBe(DOR.id); // oppskriften finnes og passer: det er regelen som sier nei
      const { rader, spm180 } = sandbox.beregnSkalPaaBilen(o);
      expect(spm180).toBeNull();
      expect(rader.filter((r) => r.kilde === 'deler')).toEqual([]);
      expect(rader.some((r) => r.rolle === 'ombygging')).toBe(false);
      const html = sandbox.skalPaaBilenHTML(o);
      expect(html).not.toContain('Er dette en 180-bil');
      expect(html).not.toContain('180 graders stoler:');
      expect(html).not.toContain('Kun deler, ingen fakturalinje');
      trekkSvar();
      await sandbox.synkProduktliste(o);
      expect(rpcKall('lager_trekk_oppskrift').map((k) => k.args.p_oppskrift_id)).not.toContain(DOR.id);
      fake.rpc.length = 0;
    }
    // Kontroll: samme oppsett som bil med ombygging gir både spørsmålet og dørbeskyttere.
    const kontroll = sandbox.beregnSkalPaaBilen(ombygg());
    expect(kontroll.spm180).not.toBeNull();
    expect(kontroll.rader.some((r) => r.kilde === 'deler')).toBe(true);
  });

  it('dørbeskyttere kan fortsatt legges til for hånd på en EV9-leveranse (bevisst handling)', () => {
    const o = lev({ produkt_rettelser: [rett('legg_til', DOR.id, { navn: 'Dørbeskyttere' })] });
    const rad = sandbox.beregnSkalPaaBilen(o).rader.find((r) => r.kilde === 'deler');
    expect(rad).toMatchObject({ nr: DOR.id, manuell: true, fjernet: false });
  });
});
