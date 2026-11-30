// Henrik 30.11 («Ja»): når kunden ikke har noen avtalt rabatt (fakturaSjekk-grunnen 'ingen_avtalt_rabatt'), skal «Lag kladd»
// stoppe og SPØRRE admin («0 %, fortsett» eller en sats) før noe sendes til Fiken, i stedet for bare en gul tekst.
// Svaret fryses på fakturalinjene som mangler rabatt (l.rabatt, samme mekanisme fiken-fakturer allerede bruker for
// portal-linjer; at serveren bruker en frosset l.rabatt er dekket av test/fiken-fakturer-rabatt.test.js).
// Hele appen i testriggen; databasen og edge-funksjonen er falske (ingen ekte Fiken, ingen ekte database).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { lastApp } from './helpers/app-harness.js';

const app = lastApp();
const { sandbox, S } = app;
const EKTE = { edgeFetch: sandbox.edgeFetch, visToast: sandbox.visToast };

let server; // «databasens» kopi av fikenLinjer per ordre, og alle kall
function lagDb({ priser = [], prisFeil = null, rpcFeil = null } = {}) {
  const kjede = (res) => {
    const p = Promise.resolve(res);
    const h = new Proxy(function () {}, {
      get(_, k) { if (k === 'then') return p.then.bind(p); if (k === 'catch') return p.catch.bind(p); return () => h; },
      apply() { return h; },
    });
    return h;
  };
  return {
    from(tabell) {
      server.from.push(tabell);
      if (tabell === 'fiken_priser') return kjede({ data: prisFeil ? null : priser, error: prisFeil });
      return kjede({ data: null, error: null });
    },
    async rpc(navn, a) {
      server.rpc.push({ navn, a: structuredClone(a) });
      if (navn === 'oppdater_ordre_fiken_linje' || navn === 'oppdater_ordre_fiken_linje_ved_id') {
        if (rpcFeil && rpcFeil(navn, a)) return { data: null, error: { message: 'TEST-feil' } };
        const linjer = server.linjer[a.p_ordre_id];
        const i = navn === 'oppdater_ordre_fiken_linje'
          ? linjer.map(l => l.produktnummer).lastIndexOf(a.p_produktnummer)
          : linjer.findIndex(l => l.id === a.p_linje_id);
        if (i === -1) linjer.push(a.p_linje); else linjer[i] = { ...linjer[i], ...a.p_linje }; // samme fletting som RPC-ene (eksisterende || ny)
        return { data: { fikenLinjer: structuredClone(linjer) }, error: null };
      }
      return { data: null, error: null };
    },
  };
}

let edgeKall, toasts;
function edgeFake() {
  sandbox.edgeFetch = async (fn, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    edgeKall.push({ fn, body, serverLinjer: structuredClone(server.linjer[body?.ordreId] || []) });
    return { ok: true, status: 200, json: async () => ({ ok: true, draftUrl: 'https://fiken.test/kladd/1' }) };
  };
}

const ventTil = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise(r => setTimeout(r, 0)); };
const el = (id) => sandbox.document.getElementById(id);
const sporsmalVist = (o) => el('fikenRabattKunde').textContent === o.kunde;

const LINJER = () => [
  { id: 'fl_a', produktnummer: '500', antall: 1, pris: 50000, mva: 'high' },
  { id: 'fl_b', produktnummer: '503', antall: 2, pris: 1000, mva: 'high' },
  { id: 'fl_c', produktnummer: '21', antall: 1, belop: 450 }, // drivstoff: overstyrt beløp, aldri rabatt
];
let nr = 0;
function nyOrdre({ linjer = LINJER(), ...over } = {}) {
  const o = sandbox.dbToOrdre({ id: 'ord_TESTRAB' + (++nr), status: 'aktiv', ordre_status: 'klar_henting', chassis: 'TESTWXYZ0000000R1', kunde: 'TEST Kunde AS', eier: '', fiken_linjer: linjer, ...over });
  S.ordrer = [o];
  server.linjer[o.id] = structuredClone(o.fikenLinjer);
  el('brukRabatt_' + o.id).checked = true; // «Bruk kundens avtalte rabatt» er på (standard i appen)
  return o;
}

beforeEach(() => {
  server = { linjer: {}, rpc: [], from: [] };
  edgeKall = []; toasts = [];
  S.ordrer = []; S.kontakter = []; S.portalKundeRabatt = [];
  S.fikenKundeAlias = [{ alias: 'TEST Kunde AS', fiken_contact_id: 555 }];
  S.fikenKundeRabatt = []; // ingen avtalt rabatt for kunden
  app.settMe({ id: 1, navn: 'TEST - Admin', rolle: 'admin' });
  app.settAktivOrdre(null);
  app.settDb(lagDb());
  edgeFake();
  sandbox.visToast = (t) => { toasts.push(String(t)); };
  el('fikenRabattKunde').textContent = '';
});
afterEach(() => {
  sandbox.besvarRabattSporsmal('avbryt'); // ingen åpne spørsmål mellom testene
  Object.assign(sandbox, EKTE);
  app.settDb(null);
  app.settMe({ id: 2, navn: 'TEST - Ansatt', rolle: 'ansatt' }); // se CLAUDE.md: avslutt aldri en fil med admin som `me`
});

