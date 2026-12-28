import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

// Regresjonstest for endring bedt om av Henrik 2026-09-18: Admin-ark skal alltid vise
// radene sortert etter Time bekreftet (dato+tid), tidligst øverst - i stedet for den
// tidligere manuelle dra-og-slipp-rekkefølgen (rekkefolge-feltet). Rader uten Time
// bekreftet ennå havner sist.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const coreKode = readFileSync(path.resolve(__dirname, '../js/core.js'), 'utf8');
const adminArkKode = readFileSync(path.resolve(__dirname, '../js/admin-ark.js'), 'utf8');

function nyEnvironment() {
  const sandbox = {
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, Set, Map, Promise, RegExp,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    window: { addEventListener() {}, location: { hostname: 'localhost' } },
    document: { addEventListener() {}, getElementById() { return null; }, createElement() { return { style: {}, appendChild(){} }; }, head: { appendChild() {} } },
    location: { hostname: 'localhost' },
    setInterval() {}, clearInterval() {}, setTimeout() {}, clearTimeout() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(coreKode, sandbox, { filename: 'core.js' });
  vm.runInContext(adminArkKode, sandbox, { filename: 'admin-ark.js' });
  vm.runInContext(`
    function _setS(v){ S = v; }
    function _getAdminArkAar(){ return adminArkAar; }
  `, sandbox);
  return sandbox;
}

function lagOrdre(sandbox, id, chassis, overrides) {
  const aar = sandbox._getAdminArkAar();
  return {
    id, chassis, kunde: 'Kunde', eier: 'Eier',
    ankomstdato: `${aar}-01-15`, fakturert: false, endringer: [],
    ordreStatus: 'paabegynt', datoKlarHenting: '',
    ...overrides
  };
}

describe('Admin-ark sortering etter Time bekreftet', () => {
  it('sorterer rader med Time bekreftet kronologisk, tidligst øverst', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [
        lagOrdre(sandbox, 'ord_1', 'AAA111'),
        lagOrdre(sandbox, 'ord_2', 'BBB222'),
        lagOrdre(sandbox, 'ord_3', 'CCC333'),
      ],
      adminArk: [
        { id: 'ark_1', chassisNr: 'AAA111', aar, rekkefolge: 0, timeBekreftet: `${aar}-08-20`, timeBekreftetTid: '10:00' },
        { id: 'ark_2', chassisNr: 'BBB222', aar, rekkefolge: 1, timeBekreftet: `${aar}-06-01`, timeBekreftetTid: '09:00' },
        { id: 'ark_3', chassisNr: 'CCC333', aar, rekkefolge: 2, timeBekreftet: `${aar}-06-01`, timeBekreftetTid: '14:00' },
      ],
    });
    const rader = sandbox.adminArkByggRader();
    expect(rader.map(r => r.chassisNr)).toEqual(['BBB222', 'CCC333', 'AAA111']);
  });

  it('rader uten Time bekreftet havner etter alle daterte rader', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [
        lagOrdre(sandbox, 'ord_1', 'AAA111'),
        lagOrdre(sandbox, 'ord_2', 'BBB222'),
      ],
      adminArk: [
        { id: 'ark_1', chassisNr: 'AAA111', aar, rekkefolge: 0, timeBekreftet: '' },
        { id: 'ark_2', chassisNr: 'BBB222', aar, rekkefolge: 1, timeBekreftet: `${aar}-06-01`, timeBekreftetTid: '09:00' },
      ],
    });
    const rader = sandbox.adminArkByggRader();
    expect(rader.map(r => r.chassisNr)).toEqual(['BBB222', 'AAA111']);
  });

  it('rader uten Time bekreftet beholder sin innbyrdes rekkefolge-rekkefølge seg imellom', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [
        lagOrdre(sandbox, 'ord_1', 'AAA111'),
        lagOrdre(sandbox, 'ord_2', 'BBB222'),
      ],
      adminArk: [
        { id: 'ark_1', chassisNr: 'AAA111', aar, rekkefolge: 5, timeBekreftet: '' },
        { id: 'ark_2', chassisNr: 'BBB222', aar, rekkefolge: 2, timeBekreftet: '' },
      ],
    });
    const rader = sandbox.adminArkByggRader();
    expect(rader.map(r => r.chassisNr)).toEqual(['BBB222', 'AAA111']);
  });
});

