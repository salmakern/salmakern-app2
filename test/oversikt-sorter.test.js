import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { lastApp } from './helpers/app-harness.js';

// Oversikt: «Ikke satt i kalender først» (Henrik 2026-12-09: «hvordan får jeg sortert etter hvem
// som er satt opp på time og ikke»). Samme mønster som «Hengerfeste først» på Ordre-fanen (se
// test/ordre-sok-sorter.test.js) - ordrer uten kalenderDato øverst, resten under i vanlig
// rekkefølge (sorterOrdre), i BEGGE listene (Aktive og Ventende) via ett felles valg.

const app = lastApp();
const { sandbox, S } = app;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.resolve(__dirname, '../salmakern.html'), 'utf8').replace(/\r\n/g, '\n');

const el = (id) => sandbox.document.getElementById(id);
const bil = (id, chassis, ordreStatus, ankomst, kalenderDato) => sandbox.dbToOrdre({
  id, status: 'aktiv', ordre_status: ordreStatus, chassis, regnr: '', kunde: 'TEST Kunde AS',
  ankomstdato: ankomst, kalender_dato: kalenderDato || null, kalender_tid: kalenderDato ? '10:00' : null,
});
// Plasseringen i den tegnede lista, i rekkefølgen kortene står.
const rekkefolge = (h, chassisListe) => chassisListe.map((c) => [c, h.indexOf(c)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([c]) => c);

const A = 'TESTOVSORTA000000A', B = 'TESTOVSORTB000000B', C = 'TESTOVSORTC000000C', D = 'TESTOVSORTD000000D';

function kjor() {
  sandbox.renderOversikt('');
  return { aktiv: String(el('activeList').innerHTML), venter: String(el('pendingList').innerHTML) };
}

beforeEach(() => {
  S.ordrer = []; S.kontakter = []; S.ansatte = [];
  app.settMe({ id: 1, navn: 'TEST - Admin', rolle: 'admin' });
  app.settAktivOrdre(null);
  app.settDb(null);
  el('sokInput').value = '';
  el('oversiktSorterValg').value = '';
});

describe('Oversikt: sortering «Ikke satt i kalender først»', () => {
  beforeEach(() => {
    // Ankomst stigende: A, B, C, D (samme status, så vanlig rekkefølge er A, B, C, D). A og C har kalenderdato, B og D ikke.
    S.ordrer = [
      bil('ord_TOV1', A, 'paabegynt', '2026-11-01', '2026-11-10'),
      bil('ord_TOV2', B, 'paabegynt', '2026-11-02', null),
      bil('ord_TOV3', C, 'paabegynt', '2026-11-03', '2026-11-11'),
      bil('ord_TOV4', D, 'paabegynt', '2026-11-04', null),
    ];
  });

  it('standard rekkefølge er uendret (A, B, C, D)', () => {
    expect(rekkefolge(kjor().aktiv, [A, B, C, D])).toEqual([A, B, C, D]);
  });

  it('«Ikke satt i kalender først»: de uten kalenderdato øverst (B, D), så resten (A, C), vanlig rekkefølge innenfor hver gruppe', () => {
    el('oversiktSorterValg').value = 'ikke_kalender';
    expect(rekkefolge(kjor().aktiv, [A, B, C, D])).toEqual([B, D, A, C]);
  });

  it('gjelder også «Ikke påbegynt»-lista (Ventende), samme valg for begge', () => {
    S.ordrer = [
      bil('ord_TOV5', A, 'ikke_paabegynt', '2026-11-01', '2026-11-10'),
      bil('ord_TOV6', B, 'ikke_paabegynt', '2026-11-02', null),
      bil('ord_TOV7', C, 'ikke_paabegynt', '2026-11-03', '2026-11-11'),
      bil('ord_TOV8', D, 'ikke_paabegynt', '2026-11-04', null),
    ];
    expect(rekkefolge(kjor().venter, [A, B, C, D])).toEqual([A, B, C, D]);
    el('oversiktSorterValg').value = 'ikke_kalender';
    expect(rekkefolge(kjor().venter, [A, B, C, D])).toEqual([B, D, A, C]);
  });

  it('sorteringen virker sammen med søket (bare treff vises, fortsatt uten kalenderdato først)', () => {
    el('oversiktSorterValg').value = 'ikke_kalender';
    el('sokInput').value = 'testovsort';
    expect(rekkefolge(kjor().aktiv, [A, B, C, D])).toEqual([B, D, A, C]);
    el('sokInput').value = 'testovsortc';
    expect(rekkefolge(kjor().aktiv, [A, B, C, D])).toEqual([C]);
  });

  it('prioritert teller fortsatt innenfor gruppen', () => {
    S.ordrer.find((o) => o.id === 'ord_TOV3').prioritert = true; // C: med kalenderdato, prioritert
    el('oversiktSorterValg').value = 'ikke_kalender';
    expect(rekkefolge(kjor().aktiv, [A, B, C, D])).toEqual([B, D, C, A]);
  });

  it('valget finnes i nedtrekket i salmakern.html', () => {
    const sorter = html.slice(html.indexOf('id="oversiktSorterValg"'));
    expect(sorter.slice(0, sorter.indexOf('</select>'))).toContain('<option value="ikke_kalender">Ikke satt i kalender først</option>');
  });
});
