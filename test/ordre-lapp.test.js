import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { lastApp } from './helpers/app-harness.js';

// Ordre-lapp på Leitz Icon (Henrik 2026-11-11): utskriftsstasjonen skriver ut en 60 x 25 mm lapp med QR for hver ny bil-ordre, én gang per ordre.
// Ingen ekte skriver: skrivUtHtml byttes ut med en spion, og QR-en leses tilbake med jsQR (samme skanner som appen).

const app = lastApp();
const { sandbox, S } = app;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const les = (f) => readFileSync(path.resolve(__dirname, '../' + f), 'utf8').replace(/\r\n/g, '\n');
vm.runInContext(les('js/vendor/qrcode.js'), sandbox, { filename: 'qrcode.js' });
vm.runInContext(les('js/vendor/jsQR.js'), sandbox, { filename: 'jsQR.js' });

let lager;
let utskrifter;
const vent = () => new Promise((r) => setImmediate(r));
const iDag = () => new Date().toLocaleDateString('sv-SE');
// Standard: bilen er kommet i dag (Ikke påbegynt, ankomstdato i dag) og forhandleren er skrevet inn, altså klar for automatisk lapp.
const ordre = (ms, ekstra = {}) => ({ id: 'ord_' + ms, chassis: 'WDB12345678901234', regnr: '', kunde: 'Kunde AS', merke: 'Mercedes', modell: 'Vito', status: 'aktiv', ordretype: 'bil', ordreStatus: 'ikke_paabegynt', ankomstdato: iDag(), ...ekstra });

beforeEach(() => {
  lager = new Map();
  sandbox.localStorage = { getItem: (k) => (lager.has(k) ? lager.get(k) : null), setItem: (k, v) => lager.set(k, String(v)), removeItem: (k) => lager.delete(k) };
  utskrifter = [];
  sandbox.skrivUtHtml = (html) => utskrifter.push(html);
  S.ordrer = [];
  app.settMe({ id: 2, navn: 'Ansatt', rolle: 'ansatt' });
  vm.runInContext('_ordreLappKo = [];', sandbox);
});

function lesQr(tekst, px = 4, stille = 4) {
  const m = sandbox.qrMatrise(tekst);
  const side = (m.n + 2 * stille) * px;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) {
    if (!m.mork(r, c)) continue;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const i = (((r + stille) * px + y) * side + (c + stille) * px + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0; }
  }
  return sandbox.jsQR(data, side, side)?.data;
}

describe('ordre-lapp: innhold', () => {
  it('QR-koden åpner ordren i appen og leses tilbake', () => {
    expect(lesQr(sandbox.ordreLappUrl('ord_1762851234567'))).toBe('https://salmaker.as/salmakern.html?ordre=ord_1762851234567');
    expect(lesQr(sandbox.ordreLappUrl('ord_1762851234567_ab12cd'))).toBe('https://salmaker.as/salmakern.html?ordre=ord_1762851234567_ab12cd');
  });
  it('tidspunktet leses ut av id-en fra appen og fra portalen', () => {
    expect(sandbox.ordreLappIdMs('ord_1762851234567')).toBe(1762851234567);
    expect(sandbox.ordreLappIdMs('ord_1762851234567_ab12cd')).toBe(1762851234567);
    expect(sandbox.ordreLappIdMs('noe_annet')).toBe(null);
    expect(sandbox.ordreLappIdMs(null)).toBe(null);
  });
  it('hele forhandlernavnet får plass: brytes over inntil tre linjer, og lange navn får mindre skrift (Henrik 2026-12-28)', () => {
    const navn = 'Bertel O. Steen Vestfold og Telemark AS Tønsberg';
    const dok = sandbox.byggOrdreLappDokument([ordre(1762851234567, { kunde: navn })]);
    expect(dok).toContain(navn);
    const css = dok.match(/\.kunde\{[^}]*\}/)[0];
    expect(css).not.toContain('nowrap');
    expect(css).toContain('-webkit-line-clamp:3');
    expect(sandbox.ordreLappKundeMm(navn)).toBe(2.8);
    expect(sandbox.ordreLappKundeMm('HAS Auto AS')).toBe(2.8);
    expect(sandbox.ordreLappKundeMm('x'.repeat(60))).toBe(2.5);
    expect(sandbox.ordreLappKundeMm('x'.repeat(70))).toBe(2.2);
    expect(sandbox.ordreLappKundeMm('x'.repeat(90))).toBe(2);
    expect(sandbox.ordreLappKundeMm(null)).toBe(2.8);
  });
  it('lappen har hele chassis.nr, kunde, merke/modell og 60 x 25 mm side', () => {
    const html = sandbox.byggOrdreLappDokument([ordre(1762851234567, { regnr: 'EL12345' })]);
    expect(html).toContain('@page{size:25mm 60mm;margin:0}'); // stående, som driverens «Continuous - 1"»
    expect(html).toContain('rotate(90deg)');
    expect(html).toContain('WDB12345678901234');
    expect(html).toContain('Kunde AS');
    expect(html).toContain('Mercedes Vito · EL12345 · ');
    expect(html).toContain('<svg');
  });
  it('uten chassis står reg.nr som hovedlinje, og fritekst escapes', () => {
    const html = sandbox.ordreLappHTML(ordre(1762851234567, { chassis: '', regnr: 'AB12345', kunde: '<img src=x onerror=alert(1)>' }));
    expect(html).toContain('>AB12345<');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img');
  });
  it('17 tegn chassis får skrift som rommes på tekstfeltet (ca. 34 mm)', () => {
    const mm = sandbox.ordreLappSkriftMm('WDB12345678901234');
    expect(17 * 0.68 * mm).toBeLessThanOrEqual(34.01);
    expect(sandbox.ordreLappSkriftMm('AB12345')).toBe(3.4);
  });
});

