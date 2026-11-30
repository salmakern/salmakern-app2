import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { lastApp } from './helpers/app-harness.js';

// Sperre mot å arkivere/lukke en UFAKTURERT bil-ordre (Henrik 2026-11-30: hard sperre med admin-overstyring, etter at 27 arkiverte
// bil-ordrer var ufakturerte; 25 av dem var lukket med «Godkjenn og lukk»). Gjelder arkiver() og bekreftGodkjenn().
// Godkjenner: stoppes med melding, ingenting skrives. Admin: må bekrefte, og logglinjen sier «arkivert UFAKTURERT - overstyrt av admin».
// Leveranser er uendret (egen regel i leveranse.js). Ingen ekte database.

const app = lastApp();
const { sandbox, S } = app;
const EKTE = { visToast: sandbox.visToast, confirm: sandbox.confirm, renderAll: sandbox.renderAll, tilbakeOrdreList: sandbox.tilbakeOrdreList, closeModal: sandbox.closeModal };
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function lagDb({ godkjenner = { navn: 'TEST - Godkjenner', rolle: 'godkjenner' } } = {}) {
  const kall = [];
  const kjede = (info) => new Proxy(function () {}, {
    get(_, k) {
      if (k === 'then') return (res) => Promise.resolve({ data: null, error: null }).then(res);
      return (...args) => { info.kall.push([String(k), args]); return kjede(info); };
    },
  });
  return {
    kall,
    db: {
      from: (tabell) => { const info = { tabell, kall: [] }; kall.push(info); return kjede(info); },
      rpc: (navn, args) => {
        kall.push({ rpc: navn, args });
        if (navn === 'login_med_pin') return Promise.resolve({ data: godkjenner ? [godkjenner] : [], error: null });
        return Promise.resolve({ data: null, error: null });
      },
    },
  };
}
const oppdateringer = (kall) => kall.filter((k) => k.tabell === 'ordrer' && k.kall.some(([m]) => m === 'update')).map((k) => k.kall.find(([m]) => m === 'update')[1][0]);
const pinForsok = (kall) => kall.filter((k) => k.rpc === 'login_med_pin').length;

const nyBil = (over = {}) => sandbox.dbToOrdre({ id: 'ord_TESTBIL1', status: 'aktiv', ordre_status: 'hentet', chassis: 'TESTWXYZ0000000A1', regnr: 'AB12345', kunde: 'TEST Kunde AS', ...over });
const nyLeveranse = (over = {}) => sandbox.dbToOrdre({ id: 'ord_TESTLEV1', status: 'aktiv', ordre_status: 'klar_sending', ordretype: 'leveranse', kunde: 'TEST Kunde AS', leveranse: { merking: 'TEST' }, ...over });
const GODKJENNER = { id: 2, navn: 'TEST - Godkjenner', rolle: 'godkjenner' };
const ADMIN = { id: 1, navn: 'TEST - Admin', rolle: 'admin' };

let toasts, confirms;
beforeEach(() => {
  toasts = []; confirms = [];
  sandbox.visToast = (t) => toasts.push(t);
  sandbox.confirm = (t) => { confirms.push(t); return true; };
  sandbox.renderAll = () => {}; sandbox.tilbakeOrdreList = () => {}; sandbox.closeModal = () => {};
  S.ordrer = []; app.settAktivOrdre(null); app.settDb(null);
  app.settMe(GODKJENNER);
  sandbox.document.getElementById('godkjErr').textContent = '';
  sandbox.document.getElementById('godkjPIN').value = '123456';
});
// Avslutt aldri med admin som me (kjent særtrekk i testmiljøet, se CLAUDE.md).
afterEach(() => { Object.assign(sandbox, EKTE); app.settMe({ id: 3, navn: 'TEST - Ansatt', rolle: 'ansatt' }); });