// Regresjonstest for Henrik 2026-12-28: "skille mellom aktive ordre ... og når en bil er
// vist på biltilsynet så vil den havne under alle de andre" - samme inndeling som den
// håndtegnede streken i deres eksisterende Excel-ark ("TIMER SKIEN TRAFIKKSTASJON").
describe('Admin-ark gruppering: aktive over, Vist på biltilsynet-og-videre under', () => {
  it('en vist_biltilsyn-rad havner under en ikke_paabegynt-rad, selv med tidligere Time bekreftet', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [
        lagOrdre(sandbox, 'ord_1', 'AAA111', { ordreStatus: 'vist_biltilsyn' }),
        lagOrdre(sandbox, 'ord_2', 'BBB222', { ordreStatus: 'ikke_paabegynt' }),
      ],
      adminArk: [
        // AAA111 har den TIDLIGSTE bekreftede timen av de to - ville vunnet med den gamle,
        // rene Time-bekreftet-sorteringen, men skal likevel havne SIST siden den er vist.
        { id: 'ark_1', chassisNr: 'AAA111', aar, rekkefolge: 0, timeBekreftet: `${aar}-06-01`, timeBekreftetTid: '09:00' },
        { id: 'ark_2', chassisNr: 'BBB222', aar, rekkefolge: 1, timeBekreftet: `${aar}-08-20`, timeBekreftetTid: '10:00' },
      ],
    });
    const rader = sandbox.adminArkByggRader();
    expect(rader.map(r => r.chassisNr)).toEqual(['BBB222', 'AAA111']);
  });

  it('klar_henting og hentet havner også i "vist"-gruppen, under alt som er paabegynt/ikke_veid/klar_visning', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [
        lagOrdre(sandbox, 'ord_1', 'HENTET1', { ordreStatus: 'hentet' }),
        lagOrdre(sandbox, 'ord_2', 'KLARH1', { ordreStatus: 'klar_henting' }),
        lagOrdre(sandbox, 'ord_3', 'VIST1', { ordreStatus: 'vist_biltilsyn' }),
        lagOrdre(sandbox, 'ord_4', 'KLARV1', { ordreStatus: 'klar_visning' }),
        lagOrdre(sandbox, 'ord_5', 'IKKEV1', { ordreStatus: 'ikke_veid' }),
        lagOrdre(sandbox, 'ord_6', 'PAABEG1', { ordreStatus: 'paabegynt' }),
      ],
      adminArk: [],
    });
    const rader = sandbox.adminArkByggRader();
    const posisjon = chassis => rader.findIndex(r => r.chassisNr === chassis);
    // Alle tre "aktive" skal stå FØR alle tre "vist"-rader, uansett rekkefølge seg imellom.
    const sisteAktive = Math.max(posisjon('KLARV1'), posisjon('IKKEV1'), posisjon('PAABEG1'));
    const forsteVist = Math.min(posisjon('HENTET1'), posisjon('KLARH1'), posisjon('VIST1'));
    expect(sisteAktive).toBeLessThan(forsteVist);
  });

  it('en løs rad (ingen matchende ordre) havner i den aktive gruppen, ikke nederst', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [
        lagOrdre(sandbox, 'ord_1', 'VIST1', { ordreStatus: 'vist_biltilsyn' }),
      ],
      adminArk: [
        { id: 'ark_lose', chassisNr: 'LOSRAD1', aar, rekkefolge: 0, forhandler: 'Gammel import AS' },
      ],
    });
    const rader = sandbox.adminArkByggRader();
    expect(rader.map(r => r.chassisNr)).toEqual(['LOSRAD1', 'VIST1']);
  });
});

// Regresjonstest for den nye fri fargevelgeren (Henrik 2026-12-28): tekstFarger skal følge
// raden gjennom hele kjeden - fra S.adminArk, via adminArkByggRader() (visningsformen), og
// tilbake inn i en lagre-payload (adminArkLagreFelter).
describe('Admin-ark tekstFarger (fri fargevelger per celle)', () => {
  it('tekstFarger fra S.adminArk følger med ut i visningsraden', () => {
    const sandbox = nyEnvironment();
    const aar = sandbox._getAdminArkAar();
    sandbox._setS({
      ordrer: [lagOrdre(sandbox, 'ord_1', 'AAA111')],
      adminArk: [
        { id: 'ark_1', chassisNr: 'AAA111', aar, rekkefolge: 0, tekstFarger: { forhandler: '#ff0000' } },
      ],
    });
    const rader = sandbox.adminArkByggRader();
    expect(rader[0].tekstFarger).toEqual({ forhandler: '#ff0000' });
  });

  it('en rad uten lagret tekstFarger får et tomt objekt, ikke undefined', () => {
    const sandbox = nyEnvironment();
    sandbox._setS({ ordrer: [lagOrdre(sandbox, 'ord_1', 'AAA111')], adminArk: [] });
    const rader = sandbox.adminArkByggRader();
    expect(rader[0].tekstFarger).toEqual({});
  });
});