describe('ordre-lapp: utskriftsstasjon', () => {
  it('skriver ingenting når stasjonen er av (standard på alle enheter)', async () => {
    sandbox.ordreLappNyOrdre(ordre(Date.now()));
    sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
  });
  it('når den slås på, skrives ingen eksisterende ordre ut, men en ny ordre skrives ut én gang', async () => {
    S.ordrer = [ordre(Date.now() - 1000)];
    sandbox.settOrdreLappStasjon(true);
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);

    const ny = ordre(Date.now() + 5, { chassis: 'TESTWXYZ000000005' });
    S.ordrer.push(ny);
    sandbox.ordreLappNyOrdre(ny);
    sandbox.ordreLappNyOrdre(ny); // to Realtime-hendelser / to faner
    sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000005');
    expect(utskrifter[0]).not.toContain('WDB12345678901234');

    sandbox.ordreLappNyOrdre(ny); sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
  });
  it('flere nye ordrer tett etter hverandre blir én utskriftsjobb med én side per ordre', async () => {
    sandbox.settOrdreLappStasjon(true);
    const a = ordre(Date.now() + 10), b = ordre(Date.now() + 20, { chassis: 'TESTWXYZ000000002' });
    S.ordrer.push(a, b);
    sandbox.ordreLappNyOrdre(a); sandbox.ordreLappNyOrdre(b);
    sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0].match(/class="lapp"/g)).toHaveLength(2);
  });
  it('leveranser, arkiverte, «På vei», uten forhandler, uten ankomstdato og ankomst for over 7 dager siden får ingen automatisk lapp', async () => {
    sandbox.settOrdreLappStasjon(true);
    const fra = Date.now();
    const for8 = new Date(fra - 8 * 24 * 3600 * 1000).toLocaleDateString('sv-SE');
    sandbox.ordreLappNyOrdre(ordre(fra + 10, { ordretype: 'leveranse' }));
    sandbox.ordreLappNyOrdre(ordre(fra + 11, { status: 'arkivert' }));
    sandbox.ordreLappNyOrdre(ordre(fra + 12, { ordreStatus: 'paa_vei', ankomstdato: '' }));
    sandbox.ordreLappNyOrdre(ordre(fra + 13, { kunde: '   ' }));
    sandbox.ordreLappNyOrdre(ordre(fra + 14, { ankomstdato: '' }));
    sandbox.ordreLappNyOrdre(ordre(fra + 15, { ankomstdato: for8 }));
    sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
  });
  // Henrik 2026-11-13: lappen skal komme når ordren får status Ikke påbegynt OG forhandleren er skrevet inn, og datoen skal være ankomstdatoen.
  it('En «På vei»-ordre får lapp først når den blir Ikke påbegynt og forhandleren er fylt inn, med ankomstdatoen på lappen', async () => {
    sandbox.settOrdreLappStasjon(true);
    const o = ordre(Date.now() + 100, { chassis: 'TESTWXYZ000000020', ordreStatus: 'paa_vei', ankomstdato: '', kunde: '' });
    S.ordrer = [o];
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
    o.ordreStatus = 'ikke_paabegynt'; o.ankomstdato = iDag(); // som endreStatus gjør (dagens dato: en fast dato ville falt utenfor 7-dagersgrensen)
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0); // forhandleren mangler ennå
    o.kunde = 'TEST - Forhandler AS';
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000020');
    expect(utskrifter[0]).toContain(iDag().split('-').reverse().join('.'));
    o.ordreStatus = 'under_arbeid';
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1); // aldri to ganger
  });
  // Henrik 2026-11-19: to biler som sto «På vei» da stasjonen ble slått på fikk aldri lapp av seg selv da de kom (alle ordrer ble merket som sett).
  it('En bil som står «På vei» når stasjonen slås på, får lapp av seg selv når den kommer; biler som alt er kommet gjør det ikke', async () => {
    const paaVei = ordre(Date.now() - 5000, { chassis: 'TESTWXYZ000000030', ordreStatus: 'paa_vei', ankomstdato: '' });
    const kommet = ordre(Date.now() - 4000, { chassis: 'TESTWXYZ000000031' });
    S.ordrer = [paaVei, kommet];
    sandbox.settOrdreLappStasjon(true);
    expect(sandbox.ordreLappUtskrevne()).toEqual([kommet.id]);
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
    paaVei.ordreStatus = 'ikke_paabegynt'; paaVei.ankomstdato = iDag();
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000030');
    expect(utskrifter[0]).not.toContain('TESTWXYZ000000031');
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1); // aldri to ganger
  });
  it('En gammel merking på en «På vei»-bil (fra før rettelsen) fjernes, så bilen får lapp når den kommer; andre merkinger står', async () => {
    const paaVei = ordre(Date.now() - 5000, { chassis: 'TESTWXYZ000000032', ordreStatus: 'paa_vei', ankomstdato: '' });
    const kommet = ordre(Date.now() - 4000, { chassis: 'TESTWXYZ000000033' });
    const leveranse = ordre(Date.now() - 3000, { ordretype: 'leveranse', ordreStatus: 'paa_vei' });
    S.ordrer = [paaVei, kommet, leveranse];
    sandbox.settOrdreLappStasjon(true);
    sandbox.ordreLappMerk([paaVei.id, 'ord_finnes_ikke_lenger']); // slik lista så ut etter den gamle koden
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
    expect(sandbox.ordreLappUtskrevne()).toEqual([kommet.id, leveranse.id, 'ord_finnes_ikke_lenger']);
    paaVei.ordreStatus = 'ikke_paabegynt'; paaVei.ankomstdato = iDag();
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000032');
  });
  it('Tilbake til «Automatisk» merker ikke «På vei»-biler som sett', () => {
    sandbox.settOrdreLappStasjon(true);
    const paaVei = ordre(Date.now() + 50, { ordreStatus: 'paa_vei', ankomstdato: '' });
    const kommet = ordre(Date.now() + 60);
    S.ordrer = [paaVei, kommet];
    sandbox.settOrdreLappAuto(false); sandbox.settOrdreLappAuto(true);
    expect(sandbox.ordreLappUtskrevne()).toEqual([kommet.id]);
  });
  it('datoen på lappen er ankomstdatoen, ikke opprettelsen; ingen ankomstdato gir ingen dato', () => {
    expect(sandbox.ordreLappTekster(ordre(1762851234567, { ankomstdato: '2026-11-20' })).info).toBe('Mercedes Vito · 20.11.2026');
    expect(sandbox.ordreLappTekster(ordre(1762851234567, { ankomstdato: '' })).info).toBe('Mercedes Vito');
  });
  it('kunde eller ankomstdato skrevet inn på stasjons-PC-en selv sjekker lappen med en gang (eget Realtime-ekko ignoreres)', () => {
    expect(les('js/ordre-detalj.js')).toContain("o[field]=val; logChange(o,field+' oppdatert'); save(id);\n  // Ordre-lapp");
    expect(les('js/ordre-detalj.js')).toContain("if ((field === 'kunde' || field === 'ankomstdato') && typeof ordreLappTaIgjen === 'function')");
  });
  it('ta igjen: en ordre som kom mens PC-en sov skrives ut etter innlasting (bare innlogget)', async () => {
    sandbox.settOrdreLappStasjon(true);
    const ny = ordre(Date.now() + 30);
    S.ordrer.push(ny);
    app.settMe(null);
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
    app.settMe({ id: 2, navn: 'Ansatt', rolle: 'ansatt' });
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
  });
  it('bruker den ferskeste lokale utgaven av ordren (kunde kan komme i en oppdatering rett etter)', async () => {
    sandbox.settOrdreLappStasjon(true);
    const ny = ordre(Date.now() + 40, { kunde: 'Gammel Kunde AS' });
    sandbox.ordreLappNyOrdre(ny);
    S.ordrer.push({ ...ny, kunde: 'Oppdatert Kunde AS' });
    sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter[0]).toContain('Oppdatert Kunde AS');
  });
  it('slått av igjen: ingen flere lapper', async () => {
    sandbox.settOrdreLappStasjon(true);
    sandbox.settOrdreLappStasjon(false);
    sandbox.ordreLappNyOrdre(ordre(Date.now() + 50));
    sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
  });
  it('blokkert lagring (Edge sporingsforebygging) krasjer ikke og slår ikke stasjonen på', async () => {
    sandbox.localStorage = { getItem() { throw new Error('blokkert'); }, setItem() { throw new Error('blokkert'); }, removeItem() { throw new Error('blokkert'); } };
    expect(() => sandbox.settOrdreLappStasjon(true)).not.toThrow();
    expect(sandbox.ordreLappStasjonFra()).toBe(0);
  });
  it('Realtime-INSERT på ordrer kaller utskriftsstasjonen', () => {
    expect(les('js/core.js')).toMatch(/eventType==='INSERT'\) \{\n.*S\.ordrer\.push\(dbToOrdre\(p\.new\)\).*\n.*\n\s*if \(typeof ordreLappNyOrdre === 'function'\)/);
  });
});