describe('arkiveringFakturaSperre', () => {
  it('ufakturert bil: sperret for godkjenner og ansatt, overstyring for admin; fakturert bil og leveranser: ingen sperre', () => {
    expect(sandbox.arkiveringFakturaSperre(nyBil())).toBe('sperret');
    app.settMe({ id: 3, navn: 'TEST', rolle: 'ansatt' });
    expect(sandbox.arkiveringFakturaSperre(nyBil())).toBe('sperret');
    app.settMe(ADMIN);
    expect(sandbox.arkiveringFakturaSperre(nyBil())).toBe('admin_overstyr');
    expect(sandbox.arkiveringFakturaSperre(nyBil({ fakturert: true }))).toBe(null);
    expect(sandbox.arkiveringFakturaSperre(nyLeveranse())).toBe(null);
    expect(sandbox.arkiveringFakturaSperre(nyLeveranse({ fakturert: true }))).toBe(null);
    expect(sandbox.arkiveringFakturaSperre(undefined)).toBe(null);
  });
  it('«Kun ekstrautstyr» unntas IKKE (de faktureres som andre bil-ordrer)', () => {
    const o = nyBil({ kun_ekstrautstyr: true });
    expect(sandbox.erKunEkstrautstyr(o)).toBe(true);
    expect(sandbox.arkiveringFakturaSperre(o)).toBe('sperret');
  });
});

describe('arkiver() på en bil-ordre', () => {
  it('godkjenner kan IKKE arkivere en ufakturert bil: ingenting endres eller skrives, og en tydelig melding vises', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil(); S.ordrer = [o];
    await sandbox.arkiver(o.id);
    expect(o.status).toBe('aktiv');
    expect(oppdateringer(kall)).toEqual([]);
    expect(o.endringer.some((e) => /Arkivert/.test(e.txt))).toBe(false);
    expect(confirms).toEqual([]);
    expect(toasts.join(' ')).toMatch(/ikke fakturert/);
  });
  it('godkjenner kan IKKE arkivere en ufakturert «Kun ekstrautstyr»-ordre heller', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil({ kun_ekstrautstyr: true }); S.ordrer = [o];
    await sandbox.arkiver(o.id);
    expect(o.status).toBe('aktiv');
    expect(oppdateringer(kall)).toEqual([]);
  });
  it('godkjenner KAN arkivere en fakturert bil (uendret: ingen dialog, logglinjen «Arkivert»)', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil({ fakturert: true }); S.ordrer = [o];
    await sandbox.arkiver(o.id);
    expect(o.status).toBe('arkivert');
    expect(oppdateringer(kall)).toEqual([{ status: 'arkivert' }]);
    expect(confirms).toEqual([]);
    expect(o.endringer.some((e) => e.txt === 'Arkivert')).toBe(true);
  });
  it('admin KAN arkivere en ufakturert bil etter bekreftelse, og logglinjen sier at den ble arkivert ufakturert', async () => {
    app.settMe(ADMIN);
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil(); S.ordrer = [o];
    await sandbox.arkiver(o.id);
    expect(confirms).toHaveLength(1);
    expect(confirms[0]).toMatch(/IKKE fakturert/);
    expect(o.status).toBe('arkivert');
    expect(oppdateringer(kall)).toEqual([{ status: 'arkivert' }]);
    expect(o.endringer.some((e) => e.txt === 'Arkivert (arkivert UFAKTURERT - overstyrt av admin)')).toBe(true);
  });
  it('admin som trykker Avbryt i dialogen: ingenting skjer', async () => {
    app.settMe(ADMIN);
    sandbox.confirm = (t) => { confirms.push(t); return false; };
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil(); S.ordrer = [o];
    await sandbox.arkiver(o.id);
    expect(o.status).toBe('aktiv');
    expect(oppdateringer(kall)).toEqual([]);
  });
  it('admin på en fakturert bil: ingen dialog, vanlig logglinje', async () => {
    app.settMe(ADMIN);
    const { db } = lagDb(); app.settDb(db);
    const o = nyBil({ fakturert: true }); S.ordrer = [o];
    await sandbox.arkiver(o.id);
    expect(confirms).toEqual([]);
    expect(o.endringer.some((e) => e.txt === 'Arkivert')).toBe(true);
  });
});

describe('leveranser er uendret', () => {
  it('arkiverLeveranse på en fakturert leveranse (godkjenner) arkiverer uten dialog og med vanlig logglinje', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyLeveranse({ fakturert: true }); S.ordrer = [o];
    await sandbox.arkiverLeveranse(o.id);
    expect(o.status).toBe('arkivert');
    expect(oppdateringer(kall)).toEqual([{ status: 'arkivert' }]);
    expect(confirms).toEqual([]);
    expect(o.endringer.some((e) => e.txt === 'Arkivert')).toBe(true);
  });
  it('leveranseSjekkArkiver: sendt + fakturert arkiveres fortsatt automatisk, ufakturert ikke', () => {
    const a = nyLeveranse({ ordre_status: 'sendt', fakturert: true });
    expect(sandbox.leveranseSjekkArkiver(a)).toBe(true);
    const b = nyLeveranse({ ordre_status: 'sendt' });
    expect(sandbox.leveranseSjekkArkiver(b)).toBe(false);
  });
});

