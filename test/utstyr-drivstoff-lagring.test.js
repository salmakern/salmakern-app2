import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { lastApp } from './helpers/app-harness.js';

// Oppfølging av test/montering-lagring.test.js (2026-11-28): beskyttelsestriggeren
// beskytt_innstillinger_lister reverserte STILLE en lagring som slettet den SISTE utstyrsmalen
// eller drivstoffsatsen (ikke-tom -> tom liste), fordi begge gikk via den generelle upserten
// saveInnstillinger(). Nå går de via RPC-ene lagre_utstyr_maler / lagre_drivstoff_satser
// (migrasjon 20261128120000_lagre_utstyr_drivstoff_rpc.sql), som setter markeringen
// app.tillat_tom_liste, og den generelle upserten er omdøpt til saveBiltilsynReisetider() og
// skriver bare biltilsyn_reisetider. Serversiden: supabase/tester/lagre_utstyr_drivstoff_rpc_TEST_body.sql.

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function nySpion() {
  const kall = [];
  const db = {
    rpc: (navn, args) => { kall.push({ type: 'rpc', navn, args: JSON.parse(JSON.stringify(args)) }); return Promise.resolve({ data: null, error: null }); },
    from: (tabell) => ({
      upsert: (rad) => { kall.push({ type: 'upsert', tabell, rad: JSON.parse(JSON.stringify(rad)) }); return Promise.resolve({ error: null }); },
      update: (rad) => ({ eq: () => { kall.push({ type: 'update', tabell, rad }); return Promise.resolve({ error: null }); } }),
    }),
  };
  return { db, kall };
}