describe('ordre-lapp: skanning inne i appen (iPhone åpner kamera-QR i Safari)', () => {
  it('leser ordre-id ut av lappens lenke, og avviser alt annet', () => {
    expect(sandbox.ordreIdFraTekst('https://salmaker.as/salmakern.html?ordre=ord_1762851234567')).toBe('ord_1762851234567');
    expect(sandbox.ordreIdFraTekst('salmaker.as/salmakern.html?ordre=ord_1762851234567_ab12cd')).toBe('ord_1762851234567_ab12cd');
    expect(sandbox.ordreIdFraTekst('https://salmaker.as/salmakern.html?h=A1')).toBe('');
    expect(sandbox.ordreIdFraTekst("https://x/?ordre=ord_1');alert(1)//")).toBe('');
    expect(sandbox.ordreIdFraTekst('https://x/?ordre=%E0%A4%A')).toBe('');
    expect(sandbox.ordreIdFraTekst(null)).toBe('');
  });
  it('en skannet lapp (QR lest tilbake med jsQR) åpner ordren, også en arkivert', () => {
    const apnet = [];
    const gammel = sandbox.openOrdre;
    sandbox.openOrdre = (id, fraArkiv) => apnet.push([id, fraArkiv]);
    try {
      S.ordrer = [ordre(1762851234567), ordre(1762851234999, { status: 'arkivert' })];
      expect(sandbox.behandleSkannet(lesQr(sandbox.ordreLappUrl('ord_1762851234567')))).toBe(true);
      expect(sandbox.behandleSkannet(lesQr(sandbox.ordreLappUrl('ord_1762851234999')))).toBe(true);
      expect(apnet).toEqual([['ord_1762851234567', false], ['ord_1762851234999', true]]);
      expect(sandbox.behandleSkannet(sandbox.ordreLappUrl('ord_1700000000000'))).toBe(false); // ukjent/slettet ordre: kameraet fortsetter
      expect(apnet).toHaveLength(2);
    } finally { sandbox.openOrdre = gammel; }
  });
  it('Skann-knappen står på Ordre-siden', () => {
    expect(les('salmakern.html')).toMatch(/onclick="apneSkannModal\(\)"[^>]*>📷 Skann<\/button>\s*<button class="btn" onclick="apneNyLeveranseModal\(\)"/);
  });
});

