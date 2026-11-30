// send-push, type «paaminnelser_sjekk» (cron hvert 5. minutt): to nye sikkerhetsnett for Time på biltilsynet (2026-11-30).
// (1) «Time på biltilsynet i morgen» fra kl. 18:00 kvelden før, til alle, styrt av biltilsyn_kveld_varslet.
// (2) «Sjekk biltilsyn-timer» kl. 07:30-07:34: aktive bil-ordrer (ikke kun ekstrautstyr) med time FØR i dag som ikke er
//     kommet til Vist på biltilsynet / Klar for henting / Hentet, ÉN samlet melding, bare til administratorer.
// Hele funksjonen kjøres mot falsk Deno, falsk web-push og en falsk Supabase som faktisk filtrerer radene etter spørringen
// (samme teknikk som send-push-pin-sperre.test.js) - ingenting sendes til noen.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const kilde = readFileSync(path.resolve(__dirname, '../supabase/functions/send-push/index.ts'), 'utf8').replace(/\r\n/g, '\n');
const IMPORT_WEBPUSH = "import webpush from 'npm:web-push@3.6.7'";
const IMPORT_SUPABASE = "import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'";
if (!kilde.includes(IMPORT_WEBPUSH) || !kilde.includes(IMPORT_SUPABASE)) throw new Error('send-push-biltilsyn-sikkerhetsnett.test.js: fant ikke forventede importlinjer - oppdater testen');

const HEMMELIGHET = 'h'.repeat(40);
const ANSATTE = [
  { id: 17, navn: 'Admin En', rolle: 'admin', aktiv: true },
  { id: 18, navn: 'Admin To', rolle: 'admin', aktiv: true },
  { id: 19, navn: 'Admin Inaktiv', rolle: 'admin', aktiv: false },
  { id: 50, navn: 'Ansatt', rolle: 'ansatt', aktiv: true },
];
const SUBS = [17, 18, 19, 50].map((id) => ({ ansatt_id: id, endpoint: `https://push.test/${id}`, p256dh: 'a', auth: 'b' }));

// En ordre med alle kolonnene spørringene ser på.
const ordre = (over) => ({
  id: 'ord_x', chassis: '', regnr: '', kunde: 'TEST Kunde', status: 'aktiv', ordretype: 'bil', kun_ekstrautstyr: false, ordre_status: 'paabegynt',
  tid_biltilsynet: null, tid_biltilsynet_tid: null, tid_biltilsynet_sted: '', biltilsyn_varslet: false, biltilsyn_kveld_varslet: false, ...over,
});

// Falsk Supabase: filtrerer radene etter eq/neq/lt/not(is null)/not(in) og registrerer oppdateringer.
function lagSupabase(tabeller, logg) {
  return () => ({
    from: (tabell) => {
      const filtre = []; let oppdatering = null; let enkel = false;
      const anvend = () => (tabeller[tabell] ?? []).filter((r) => filtre.every((f) => f(r)));
      const q = {
        select: () => q,
        eq: (k, v) => { filtre.push((r) => r[k] === v); return q; },
        neq: (k, v) => { filtre.push((r) => r[k] !== v); return q; },
        lt: (k, v) => { filtre.push((r) => r[k] != null && r[k] < v); return q; },
        not: (k, op, v) => {
          if (op === 'is' && v === null) filtre.push((r) => r[k] != null);
          else if (op === 'in') { const liste = String(v).replace(/[()]/g, '').split(','); filtre.push((r) => !liste.includes(r[k])); }
          else if (op === 'is') filtre.push((r) => r[k] !== v);
          else throw new Error('ukjent not-operator ' + op);
          return q;
        },
        in: (k, v) => { filtre.push((r) => v.includes(r[k])); return q; },
        order: () => q,
        maybeSingle: () => { enkel = true; return q; },
        update: (o) => { oppdatering = o; return q; },
        delete: () => q,
        then: (res, rej) => {
          let data;
          if (oppdatering) {
            const treff = anvend();
            logg.push({ tabell, oppdatering, ider: treff.map((r) => r.id) });
            for (const r of treff) Object.assign(r, oppdatering);
            data = null;
          } else {
            const rader = tabell === 'push_abonnement' ? SUBS : anvend().map((r) => ({ ...r }));
            data = enkel ? (rader[0] ?? null) : rader;
          }
          return Promise.resolve({ data, error: null }).then(res, rej);
        },
      };
      return q;
    },
  });
}

