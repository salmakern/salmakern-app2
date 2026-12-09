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

// Default-kategorisering for testlinjene (500 = ombygging, 503 = ekstra utstyr) - speiler virkeligheten
// (500 er standard ombygging-produktnummeret) og gjør at de fleste tester naturlig øver på BEGGE satsene.
const DEFAULT_PRISER = [
  { produktnummer: '500', navn: 'Standard ombygging', kategori: 'ombygging' },
  { produktnummer: '503', navn: 'Takluke', kategori: 'ekstra_utstyr' },
];

let server; // «databasens» kopi av fikenLinjer per ordre, og alle kall
function lagDb({ priser = DEFAULT_PRISER, prisFeil = null, rpcFeil = null, fikenKundeRabattFeil = null, portalProdukter = [], portalFeil = null } = {}) {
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
      if (tabell === 'portal_produkter') return kjede({ data: portalFeil ? null : portalProdukter, error: portalFeil });
      if (tabell === 'fiken_kunde_rabatt') {
        return {
          upsert(rad, opts) {
            server.fikenKundeRabattUpsert.push({ rad: structuredClone(rad), opts });
            return Promise.resolve({ data: null, error: fikenKundeRabattFeil });
          },
        };
      }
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
  server = { linjer: {}, rpc: [], from: [], fikenKundeRabattUpsert: [] };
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

  it('(1) stopper og viser spørsmålet, uten å kalle Fiken - med begge felt og «lagre fast»-boksen synlige', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(sporsmalVist(o)).toBe(true);
    // 500 = ombygging, 503 = ekstra utstyr (DEFAULT_PRISER); drivstofflinjen (beløp) telles ikke.
    expect(el('fikenRabattAntallOmbygging').textContent).toBe('1 fakturalinje');
    expect(el('fikenRabattAntallEkstra').textContent).toBe('1 fakturalinje');
    expect(el('fikenRabattOmbyggingRad').style.display).not.toBe('none');
    expect(el('fikenRabattEkstraRad').style.display).not.toBe('none');
    expect(el('fikenRabattLagreRad').style.display).not.toBe('none'); // alias kjent for kunden (S.fikenKundeAlias)
    await new Promise(r => setTimeout(r, 5));
    expect(edgeKall).toHaveLength(0);
    sandbox.besvarRabattSporsmal('avbryt');
    await p;
  });

  it('(2) hver kategori fryses med sin egen sats på linjene som manglet rabatt (i databasen) før Fiken kalles', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    el('fikenRabattSatsOmbygging').value = '20';
    el('fikenRabattSatsEkstra').value = '12,5';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall).toHaveLength(1);
    expect(edgeKall[0].fn).toBe('fiken-fakturer');
    expect(edgeKall[0].body.brukRabatt).toBe(true);
    const iDb = Object.fromEntries(edgeKall[0].serverLinjer.map(l => [l.produktnummer, l]));
    expect(iDb['500'].rabatt).toBe(20); // ombygging
    expect(iDb['503'].rabatt).toBe(12.5); // ekstra utstyr - egen sats
    expect(iDb['503'].antall).toBe(2); // resten av linjen er uendret
    expect(iDb['21'].rabatt).toBeUndefined(); // overstyrt beløp røres ikke
    expect(edgeKall[0].serverLinjer).toHaveLength(3); // ingen ny/dobbel linje
    expect(o.endringer.some(e => /Rabatt satt før fakturering.*ombygging 20 % på 1 fakturalinje.*ekstra utstyr 12,5 % på 1 fakturalinje/.test(e.txt))).toBe(true);
  });

  it('kun ombygging-produkt mangler rabatt: bare ombygging-feltet vises', async () => {
    const o = nyOrdre({ linjer: [{ id: 'fl_a', produktnummer: '500', antall: 1, pris: 50000, mva: 'high' }] });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattOmbyggingRad').style.display).not.toBe('none');
    expect(el('fikenRabattEkstraRad').style.display).toBe('none');
    el('fikenRabattSatsOmbygging').value = '20';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '500').rabatt).toBe(20);
  });

  it('kun ekstra utstyr-produkt mangler rabatt: bare ekstra utstyr-feltet vises', async () => {
    const o = nyOrdre({ linjer: [{ id: 'fl_b', produktnummer: '503', antall: 1, pris: 1000, mva: 'high' }] });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattEkstraRad').style.display).not.toBe('none');
    expect(el('fikenRabattOmbyggingRad').style.display).toBe('none');
    el('fikenRabattSatsEkstra').value = '10';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '503').rabatt).toBe(10);
  });

  it('ordre uten kjent Fiken-alias for kunden: «Lagre som fast rabatt» vises ikke', async () => {
    S.fikenKundeAlias = []; // ingen alias -> ingen fiken_contact_id å lagre på
    S.portalKundeRabatt = []; // ingen portal-rad -> 'ingen_avtalt_rabatt' fyres fortsatt via forhandlerKontaktId
    const o = nyOrdre({ forhandler_kontakt_id: 'k-ukjent-portalforhandler' });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattLagreRad').style.display).toBe('none');
    sandbox.besvarRabattSporsmal('avbryt');
    await p;
  });

  it('«Lagre som kundens faste rabatt» huket av: skriver satsene til fiken_kunde_rabatt etter vellykket fakturering', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    el('fikenRabattSatsOmbygging').value = '20';
    el('fikenRabattSatsEkstra').value = '10';
    el('fikenRabattLagreFast').checked = true;
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall).toHaveLength(1); // faktureringen fortsetter uansett - lagringen er best-effort
    expect(server.fikenKundeRabattUpsert).toHaveLength(1);
    expect(server.fikenKundeRabattUpsert[0].rad).toEqual({
      fiken_contact_id: 555, fiken_navn: 'TEST Kunde AS', oppdatert_av: 'TEST - Admin',
      rabatt_ombygging: 20, rabatt_ekstra_utstyr: 10,
    });
    expect(server.fikenKundeRabattUpsert[0].opts).toEqual({ onConflict: 'fiken_contact_id' });
    expect(toasts.some(t => /lagret som kundens faste rabatt/.test(t))).toBe(true);
  });

  it('«Lagre som kundens faste rabatt» IKKE huket av: skriver ingenting til fiken_kunde_rabatt', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    el('fikenRabattSatsOmbygging').value = '20';
    el('fikenRabattSatsEkstra').value = '10';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(server.fikenKundeRabattUpsert).toHaveLength(0);
  });

  it('bare én kategori spurt om: «Lagre fast» skriver bare DEN kategorien (den andre står ubesvart)', async () => {
    const o = nyOrdre({ linjer: [{ id: 'fl_a', produktnummer: '500', antall: 1, pris: 50000, mva: 'high' }] });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    el('fikenRabattSatsOmbygging').value = '20';
    el('fikenRabattLagreFast').checked = true;
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(server.fikenKundeRabattUpsert[0].rad).toEqual({
      fiken_contact_id: 555, fiken_navn: 'TEST Kunde AS', oppdatert_av: 'TEST - Admin', rabatt_ombygging: 20,
    }); // rabatt_ekstra_utstyr er bevisst IKKE med - den ble aldri spurt om, og skal aldri bli en gjettet 0/null-verdi
  });

  it('lagreRabattSomFast: rører ikke en rad som finnes fra før (ren forsvarskode)', async () => {
    S.fikenKundeRabatt = [{ fiken_contact_id: 555, rabatt_ombygging: 20, rabatt_ekstra_utstyr: 10 }];
    const o = nyOrdre();
    await sandbox.lagreRabattSomFast(o, { alias: 'TEST Kunde AS', fiken_contact_id: 555 }, { ombygging: 99, ekstra: 99 });
    expect(server.fikenKundeRabattUpsert).toHaveLength(0);
    expect(toasts.some(t => /er IKKE endret/.test(t))).toBe(true);
  });

  it('lagringen av fast rabatt feiler: toast, men faktureringen fortsetter likevel', async () => {
    app.settDb(lagDb({ fikenKundeRabattFeil: { message: 'TEST-feil' } }));
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    el('fikenRabattSatsOmbygging').value = '20';
    el('fikenRabattSatsEkstra').value = '10';
    el('fikenRabattLagreFast').checked = true;
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall).toHaveLength(1);
    expect(toasts.some(t => /Kunne ikke lagre kundens faste rabatt/.test(t))).toBe(true);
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

  it('ugyldig sats (ombygging, validert først): feilmelding, spørsmålet står, ingenting sendes; så en gyldig', async () => {
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    for (const feil of ['', 'abc', '101', '-5', '20,123']) {
      el('fikenRabattSatsOmbygging').value = feil;
      sandbox.besvarRabattSporsmal('sats');
      expect(el('fikenRabattErr').textContent).toMatch(/gyldig ombygging-sats mellom 0 og 100/);
    }
    await new Promise(r => setTimeout(r, 5));
    expect(edgeKall).toHaveLength(0);
    expect(server.rpc.filter(r => r.navn.startsWith('oppdater_ordre_fiken_linje'))).toHaveLength(0);
    // ekstra utstyr-feltet er fortsatt ugyldig (tomt) her, men er ikke validert ennå siden ombygging feilet først
    el('fikenRabattSatsOmbygging').value = '20 %';
    el('fikenRabattSatsEkstra').value = 'abc';
    sandbox.besvarRabattSporsmal('sats');
    expect(el('fikenRabattErr').textContent).toMatch(/gyldig ekstra utstyr-sats mellom 0 og 100/);
    expect(edgeKall).toHaveLength(0);
    el('fikenRabattSatsEkstra').value = '10';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '500').rabatt).toBe(20);
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '503').rabatt).toBe(10);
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

  it('modulsystem-produkter får ikke satsen (de skal ikke ha forhandlerrabatt), og spørres aldri om', async () => {
    app.settDb(lagDb({ priser: [{ produktnummer: '503', kategori: 'modulsystem' }, { produktnummer: '500', kategori: 'ombygging' }] }));
    const o = nyOrdre();
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattAntallOmbygging').textContent).toBe('1 fakturalinje');
    expect(el('fikenRabattOmbyggingRad').style.display).not.toBe('none');
    expect(el('fikenRabattEkstraRad').style.display).toBe('none'); // 503 er modulsystem, filtrert helt bort
    el('fikenRabattSatsOmbygging').value = '20';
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

// «Ingen rabatt» per modell fra portalen (portal_produkter.ingen_rabatt, Henrik 2026-12-09): et tillegg som portalen sier aldri skal ha
// rabatt på DENNE modellen (hengerfeste 521 på KIA EV9) må ALDRI få en frosset sats fra spørsmålet - en frosset rabatt vinner over alt
// på serveren, så da ville hengerfestet fått rabatt likevel. Samme 521 på en annen modell (Rexton) spørres om som før.
describe('Rabattspørsmålet og «ingen rabatt» per modell (2026-12-09)', () => {
  const PORTAL = [
    { portal_id: 'v-ev9', type: 'variant', modell_slug: 'kia-ev9', variant_portal_id: null, fiken_nummer: '500', ingen_rabatt: false },
    { portal_id: 'heng-ev9', type: 'tillegg', modell_slug: 'kia-ev9', variant_portal_id: 'v-ev9', fiken_nummer: '521', ingen_rabatt: true },
    { portal_id: 'v-rex', type: 'variant', modell_slug: 'kgm-rexton', variant_portal_id: null, fiken_nummer: '2400', ingen_rabatt: false },
    { portal_id: 'heng-rex', type: 'tillegg', modell_slug: 'kgm-rexton', variant_portal_id: 'v-rex', fiken_nummer: '521', ingen_rabatt: false },
  ];
  const PRISER = [...DEFAULT_PRISER, { produktnummer: '2400', navn: 'Varebilombygging av Rexton', kategori: 'ombygging' }];
  const ev9Linjer = () => [
    { id: 'fl_a', produktnummer: '500', antall: 1, pris: 50000, mva: 'high' },
    { id: 'fl_h', produktnummer: '521', antall: 1, pris: 9000, mva: 'high' },
  ];
  const rexLinjer = () => [
    { id: 'fl_r', produktnummer: '2400', antall: 1, pris: 50000, mva: 'high' },
    { id: 'fl_h', produktnummer: '521', antall: 1, pris: 9000, mva: 'high' },
  ];

  it('KIA EV9: hengerfeste 521 spørres ikke om og fryses aldri; bare ombyggingen får satsen', async () => {
    app.settDb(lagDb({ priser: PRISER, portalProdukter: PORTAL }));
    const o = nyOrdre({ linjer: ev9Linjer() });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattAntallOmbygging').textContent).toBe('1 fakturalinje');
    expect(el('fikenRabattEkstraRad').style.display).toBe('none');
    el('fikenRabattSatsOmbygging').value = '20';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall).toHaveLength(1);
    const linjer = edgeKall[0].serverLinjer;
    expect(linjer.find(l => l.produktnummer === '500').rabatt).toBe(20);
    expect(linjer.find(l => l.produktnummer === '521').rabatt).toBeUndefined();
    expect(server.rpc.some(k => k.a?.p_produktnummer === '521' || k.a?.p_linje?.produktnummer === '521')).toBe(false);
  });

  it('KGM Rexton (samme 521, ingen_rabatt false): 521 spørres om som ekstra utstyr, som før', async () => {
    app.settDb(lagDb({ priser: PRISER, portalProdukter: PORTAL }));
    const o = nyOrdre({ linjer: rexLinjer() });
    const p = sandbox.fakturerViaFiken(o.id);
    await ventTil(() => sporsmalVist(o));
    expect(el('fikenRabattAntallEkstra').textContent).toBe('1 fakturalinje');
    el('fikenRabattSatsOmbygging').value = '20';
    el('fikenRabattSatsEkstra').value = '10';
    sandbox.besvarRabattSporsmal('sats');
    await p;
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '521').rabatt).toBe(10);
  });

  it('KIA EV9 der 521 er den ENESTE linjen som mangler rabatt: ingen spørsmål, rett til Fiken (ingenting å spørre om)', async () => {
    app.settDb(lagDb({ priser: PRISER, portalProdukter: PORTAL }));
    const linjer = ev9Linjer(); linjer[0].rabatt = 20;
    const o = nyOrdre({ linjer });
    await sandbox.fakturerViaFiken(o.id);
    expect(sporsmalVist(o)).toBe(false);
    expect(edgeKall).toHaveLength(1);
    expect(edgeKall[0].serverLinjer.find(l => l.produktnummer === '521').rabatt).toBeUndefined();
  });

  it('lesing av portal_produkter feiler: ingenting sendes til Fiken, ingen satser frosset, beskjed vises', async () => {
    app.settDb(lagDb({ priser: PRISER, portalFeil: { message: 'TEST-nettfeil' } }));
    const o = nyOrdre({ linjer: ev9Linjer() });
    await sandbox.fakturerViaFiken(o.id);
    expect(edgeKall).toHaveLength(0);
    expect(server.rpc).toHaveLength(0);
    expect(toasts.some(t => /Forhandlerportalens produktliste/.test(t))).toBe(true);
  });
});