describe('ordre-lapp: «🖨 Lapp» på ordren (eldre ordrer og ny lapp)', () => {
  it('vises bare der stasjonen er på, og ikke for leveranser', () => {
    expect(sandbox.ordreLappKnappHTML(ordre(1762851234567))).toBe('');
    sandbox.settOrdreLappStasjon(true);
    expect(sandbox.ordreLappKnappHTML(ordre(1762851234567))).toContain("skrivUtOrdreLappFor('ord_1762851234567')");
    expect(sandbox.ordreLappKnappHTML(ordre(1762851234567, { ordretype: 'leveranse' }))).toBe('');
  });
  it('skriver ut en eldre ordre og merker den, så den automatiske utskriften ikke tar den igjen', async () => {
    sandbox.settOrdreLappStasjon(true);
    const gammel = ordre(Date.now() + 70, { chassis: 'TESTWXYZ000000007' });
    S.ordrer = [gammel];
    sandbox.skrivUtOrdreLappFor(gammel.id); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000007');
    sandbox.ordreLappNyOrdre(gammel); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    sandbox.skrivUtOrdreLappFor(gammel.id); await vent(); // ny lapp på forespørsel går alltid
    expect(utskrifter).toHaveLength(2);
  });
  it('knappen står i ordredetaljens topprad', () => {
    expect(les('js/ordre-detalj.js')).toContain("${typeof ordreLappKnappHTML === 'function' ? ordreLappKnappHTML(o) : ''}");
  });
});

