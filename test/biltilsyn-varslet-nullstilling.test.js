import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { lastApp } from './helpers/app-harness.js';

// Time på biltilsynet (2026-11-30): ALLE steder som setter, flytter eller fjerner timen skal nullstille BEGGE varslet-flaggene
// (biltilsyn_varslet: N min før samme dag, biltilsyn_kveld_varslet: kvelden før) i databasen, så en ny/flyttet time gir friske varsler.
// Med chassis.nr skjer det i adminArkLagreFelter(). UTEN chassis.nr (bekreftKalenderSted, fjernFraKalender, bekreftFlytt) gikk det
// før bare via save(), og ordreToDb har verken tid_biltilsynet* eller flaggene: timen ble aldri lagret i databasen og flaggene ble
// aldri nullstilt. Testene feiler mot koden fra før (ingen update med tid_biltilsynet for en ordre uten chassis).

const app = lastApp();
const { sandbox, S } = app;

function lagDb({ feilPaa = null } = {}) {
  const kall = [];
  const kjede = (info) => new Proxy(function () {}, {
    get(_, k) {
      if (k === 'then') {
        const feil = feilPaa && feilPaa(info) ? { message: 'TEST-feil' } : null;
        return (res) => Promise.resolve({ data: null, error: feil }).then(res);
      }
      return (...args) => { info.kall.push([String(k), args]); return kjede(info); };
    },
  });
  return {
    kall,
    db: {
      from: (tabell) => { const info = { tabell, kall: [] }; kall.push(info); return kjede(info); },
      rpc: (navn, args) => { kall.push({ rpc: navn, args }); return Promise.resolve({ data: null, error: null }); },
      storage: { from: () => ({ remove: async () => ({ error: null }) }) },
    },
  };
}
// Alle update-objekter mot ordrer som rører biltilsyn-timen.
const biltilsynUpdates = (kall) => kall
  .filter((k) => k.tabell === 'ordrer')
  .flatMap((k) => k.kall.filter(([m]) => m === 'update').map(([, a]) => a[0]))
  .filter((u) => u && 'tid_biltilsynet' in u);

const bil = (over = {}) => sandbox.dbToOrdre({
  id: 'ord_1790000000000', status: 'aktiv', ordre_status: 'paabegynt', chassis: '', regnr: 'TEST123', kunde: 'TEST Kunde AS',
  merke: 'KIA', modell: 'EV9', kalender_dato: '2026-12-03', kalender_tid: '10:00', ...over,
});

const ORIG = {};
for (const k of ['save', 'renderAll', 'renderOversikt', 'buildOrdreDetail', 'renderAdminArk', 'visToast', 'closeModal', 'logChange']) ORIG[k] = sandbox[k];

beforeEach(() => {
  Object.assign(sandbox, ORIG);
  S.ordrer = []; S.adminArk = [];
  app.settMe({ id: 1, navn: 'TEST - Admin', rolle: 'admin' });
  app.settAktivOrdre(null);
  sandbox.save = () => {};
  sandbox.renderAll = () => {}; sandbox.renderOversikt = () => {}; sandbox.buildOrdreDetail = () => {}; sandbox.renderAdminArk = () => {};
  sandbox.closeModal = () => {}; sandbox.logChange = () => {};
  sandbox.visToast = () => {};
});
afterAll(() => { app.settMe({ id: 2, navn: 'TEST - Ansatt', rolle: 'ansatt' }); });

describe('biltilsyn: begge varslet-flaggene nullstilles der timen settes, flyttes eller fjernes', () => {
  it('Admin-ark (adminArkLagreFelter, ordre MED chassis): update har biltilsyn_varslet og biltilsyn_kveld_varslet = false', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = bil({ chassis: 'TESTWXYZ0000000B1' }); S.ordrer = [o];
    await sandbox.adminArkLagreFelter({ chassisNr: o.chassis, _erOrdre: true }, { timeBekreftet: '2026-12-04', timeBekreftetTid: '09:30', timeBekreftetSted: 'Tønsberg' });
    const u = biltilsynUpdates(kall);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ tid_biltilsynet: '2026-12-04', tid_biltilsynet_tid: '09:30', tid_biltilsynet_sted: 'Tønsberg', biltilsyn_varslet: false, biltilsyn_kveld_varslet: false });
  });

  it('dra-og-slipp + sted (bekreftKalenderSted, ordre UTEN chassis): timen lagres målrettet, begge flagg false', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = bil(); S.ordrer = [o];
    app.kjor(`kalenderStedOrdreId = '${o.id}'`);
    sandbox.document.getElementById('kalStedInput').value = ' Tønsberg ';
    await sandbox.bekreftKalenderSted();
    const u = biltilsynUpdates(kall);
    expect(u).toEqual([{ tid_biltilsynet: '2026-12-03', tid_biltilsynet_tid: '10:00', tid_biltilsynet_sted: 'Tønsberg', biltilsyn_varslet: false, biltilsyn_kveld_varslet: false }]);
    expect(o.tidBiltilsynet).toBe('2026-12-03');
  });

  it('Fjern fra kalender (fjernFraKalender, ordre UTEN chassis): timen tømmes i databasen, begge flagg false', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = bil({ tid_biltilsynet: '2026-12-03', tid_biltilsynet_tid: '10:00', tid_biltilsynet_sted: 'Tønsberg' }); S.ordrer = [o];
    await sandbox.fjernFraKalender(o.id);
    expect(biltilsynUpdates(kall)).toEqual([{ tid_biltilsynet: null, tid_biltilsynet_tid: null, tid_biltilsynet_sted: '', biltilsyn_varslet: false, biltilsyn_kveld_varslet: false }]);
  });

  it('Flytt (bekreftFlytt, ordre UTEN chassis): ny tid lagres målrettet, stedet beholdes, begge flagg false', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = bil({ tid_biltilsynet: '2026-12-03', tid_biltilsynet_tid: '10:00', tid_biltilsynet_sted: 'Tønsberg' }); S.ordrer = [o];
    app.kjor(`flyttOrdreId = '${o.id}'`);
    sandbox.document.getElementById('fl_dato').value = '2026-12-07';
    sandbox.document.getElementById('fl_tid').value = '13:00';
    await sandbox.bekreftFlytt();
    expect(biltilsynUpdates(kall)).toEqual([{ tid_biltilsynet: '2026-12-07', tid_biltilsynet_tid: '13:00', tid_biltilsynet_sted: 'Tønsberg', biltilsyn_varslet: false, biltilsyn_kveld_varslet: false }]);
  });

  it('feil ved lagring av timen gir en synlig beskjed (ikke stille)', async () => {
    const { db } = lagDb({ feilPaa: (info) => info.tabell === 'ordrer' }); app.settDb(db);
    const toast = []; sandbox.visToast = (m) => toast.push(m);
    const o = bil(); S.ordrer = [o];
    expect(await sandbox.lagreBiltilsynTidPaaOrdre(o)).toBe(false);
    expect(toast.some((m) => m.includes('Kunne ikke lagre time på biltilsynet'))).toBe(true);
  });

  it('varslet-flaggene skrives aldri via save()/ordreToDb (en gammel lokal kopi skal ikke kunne sette dem tilbake til false)', () => {
    const p = sandbox.ordreToDb(bil());
    expect('biltilsyn_varslet' in p).toBe(false);
    expect('biltilsyn_kveld_varslet' in p).toBe(false);
  });
});