describe('Fakturering: spør om rabatt når kunden ikke har noen avtalt rabatt', () => {
  it('forutsetning: fakturaSjekk gir den gule grunnen ingen_avtalt_rabatt', () => {
    const o = nyOrdre();
    expect(sandbox.fakturaSjekk(o).grunner.map(g => g.kode)).toContain('ingen_avtalt_rabatt');
  });

  it('(1) stopper og viser spørsmålet, uten å kalle Fiken', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(sporsmalVist(o)).toBe(true);
    expect(el('fikenRabattAntall').textContent).toBe('2 fakturalinjer'); // drivstofflinjen (beløp) telles ikke
    await new Promise(r => setTimeout(r, 5));
    expect(edgeKall).toHaveLength(0);
    sandbox.besvarRabattSporsmal('avbryt');
    await p;
  });

  it('(2) en sats fryses på linjene som manglet rabatt (i databasen) før Fiken kalles', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    el('fikenRabattSats').value = '12,5';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall).toHaveLength(1);
    expect(edgeKall[0].fn).toBe('fiken-fakturer');
    expect(edgeKall[0].body.brukRabatt).toBe(true);
    const iDb = Object.fromEntries(edgeKall[0].serverLinjer.map(l => [l.produktnummer, l]));
    expect(iDb['500'].rabatt).toBe(12.5);
    expect(iDb['503'].rabatt).toBe(12.5);
    expect(iDb['503'].antall).toBe(2); // resten av linjen er uendret
    expect(iDb['21'].rabatt).toBeUndefined(); // overstyrt beløp røres ikke
    expect(edgeKall[0].serverLinjer).toHaveLength(3); // ingen ny/dobbel linje
    expect(o.endringer.some(e => /Rabatt 12,5 % satt på 2 fakturalinjer før fakturering/.test(e.txt))).toBe(true);
  });

  it('(3) «0 %, fortsett» fryser 0 på linjene og sender til Fiken', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    sandbox.besvarRabattSporsmal('null');
    await p;
    expect(edgeKall).toHaveLength(1);
    const iDb = Object.fromEntries(edgeKall[0].serverLinjer.map(l => [l.produktnummer, l]));
    expect(iDb['500'].rabatt).toBe(0);
    expect(iDb['503'].rabatt).toBe(0);
  });

  it('ugyldig sats: feilmelding, spørsmålet står, ingenting sendes; så en gyldig', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    for (const feil of ['', 'abc', '101', '-5', '20,123']) {
      el('fikenRabattSats').value = feil;
      sandbox.besvarRabattSporsmal('sats');
      expect(el('fikenRabattErr').textContent).toMatch(/mellom 0 og 100/);
    }
    await new Promise(r => setTimeout(r, 5));
    expect(edgeKall).toHaveLength(0);
    expect(server.rpc.filter(r => r.navn.startsWith('oppdater_ordre_fiken_linje'))).toHaveLength(0);
    el('fikenRabattSats').value = '20 %';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '500').rabatt).toBe(20);
  });

  it('(5) Avbryt: ingenting sendes til Fiken og ingen linje endres', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    sandbox.besvarRabattSporsmal('avbryt');
    await p;
    expect(edgeKall).toHaveLength(0);
    expect(server.rpc.filter(r => r.navn.startsWith('oppdater_ordre_fiken_linje'))).toHaveLength(0);
    expect(server.linjer[o.id].every(l => l.rabatt === undefined)).toBe(true);
    expect(o.fakturert).toBeFalsy();
  });

  it('en linje som ikke lar seg lagre: Fiken kalles ikke', async () => {
    app.settDb(lagDb({ rpcFeil: (navn, a) => a.p_produktnummer === '503' }));
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    sandbox.besvarRabattSporsmal('null');
    await p;
    expect(edgeKall).toHaveLength(0);
    expect(toasts.some(t => /IKKE lagret/.test(t))).toBe(true);
  });

  it('oppslaget i fiken_priser feiler: stopper med beskjed, uten spørsmål og uten Fiken', async () => {
    app.settDb(lagDb({ prisFeil: { message: 'nede' } }));
    const o = nyOrdre();
    await sandbox.fakturerViaFiken(o.id);
    expect(sporsmalVist(o)).toBe(false);
    expect(edgeKall).toHaveLength(0);
    expect(toasts.some(t => /ingenting er sendt til Fiken/.test(t))).toBe(true);
  });

  it('modulsystem-produkter får ikke satsen (de skal ikke ha forhandlerrabatt)', async () => {
    app.settDb(lagDb({ priser: [{ produktnummer: '503', kategori: 'modulsystem' }, { produktnummer: '500', kategori: 'ombygging' }] }));
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattAntall').textContent).toBe('1 fakturalinje');
    el('fikenRabattSats').value = '20';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    const iDb = Object.fromEntries(edgeKall[0].serverLinjer.map(l => [l.produktnummer, l]));
    expect(iDb['500'].rabatt).toBe(20);
    expect(iDb['503'].rabatt).toBeUndefined();
  });

  it('samme produktnummer to ganger: hver linje får satsen via sin egen id', async () => {
    const o = nyOrdre({ linjer: [{ id: 'fl_x', produktnummer: '503', antall: 1 }, { id: 'fl_y', produktnummer: '503', antall: 3 }] });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    sandbox.besvarRabattSporsmal('null');
    await p;
    expect(server.rpc.filter(r => r.navn === 'oppdater_ordre_fiken_linje_ved_id').map(r => r.a.p_linje_id).sort()).toEqual(['fl_x', 'fl_y']);
    expect(edgeKall[0].serverLinjer.map(l => l.rabatt)).toEqual([0, 0]);
    expect(edgeKall[0].serverLinjer).toHaveLength(2);
  });

  it('samme produktnummer to ganger, men en av linjene har bare en lokalt generert id (aldri lagret i databasen): stopper i stedet for å risikere en dobbel linje', async () => {
    const o = nyOrdre({ linjer: [{ id: 'fl_1796000000000_ab12c', produktnummer: '503', antall: 1 }, { id: 'ekte-db-id-2', produktnummer: '503', antall: 3 }] });
    const toasts = [];
    sandbox.visToast = (t) => toasts.push(t);
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    sandbox.besvarRabattSporsmal('null');
    await p;
    expect(edgeKall).toHaveLength(0);
    expect(server.rpc.filter(r => r.navn === 'oppdater_ordre_fiken_linje_ved_id')).toHaveLength(0);
    expect(toasts.join(' ')).toMatch(/ingen lagret id/);
  });

  it('«Lag kladd i Fiken» på Fakturering-siden spør også', async () => {
    const o = nyOrdre();
    const p = sandbox.faktureringLagKladd(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(sporsmalVist(o)).toBe(true);
    expect(edgeKall).toHaveLength(0);
    sandbox.besvarRabattSporsmal('avbryt');
    await p;
    expect(edgeKall).toHaveLength(0);
  });
});