// Henrik 2026-11-12: del-lappen skal skrives ut med en knapp på ordren, ikke automatisk. Valget gjelder per PC.
describe('ordre-lapp: «bare med knappen» i stedet for automatisk', () => {
  it('standard er automatisk; «bare knapp» stopper både Realtime og «ta igjen», men knappen virker', async () => {
    sandbox.settOrdreLappStasjon(true);
    expect(sandbox.ordreLappAuto()).toBe(true);
    sandbox.settOrdreLappAuto(false);
    expect(sandbox.ordreLappAuto()).toBe(false);
    const ny = ordre(Date.now() + 50, { chassis: 'TESTWXYZ000000011' });
    S.ordrer = [ny];
    sandbox.ordreLappNyOrdre(ny); sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
    expect(sandbox.ordreLappKnappHTML(ny)).toContain('skrivUtOrdreLappFor');
    sandbox.skrivUtOrdreLappFor(ny.id); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000011');
  });
  it('tilbake til automatisk skriver ikke ut ordrene som kom i mellomtiden, bare nye etterpå', async () => {
    sandbox.settOrdreLappStasjon(true);
    sandbox.settOrdreLappAuto(false);
    const mellom = ordre(Date.now() + 60, { chassis: 'TESTWXYZ000000012' });
    S.ordrer = [mellom];
    sandbox.settOrdreLappAuto(true);
    sandbox.ordreLappTaIgjen(); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(0);
    const etter = ordre(Date.now() + 70, { chassis: 'TESTWXYZ000000013' });
    S.ordrer.push(etter);
    sandbox.ordreLappNyOrdre(etter); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('TESTWXYZ000000013');
  });
  it('knappen heter «🖨 Del-lapp» på en del-lapp-PC, og kortet i Mer viser valget', () => {
    sandbox.settOrdreLappStasjon(true);
    sandbox.settOrdreLappType('del');
    expect(sandbox.ordreLappKnappHTML(ordre(1762851234567))).toContain('🖨 Del-lapp');
    const kort = sandbox.document.getElementById('ordreLappKortInnhold');
    if (kort) { sandbox.renderOrdreLappKort(); expect(kort.innerHTML).toContain('settOrdreLappAuto'); expect(kort.innerHTML).toContain('Bare med knappen på ordren'); }
    sandbox.settOrdreLappType('ordre');
    expect(sandbox.ordreLappKnappHTML(ordre(1762851234567))).toContain('🖨 Lapp');
  });
});

describe('del-lapp 50 mm (annen PC, merke deler til bilen)', () => {
  it('linjene er merke + modell og hele chassis.nr, med store bokstaver; reg.nr når chassis mangler', () => {
    expect(sandbox.delLappLinjer(ordre(1, { merke: 'Kia', modell: 'EV9', chassis: 'knaae8158v6088145' }))).toEqual(['KIA EV9', 'KNAAE8158V6088145']);
    expect(sandbox.delLappLinjer(ordre(1, { merke: '', modell: '', chassis: '', regnr: 'US15133' }))).toEqual(['US15133']);
    expect(sandbox.delLappLinjer(ordre(1, { merke: '', modell: '', chassis: 'KNAAE8158V6088145', regnr: 'EL12345' }))).toEqual(['EL12345', 'KNAAE8158V6088145']);
  });
  it('dokumentet er stående 50 x 180 mm, uten QR, og fritekst escapes', () => {
    const html = sandbox.byggDelLappDokument([ordre(1, { merke: '<b>x</b>', modell: 'EV9' })]);
    expect(html).toContain('@page{size:50mm 180mm;margin:0}');
    expect(html).toContain('rotate(-90deg)');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<b>x</b>');
    expect(html).not.toContain('<B>');
    expect(html).toContain('&lt;B');
  });
  it('hver linje har sin egen skrift: chassis.nr stort selv med langt modellnavn', () => {
    const html = sandbox.delLappHTML(ordre(1, { merke: 'Mercedes-Benz', modell: 'Sprinter 519 CDI', chassis: 'WDB12345678901234' }));
    const str = [...html.matchAll(/font-size:([\d.]+)mm/g)].map((m) => Number(m[1]));
    expect(str[1]).toBeGreaterThan(str[0]);
    expect(17 * 0.75 * str[1]).toBeLessThanOrEqual(168.01);
  });
  it('lapptypen velges per PC: del-lapp skrives ut uten QR, ordre-lapp er standard', async () => {
    sandbox.settOrdreLappStasjon(true);
    expect(sandbox.ordreLappType()).toBe('ordre');
    sandbox.settOrdreLappType('del');
    expect(sandbox.ordreLappType()).toBe('del');
    const ny = ordre(Date.now() + 90, { merke: 'KIA', modell: 'EV9' });
    S.ordrer = [ny];
    sandbox.ordreLappNyOrdre(ny); sandbox.ordreLappTomKo(); await vent();
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('Del-lapp');
    expect(utskrifter[0]).toContain('KIA EV9');
    expect(utskrifter[0]).not.toContain('<svg');
    sandbox.settOrdreLappType('noe rart');
    expect(sandbox.ordreLappType()).toBe('ordre');
  });
});