describe('utstyr_maler og drivstoff_satser lagres via RPC (siste element kan slettes)', () => {
  let app, kall;
  const mal = { id: 'u1', navn: 'TEST mal', biltype: '', punkter: ['A'] };
  const sats = { id: 'ds1', navn: 'TEST sats', type: 'bos', verdi: 0 };
  beforeEach(() => {
    app = lastApp();
    const s = nySpion();
    kall = s.kall;
    app.settDb(s.db);
    app.kjor('window.confirm = () => true; globalThis.confirm = () => true;');
    app.S.utstyrMaler = [{ ...mal }];
    app.S.drivstoffSatser = [{ ...sats }];
    app.S.biltilsynReisetider = [{ id: 'br1', sted: 'TEST', minutter: 20 }];
  });

  const rpcer = (navn) => kall.filter((k) => k.type === 'rpc' && k.navn === navn);
  const ingenGenerellSkriving = () => expect(kall.some((k) => k.type === 'upsert' || k.type === 'update')).toBe(false);

  it('slettUtstyrMalIdx() på den siste malen sender [] via lagre_utstyr_maler', () => {
    app.kjor('slettUtstyrMalIdx(0)');
    expect(rpcer('lagre_utstyr_maler')).toEqual([{ type: 'rpc', navn: 'lagre_utstyr_maler', args: { p_liste: [] } }]);
    ingenGenerellSkriving();
  });

  it('lagreUtstyrMal() (ny mal) sender hele lista via lagre_utstyr_maler', () => {
    app.kjor(`document.getElementById('uMalNavn').value = 'Ny TEST';
      document.getElementById('uMalBiltype').value = 'EV9';
      document.getElementById('uMalPunkter').value = 'P1\\nP2';
      document.getElementById('uMalEditId').value = '';
      lagreUtstyrMal();`);
    const r = rpcer('lagre_utstyr_maler');
    expect(r).toHaveLength(1);
    expect(r[0].args.p_liste).toHaveLength(2);
    expect(r[0].args.p_liste[0]).toEqual(mal);
    expect(r[0].args.p_liste[1]).toMatchObject({ navn: 'Ny TEST', biltype: 'EV9', punkter: ['P1', 'P2'] });
    ingenGenerellSkriving();
  });

  it('lagreDrivstoffSats() sender hele lista via lagre_drivstoff_satser', () => {
    app.kjor(`document.getElementById('dsNavn').value = 'Ny sats';
      document.getElementById('dsType').value = 'kr_rabatt';
      document.getElementById('dsVerdi').value = '2';
      lagreDrivstoffSats();`);
    const r = rpcer('lagre_drivstoff_satser');
    expect(r).toHaveLength(1);
    expect(r[0].args.p_liste).toHaveLength(2);
    expect(r[0].args.p_liste[1]).toMatchObject({ navn: 'Ny sats', type: 'kr_rabatt', verdi: 2 });
    ingenGenerellSkriving();
  });

  it('slettDrivstoffSats() på den siste satsen sender [] via lagre_drivstoff_satser', () => {
    app.kjor("slettDrivstoffSats('ds1')");
    expect(rpcer('lagre_drivstoff_satser')).toEqual([{ type: 'rpc', navn: 'lagre_drivstoff_satser', args: { p_liste: [] } }]);
    ingenGenerellSkriving();
  });

  it('manglende lister (undefined) sendes som []', () => {
    app.S.utstyrMaler = undefined;
    app.S.drivstoffSatser = undefined;
    app.kjor('saveUtstyrMaler(); saveDrivstoffSatser();');
    expect(rpcer('lagre_utstyr_maler')[0].args).toEqual({ p_liste: [] });
    expect(rpcer('lagre_drivstoff_satser')[0].args).toEqual({ p_liste: [] });
  });

  it('saveBiltilsynReisetider() gjør fortsatt en upsert, med bare id og biltilsyn_reisetider', () => {
    app.kjor('saveBiltilsynReisetider()');
    const up = kall.filter((k) => k.type === 'upsert' && k.tabell === 'innstillinger');
    expect(up).toHaveLength(1);
    expect(up[0].rad).toEqual({ id: 1, biltilsyn_reisetider: [{ id: 'br1', sted: 'TEST', minutter: 20 }] });
    expect(kall.some((k) => k.type === 'rpc')).toBe(false);
  });

  it('lagre/slett reisetid bruker saveBiltilsynReisetider() (ingen RPC, ingen utstyr/drivstoff i upserten)', () => {
    app.kjor("slettBiltilsynReisetid('br1')");
    const up = kall.filter((k) => k.type === 'upsert');
    expect(up).toHaveLength(1);
    expect(up[0].rad).toEqual({ id: 1, biltilsyn_reisetider: [] });
    expect(kall.some((k) => k.type === 'rpc')).toBe(false);
  });

  it('saveInnstillinger finnes ikke lenger (gammelt navn), og ingen js-fil kaller det', () => {
    expect(app.kjor('typeof saveInnstillinger')).toBe('undefined');
    const html = readFileSync(path.join(rot, 'salmakern.html'), 'utf8');
    const filer = [...html.matchAll(/<script src="(js\/[^"?]+\.js)/g)].map((m) => m[1]);
    expect(filer.length).toBeGreaterThan(5);
    for (const f of filer) {
      const kode = readFileSync(path.join(rot, f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
      expect(kode, f).not.toMatch(/saveInnstillinger\s*\(/);
    }
  });

  it('ingen kodefeil ved lasting av hele appen', () => {
    expect(app.lasteFeil).toEqual([]);
  });
});

describe('loadFromSupabase og modell-omdøping bruker de nye lagringene', () => {
  const core = readFileSync(path.join(rot, 'js/core.js'), 'utf8');
  const lager = readFileSync(path.join(rot, 'js/lager.js'), 'utf8');
  it('duplikat-ID-fiksen i utstyr_maler lagrer via saveUtstyrMaler()', () => {
    expect(core).toMatch(/if \(malIdFikset\) saveUtstyrMaler\(\);/);
  });
  it('standardsatsene (tom liste ved innlasting) lagres via saveDrivstoffSatser()', () => {
    expect(core).toMatch(/\{id:'ds_bos'[^\n]*\r?\n\s*\];\r?\n\s*saveDrivstoffSatser\(\);/);
  });
  it('omdøping av modell i Lager lagrer utstyrsmalene via saveUtstyrMaler()', () => {
    expect(lager).toMatch(/maler\.forEach\(m => \{ m\.biltype = trimmet; \}\);\r?\n\s*saveUtstyrMaler\(\);/);
  });
});