describe('(4) uendret når det ikke mangler noe', () => {
  const ingenSporsmalOgSendt = async (o) => {
    await sandbox.fakturerViaFiken(o.id);
    expect(sporsmalVist(o)).toBe(false);
    expect(edgeKall).toHaveLength(1);
    expect(server.rpc.filter(r => r.navn.startsWith('oppdater_ordre_fiken_linje'))).toHaveLength(0);
  };

  it('kunden har avtalt rabatt i Fiken-rabatt', async () => {
    S.fikenKundeRabatt = [{ fiken_contact_id: 555, rabatt_ombygging: 20, rabatt_ekstra_utstyr: 10 }];
    await ingenSporsmalOgSendt(nyOrdre());
  });

  it('kunden har avtalt rabatt i Forhandlerportalen', async () => {
    S.portalKundeRabatt = [{ kontakt_id: 'k1', rabatt_standard: 15, rabatt_ekstrautstyr: 5, rabatt_modulsystem: 0 }];
    await ingenSporsmalOgSendt(nyOrdre({ forhandler_kontakt_id: 'k1' }));
  });

  it('alle linjer har frosset rabatt', async () => {
    await ingenSporsmalOgSendt(nyOrdre({ linjer: [{ id: 'fl_a', produktnummer: '500', antall: 1, rabatt: 20 }, { id: 'fl_b', produktnummer: '503', antall: 1, rabatt: 0 }] }));
  });

  it('«Bruk kundens avtalte rabatt» er av (0 % uansett)', async () => {
    const o = nyOrdre();
    el('brukRabatt_' + o.id).checked = false;
    await sandbox.fakturerViaFiken(o.id);
    expect(sporsmalVist(o)).toBe(false);
    expect(edgeKall).toHaveLength(1);
    expect(edgeKall[0].body.brukRabatt).toBe(false);
  });

  it('bare en drivstofflinje (overstyrt beløp) mangler rabatt', async () => {
    await ingenSporsmalOgSendt(nyOrdre({ linjer: [{ id: 'fl_a', produktnummer: '500', antall: 1, rabatt: 20 }, { id: 'fl_c', produktnummer: '21', antall: 1, belop: 450 }] }));
  });
});

describe('lesRabattSats', () => {
  it.each([['20', 20], ['0', 0], ['100', 100], ['12,5', 12.5], ['7.25', 7.25], [' 15 % ', 15], ['', null], ['101', null], ['-1', null], ['1,234', null], ['tjue', null], ['1e2', null]])('%j gir %j', (inn, ut) => {
    expect(sandbox.lesRabattSats(inn)).toBe(ut);
  });
});