describe('Lappskriver-navn i vindustittelen', () => {
  it('sier «Lappskriver» bare når stasjonen er slått på', () => {
    sandbox.renderOrdreLappKort();
    expect(sandbox.document.title).toBe("Salmaker'n");
    sandbox.settOrdreLappStasjon(true);
    expect(sandbox.document.title).toBe("Lappskriver – Salmaker'n");
    sandbox.settOrdreLappStasjon(false);
    expect(sandbox.document.title).toBe("Salmaker'n");
  });
});

// Henrik 2026-11-13: «noen er lengre enn andre». Lengde etter modell: 180 mm for korte navn, 230 mm for lange (utskriftsvindu, man velger papiret).
describe('del-lapp: lengde etter modell', () => {
  const bil = (merke, modell, ekstra = {}) => ordre(Date.now(), { merke, modell, chassis: 'TESTWXYZ000000021', ...ekstra });
  it('standard er fast 180 mm, også for lange navn', () => {
    sandbox.settOrdreLappType('del');
    expect(sandbox.delLappLengde(bil('Mercedes-Benz', 'Geländewagen'))).toBe(180);
  });
  it('etter modell: korteste lengde som gir merke + modell minst 15 mm (de ekte modellene i appen)', () => {
    sandbox.settOrdreLappType('del'); sandbox.settDelLappLengde('modell');
    const L = (m, mo) => sandbox.delLappLengde(bil(m, mo));
    expect(L('KIA', 'EV9')).toBe(180);
    expect(L('Mercedes-Benz', 'GLS')).toBe(180);
    expect(L('Toyota', 'Land Cruiser 250')).toBe(230);
    expect(L('Dodge', 'Durango')).toBe(180);
    expect(L('Land Rover', 'Discovery 5')).toBe(230);
    expect(L('Mercedes-Benz', 'Geländewagen')).toBe(290);
    expect(L('Land Rover', 'Defender 110 OCTA')).toBe(290);
    expect(L('Mercedes-Benz', 'V-Klasse')).toBe(230);
    expect(L('Volkswagen', 'ID BUZZ')).toBe(200);
    // Bare de lengdene som finnes brukes; trengs mer enn den lengste, blir det den lengste
    expect(sandbox.delLappLengdeEtterNavn(bil('Mercedes-Benz', 'Geländewagen'), [180, 230])).toBe(230);
    expect(sandbox.delLappLengdeEtterNavn(bil('KIA', 'EV9'), [230, 180])).toBe(180);
  });
  it('én utskriftsjobb per lengde, med riktig sidestørrelse og papirnavn i tittelen', async () => {
    sandbox.settOrdreLappStasjon(true); sandbox.settOrdreLappType('del'); sandbox.settDelLappLengde('modell');
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9'), bil('Mercedes-Benz', 'Geländewagen'), bil('Dodge', 'Durango')]);
    expect(utskrifter).toHaveLength(2);
    expect(utskrifter[0]).toContain('@page{size:50mm 180mm;margin:0}');
    expect(utskrifter[0]).toContain('Del-lapp - papir Del-lapp 50 x 180 mm');
    expect((utskrifter[0].match(/class="side"/g) || []).length).toBe(2);
    expect(utskrifter[1]).toContain('@page{size:50mm 290mm;margin:0}');
    expect(utskrifter[1]).toContain('translateY(290mm) rotate(-90deg)');
    expect(utskrifter[1]).toContain('GELÄNDEWAGEN');
  });
  it('tilbake til fast gir 180 mm for alle i én jobb', async () => {
    sandbox.settOrdreLappStasjon(true); sandbox.settOrdreLappType('del'); sandbox.settDelLappLengde('modell'); sandbox.settDelLappLengde('fast');
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9'), bil('Mercedes-Benz', 'Geländewagen')]);
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('@page{size:50mm 180mm;margin:0}');
  });
});

