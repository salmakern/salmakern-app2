import { describe, it, expect, beforeEach } from 'vitest';
import { lastApp } from './helpers/app-harness.js';

// Funnet ved live-testing 2026-11-28: saveMonteringsveiledninger() gjorde en direkte
// update av innstillinger.monteringsveiledninger, og beskyttelsestriggeren
// beskytt_innstillinger_lister reverserte STILLE en lagring som slettet den SISTE
// veiledningen (ikke-tom -> tom liste). Nå går lagringen via RPC-en
// lagre_monteringsveiledninger (migrasjon 20261128100000_tillat_tom_liste_markering.sql),
// som setter markeringen app.tillat_tom_liste. Serversiden er testet i
// supabase/tester/tillat_tom_liste_markering_TEST_body.sql.

function nySpion() {
  const kall = [];
  const db = {
    rpc: (navn, args) => { kall.push({ type: 'rpc', navn, args: JSON.parse(JSON.stringify(args)) }); return Promise.resolve({ data: null, error: null }); },
    from: (tabell) => ({
      upsert: (rad) => { kall.push({ type: 'upsert', tabell, rad }); return Promise.resolve({ error: null }); },
      update: (rad) => ({ eq: () => { kall.push({ type: 'update', tabell, rad }); return Promise.resolve({ error: null }); } }),
    }),
    storage: { from: () => ({ list: () => Promise.resolve({ data: [], error: null }), remove: () => Promise.resolve({ error: null }) }) },
  };
  return { db, kall };
}

describe('saveMonteringsveiledninger() lagrer via RPC-en lagre_monteringsveiledninger', () => {
  let app, kall;
  beforeEach(() => {
    app = lastApp();
    const s = nySpion();
    kall = s.kall;
    app.settDb(s.db);
    app.S.monteringsveiledninger = [{ id: 'mv1', modell: 'KIA EV9', tittel: '', steg: [] }];
  });

  it('kaller db.rpc med hele lista som p_liste, og gjør ingen direkte update/upsert', () => {
    app.kjor('saveMonteringsveiledninger()');
    const rpc = kall.filter(k => k.type === 'rpc');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].navn).toBe('lagre_monteringsveiledninger');
    expect(rpc[0].args).toEqual({ p_liste: [{ id: 'mv1', modell: 'KIA EV9', tittel: '', steg: [] }] });
    expect(kall.some(k => k.type === 'update' || k.type === 'upsert')).toBe(false);
  });

  it('en tom liste (siste veiledning slettet) sendes som [] via RPC-en', () => {
    app.S.monteringsveiledninger = [];
    app.kjor('saveMonteringsveiledninger()');
    const rpc = kall.find(k => k.type === 'rpc');
    expect(rpc.args).toEqual({ p_liste: [] });
  });

  it('manglende lista (undefined) sendes som []', () => {
    app.S.monteringsveiledninger = undefined;
    app.kjor('saveMonteringsveiledninger()');
    expect(kall.find(k => k.type === 'rpc').args).toEqual({ p_liste: [] });
  });

  it('slettMontering() på den siste veiledningen ender i en RPC med tom liste', async () => {
    app.kjor('window.confirm = () => true; globalThis.confirm = () => true;');
    await app.kjor("slettMontering('mv1')");
    const rpc = kall.filter(k => k.type === 'rpc' && k.navn === 'lagre_monteringsveiledninger');
    expect(rpc).toHaveLength(1);
    expect(rpc[0].args).toEqual({ p_liste: [] });
    expect(kall.some(k => k.type === 'update')).toBe(false);
  });
});