describe('«Godkjenn og lukk» (bekreftGodkjenn) på en bil-ordre', () => {
  const godkjErr = () => sandbox.document.getElementById('godkjErr').textContent;

  it('godkjenner: ufakturert bil lukkes IKKE, melding i vinduet, og PIN-en sjekkes ikke (ingen forsøk brukes opp)', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil(); S.ordrer = [o]; app.settAktivOrdre(o.id);
    await sandbox.bekreftGodkjenn();
    expect(o.status).toBe('aktiv');
    expect(o.godkjent).toBeFalsy();
    expect(oppdateringer(kall)).toEqual([]);
    expect(pinForsok(kall)).toBe(0);
    expect(godkjErr()).toMatch(/ikke fakturert/);
  });
  it('godkjenner: fakturert bil lukkes som før (uten dialog, logglinje uten overstyring)', async () => {
    const { db, kall } = lagDb(); app.settDb(db);
    const o = nyBil({ fakturert: true }); S.ordrer = [o]; app.settAktivOrdre(o.id);
    await sandbox.bekreftGodkjenn();
    expect(o.status).toBe('arkivert');
    expect(o.godkjent).toBe(true);
    expect(confirms).toEqual([]);
    expect(oppdateringer(kall)).toEqual([{ godkjent: true, godkjenner_navn: 'TEST - Godkjenner', status: 'arkivert' }]);
    const linje = o.endringer.find((e) => /^Godkjent og lukket av/.test(e.txt)).txt;
    expect(linje).not.toMatch(/UFAKTURERT/);
  });
  it('admin: ufakturert bil lukkes etter bekreftelse, og logglinjen sier at den ble arkivert ufakturert', async () => {
    app.settMe(ADMIN);
    const { db, kall } = lagDb({ godkjenner: { navn: 'TEST - Admin', rolle: 'admin' } }); app.settDb(db);
    const o = nyBil(); S.ordrer = [o]; app.settAktivOrdre(o.id);
    await sandbox.bekreftGodkjenn();
    expect(confirms).toHaveLength(1);
    expect(confirms[0]).toMatch(/IKKE fakturert/);
    expect(o.status).toBe('arkivert');
    expect(oppdateringer(kall)).toHaveLength(1);
    expect(o.endringer.some((e) => /^Godkjent og lukket av TEST - Admin.*\(arkivert UFAKTURERT - overstyrt av admin\)$/.test(e.txt))).toBe(true);
  });
  it('admin som trykker Avbryt: ingenting skrives', async () => {
    app.settMe(ADMIN);
    sandbox.confirm = (t) => { confirms.push(t); return false; };
    const { db, kall } = lagDb({ godkjenner: { navn: 'TEST - Admin', rolle: 'admin' } }); app.settDb(db);
    const o = nyBil(); S.ordrer = [o]; app.settAktivOrdre(o.id);
    await sandbox.bekreftGodkjenn();
    expect(o.status).toBe('aktiv');
    expect(o.godkjent).toBeFalsy();
    expect(oppdateringer(kall)).toEqual([]);
  });
  it('innlogget godkjenner som får en admin til å taste PIN-en: fortsatt sperret (overstyring krever innlogget admin, som tvangsflyt)', async () => {
    const { db, kall } = lagDb({ godkjenner: { navn: 'TEST - Admin', rolle: 'admin' } }); app.settDb(db);
    const o = nyBil(); S.ordrer = [o]; app.settAktivOrdre(o.id);
    await sandbox.bekreftGodkjenn();
    expect(o.status).toBe('aktiv');
    expect(oppdateringer(kall)).toEqual([]);
  });
});

describe('sw.js', () => {
  it('CACHE er bumpet til minst v122', () => {
    const sw = readFileSync(path.resolve(__dirname, '../sw.js'), 'utf8');
    const v = Number(sw.match(/const CACHE = 'salmakern-v(\d+)'/)[1]);
    expect(v).toBeGreaterThanOrEqual(122);
  });
});