const tmpFiler = [];
afterEach(() => { vi.useRealTimers(); while (tmpFiler.length) { try { unlinkSync(tmpFiler.pop()); } catch { /* borte */ } } });

// klokkeUtc: tidspunktet funksjonen ser (osloNaa regner om til norsk tid). Desember = UTC+1.
async function kjor({ klokkeUtc, ordrer, moter = [] }) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(klokkeUtc));
  const sendt = []; const logg = []; let handler = null;
  const tabeller = { ordrer, moter, ansatte: ANSATTE, innstillinger: [{ id: 1, biltilsyn_reisetider: [] }] };
  const env = { VAPID_PUBLIC_KEY: 'x', VAPID_PRIVATE_KEY: 'y', VAPID_EMAIL: 'test@example.test', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fake', SEND_PUSH_SERVER_SECRET: HEMMELIGHET };
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  globalThis.fetch = async () => new Response('[]', { status: 200 });
  globalThis.__SENDT__ = sendt;
  globalThis.__SUPABASE__ = lagSupabase(tabeller, logg);
  const suffix = Math.random().toString(36).slice(2);
  const shimWp = path.resolve(__dirname, `_spb_wp_${suffix}.mjs`), shimSb = path.resolve(__dirname, `_spb_sb_${suffix}.mjs`), hoved = path.resolve(__dirname, `_spb_tmp_${suffix}.ts`);
  tmpFiler.push(shimWp, shimSb, hoved);
  writeFileSync(shimWp, 'export default { setVapidDetails() {}, sendNotification: async (s, melding) => { globalThis.__SENDT__.push({ endpoint: s.endpoint, ...JSON.parse(melding) }); } }\n');
  writeFileSync(shimSb, 'export function createClient() { return globalThis.__SUPABASE__(); }\n');
  writeFileSync(hoved, kilde.replace(IMPORT_WEBPUSH, `import webpush from './${path.basename(shimWp)}'`).replace(IMPORT_SUPABASE, `import { createClient } from './${path.basename(shimSb)}'`));
  const logOrig = console.log, errOrig = console.error; console.log = () => {}; console.error = () => {};
  try {
    await import(/* @vite-ignore */ pathToFileURL(hoved).href);
    const res = await handler(new Request('https://x.supabase.co/functions/v1/send-push', { method: 'POST', headers: { 'x-server-secret': HEMMELIGHET }, body: JSON.stringify({ type: 'paaminnelser_sjekk' }) }));
    return { status: res.status, sendt, logg, tabeller };
  } finally { console.log = logOrig; console.error = errOrig; }
}
const titler = (sendt, t) => sendt.filter((s) => s.title === t);
const mottakere = (sendt, t) => [...new Set(titler(sendt, t).map((s) => s.endpoint))].sort();