// Lappskriver-hjelperen (Henrik 2026-11-13): et lite program på del-lapp-PC-en velger papiret selv. Her en falsk hjelper i stedet for ekte nett.
describe('del-lapp via Lappskriver-hjelperen', () => {
  let kall, svarStatus, svarSkriv;
  const bil = (merke, modell) => ordre(Date.now(), { merke, modell, chassis: 'TESTWXYZ000000031' });
  beforeEach(() => {
    kall = []; svarStatus = { ok: true, skriver: 'Leitz Icon', papir: ['Del-lapp 50 x 180 mm', 'Del-lapp 50 x 230 mm'], ordre: { skriver: '', papir: false } }; svarSkriv = () => ({ ok: true });
    sandbox.AbortSignal = AbortSignal;
    sandbox.fetch = async (url, init = {}) => {
      kall.push({ url, metode: init.method || 'GET', kropp: init.body ? JSON.parse(init.body) : null });
      if (url.endsWith('/status')) { if (!svarStatus) throw new Error('ECONNREFUSED'); return { ok: true, json: async () => svarStatus }; }
      const j = svarSkriv(JSON.parse(init.body)); return { ok: !!j.ok, status: j.ok ? 200 : 500, json: async () => j };
    };
    sandbox.localStorage.removeItem('ordreLappHjelperSett'); sandbox.LAPP_HJELPER_PAUSE_MS = 0;
    sandbox.settOrdreLappStasjon(true); sandbox.settOrdreLappType('del');
  });
  afterEach(() => { delete sandbox.fetch; });

  it('sender lappene til hjelperen med lengde etter navnet, uten vanlig utskrift (også når innstillingen er «Alltid 180»)', async () => {
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9'), bil('Mercedes-Benz', 'Geländewagen')]);
    expect(utskrifter).toHaveLength(0);
    const skriv = kall.filter((k) => k.metode === 'POST');
    expect(skriv.map((k) => k.kropp)).toEqual([
      { linjer: ['KIA EV9', 'TESTWXYZ000000031'], lengde: 180 },
      { linjer: ['MERCEDES-BENZ GELÄNDEWAGEN', 'TESTWXYZ000000031'], lengde: 230 },
    ]);
    expect(skriv[0].url).toBe('http://localhost:47811/del-lapp');
  });

  it('mangler 230-papiret på skriveren, brukes 180', async () => {
    svarStatus = { ok: true, skriver: 'Leitz Icon', papir: ['Del-lapp 50 x 180 mm'] };
    await sandbox.skrivUtOrdreLapper([bil('Mercedes-Benz', 'Geländewagen')]);
    expect(kall.find((k) => k.metode === 'POST').kropp.lengde).toBe(180);
  });

  it('kjører ikke hjelperen, brukes vanlig utskrift som før', async () => {
    svarStatus = null;
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);
    expect(kall.filter((k) => k.metode === 'POST')).toHaveLength(0);
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('@page{size:50mm 180mm;margin:0}');
  });

  it('feiler hjelperen på én lapp, skrives akkurat den ut på vanlig måte', async () => {
    svarSkriv = (k) => (k.linjer[0] === 'KIA EV9' ? { ok: false, feil: 'Skriveren har ikke papiret' } : { ok: true });
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9'), bil('Toyota', 'Land Cruiser 250')]);
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('KIA EV9');
    expect(utskrifter[0]).not.toContain('LAND CRUISER');
  });

  it('ordre-lapp går ikke til en hjelper som bare tar del-lapper', async () => {
    sandbox.settOrdreLappType('ordre');
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);
    expect(kall.filter((k) => k.metode === 'POST')).toHaveLength(0);
    expect(utskrifter).toHaveLength(1);
  });
  it('ordre-lapp via hjelperen: QR-mønster som leses tilbake til ordre-lenken, tekstene som i appen, ingen vanlig utskrift', async () => {
    svarStatus = { ok: true, skriver: '', papir: [], ordre: { skriver: 'Leitz Icon (Kopier 2)', papir: true } };
    sandbox.settOrdreLappType('ordre');
    const o = ordre(1793088915905, { chassis: 'KNAAA8153V6087985', kunde: 'TEST - Kunde AS', merke: 'KIA', modell: 'EV9', regnr: 'EL12345' });
    await sandbox.skrivUtOrdreLapper([o]);
    expect(utskrifter).toHaveLength(0);
    const post = kall.find((k) => k.metode === 'POST');
    expect(post.url).toBe('http://localhost:47811/ordre-lapp');
    expect(post.kropp.hoved).toBe('KNAAA8153V6087985');
    expect(post.kropp.kunde).toBe('TEST - Kunde AS');
    expect(post.kropp.info).toBe('KIA EV9 · EL12345 · ' + sandbox.ordreLappDato(sandbox.ordreLappAnkomstMs(o)));
    expect(post.kropp.hovedMm).toBe(sandbox.ordreLappSkriftMm('KNAAA8153V6087985'));
    const n = post.kropp.qr.length;
    expect(post.kropp.qr.every((r) => r.length === n && /^[01]+$/.test(r))).toBe(true);
    // Tegn mønsteret (4 px per modul, 4 moduler stille sone) og les det med jsQR, som appen selv skanner med
    const px = 4, sone = 4, side = (n + 2 * sone) * px;
    const data = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (post.kropp.qr[r][c] === '1') for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const i = (((r + sone) * px + y) * side + (c + sone) * px + x) * 4; data[i] = data[i + 1] = data[i + 2] = 0; }
    expect(sandbox.jsQR(data, side, side).data).toBe('https://salmaker.as/salmakern.html?ordre=ord_1793088915905');
  });
  // 2026-11-19: stasjons-PC-en hadde fullt minne, hjelperen svarte for sent, og lappen gikk stille til nettleserutskrift (ingen lapp av seg selv).
  it('hjelperen har tatt ordre-lapper her før og svarer først på tredje forsøk: lappen går likevel til hjelperen', async () => {
    const ekte = { ok: true, skriver: '', papir: [], ordre: { skriver: 'Leitz Icon (Kopier 2)', papir: true } };
    sandbox.settOrdreLappType('ordre'); sandbox.LAPP_HJELPER_PAUSE_MS = 0;
    svarStatus = ekte; await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);   // første gang: hjelperen huskes
    kall = []; let n = 0; const orig = sandbox.fetch;
    sandbox.fetch = async (url, init) => { if (url.endsWith('/status') && ++n <= 2) { kall.push({ url, metode: 'GET' }); throw new Error('TimeoutError'); } return orig(url, init); };
    await sandbox.skrivUtOrdreLapper([bil('Toyota', 'Land Cruiser 250')]);
    expect(kall.filter((k) => k.url.endsWith('/status'))).toHaveLength(3);
    expect(kall.filter((k) => k.metode === 'POST')).toHaveLength(1);
    expect(utskrifter).toHaveLength(0);
  });
  it('svarer en kjent hjelper aldri, brukes vanlig utskrift etter fire forsøk; en PC som aldri har hatt hjelper prøver bare én gang', async () => {
    sandbox.settOrdreLappType('ordre'); sandbox.LAPP_HJELPER_PAUSE_MS = 0;
    await new Promise((r) => setImmediate(r)); sandbox.localStorage.removeItem('ordreLappHjelperSett'); kall = [];   // visningen i Mer er ferdig: denne PC-en har aldri hatt hjelper
    svarStatus = null; await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);
    expect(kall.filter((k) => k.url.endsWith('/status'))).toHaveLength(1);
    expect(utskrifter).toHaveLength(1);
    svarStatus = { ok: true, ordre: { skriver: 'Leitz Icon (Kopier 2)', papir: true } }; await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);
    kall = []; utskrifter.length = 0; svarStatus = null;
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);
    expect(kall.filter((k) => k.url.endsWith('/status'))).toHaveLength(4);
    expect(utskrifter).toHaveLength(1);
  });
  it('feiler hjelperen på ordre-lappen, skrives den ut på vanlig måte', async () => {
    svarStatus = { ok: true, ordre: { skriver: 'Leitz Icon (Kopier 2)', papir: true } };
    svarSkriv = () => ({ ok: false, feil: 'Skriveren svarer ikke' });
    sandbox.settOrdreLappType('ordre');
    await sandbox.skrivUtOrdreLapper([bil('KIA', 'EV9')]);
    expect(utskrifter).toHaveLength(1);
    expect(utskrifter[0]).toContain('@page{size:25mm 60mm;margin:0}');
  });

  it('service workeren lar kall til localhost gå rett til nettet', () => {
    expect(les('sw.js')).toContain("if (url.startsWith('http://localhost:') || url.startsWith('http://127.0.0.1:')) return;");
  });
});
