import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadScript } from './helpers/load-script.js';
import { lastApp } from './helpers/app-harness.js';

const rot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// PDF-verktøyet (2026-12-16, bare admin): slå sammen, fjerne/omorganisere sider, tegne/signere,
// konvertere bilde⇄PDF. All rendering/tegning/eksport trenger ekte canvas/pdf.js/pdf-lib og er
// derfor IKKE testbar her (verifisert i nettleser) - denne filen dekker den rene logikken:
// filtype-gjenkjenning, dataURL→bytes, og sidelistens rekkefølge/fjerning/nullstilling.
// _pvTestState/_pvTestSettSider/_pvTestSettKilder er testhjelpere (se vm-kvirken i CLAUDE.md:
// `let` på toppnivå blir ikke synlig på sandbox-objektet, bare function-deklarasjoner).

function last() {
  // document.getElementById gir alltid null -> pvRenderGrid() (kalt av pvFlyttSide/pvFjernSide/
  // pvNullstill) returnerer tidlig uten å røre noe mer av DOM-et.
  return loadScript('pdf-verktoy.js', {
    atob: globalThis.atob,
    document: { getElementById: () => null },
  });
}

describe('pvFiltype', () => {
  const { pvFiltype } = last();
  it('kjenner igjen PDF på MIME-type', () => {
    expect(pvFiltype({ type: 'application/pdf', name: 'noe.pdf' })).toBe('pdf');
  });
  it('kjenner igjen PDF på filnavn når MIME-typen mangler (f.eks. en eldre nettleser)', () => {
    expect(pvFiltype({ type: '', name: 'DOKUMENT.PDF' })).toBe('pdf');
  });
  it('kjenner igjen bilder på MIME-type', () => {
    expect(pvFiltype({ type: 'image/png', name: 'foto.png' })).toBe('bilde');
    expect(pvFiltype({ type: 'image/jpeg', name: 'foto.jpg' })).toBe('bilde');
  });
  it('gir null for en filtype som verken er PDF eller bilde', () => {
    expect(pvFiltype({ type: 'text/plain', name: 'notat.txt' })).toBeNull();
  });
  it('gir null uten fil', () => {
    expect(pvFiltype(null)).toBeNull();
    expect(pvFiltype(undefined)).toBeNull();
  });
});

describe('pvDataUrlTilBytes', () => {
  const { pvDataUrlTilBytes } = last();
  it('dekoder base64-delen av en dataURL til riktige bytes', () => {
    // "AB" → base64 "QUI=" (A=0x41, B=0x42)
    const bytes = pvDataUrlTilBytes('data:application/octet-stream;base64,QUI=');
    expect(Array.from(bytes)).toEqual([0x41, 0x42]);
  });
  it('gir tomt resultat for en dataURL uten innhold etter komma', () => {
    const bytes = pvDataUrlTilBytes('data:image/png;base64,');
    expect(bytes.length).toBe(0);
  });
});

describe('sidelisten: rekkefølge, fjerning, nullstilling', () => {
  let sandbox;
  beforeEach(() => { sandbox = last(); });

  function sider(n) {
    return Array.from({ length: n }, (_, i) => ({ id: 's' + i, kildeId: 'k1', type: 'pdf', sideIndex: i, annotasjonDataUrl: null }));
  }

  it('pvFlyttSide flytter en side forover i lista', () => {
    sandbox._pvTestSettSider(sider(4)); // s0 s1 s2 s3
    sandbox.pvFlyttSide('s0', 's2');
    expect(sandbox._pvTestState().pvSider.map(s => s.id)).toEqual(['s1', 's2', 's0', 's3']);
  });

  it('pvFlyttSide flytter en side bakover i lista', () => {
    sandbox._pvTestSettSider(sider(4));
    sandbox.pvFlyttSide('s3', 's1');
    expect(sandbox._pvTestState().pvSider.map(s => s.id)).toEqual(['s0', 's3', 's1', 's2']);
  });

  it('pvFlyttSide gjør ingenting når kilde og mål er samme side', () => {
    sandbox._pvTestSettSider(sider(3));
    sandbox.pvFlyttSide('s1', 's1');
    expect(sandbox._pvTestState().pvSider.map(s => s.id)).toEqual(['s0', 's1', 's2']);
  });

  it('pvFlyttSide gjør ingenting når en av id-ene ikke finnes (f.eks. et drag fra en annen side som allerede er fjernet)', () => {
    sandbox._pvTestSettSider(sider(3));
    sandbox.pvFlyttSide('finnes-ikke', 's1');
    expect(sandbox._pvTestState().pvSider.map(s => s.id)).toEqual(['s0', 's1', 's2']);
  });

  it('pvFjernSide fjerner nøyaktig den valgte siden og lar resten stå i samme rekkefølge', () => {
    sandbox._pvTestSettSider(sider(4));
    sandbox.pvFjernSide('s2');
    expect(sandbox._pvTestState().pvSider.map(s => s.id)).toEqual(['s0', 's1', 's3']);
  });

  it('pvNullstill tømmer både sider og kilder', () => {
    sandbox._pvTestSettSider(sider(3));
    sandbox._pvTestSettKilder([{ id: 'k1', navn: 'test.pdf', type: 'pdf' }]);
    sandbox.pvNullstill();
    const state = sandbox._pvTestState();
    expect(state.pvSider).toEqual([]);
    expect(state.pvKilder).toEqual([]);
  });
});

describe('navigasjon og tilgang', () => {
  const html = readFileSync(path.join(rot, 'salmakern.html'), 'utf8');
  it('salmakern.html har siden, den skjulte fanen og knappen i Mer', () => {
    expect(html).toMatch(/<section id="pdfVerktoy" class="page">/);
    expect(html).toMatch(/<button class="tab" id="pdfVerktoyTab" style="display:none" onclick="showPage\('pdfVerktoy',this\)">/);
    expect(html).toMatch(/id="merPdfVerktoyBtn" style="display:none" onclick="apnePdfVerktoy\(\)"/);
  });

  const app = lastApp();
  const { sandbox } = app;
  const el = (id) => sandbox.document.getElementById(id);
  beforeEach(() => { app.settMe({ id: 990001, navn: 'TEST Admin', rolle: 'admin' }); });

  it('knappen i Mer vises bare for admin', () => {
    sandbox.renderMer();
    expect(el('merPdfVerktoyBtn').style.display).toBe('');
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    sandbox.renderMer();
    expect(el('merPdfVerktoyBtn').style.display).toBe('none');
  });

  // Den forenklede DOM-en i app-harness.js gir alltid classList.contains()=false (ren stubb), så
  // «siden ble faktisk åpnet» sjekkes ved at showPage('pdfVerktoy',...) kaller renderPdfVerktoy()
  // (samme koblingspunkt som showPage() i js/oversikt-kalender.js bruker for alle de andre sidene).
  it('apnePdfVerktoy() gjør ingenting for en ikke-admin', () => {
    app.settMe({ id: 990002, navn: 'TEST Ansatt', rolle: 'ansatt' });
    let kalt = false;
    sandbox.renderPdfVerktoy = () => { kalt = true; };
    sandbox.apnePdfVerktoy();
    expect(kalt).toBe(false);
  });

  it('apnePdfVerktoy() åpner siden for admin (showPage dispatcher til renderPdfVerktoy)', () => {
    let kalt = false;
    sandbox.renderPdfVerktoy = () => { kalt = true; };
    sandbox.apnePdfVerktoy();
    expect(kalt).toBe(true);
  });
});