// I dag (norsk tid) er 2026-12-02 i alle testene; i morgen er 2026-12-03.
describe('send-push: Time på biltilsynet i morgen (fra kl. 18:00 kvelden før)', () => {
  const imorgen = () => [
    ordre({ id: 'ord_a', chassis: 'TESTCHASSIS00001', tid_biltilsynet: '2026-12-03', tid_biltilsynet_tid: '09:30', tid_biltilsynet_sted: 'Tønsberg' }),
    ordre({ id: 'ord_b', regnr: 'TEST123', tid_biltilsynet: '2026-12-03', tid_biltilsynet_tid: '11:00', biltilsyn_kveld_varslet: true }), // alt varslet
    ordre({ id: 'ord_c', regnr: 'TEST456', tid_biltilsynet: '2026-12-03', tid_biltilsynet_tid: null }), // ingen klokkeslett
    ordre({ id: 'ord_d', regnr: 'TEST789', tid_biltilsynet: '2026-12-04', tid_biltilsynet_tid: '08:00' }), // overmorgen
    ordre({ id: 'ord_e', regnr: 'TESTIDAG', tid_biltilsynet: '2026-12-02', tid_biltilsynet_tid: '23:00' }), // i dag, langt frem
  ];

  it('kl. 18:05: varsel til ALLE for ordren med time i morgen som ikke er varslet, og flagget settes bare på den', async () => {
    const { status, sendt, logg, tabeller } = await kjor({ klokkeUtc: '2026-12-02T17:05:00Z', ordrer: imorgen() });
    expect(status).toBe(200);
    const m = titler(sendt, 'Time på biltilsynet i morgen');
    expect(mottakere(sendt, 'Time på biltilsynet i morgen')).toEqual(SUBS.map((s) => s.endpoint).sort());
    expect(new Set(m.map((s) => s.body))).toEqual(new Set(['TESTCHASSIS00001 skal på biltilsynet i morgen kl. 09:30 (Tønsberg)']));
    expect(m[0].url).toBe('/salmakern.html?ordre=ord_a');
    expect(logg.filter((l) => 'biltilsyn_kveld_varslet' in l.oppdatering)).toEqual([{ tabell: 'ordrer', oppdatering: { biltilsyn_kveld_varslet: true }, ider: ['ord_a'] }]);
    expect(tabeller.ordrer.find((o) => o.id === 'ord_a').biltilsyn_varslet).toBe(false); // det andre flagget røres ikke
  });

  it('kl. 17:55: ingen kveldsvarsel, ingen flagg endret', async () => {
    const { sendt, logg } = await kjor({ klokkeUtc: '2026-12-02T16:55:00Z', ordrer: imorgen() });
    expect(titler(sendt, 'Time på biltilsynet i morgen')).toEqual([]);
    expect(logg.filter((l) => 'biltilsyn_kveld_varslet' in l.oppdatering)).toEqual([]);
  });

  it('andre kjøring samme kveld (kl. 18:10) sender ikke på nytt', async () => {
    const ordrer = imorgen();
    ordrer[0].biltilsyn_kveld_varslet = true; // satt av kjøringen kl. 18:05
    const { sendt } = await kjor({ klokkeUtc: '2026-12-02T17:10:00Z', ordrer });
    expect(titler(sendt, 'Time på biltilsynet i morgen')).toEqual([]);
  });

  it('samme-dags-varselet (N min før) er uendret og uavhengig av kveldsflagget', async () => {
    const ordrer = [ordre({ id: 'ord_s', chassis: 'TESTSAMMEDAG0001', tid_biltilsynet: '2026-12-02', tid_biltilsynet_tid: '09:20', biltilsyn_kveld_varslet: true })];
    const { sendt, logg } = await kjor({ klokkeUtc: '2026-12-02T08:00:00Z', ordrer }); // 09:00 norsk tid
    expect(titler(sendt, 'Time på biltilsynet snart').map((s) => s.body)).toContain('TESTSAMMEDAG0001 skal på biltilsynet kl. 09:20');
    expect(logg.find((l) => 'biltilsyn_varslet' in l.oppdatering)).toEqual({ tabell: 'ordrer', oppdatering: { biltilsyn_varslet: true }, ider: ['ord_s'] });
  });
});

describe('send-push: glemt/ikke oppdatert biltilsyn-time (kl. 07:30, bare admin)', () => {
  const blanding = () => [
    ordre({ id: 'ord_g1', chassis: 'TESTGLEMT0000001', tid_biltilsynet: '2026-11-28', tid_biltilsynet_tid: '10:00', tid_biltilsynet_sted: 'Tønsberg', ordre_status: 'paabegynt' }),
    ordre({ id: 'ord_g2', regnr: 'TESTREG01', tid_biltilsynet: '2026-12-01', tid_biltilsynet_tid: '09:00', ordre_status: 'klar_biltilsyn' }),
    ordre({ id: 'ord_vist', chassis: 'TESTVIST00000001', tid_biltilsynet: '2026-11-28', ordre_status: 'vist_biltilsyn' }),
    ordre({ id: 'ord_klar', chassis: 'TESTKLAR00000001', tid_biltilsynet: '2026-11-28', ordre_status: 'klar_henting' }),
    ordre({ id: 'ord_hentet', chassis: 'TESTHENT00000001', tid_biltilsynet: '2026-11-28', ordre_status: 'hentet' }),
    ordre({ id: 'ord_ark', chassis: 'TESTARKIV0000001', tid_biltilsynet: '2026-11-28', status: 'arkivert' }),
    ordre({ id: 'ord_lev', chassis: 'TESTLEV000000001', tid_biltilsynet: '2026-11-28', ordretype: 'leveranse', ordre_status: 'lev_under_arbeid' }),
    ordre({ id: 'ord_kun', chassis: 'TESTKUN000000001', tid_biltilsynet: '2026-11-28', kun_ekstrautstyr: true }),
    ordre({ id: 'ord_idag', chassis: 'TESTIDAG00000001', tid_biltilsynet: '2026-12-02', tid_biltilsynet_tid: '13:00' }),
    ordre({ id: 'ord_ingen', chassis: 'TESTINGEN0000001', tid_biltilsynet: null }),
  ];

  it('kl. 07:30: ÉN samlet melding med bare de glemte, bare til aktive admin-kontoer', async () => {
    const { status, sendt, logg } = await kjor({ klokkeUtc: '2026-12-02T06:30:00Z', ordrer: blanding() });
    expect(status).toBe(200);
    const m = titler(sendt, 'Sjekk biltilsyn-timer');
    expect(mottakere(sendt, 'Sjekk biltilsyn-timer')).toEqual(['https://push.test/17', 'https://push.test/18']);
    expect(new Set(m.map((s) => s.body))).toEqual(new Set(['TESTGLEMT0000001 (28.11, Tønsberg) · TESTREG01 (01.12)']));
    expect(m[0].url).toBe('/salmakern.html'); // flere ordrer: ingen enkelt ordre-lenke
    expect(logg).toEqual([]); // ingen flagg skrives
  });

  it('én glemt ordre: meldingen lenker til ordren', async () => {
    const { sendt } = await kjor({ klokkeUtc: '2026-12-02T06:30:00Z', ordrer: [blanding()[0], blanding()[2]] });
    expect(titler(sendt, 'Sjekk biltilsyn-timer').map((s) => s.url)).toEqual(['/salmakern.html?ordre=ord_g1', '/salmakern.html?ordre=ord_g1']);
  });

  it.each([
    ['07:25', '2026-12-02T06:25:00Z'],
    ['07:35', '2026-12-02T06:35:00Z'],
    ['12:00', '2026-12-02T11:00:00Z'],
    ['18:30', '2026-12-02T17:30:00Z'],
  ])('kl. %s: ingen glemt-melding', async (_, klokkeUtc) => {
    const { sendt } = await kjor({ klokkeUtc, ordrer: blanding() });
    expect(titler(sendt, 'Sjekk biltilsyn-timer')).toEqual([]);
  });

  it('en kjøring som starter noen sekunder for sent (07:34:50) teller fortsatt', async () => {
    const { sendt } = await kjor({ klokkeUtc: '2026-12-02T06:34:50Z', ordrer: blanding() });
    expect(titler(sendt, 'Sjekk biltilsyn-timer')).toHaveLength(2);
  });

  it('ingen glemte: ingen melding', async () => {
    const { status, sendt } = await kjor({ klokkeUtc: '2026-12-02T06:30:00Z', ordrer: blanding().slice(2) });
    expect(status).toBe(200);
    expect(sendt).toEqual([]);
  });

  it('mer enn 10 glemte: de 10 første og «og N til»', async () => {
    const mange = Array.from({ length: 12 }, (_, i) => ordre({ id: 'ord_m' + i, regnr: 'TESTM' + String(i).padStart(2, '0'), tid_biltilsynet: '2026-11-2' + (i % 9) }));
    const { sendt } = await kjor({ klokkeUtc: '2026-12-02T06:30:00Z', ordrer: mange });
    const body = titler(sendt, 'Sjekk biltilsyn-timer')[0].body;
    expect(body.split(' · ')).toHaveLength(11);
    expect(body.endsWith('og 2 til')).toBe(true);
  });
});
