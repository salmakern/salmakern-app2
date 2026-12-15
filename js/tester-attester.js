// ════════════════════════════════════════════════════
// TESTER OG ATTESTER (2026-12-15, gren henger/tester-og-attester, IKKE utrullet)
// ════════════════════════════════════════════════════
// Egen side (bare admin), nådd fra én knapp under Mer → Administrasjon. Her lages formelle referansedokumenter per MODELL
// (ikke knyttet til en kundeordre): Styrketest, Airbagtest, Fabrikantattest og Vektfordeling. De ligger i tabellen
// modell_dokumenter (migrasjon 20261215100000) og bøtta modell-dokumenter (privat; vises via signerte lenker, js/core.js).
// Per-ordre-generatorene for Vektfordeling/Fabrikantattest (js/vegvesen-dokumenter.js) er ikke endret i oppførsel;
// Fabrikantattesten deler krav-rad-logikken og tegningen med dem (tegnFabrikantattestPDF m.fl.).
//
//  * Styrketest (Henrik: «når man velger lag styrketest så blir den lagret under styrketest ... jeg skal skrive inn de ulike
//    målene og det jeg skal få igjen da av den er hvor mye jeg skal belaste veggen»): to faser. (1) Mål, tillatt totalvekt og
//    egenvekt → maksimum nyttelast (mp) REGNES UT (mp = totalvekt - egenvekt, Henrik 15.12: «total vekt minus selvevekta på
//    kjøretøyet», taOppdaterNyttelast), feltet er skrivebeskyttet; appen viser med en gang hvor mange kg veggen skal belastes
//    med (styrkeTestVerdier), lagres som kladd. (2) Etter den fysiske testen: faktisk belastning, målt deformasjon og bilder
//    → «Fullfør og lag PDF».
//  * Airbagtest: fritekst for Testing/Resultat/Konklusjon og bilder.
//  * Fabrikantattest: modell-attest med referansekjøretøy skrevet inn for hånd; krav-radene kommer fra VEGVESEN_MODELLER.
//  * Vektfordeling: BEVISST et rent utfyllingsskjema (ingen akseltrykk-beregning i appen): Henrik skriver inn sluttverdiene.
//  * Boilerplate-tekstene (STYRKE_*/AIRBAG_*) er gjengitt ORDRETT fra originalene på serveren
//    (Z:\...\Skillevegger\Tester\...): endre dem bare etter Henriks ord.
//  * Et FERDIG dokument er arkivert: det kan ikke endres eller slettes i appen (heller ikke i databasen), bare kopieres til en
//    ny kladd. En kladd kan slettes (filene i bøtta slettes også).
// Vakt: test/tester-attester.test.js.

const TA_BOTTE = 'modell-dokumenter';
const TA_SEGL = 'assets/godkjent-pabyggerverksted-segl.png';      // «Godkjent av Statens vegvesen» + «Påbygger-verksted», hentet fra Styrketest VW ID.Buzz.pdf
const TA_LOGO = 'logoer/SALMAKERN LOGOFORSLAG NY.png';
const TA_ID_RE = /^mdok_[0-9]{10,16}$/;
const TA_TYPER = [
  { id: 'styrketest', navn: 'Styrketest', ny: '+ Ny styrketest' },
  { id: 'airbagtest', navn: 'Airbagtest', ny: '+ Ny airbagtest' },
  { id: 'fabrikantattest', navn: 'Fabrikantattest', ny: '+ Ny fabrikantattest' },
  { id: 'vektfordeling', navn: 'Vektfordeling', ny: '+ Ny vektfordeling' },
];

// ── Ordrett fra originalene (Styrketest VW ID.Buzz.pdf m.fl.) ─────────────────────────────────────────────
const STYRKE_BESKRIVELSE_STD = 'Bilen er ombygd til varebil klasse 2, og derfor kun to seter foran - baksetene er fjernet. Bak setene foran er det montert en skillevegg for å beskytte fører og passasjer mot gods i varerommet. Testen skal bekrefte at skilleveggen tilfredsstiller kravene i henhold til direktiv 2018/858 punkt 3.4.2.';
const STYRKE_TYPE1_TEKST = 'Stempel 1000 x 1000mm. Stempelet skal plasseres på midten av skilleveggen, men kan tilpasses dersom denne er noe mindre. Stempelet som er brukt i denne testen er 880 x 1000mm. Trykket skal påføres så raskt som mulig uten å overstige 2 sekunder, og holdes i minimum 10 sekunder. Testen er utført på skilleveggen etter at den komplette innredningen er montert i bilen.';
const STYRKE_TYPE1_LIGNING = 'F = 0,5 x mp x g. Force = 0,5 x max payload x acceleration of gravity 9,81m/s²';
const STYRKE_TYPE2_TEKST = 'Stempel 50 x 50mm. Stempelet skal kun plasseres i sikkerhetssonene. Trykket skal påføres så raskt som mulig uten å overstige 2 sekunder, og holdes i minimum 10 sekunder. Dersom skilleveggen har et hullmønster skal testen utføres kryssene på dette. Testen er utført på skilleveggen etter at den komplette innredningen er montert i bilen.';
const STYRKE_TYPE2_LIGNING = 'F = 0,3 x mp x g. Force = 0,3 x max payload x acceleration of gravity 9,81m/s²';
const STYRKE_KONKLUSJON_STD = 'Skilleveggen bestod testen og er derfor godkjent i henhold til direktiv 2018/858 punkt 3.4.2. Bilder av testresultatet ligger vedlagt.';
const STYRKE_MAKS_DEFORMASJON_STD = '300';

// Airbagtest (Airbagtest - KIA EV9.pdf). [bilmerke], [testdato] og [bildesider] byttes ut når PDF-en lages.
const AIRBAG_INNLEDNING_STD = 'Bilen er ombygd til varebil klasse 2, og derfor kun to seter foran - baksetene er fjernet. Bak setene foran er det montert en skillevegg for å beskytte fører og passasjer mot gods i varerommet. Testen skal bekrefte at skilleveggen ikke kommer i konflikt med sikker utløsning av sideairbagene, som er montert av produsenten [bilmerke].';
const AIRBAG_BESKRIVELSE_STD = 'Testingen av sideairbagene, som er montert rett på innsiden av taktrekket og langs alle vinduene, gjøres på høyre og venstre side. Sideairbagene er konstruert slik at de ved en riktig utløsning, vil dekke vinduene - på begge sider av bilen.';
const AIRBAG_TESTING_STD = 'Sideairbagene på høyre og venstre side av bilen ble manuelt aktivert en av gangen. Utløsningen ble filmet med høyhastighetskamera. Ved gjennomgang av filmene var det mulig å bekrefte om skilleveggen kom i konflikt med utløsningen av sideairbagene. Denne testen ble utført [testdato].';
const AIRBAG_RESULTAT_STD = 'Utløsningen av sideairbagene kan besiktiges på filmene fra høyhastighetskameraet. Testen ble også dokumentert med bilder, se [bildesider].';
const AIRBAG_KONKLUSJON_STD = 'Etter å ha studert opptakene av utløsningen av sideairbagene, kan vi konkludere med at sideairbagene utløste seg korrekt i bilen, uten å komme i konflikt med skilleveggen.';

const TA_ADRESSE = ['Telemark Salmakerverksted', 'Bataljonvegen 25', '3734 Skien, Norway', 'Tel. +47 35 95 33 95', 'Mob. +47 915 67 363', 'E-post: post@salmaker.as'];
const TA_SIGNATUR = ['Jan Børre Sigurdsen', 'Teknisk leder', 'Telemark Salmakerverksted'];

// ── Feltene per type. k = nøkkel i data, l = ledetekst, t = tekst|tall|dato|lang|valg ──────────────────────
const TA_KJORETOY_FELT = [
  { k: 'bilmerke', l: 'Bilmerke' }, { k: 'typekode', l: 'Type (modellkode)' }, { k: 'kommersieltNavn', l: 'Kommersielt navn' },
  { k: 'antallDorer', l: 'Antall dører', t: 'tall' },
  { k: 'lengde', l: 'Lengde (mm)', t: 'tall' }, { k: 'bredde', l: 'Bredde (mm)', t: 'tall' }, { k: 'hoyde', l: 'Høyde (mm)', t: 'tall' },
];
const TA_FELT = {
  styrketest: [
    { k: 'dato', l: 'Dato', t: 'dato' }, { k: 'saknr', l: 'Sak.nr' },
    ...TA_KJORETOY_FELT,
    { k: 'totalvekt', l: 'Tillatt totalvekt (kg)', t: 'tall' },
    { k: 'egenvekt', l: 'Egenvekt (kg)', t: 'tall' },
    { k: 'mp', l: 'Maksimum nyttelast mp (kg) - totalvekt minus egenvekt, + 50 kg margin, rundet opp til nærmeste 50', t: 'auto' },
    { k: 'chassis', l: 'Understellnummer på testkjøretøyet' },
    { k: 'beskrivelse', l: 'Avsnitt (fet skrift i rapporten)', t: 'lang', std: STYRKE_BESKRIVELSE_STD },
  ],
  // Fase 2 (etter den fysiske testen). Egen liste, så «Lagre kladd» i fase 1 aldri krever dem.
  styrketestResultat: [
    { k: 'belastning1', l: 'Test type 1: belastning brukt i testen (kg)', t: 'tall' },
    { k: 'deformasjon1', l: 'Test type 1: største deformering målt (mm)', t: 'tall' },
    { k: 'belastning2', l: 'Test type 2: belastning brukt i testen (kg)', t: 'tall' },
    { k: 'deformasjon2', l: 'Test type 2: største deformering målt (mm)', t: 'tall' },
    { k: 'maksDeformasjon', l: 'Maksimum deformering (mm, riggrense)', t: 'tall', std: STYRKE_MAKS_DEFORMASJON_STD },
    { k: 'konklusjon', l: 'Konklusjon', t: 'lang', std: STYRKE_KONKLUSJON_STD },
  ],
  airbagtest: [
    { k: 'dato', l: 'Dato', t: 'dato' }, { k: 'saknr', l: 'Sak.nr' },
    ...TA_KJORETOY_FELT,
    { k: 'chassis', l: 'Understellnummer på testkjøretøyet' },
    { k: 'innledning', l: 'Innledning (fet skrift) - [bilmerke] byttes ut med bilmerket', t: 'lang', std: AIRBAG_INNLEDNING_STD },
    { k: 'beskrivelse', l: 'Beskrivelse', t: 'lang', std: AIRBAG_BESKRIVELSE_STD },
    { k: 'testdato', l: 'Testdato', t: 'dato' },
    { k: 'testing', l: 'Testing - [testdato] byttes ut med testdatoen', t: 'lang', std: AIRBAG_TESTING_STD },
    { k: 'resultat', l: 'Resultat - [bildesider] byttes ut med sidene bildene står på', t: 'lang', std: AIRBAG_RESULTAT_STD },
    { k: 'konklusjon', l: 'Konklusjon', t: 'lang', std: AIRBAG_KONKLUSJON_STD },
  ],
  fabrikantattest: [
    { k: 'dato', l: 'Dato', t: 'dato' },
    { k: 'variant', l: 'Variant', t: 'valg', valg: [['nytt', 'Nytt Kjøretøy'], ['brukt', 'Brukt Kjøretøy'], ['lafinto', 'Lafinto']], std: 'nytt' },
    { k: 'kravModell', l: 'Krav-tabell fra modell', t: 'valg', valg: 'kravmodeller' },
    { k: 'fabrikantNavn', l: 'Fabrikant 1: navn' },
    { k: 'fabrikantAdresse', l: 'Fabrikant 1: adresse (én linje per rad)', t: 'lang' },
    { k: 'typegodkjenning', l: 'Typegodkjenning' },
    { k: 'saerligAnmerkning', l: 'Særlig anmerkning (tom = ingen)' },
    { k: 'kjType', l: 'Referansekjøretøy: Type' }, { k: 'kjVariant', l: 'Variant' }, { k: 'kjVersjon', l: 'Versjon' },
    { k: 'kjChassis', l: 'Understellnummer' },
    { k: 'egenvektInn', l: 'Egenvekt inn (kg)', t: 'tall' }, { k: 'egenvektUt', l: 'Egenvekt ut (kg)', t: 'tall' },
    { k: 'totalvektInn', l: 'Tillatt totalvekt inn (kg)', t: 'tall' }, { k: 'totalvektUt', l: 'Tillatt totalvekt ut (kg)', t: 'tall' },
    { k: 'vogntogInn', l: 'Tillatt vogntogvekt inn (kg, «-» = ikke aktuelt)', t: 'tall' },
    { k: 'vogntogUt', l: 'Tillatt vogntogvekt ut (kg, «-» = ikke aktuelt)', t: 'tall' },
    { k: 'karosseriInn', l: 'Karosserikode inn', std: 'AC' }, { k: 'karosseriUt', l: 'Karosserikode ut', std: 'BB' },
    { k: 'sitteplasserInn', l: 'Antall sitteplasser inn' }, { k: 'sitteplasserUt', l: 'Antall sitteplasser ut' },
    { k: 'varerommetUt', l: 'Varerommets lengde ut (f.eks. 2120mm)' },
  ],
  vektfordeling: [
    { k: 'dato', l: 'Dato', t: 'dato' },
    { k: 'chassis', l: 'Chassis (Ch. nr.)' }, { k: 'kjType', l: 'Type' }, { k: 'kjVariant', l: 'Variant' }, { k: 'kjVersjon', l: 'Versjon' },
    { k: 'P', l: 'P - teknisk tillatt totalvekt (kg)', t: 'tall' },
    { k: 'P1', l: 'P1 - teknisk tillatt totalvekt 1. aksel (kg)', t: 'tall' },
    { k: 'P2', l: 'P2 - teknisk tillatt totalvekt 2. aksel (kg)', t: 'tall' },
    { k: 'M', l: 'M - masse i kjøreklar stand (kg)', t: 'tall' },
    { k: 'M1', l: 'M1 - masse i kjøreklar stand 1. aksel (kg)', t: 'tall' },
    { k: 'M2', l: 'M2 - masse i kjøreklar stand 2. aksel (kg)', t: 'tall' },
    { k: 'n', l: 'n - antall passasjerer', t: 'tall', std: '1' },
    { k: 'a', l: 'a - akselavstand (m)', t: 'tall' },
    { k: 'b', l: 'b - avstand fra sete til senter foraksel (m)', t: 'tall' },
    { k: 'c', l: 'c - avstand fra lastens tyngdepunkt til senter foraksel (m)', t: 'tall' },
    { k: 'd', l: 'd - lengde lasterom (m)', t: 'tall' },
    { k: 'nyttelast0', l: 'Nyttelast i varerom, n = 0 (kg)', t: 'tall' },
    { k: 'nyttelast1', l: 'Nyttelast i varerom, n = 1 (kg)', t: 'tall' },
    { k: 'nyttelast2', l: 'Nyttelast i varerom, n = 2 (kg)', t: 'tall' },
  ],
};
// Bildegrupper per type (antallet er fritt; i originalene typisk 3 for type 1 og 9 for type 2, 5-11 for airbag).
const TA_BILDEGRUPPER = {
  styrketest: [{ k: 'type1', l: 'Test type 1' }, { k: 'type2', l: 'Test type 2' }],
  airbagtest: [{ k: 'alle', l: 'Bilder' }],
};
// Påkrevde felt før PDF-en kan lages (modell kreves alltid).
const TA_PAKREVD = {
  styrketest: ['dato', 'saknr', 'bilmerke', 'totalvekt', 'egenvekt', 'chassis', 'belastning1', 'deformasjon1', 'belastning2', 'deformasjon2'],
  airbagtest: ['dato', 'saknr', 'bilmerke', 'chassis', 'testing', 'resultat', 'konklusjon'],
  fabrikantattest: ['kravModell', 'fabrikantNavn'],
  vektfordeling: ['P', 'P1', 'P2', 'M', 'M1', 'M2', 'n', 'a', 'b', 'c', 'd', 'nyttelast0', 'nyttelast1', 'nyttelast2'],
};
const TA_TALLKREV = { styrketest: ['totalvekt', 'egenvekt', 'belastning1', 'deformasjon1', 'belastning2', 'deformasjon2'], vektfordeling: TA_PAKREVD.vektfordeling };

// ── Tilstand ──────────────────────────────────────────────────────────────────────────────────────────────
let taAktivType = 'styrketest';
let taDokumenter = null;      // null = ikke lastet ennå
let taLasteFeil = null;
let taSkjema = null;          // { id|null, type, modell, status, data, pdfSti }
const _taIGang = new Set();   // dobbeltrykk-vern per handling

// ── Hjelpere ──────────────────────────────────────────────────────────────────────────────────────────────
function taEsc(v) { return esc(String(v == null ? '' : v)); }
function taTall(v) {
  const t = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.');
  if (!t || !/^-?[0-9]*\.?[0-9]+$/.test(t)) return NaN;
  return parseFloat(t);
}
// 300 -> «300», 222.00000000000003 -> «222», 223.5 -> «223,5» (høyst 2 desimaler).
function taFmtTall(n) {
  const r = Math.round(n * 100) / 100;
  return (Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, '')).replace('.', ',');
}
// 2943 -> «2.943» (tusenskille med punktum, som i originalene).
function taFmtTusen(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function taDatoIso(d) { d = d || new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
// «2024-02-29» -> «29-02-2024» (som i originalene). Ugyldig tekst gis tilbake som den er.
function taDatoVis(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(iso || '');
}
function taDatoLang(iso) {
  const MAANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${parseInt(m[3], 10)}. ${MAANEDER[parseInt(m[2], 10) - 1]} ${m[1]}` : String(iso || '');
}
function taDatoObj(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : undefined;
}
function taTypeNavn(type) { return (TA_TYPER.find(t => t.id === type) || {}).navn || type; }
function taAlleFelt(type) { return type === 'styrketest' ? [...TA_FELT.styrketest, ...TA_FELT.styrketestResultat] : (TA_FELT[type] || []); }

// «Hvor mye skal veggen belastes med»: F = 0,5 x mp x g (type 1) og F = 0,3 x mp x g (type 2), g = 9,81. Kg = faktor x mp.
// null hvis mp mangler eller ikke er et positivt tall.
function styrkeTestVerdier(mp) {
  const n = taTall(mp);
  if (!(n > 0)) return null;
  return {
    type1: { newton: Math.round(0.5 * n * 9.81), kg: Math.round(0.5 * n * 100) / 100 },
    type2: { newton: Math.round(0.3 * n * 9.81), kg: Math.round(0.3 * n * 100) / 100 },
  };
}

// Papirarkivets høyeste reelle sak.nr FØR appen tok over, kartlagt 2026-12-15 (Henrik: fortsett den gamle serien, ikke start på
// nytt). Gjelder bare det året - 2027 og senere starter på 001 som før, siden arkivet ikke har tall for dem.
const TA_SAKNR_ARKIV_GULV = { '2026': 4 };

// Neste sak.nr for i år: <år>-<løpenr, 3 siffer>, høyeste løpenr blant styrketestene og airbagtestene i appen + 1 (de deler
// nummerserie i originalene: 2024-003 styrke, 2024-011 airbag). Eldre rapporter som bare finnes på serveren telles IKKE,
// bortsett fra arkivgulvet over.
function taForeslaSaknr(naa) {
  const aar = String((naa || new Date()).getFullYear());
  let maks = TA_SAKNR_ARKIV_GULV[aar] || 0;
  (taDokumenter || []).forEach(r => {
    const m = /^(\d{4})-(\d+)$/.exec(String((r.data && r.data.saknr) || '').trim());
    if (m && m[1] === aar) maks = Math.max(maks, parseInt(m[2], 10));
  });
  return `${aar}-${String(maks + 1).padStart(3, '0')}`;
}

function taStandardData(type) {
  const d = {};
  taAlleFelt(type).forEach(f => { if (f.std !== undefined) d[f.k] = f.std; });
  if (taAlleFelt(type).some(f => f.k === 'dato')) d.dato = taDatoIso();
  if (type === 'styrketest' || type === 'airbagtest') d.saknr = taForeslaSaknr();
  if (TA_BILDEGRUPPER[type]) { d.bilder = {}; TA_BILDEGRUPPER[type].forEach(g => { d.bilder[g.k] = []; }); }
  return d;
}

function taBilder(data, gruppe) {
  const b = data && data.bilder && Array.isArray(data.bilder[gruppe]) ? data.bilder[gruppe] : [];
  return b.filter(x => x && typeof x.url === 'string');
}
function taFilUrl(sti) {
  if (!sti || !db) return null;
  try { return db.storage.from(TA_BOTTE).getPublicUrl(sti).data.publicUrl; } catch (e) { return null; }
}
// Lagret adresse (…/object/public/modell-dokumenter/<sti>) -> sti i bøtta.
function taStiFraUrl(url) {
  const d = filDel(url);
  return d && d.bucket === TA_BOTTE ? d.sti : null;
}
function taTryggFilnavn(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'dokument';
}

// Mangler før PDF-en kan lages: [ledetekst, ...]. Tom liste = klar.
function taMangler(type, modell, data) {
  const mangler = [];
  if (!String(modell || '').trim()) mangler.push('Modell');
  const felt = taAlleFelt(type);
  (TA_PAKREVD[type] || []).forEach(k => {
    const v = data ? data[k] : undefined;
    const f = felt.find(x => x.k === k);
    const tom = !String(v == null ? '' : v).trim();
    const ikkeTall = !tom && (TA_TALLKREV[type] || []).includes(k) && !Number.isFinite(taTall(v));
    if (tom || ikkeTall) mangler.push((f && f.l) || k);
  });
  if (type === 'styrketest' && data) {
    const tv = taTall(data.totalvekt), ev = taTall(data.egenvekt);
    if (Number.isFinite(tv) && Number.isFinite(ev) && !styrkeTestVerdier(tv - ev)) mangler.push('Tillatt totalvekt og egenvekt må gi en nyttelast over 0');
  }
  if (type === 'fabrikantattest' && data && data.kravModell && !VEGVESEN_MODELLER.some(m => m.navn === data.kravModell)) mangler.push('Krav-tabell fra modell (ukjent modell)');
  return mangler;
}

// Advarsler (ikke stopp) for en styrketest: belastning under minimum eller deformering over grensen, mens konklusjonen sier bestått.
function styrkeTestAdvarsler(data) {
  const v = styrkeTestVerdier(data && data.mp);
  if (!v) return [];
  const maks = taTall(data.maksDeformasjon);
  const ut = [];
  [[1, v.type1], [2, v.type2]].forEach(([nr, t]) => {
    const bel = taTall(data['belastning' + nr]);
    const def = taTall(data['deformasjon' + nr]);
    if (Number.isFinite(bel) && bel < t.kg) ut.push(`Test type ${nr}: belastningen (${taFmtTall(bel)} kg) er under minimum ${taFmtTall(t.kg)} kg.`);
    if (Number.isFinite(def) && Number.isFinite(maks) && def > maks) ut.push(`Test type ${nr}: deformeringen (${taFmtTall(def)} mm) er over maksimum ${taFmtTall(maks)} mm.`);
  });
  return ut;
}

// ── Lasting ───────────────────────────────────────────────────────────────────────────────────────────────
async function taHentDokumenter() {
  if (!db) { taLasteFeil = 'Ikke koblet til databasen'; taDokumenter = []; return; }
  try {
    const { data, error } = await db.from('modell_dokumenter').select('*').order('opprettet_at', { ascending: false });
    if (error) { taLasteFeil = error.message || 'ukjent feil'; taDokumenter = []; return; }
    taLasteFeil = null;
    taDokumenter = Array.isArray(data) ? data : [];
  } catch (e) {
    taLasteFeil = (e && e.message) || 'ukjent feil';
    taDokumenter = [];
  }
}

// ── Navigasjon ────────────────────────────────────────────────────────────────────────────────────────────
function apneTesterAttester() {
  if (!me || me.rolle !== 'admin') return;
  showPage('tester', document.getElementById('testerTab'));
}
function taTilbakeTilMer() {
  if (!taForlatOk()) return;
  taSkjema = null;
  const merTab = [...document.querySelectorAll('.tab')].find(b => /'mer'/.test(b.getAttribute ? (b.getAttribute('onclick') || '') : ''));
  if (merTab) showPage('mer', merTab);
}
// Ulagrede endringer i en kladd: spør før skjemaet forlates (ellers forsvinner det som er skrevet uten varsel).
function taOyeblikk() { return taSkjema ? JSON.stringify({ m: taSkjema.modell, d: taSkjema.data }) : ''; }
function taHarUlagret() {
  if (!taSkjema || taSkjema.status === 'ferdig') return false;
  taLesSkjema();
  return taOyeblikk() !== taSkjema.lagret;
}
function taForlatOk() { return !taHarUlagret() || confirm('Du har endringer som ikke er lagret. Forlate skjemaet likevel?'); }
function taVelgType(type) {
  if (!TA_TYPER.some(t => t.id === type)) return;
  if (!taForlatOk()) return;
  taAktivType = type;
  taSkjema = null;
  renderTesterAttester();
}

// ── Visning ───────────────────────────────────────────────────────────────────────────────────────────────
function renderTesterAttester() {
  const el = document.getElementById('testerInnhold');
  if (!el) return;
  if (!me || me.rolle !== 'admin') { el.innerHTML = '<div class="card muted small">Bare admin kan se Tester og attester.</div>'; return; }
  if (taDokumenter === null) {
    el.innerHTML = '<div class="card muted small">Laster …</div>';
    taHentDokumenter().then(() => renderTesterAttester());
    return;
  }
  const faner = `<div class="tabs" style="margin:0 0 12px">${TA_TYPER.map(t => {
    const antall = taDokumenter.filter(r => r.type === t.id).length;
    return `<button class="tab${t.id === taAktivType ? ' active' : ''}" onclick="taVelgType('${t.id}')">${taEsc(t.navn)} (${antall})</button>`;
  }).join('')}</div>`;
  const feil = taLasteFeil ? `<div class="card" style="border-color:#ef4444;color:#fca5a5;margin-bottom:12px">Kunne ikke hente dokumentene: ${taEsc(taLasteFeil)}</div>` : '';
  el.innerHTML = faner + feil + (taSkjema ? taSkjemaHTML() : taListeHTML());
  if (taSkjema && taSkjema.type === 'styrketest') taOppdaterNyttelast();
}

function taListeHTML() {
  const type = TA_TYPER.find(t => t.id === taAktivType) || TA_TYPER[0];
  const rader = (taDokumenter || []).filter(r => r.type === type.id);
  const liste = rader.length ? rader.map(r => {
    const data = r.data || {};
    const ferdig = r.status === 'ferdig';
    const pdfUrl = ferdig ? taFilUrl(r.pdf_storage_path) : null;
    const id = TA_ID_RE.test(r.id) ? r.id : '';
    const dato = data.dato ? taDatoVis(data.dato) : (r.opprettet_at ? taDatoVis(String(r.opprettet_at).slice(0, 10)) : '');
    return `<div class="box" style="margin-bottom:8px"><div class="row" style="align-items:center">
      <div style="min-width:0;flex:1 1 200px">
        <div style="font-weight:700">${taEsc(r.modell)}${data.saknr ? ` <span class="muted small">· Sak.nr ${taEsc(data.saknr)}</span>` : ''}</div>
        <div class="small muted">${taEsc(dato)}${r.opprettet_av ? ' · ' + taEsc(r.opprettet_av) : ''}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        ${statusPill(ferdig ? 'Ferdig' : 'Kladd', ferdig ? 'ok' : 'warn')}
        ${pdfUrl ? `<a class="btn sm" ${filLenkeAttr(pdfUrl)}>📄 PDF</a>` : ''}
        ${id ? `<button class="btn sm" onclick="taApne('${id}')">${ferdig ? 'Vis' : 'Åpne'}</button>` : ''}
        ${id && ferdig ? `<button class="btn sm" onclick="taKopierTilKladd('${id}')">Kopier til ny kladd</button>` : ''}
        ${id && !ferdig ? `<button class="btn sm" onclick="taSlettKladd('${id}')" title="Sletter kladden og bildene">🗑</button>` : ''}
      </div>
    </div></div>`;
  }).join('') : `<div class="muted small">Ingen ${taEsc(type.navn.toLowerCase())}er ennå.</div>`;
  return `<div class="card">
    <div class="row" style="margin-bottom:10px"><div class="h">${taEsc(type.navn)}</div>
      <button class="btn sm red" onclick="taNy('${type.id}')">${taEsc(type.ny)}</button></div>
    ${liste}
  </div>`;
}

function taFeltHTML(f, data, last) {
  const v = data[f.k] == null ? '' : data[f.k];
  const id = 'ta_f_' + f.k;
  const dis = last ? ' disabled' : '';
  const paa = (f.k === 'totalvekt' || f.k === 'egenvekt') ? ' oninput="taOppdaterNyttelast()"' : '';
  let inn;
  if (f.t === 'lang') inn = `<textarea id="${id}" rows="4"${dis}>${taEsc(v)}</textarea>`;
  else if (f.t === 'dato') inn = `<input id="${id}" type="date" value="${taEsc(v)}"${dis}>`;
  else if (f.t === 'valg') {
    const valg = f.valg === 'kravmodeller' ? [['', '- velg -'], ...VEGVESEN_MODELLER.map(m => [m.navn, m.navn])] : f.valg;
    const paaEndring = f.k === 'kravModell' ? ' onchange="taFabrikantModellValgt()"' : '';
    inn = `<select id="${id}"${dis}${paaEndring}>${valg.map(([verdi, tekst]) => `<option value="${taEsc(verdi)}"${String(v) === verdi ? ' selected' : ''}>${taEsc(tekst)}</option>`).join('')}</select>`;
  } else if (f.t === 'auto') inn = `<input id="${id}" value="${taEsc(v)}" inputmode="decimal" disabled title="Regnes ut fra tillatt totalvekt og egenvekt">`;
  else inn = `<input id="${id}" value="${taEsc(v)}"${f.t === 'tall' ? ' inputmode="decimal"' : ''}${dis}${paa}>`;
  const bred = f.t === 'lang' ? ' style="grid-column:1/-1"' : '';
  return `<div class="felt-wrap"${bred}><label for="${id}">${taEsc(f.l)}</label>${inn}</div>`;
}
function taFeltGrid(felt, data, last) {
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:0 10px;align-items:end">${felt.map(f => taFeltHTML(f, data, last)).join('')}</div>`;
}

function taBilderHTML(gruppe, data, last) {
  const bilder = taBilder(data, gruppe.k);
  const kanLaste = !last && taSkjema && taSkjema.id;
  const ruter = bilder.map((b, i) => `<div style="position:relative;width:120px;height:90px;border-radius:8px;overflow:hidden;background:#27272a">
      <img ${filBildeAttr(b.url)} alt="" style="width:100%;height:100%;object-fit:cover">
      ${last ? '' : `<button class="btn sm" style="position:absolute;top:4px;right:4px;padding:2px 6px" onclick="taFjernBilde('${gruppe.k}',${i})" title="Fjern bildet">✕</button>`}
    </div>`).join('');
  const last_opp = kanLaste
    ? `<label class="btn sm" style="display:inline-block;margin-top:8px;cursor:pointer">📷 Legg til bilder<input type="file" accept="image/jpeg,image/png" multiple style="display:none" onchange="taLastOppBilder('${gruppe.k}',this)"></label>`
    : (last ? '' : '<div class="small muted" style="margin-top:6px">Lagre kladden først, så kan du legge til bilder.</div>');
  return `<div style="margin-top:12px"><div style="font-weight:700;font-size:13px">${taEsc(gruppe.l)} <span class="muted small">(${bilder.length})</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">${ruter || '<span class="small muted">Ingen bilder</span>'}</div>${last_opp}</div>`;
}

function taSkjemaHTML() {
  const s = taSkjema;
  const last = s.status === 'ferdig';
  const data = s.data || {};
  const dis = last ? ' disabled' : '';
  const tittel = `${last ? '' : (s.id ? 'Rediger ' : 'Ny ')}${taTypeNavn(s.type).toLowerCase()}`;
  const pdfUrl = last ? taFilUrl(s.pdfSti) : null;
  let innhold = `<div class="felt-wrap"><label for="ta_modell">Modell</label><input id="ta_modell" value="${taEsc(s.modell)}" placeholder="F.eks. KIA EV9"${dis}></div>`;
  if (s.type === 'styrketest') {
    innhold += taFeltGrid(TA_FELT.styrketest, data, last);
    innhold += `<div id="ta_belastning" class="box" style="margin-top:12px;border-color:#ca8a04"></div>`;
    innhold += `<div class="h" style="margin-top:16px;font-size:14px">Etter testen</div>
      <div class="small muted">Fylles inn når den fysiske testen er gjort. Kreves før PDF-en kan lages.</div>`;
    innhold += taFeltGrid(TA_FELT.styrketestResultat, data, last);
  } else {
    innhold += taFeltGrid(TA_FELT[s.type] || [], data, last);
  }
  if (s.type === 'fabrikantattest') innhold += '<div class="small muted" style="margin-top:6px">Velg krav-tabellen først: tomme felt for fabrikant, særlig anmerkning, sitteplasser og varerommets lengde fylles da inn fra modellen (kan endres). Lafinto følger samme krav-rader som Nytt Kjøretøy.</div>';
  if (s.type === 'vektfordeling') innhold += '<div class="small muted" style="margin-top:6px">Rent utfyllingsskjema: verdiene skrives inn slik de er regnet ut, appen regner ingenting selv.</div>';
  (TA_BILDEGRUPPER[s.type] || []).forEach(g => { innhold += taBilderHTML(g, data, last); });
  const knapper = last
    ? `${pdfUrl ? `<a class="btn sm" ${filLenkeAttr(pdfUrl)}>📄 Åpne PDF</a>` : ''}
       <button class="btn sm" onclick="taKopierTilKladd('${TA_ID_RE.test(s.id || '') ? s.id : ''}')">Kopier til ny kladd</button>`
    : `<button class="btn sm" onclick="taLagreKladd()">💾 Lagre kladd</button>
       <button class="btn sm red" onclick="taFullfor()">Fullfør og lag PDF</button>`;
  return `<div class="card">
    <div class="row" style="margin-bottom:6px"><div class="h">${taEsc(tittel.charAt(0).toUpperCase() + tittel.slice(1))}</div>
      ${statusPill(last ? 'Ferdig' : 'Kladd', last ? 'ok' : 'warn')}</div>
    ${last ? '<div class="small muted">Ferdig og arkivert: kan ikke endres. Lag en ny kladd fra den hvis noe skal rettes.</div>' : ''}
    ${innhold}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px">${knapper}
      <button class="btn sm" onclick="taLukkSkjema()">← Tilbake til lista</button></div>
  </div>`;
}

// Den store, tydelige beskjeden om hvor mye veggen skal belastes med (oppdateres når totalvekt/egenvekt skrives, se taOppdaterNyttelast).
function taBelastningHTML(mp) {
  const v = styrkeTestVerdier(mp);
  if (!v) return '<div class="small muted">Skriv inn tillatt totalvekt og egenvekt, så regnes nyttelasten (mp) ut og vises hvor mye skilleveggen skal belastes med.</div>';
  return `<div class="small" style="color:#fde68a;font-weight:700;letter-spacing:.3px">DU SKAL BELASTE SKILLEVEGGEN MED MINST</div>
    <div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:6px">
      <div><div class="small muted">Test type 1 (0,5 x mp)</div><div style="font-size:28px;font-weight:800">${taFmtTall(v.type1.kg)} kg</div><div class="small muted">${taFmtTusen(v.type1.newton)} N</div></div>
      <div><div class="small muted">Test type 2 (0,3 x mp)</div><div style="font-size:28px;font-weight:800">${taFmtTall(v.type2.kg)} kg</div><div class="small muted">${taFmtTusen(v.type2.newton)} N</div></div>
    </div>`;
}
function taOppdaterBelastning() {
  const boks = document.getElementById('ta_belastning');
  if (!boks) return;
  const el = document.getElementById('ta_f_mp');
  const mp = el && el.value !== undefined ? el.value : (taSkjema && taSkjema.data && taSkjema.data.mp);
  boks.innerHTML = taBelastningHTML(mp);
}
// Nyttelast (mp) = tillatt totalvekt - egenvekt (Henrik 15.12: «total vekt minus selvevekta på kjøretøyet»), PLUSS 50 kg
// sikkerhetsmargin, rundet OPP til nærmeste 50 kg (Henrik 15.12: «legger på 50 kg og runder [opp] til nærmeste 50 på
// nyttelasten» - bekreftet «alltid rund OPP», aldri ned, uansett hvor det rå tallet + 50 havner). Skriver det utregnede
// tallet inn i det (skrivebeskyttede) mp-feltet, og oppdaterer så belastning-boksen fra det.
function taOppdaterNyttelast() {
  const mpEl = document.getElementById('ta_f_mp');
  if (!mpEl) return;
  const tvEl = document.getElementById('ta_f_totalvekt'), evEl = document.getElementById('ta_f_egenvekt');
  const tv = taTall(tvEl && tvEl.value), ev = taTall(evEl && evEl.value);
  mpEl.value = (Number.isFinite(tv) && Number.isFinite(ev)) ? String(Math.ceil((tv - ev + 50) / 50) * 50) : '';
  taOppdaterBelastning();
}

// Leser skjemaet inn i taSkjema (felt som ikke finnes i DOM-en beholder verdien sin).
function taLesSkjema() {
  if (!taSkjema || taSkjema.status === 'ferdig') return;
  const m = document.getElementById('ta_modell');
  if (m && typeof m.value === 'string') taSkjema.modell = m.value;
  taAlleFelt(taSkjema.type).forEach(f => {
    const el = document.getElementById('ta_f_' + f.k);
    if (el && typeof el.value === 'string') taSkjema.data[f.k] = el.value;
  });
}

// Fabrikantattest: fyller TOMME felt fra modellen i VEGVESEN_MODELLER (fabrikant, særlig anmerkning, sitteplasser, varerom).
function taFabrikantModellValgt() {
  if (!taSkjema || taSkjema.type !== 'fabrikantattest' || taSkjema.status === 'ferdig') return;
  taLesSkjema();
  const d = taSkjema.data;
  const vm = VEGVESEN_MODELLER.find(m => m.navn === d.kravModell);
  if (!vm) return;
  const tom = k => !String(d[k] == null ? '' : d[k]).trim();
  const tomOrdre = { utstyrSjekkliste: [], ombygging: {} };
  if (tom('fabrikantNavn')) d.fabrikantNavn = vm.fabrikant1.navn;
  if (tom('fabrikantAdresse')) d.fabrikantAdresse = vm.fabrikant1.adresse.join('\n');
  if (tom('saerligAnmerkning')) { try { d.saerligAnmerkning = fabrikantattestSaerligAnmerkning(vm, tomOrdre) || ''; } catch (e) { /* la stå tom */ } }
  try {
    const sp = vm.antallSitteplasser(tomOrdre);
    if (tom('sitteplasserInn')) d.sitteplasserInn = String(sp.inn);
    if (tom('sitteplasserUt')) d.sitteplasserUt = String(sp.ut);
  } catch (e) { /* la stå tom */ }
  if (tom('varerommetUt') && vm.geometri) d.varerommetUt = Math.round(vm.geometri.d * 1000) + 'mm';
  if (!String(taSkjema.modell || '').trim()) taSkjema.modell = vm.navn;
  renderTesterAttester();
}

// ── Handlinger ────────────────────────────────────────────────────────────────────────────────────────────
function taNy(type) {
  if (!TA_TYPER.some(t => t.id === type) || !taForlatOk()) return;
  taAktivType = type;
  taSkjema = { id: null, type, modell: '', status: 'kladd', data: taStandardData(type), pdfSti: null };
  taSkjema.lagret = taOyeblikk();
  renderTesterAttester();
}
function taApne(id) {
  const r = (taDokumenter || []).find(x => x.id === id);
  if (!r || !taForlatOk()) return;
  taAktivType = r.type;
  taSkjema = { id: r.id, type: r.type, modell: r.modell || '', status: r.status, data: JSON.parse(JSON.stringify(r.data || {})), pdfSti: r.pdf_storage_path || null };
  taSkjema.lagret = taOyeblikk();
  renderTesterAttester();
}
function taLukkSkjema() { if (!taForlatOk()) return; taSkjema = null; renderTesterAttester(); }

// Ny kladd fra et ferdig dokument: alle felt og bilder kopieres (bildene peker på de samme filene), ny dato og nytt sak.nr.
function taKopierTilKladd(id) {
  const r = (taDokumenter || []).find(x => x.id === id);
  if (!r || !taForlatOk()) return;
  const data = JSON.parse(JSON.stringify(r.data || {}));
  if ('dato' in data) data.dato = taDatoIso();
  if (r.type === 'styrketest' || r.type === 'airbagtest') data.saknr = taForeslaSaknr();
  taAktivType = r.type;
  taSkjema = { id: null, type: r.type, modell: r.modell || '', status: 'kladd', data, pdfSti: null };
  taSkjema.lagret = '';   // kopien er ikke lagret ennå
  renderTesterAttester();
  visToast('Kopiert til en ny kladd. Lagre den før du legger til flere bilder.', 'ok');
}

// Lagrer skjemaet som kladd (ny rad, eller oppdatering av en kladd). Gir true ved suksess.
async function taLagreKladd(opts) {
  const stille = opts && opts.stille;
  if (!taSkjema || taSkjema.status === 'ferdig') return false;
  taLesSkjema();
  const modell = String(taSkjema.modell || '').trim();
  if (!modell) { visToast('Skriv inn modell før du lagrer'); return false; }
  if (!db) { visToast('Ikke koblet til databasen'); return false; }
  if (_taIGang.has('lagre')) return false;
  _taIGang.add('lagre');
  try {
    const data = taSkjema.data;
    if (!taSkjema.id) {
      const id = 'mdok_' + Date.now();
      const { data: rader, error } = await db.from('modell_dokumenter')
        .insert({ id, type: taSkjema.type, modell, status: 'kladd', data, opprettet_av: (me && me.navn) || null }).select();
      if (error) { visToast('Kunne ikke lagre: ' + error.message); return false; }
      const rad = (Array.isArray(rader) && rader[0]) || { id, type: taSkjema.type, modell, status: 'kladd', data, opprettet_av: (me && me.navn) || null, opprettet_at: new Date().toISOString() };
      taSkjema.id = id;
      taDokumenter = [rad, ...(taDokumenter || []).filter(r => r.id !== id)];
    } else {
      const { data: rader, error } = await db.from('modell_dokumenter')
        .update({ modell, data }).eq('id', taSkjema.id).eq('status', 'kladd').select();
      if (error) { visToast('Kunne ikke lagre: ' + error.message); return false; }
      if (!Array.isArray(rader) || !rader.length) { visToast('Fant ikke kladden (er den ferdig eller slettet?). Last siden på nytt.'); return false; }
      taDokumenter = (taDokumenter || []).map(r => r.id === taSkjema.id ? rader[0] : r);
    }
    taSkjema.modell = modell;
    taSkjema.lagret = taOyeblikk();
    if (!stille) { visToast('Kladden er lagret', 'ok', 3000); renderTesterAttester(); }
    return true;
  } catch (e) {
    visToast('Kunne ikke lagre: ' + ((e && e.message) || e));
    return false;
  } finally {
    _taIGang.delete('lagre');
  }
}

async function taLastOppBilder(gruppe, input) {
  const filer = input && input.files ? [...input.files] : [];
  if (input) { try { input.value = ''; } catch (e) { /* ikke kritisk */ } }
  if (!filer.length || !taSkjema || taSkjema.status === 'ferdig') return;
  if (!(TA_BILDEGRUPPER[taSkjema.type] || []).some(g => g.k === gruppe)) return;
  if (!taSkjema.id) { visToast('Lagre kladden først, så kan du legge til bilder.'); return; }
  if (!db) { visToast('Ikke koblet til databasen'); return; }
  if (_taIGang.has('bilder')) return;
  _taIGang.add('bilder');
  const id = taSkjema.id;
  const nye = [];
  try {
    visToast(`Laster opp ${filer.length} bilde${filer.length === 1 ? '' : 'r'} …`, 'ok', 3000);
    for (let i = 0; i < filer.length; i++) {
      const blob = await komprimer(filer[i], 1600, 0.85);
      const sti = `${id}/bilder/${gruppe}_${Date.now()}_${i}.jpg`;
      const { error } = await db.storage.from(TA_BOTTE).upload(sti, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) { visToast('Opplasting feilet: ' + error.message); break; }
      const url = taFilUrl(sti);
      if (url) nye.push({ url, navn: String(filer[i].name || '').slice(0, 120) });
    }
  } catch (e) {
    visToast('Opplasting feilet: ' + ((e && e.message) || e));
  } finally {
    _taIGang.delete('bilder');
  }
  if (!nye.length) return;
  if (!taSkjema || taSkjema.id !== id) return;   // brukeren har lukket skjemaet i mellomtiden; filene ligger i bøtta
  taLesSkjema();
  if (!taSkjema.data.bilder || typeof taSkjema.data.bilder !== 'object') taSkjema.data.bilder = {};
  taSkjema.data.bilder[gruppe] = [...taBilder(taSkjema.data, gruppe), ...nye];
  const ok = await taLagreKladd({ stille: true });
  if (ok) visToast(`${nye.length} bilde${nye.length === 1 ? '' : 'r'} lagt til`, 'ok', 3000);
  renderTesterAttester();
}

async function taFjernBilde(gruppe, idx) {
  if (!taSkjema || taSkjema.status === 'ferdig') return;
  const bilder = taBilder(taSkjema.data, gruppe);
  const b = bilder[idx];
  if (!b || !confirm('Fjerne dette bildet fra dokumentet?')) return;
  taLesSkjema();
  const nye = bilder.filter((_, i) => i !== idx);
  const for_ = taSkjema.data.bilder[gruppe];
  taSkjema.data.bilder[gruppe] = nye;
  const ok = await taLagreKladd({ stille: true });
  if (!ok) { taSkjema.data.bilder[gruppe] = for_; return; }
  // Filen slettes bare hvis ingen annen rad (f.eks. en kopi) peker på den.
  const sti = taStiFraUrl(b.url);
  const brukesAvAndre = (taDokumenter || []).some(r => JSON.stringify(r.data || {}).includes(b.url));
  if (sti && db && !brukesAvAndre) {
    const { error } = await db.storage.from(TA_BOTTE).remove([sti]);
    if (error) console.warn('Kunne ikke slette bildefilen:', error.message);
  }
  renderTesterAttester();
}

async function taSlettKladd(id) {
  const r = (taDokumenter || []).find(x => x.id === id);
  if (!r || r.status !== 'kladd') return;
  if (!confirm(`Slette kladden «${r.modell}» (${taTypeNavn(r.type)}) og bildene? Dette kan ikke angres.`)) return;
  if (!db) { visToast('Ikke koblet til databasen'); return; }
  const { data: rader, error } = await db.from('modell_dokumenter').delete().eq('id', id).eq('status', 'kladd').select();
  if (error) { visToast('Kunne ikke slette: ' + error.message); return; }
  if (!Array.isArray(rader) || !rader.length) { visToast('Fant ikke kladden (er den ferdig?). Last siden på nytt.'); return; }
  taDokumenter = (taDokumenter || []).filter(x => x.id !== id);
  // Bildefiler som ingen annen rad peker på (en kopi kan dele filene med originalen).
  const andre = JSON.stringify(taDokumenter.map(x => x.data || {}));
  const stier = Object.values((r.data && r.data.bilder) || {}).flat()
    .filter(b => b && typeof b.url === 'string' && !andre.includes(b.url)).map(b => taStiFraUrl(b.url)).filter(Boolean);
  if (stier.length) {
    const { error: e2 } = await db.storage.from(TA_BOTTE).remove(stier);
    if (e2) console.warn('Kunne ikke slette bildefilene:', e2.message);
  }
  if (taSkjema && taSkjema.id === id) taSkjema = null;
  visToast('Kladden er slettet', 'ok', 3000);
  renderTesterAttester();
}

// Fullfør: lagrer kladden, lager PDF-en, laster den opp og setter status ferdig (bare hvis raden fortsatt er en kladd).
async function taFullfor() {
  if (!taSkjema || taSkjema.status === 'ferdig') return;
  if (_taIGang.has('fullfor')) return;
  taLesSkjema();
  const mangler = taMangler(taSkjema.type, taSkjema.modell, taSkjema.data);
  if (mangler.length) { visToast('Mangler før PDF-en kan lages:\n' + mangler.join('\n')); return; }
  if (taSkjema.type === 'styrketest') {
    const adv = styrkeTestAdvarsler(taSkjema.data);
    if (adv.length && !confirm(adv.join('\n') + '\n\nKonklusjonen sier: «' + String(taSkjema.data.konklusjon || '') + '»\n\nLage PDF-en likevel?')) return;
  }
  if (typeof PDFLib === 'undefined') { visToast('PDF-biblioteket er ikke lastet. Last siden på nytt.'); return; }
  _taIGang.add('fullfor');
  let opplastetSti = null;
  try {
    if (!(await taLagreKladd({ stille: true }))) return;
    const { type, modell, data, id } = taSkjema;
    const bytes = await taGenPDF(type, modell, data);
    const filnavn = `${taTypeNavn(type)} - ${modell}${data.saknr ? ' - ' + data.saknr : ''}.pdf`;
    const sti = `${id}/${Date.now()}_${taTryggFilnavn(filnavn.replace(/\.pdf$/, ''))}.pdf`;
    const { error } = await db.storage.from(TA_BOTTE).upload(sti, new Blob([bytes], { type: 'application/pdf' }), { contentType: 'application/pdf', cacheControl: '31536000' });
    if (error) { visToast('Kunne ikke lagre PDF-en: ' + error.message); return; }
    opplastetSti = sti;
    const { data: rader, error: e2 } = await db.from('modell_dokumenter')
      .update({ status: 'ferdig', pdf_storage_path: sti }).eq('id', id).eq('status', 'kladd').select();
    if (e2 || !Array.isArray(rader) || !rader.length) {
      visToast('Kunne ikke sette dokumentet som ferdig' + (e2 ? ': ' + e2.message : ' (er det allerede ferdig?)'));
      return;
    }
    opplastetSti = null;   // beholdes: raden peker nå på den
    taDokumenter = (taDokumenter || []).map(r => r.id === id ? rader[0] : r);
    taSkjema = null;
    visToast(`${taTypeNavn(type)} for ${modell} er ferdig og lagret`, 'ok');
    renderTesterAttester();
  } catch (e) {
    console.error('Tester og attester: PDF feilet', e);
    visToast('Kunne ikke lage PDF-en: ' + ((e && e.message) || e));
  } finally {
    // PDF lastet opp, men raden ble ikke ferdig: fjern den foreldreløse filen.
    if (opplastetSti && db) { try { await db.storage.from(TA_BOTTE).remove([opplastetSti]); } catch (e) { /* ikke kritisk */ } }
    _taIGang.delete('fullfor');
  }
}

// ════════════════════════════════════════════════════
// PDF (pdf-lib, samme mønster som js/vegvesen-dokumenter.js)
// ════════════════════════════════════════════════════
const TA_A4 = [595.28, 841.89];

async function taGenPDF(type, modell, data) {
  if (type === 'styrketest') return genStyrketestPDF(modell, data);
  if (type === 'airbagtest') return genAirbagtestPDF(modell, data);
  if (type === 'fabrikantattest') return genModellFabrikantattestPDF(modell, data);
  if (type === 'vektfordeling') return genModellVektfordelingPDF(modell, data);
  throw new Error('Ukjent dokumenttype: ' + type);
}

async function taNyPdf() {
  const { PDFDocument, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  return { pdfDoc, font, fontBold };
}

// Brevhodet fra originalene: Salmaker'n-logoen øverst til venstre, seglet «Godkjent av Statens vegvesen» + «Påbygger-verksted»
// øverst til høyre (posisjonene er målt i Styrketest VW ID.Buzz.pdf). Gir y under brevhodet.
async function taTegnBrevhode(ctx, page) {
  const H = TA_A4[1];
  if (!ctx.logo) ctx.logo = await ctx.pdfDoc.embedPng(await vegvesenLastAsset(TA_LOGO));
  if (!ctx.segl) ctx.segl = await ctx.pdfDoc.embedPng(await vegvesenLastAsset(TA_SEGL));
  const lb = 270, lh = ctx.logo.height * (lb / ctx.logo.width);
  page.drawImage(ctx.logo, { x: 32, y: H - 30 - lh, width: lb, height: lh });
  const sb = 200, sh = ctx.segl.height * (sb / ctx.segl.width);
  page.drawImage(ctx.segl, { x: 366, y: H - 33 - sh, width: sb, height: sh });
  return H - 30 - Math.max(lh, sh);
}

// Bryter tekst i biter med ulik skrift (b = fet) til linjer innenfor maksBredde. Gir [[{t, b}], ...].
function taBrytRik(ctx, biter, storrelse, maksBredde) {
  const ord = [];
  biter.forEach(bit => String(bit.t || '').split(/\s+/).filter(Boolean).forEach(w => ord.push({ w, b: !!bit.b })));
  const linjer = [];
  let linje = [], bredde = 0;
  ord.forEach(o => {
    const f = o.b ? ctx.fontBold : ctx.font;
    const tekst = (linje.length ? ' ' : '') + o.w;
    const w = f.widthOfTextAtSize(tekst, storrelse);
    if (linje.length && bredde + w > maksBredde) {
      linjer.push(linje);
      linje = [{ t: o.w, b: o.b }];
      bredde = f.widthOfTextAtSize(o.w, storrelse);
    } else {
      linje.push({ t: tekst, b: o.b });
      bredde += w;
    }
  });
  if (linje.length) linjer.push(linje);
  return linjer;
}

// Skriveren: holder styr på side og y, og lager en ny side når teksten ikke får plass.
function taSkriver(ctx, page, y) {
  const s = {
    page, y, bunn: 60,
    sikre(h) { if (s.y - h < s.bunn) { s.page = ctx.pdfDoc.addPage(TA_A4); s.y = TA_A4[1] - 50; } },
    // Rik tekst med tekstbryting. x, maksBredde, storrelse, lh (linjehøyde).
    rik(biter, x, maksBredde, storrelse, lh) {
      taBrytRik(ctx, biter, storrelse, maksBredde).forEach(linje => {
        s.sikre(lh);
        let lx = x;
        linje.forEach(bit => {
          const f = bit.b ? ctx.fontBold : ctx.font;
          s.page.drawText(bit.t, { x: lx, y: s.y, size: storrelse, font: f });
          lx += f.widthOfTextAtSize(bit.t, storrelse);
        });
        s.y -= lh;
      });
    },
    // Avsnitt fra fritekst: linjeskift i teksten gir nye linjer.
    avsnitt(tekst, x, maksBredde, storrelse, lh, b) {
      String(tekst || '').split(/\r?\n/).forEach(del => { if (del.trim()) s.rik([{ t: del, b }], x, maksBredde, storrelse, lh); else s.y -= lh; });
    },
    overskrift(tekst, x, storrelse, understrek) {
      s.sikre(storrelse + 8);
      s.page.drawText(tekst, { x, y: s.y, size: storrelse, font: ctx.fontBold });
      if (understrek) {
        const w = ctx.fontBold.widthOfTextAtSize(tekst, storrelse);
        s.page.drawLine({ start: { x, y: s.y - 2 }, end: { x: x + w, y: s.y - 2 }, thickness: 0.8 });
      }
      s.y -= storrelse + 6;
    },
  };
  return s;
}

// «Test Rapport» med Sak.nr / Dato / Side til høyre (som i originalene). Gir y under og et sted å skrive «1 av N» senere.
function taTegnRapportTopp(ctx, page, y, saknr, datoIso) {
  page.drawText('Test Rapport', { x: 40, y: y - 52, size: 26, font: ctx.fontBold });
  const lx = 455, hx = 567;
  const hoyre = (t, yy) => page.drawText(t, { x: hx - ctx.font.widthOfTextAtSize(t, 9.5), y: yy, size: 9.5, font: ctx.font });
  page.drawText('Sak. nr.', { x: lx, y: y - 30, size: 9.5, font: ctx.font }); hoyre(String(saknr || ''), y - 30);
  page.drawText('Dato:', { x: lx, y: y - 48, size: 9.5, font: ctx.font }); hoyre(taDatoVis(datoIso), y - 48);
  page.drawText('Side:', { x: lx, y: y - 66, size: 9.5, font: ctx.font });
  return { y: y - 100, sideY: y - 66, sideHx: hx };
}

function taKjoretoyLinjer(s, ctx, data, medNyttelast) {
  const x = 40, B = 515, st = 10, lh = 13.5;
  s.rik([{ t: 'Bilmerke:' }, { t: data.bilmerke || '', b: true }, { t: '  Type:' }, { t: data.typekode || '', b: true },
    { t: '  Kommersielt navn:' }, { t: data.kommersieltNavn || '', b: true }, { t: '  Antall dører:' }, { t: data.antallDorer || '', b: true }], x, B, st, lh);
  s.rik([{ t: 'Dimensjoner (standard versjon): Lengde:' }, { t: data.lengde || '', b: true }, { t: 'mm. Bredde:' }, { t: data.bredde || '', b: true },
    { t: 'mm. Høyde:' }, { t: data.hoyde || '', b: true }, { t: 'mm.' }], x, B, st, lh);
  if (medNyttelast) s.rik([{ t: 'Maksimum nyttelast(mp):' }, { t: data.mp || '', b: true }, { t: 'kg' }], x, B, st, lh);
  s.y -= 8;
  s.rik([{ t: 'Understellnummeret på kjøretøy som ble brukt i testen:' }, { t: data.chassis || '', b: true }], x, B, st, lh);
  s.y -= 8;
}

// Signatur (bilde + navn) nederst til venstre, adresseblokken nederst til høyre på side 1.
async function taTegnSignatur(ctx, s) {
  s.sikre(110);
  s.y -= 30;
  try {
    if (!ctx.sig) ctx.sig = await ctx.pdfDoc.embedPng(await vegvesenLastAsset('assets/signatur-jbs.png'));
    const sb = 110, sh = ctx.sig.height * (sb / ctx.sig.width);
    s.page.drawImage(ctx.sig, { x: 35, y: s.y + 10, width: sb, height: sh });
  } catch (e) { console.warn('Fant ikke signaturen:', e && e.message); }
  TA_SIGNATUR.forEach(l => { s.page.drawText(l, { x: 40, y: s.y, size: 10, font: ctx.font }); s.y -= 13; });
}
function taTegnAdresse(ctx, page) {
  let y = 30 + (TA_ADRESSE.length - 1) * 9;
  TA_ADRESSE.forEach(l => {
    page.drawText(l, { x: 560 - ctx.font.widthOfTextAtSize(l, 6.5), y, size: 6.5, font: ctx.font });
    y -= 9;
  });
}

// Henter og bygger inn bildene til en gruppe. Alle opplastinger er JPEG (komprimer), PNG prøves som reserve.
async function taLastBilder(ctx, bilder) {
  const ut = [];
  for (let i = 0; i < bilder.length; i++) {
    const res = await filHent(bilder[i].url);
    if (!res || !res.ok) throw new Error(`Kunne ikke hente bilde ${i + 1} (${(res && res.status) || 'ingen svar'})`);
    const bytes = await res.arrayBuffer();
    let img;
    try { img = await ctx.pdfDoc.embedJpg(bytes); } catch (e) { img = await ctx.pdfDoc.embedPng(bytes); }
    ut.push(img);
  }
  return ut;
}

// Bildesider: overskrift per gruppe og bildene i et rutenett med 3 kolonner (så mange rader som trengs). Gir [første, siste]
// sidenummer bildene står på (1-basert), eller null uten bilder.
function taTegnBildesider(ctx, grupper) {
  const KOL = 3, GAP = 10, CB = (515 - (KOL - 1) * GAP) / KOL, CH = 130;   // 165 x 130 pt: et liggende 4:3-foto fyller ruta
  let side = null, y = 0, forste = null;
  const nySide = () => { side = ctx.pdfDoc.addPage(TA_A4); y = TA_A4[1] - 50; };
  grupper.forEach(g => {
    if (!g.bilder.length) return;
    if (!side || y - 24 - CH < 50) nySide();
    if (forste === null) forste = ctx.pdfDoc.getPageCount();
    side.drawText(g.tittel, { x: 40, y, size: 11, font: ctx.fontBold });
    side.drawLine({ start: { x: 40, y: y - 2 }, end: { x: 40 + ctx.fontBold.widthOfTextAtSize(g.tittel, 11), y: y - 2 }, thickness: 0.8 });
    y -= 18;
    g.bilder.forEach((img, i) => {
      const kol = i % KOL;
      if (kol === 0 && i > 0) y -= CH + GAP;
      if (kol === 0 && y - CH < 50) nySide();
      const skala = Math.min(CB / img.width, CH / img.height);
      const w = img.width * skala, h = img.height * skala;
      side.drawImage(img, { x: 40 + kol * (CB + GAP) + (CB - w) / 2, y: y - CH + (CH - h), width: w, height: h });
    });
    y -= CH + GAP + 14;
  });
  return forste === null ? null : [forste, ctx.pdfDoc.getPageCount()];
}

function taTegnSideTall(ctx, page, topp) {
  const t = `1 av ${ctx.pdfDoc.getPageCount()}`;
  page.drawText(t, { x: topp.sideHx - ctx.font.widthOfTextAtSize(t, 9.5), y: topp.sideY, size: 9.5, font: ctx.font });
}

// ── Styrketest ────────────────────────────────────────────────────────────────────────────────────────────
async function genStyrketestPDF(modell, data) {
  const v = styrkeTestVerdier(data.mp);
  if (!v) throw new Error('Maksimum nyttelast (mp) mangler');
  const ctx = await taNyPdf();
  const page = ctx.pdfDoc.addPage(TA_A4);
  const topp = taTegnRapportTopp(ctx, page, await taTegnBrevhode(ctx, page), data.saknr, data.dato);
  const s = taSkriver(ctx, page, topp.y);
  const st = 10, lh = 13.5, xT = 120, BT = 555 - xT;
  s.overskrift('Testing av styrke på skillevegg i bil', 40, 12, true);
  s.y -= 4;
  taKjoretoyLinjer(s, ctx, data, true);
  s.avsnitt(data.beskrivelse || STYRKE_BESKRIVELSE_STD, 40, 515, st, lh, true);
  s.y -= 10;
  const testtype = (nr, tekst, ligning, t) => {
    s.sikre(lh * 2);
    s.page.drawText(`Test type ${nr}:`, { x: 40, y: s.y, size: st, font: ctx.fontBold });
    s.rik([{ t: tekst }], xT, BT, st, lh);
    s.rik([{ t: 'Ligningen er:' }, { t: ligning, b: true }], xT, BT, st, lh);
    s.rik([{ t: 'Test verdi Newton =' }, { t: taFmtTusen(t.newton) + ' N', b: true }, { t: '     Test verdi Kg =' }, { t: taFmtTall(t.kg) + ' kg', b: true }], xT, BT, st, lh);
    s.y -= 10;
  };
  testtype(1, STYRKE_TYPE1_TEKST, STYRKE_TYPE1_LIGNING, v.type1);
  testtype(2, STYRKE_TYPE2_TEKST, STYRKE_TYPE2_LIGNING, v.type2);
  s.overskrift('Resultat', 40, 12, true);
  s.y -= 4;
  const maks = String(data.maksDeformasjon || STYRKE_MAKS_DEFORMASJON_STD).trim();
  [[1, v.type1], [2, v.type2]].forEach(([nr, t]) => {
    s.sikre(lh * 2);
    s.page.drawText(`Test type ${nr}:`, { x: 40, y: s.y, size: st, font: ctx.fontBold });
    s.rik([{ t: `Belastning brukt i testen ${taFmtTall(taTall(data['belastning' + nr]))} kg. Største deformering målt til ${taFmtTall(taTall(data['deformasjon' + nr]))}mm.` }], xT, BT, st, lh);
    s.rik([{ t: `Minimum belastning ${taFmtTall(t.kg)} kg. Maksimum deformering ${maks}mm.` }], xT, BT, st, lh);
    s.y -= 8;
  });
  s.sikre(lh * 2);
  s.page.drawText('Konklusjon:', { x: 40, y: s.y, size: st, font: ctx.fontBold });
  s.avsnitt(data.konklusjon || STYRKE_KONKLUSJON_STD, xT, BT, st, lh);
  await taTegnSignatur(ctx, s);
  taTegnAdresse(ctx, page);
  taTegnBildesider(ctx, [
    { tittel: 'Test type 1:', bilder: await taLastBilder(ctx, taBilder(data, 'type1')) },
    { tittel: 'Test type 2:', bilder: await taLastBilder(ctx, taBilder(data, 'type2')) },
  ]);
  taTegnSideTall(ctx, page, topp);
  return ctx.pdfDoc.save();
}

// ── Airbagtest ────────────────────────────────────────────────────────────────────────────────────────────
function taBildesiderTekst(sider) {
  if (!sider) return 'vedlegg';
  return sider[0] === sider[1] ? `side ${sider[0]}` : `side ${sider[0]}-${sider[1]}`;
}
function taFyllInn(tekst, data, bildesider) {
  return String(tekst || '')
    .split('[bilmerke]').join(String(data.bilmerke || '').trim())
    .split('[testdato]').join(taDatoLang(data.testdato || data.dato))
    .split('[bildesider]').join(bildesider);
}
// Bygges to ganger hvis «[bildesider]» ikke traff riktig sidetall første gang (lang tekst kan gi en ekstra tekstside).
async function genAirbagtestPDF(modell, data, _gjett) {
  const gjett = _gjett || [2, 1 + Math.max(1, Math.ceil(taBilder(data, 'alle').length / 12))];
  const ctx = await taNyPdf();
  const page = ctx.pdfDoc.addPage(TA_A4);
  const topp = taTegnRapportTopp(ctx, page, await taTegnBrevhode(ctx, page), data.saknr, data.dato);
  const s = taSkriver(ctx, page, topp.y);
  const st = 10, lh = 13.5;
  const bildeTekst = taBilder(data, 'alle').length ? taBildesiderTekst(gjett) : 'vedlegg';
  s.overskrift('Testing av utløsning av sideairbager i bil', 40, 12, true);
  s.y -= 4;
  taKjoretoyLinjer(s, ctx, data, false);
  s.avsnitt(taFyllInn(data.innledning || AIRBAG_INNLEDNING_STD, data, bildeTekst), 40, 515, st, lh, true);
  s.y -= 8;
  s.avsnitt(taFyllInn(data.beskrivelse, data, bildeTekst), 40, 515, st, lh);
  [['Testing', data.testing], ['Resultat', data.resultat], ['Konklusjon', data.konklusjon]].forEach(([tittel, tekst]) => {
    s.y -= 8;
    s.overskrift(tittel, 40, 12, false);
    s.avsnitt(taFyllInn(tekst, data, bildeTekst), 40, 515, st, lh);
  });
  await taTegnSignatur(ctx, s);
  taTegnAdresse(ctx, page);
  const sider = taTegnBildesider(ctx, [{ tittel: 'Bilder:', bilder: await taLastBilder(ctx, taBilder(data, 'alle')) }]);
  if (sider && !_gjett && (sider[0] !== gjett[0] || sider[1] !== gjett[1])) return genAirbagtestPDF(modell, data, sider);
  taTegnSideTall(ctx, page, topp);
  return ctx.pdfDoc.save();
}

// ── Fabrikantattest (modell-nivå) ─────────────────────────────────────────────────────────────────────────
// Bygger inn-dataene til den DELTE tegnFabrikantattestPDF (js/vegvesen-dokumenter.js): krav-radene og modellens Brukt-unntak
// kommer fra VEGVESEN_MODELLER via de samme hjelperne som per-ordre-attesten bruker.
function taFabrikantKg(v) {
  const t = String(v == null ? '' : v).trim();
  if (t === '-' || t === '') return t || '-';
  const n = taTall(t);
  return Number.isFinite(n) ? vegvesenFmtKg(n) + 'kg' : t;
}
function modellFabrikantattestInn(modell, data) {
  const vm = VEGVESEN_MODELLER.find(m => m.navn === data.kravModell);
  if (!vm) throw new Error('Velg krav-tabell fra modell');
  const erBrukt = data.variant === 'brukt';
  const TS = 'Telemark Salmakerverksted';
  const rader = [
    ['Egenvekt', taFabrikantKg(data.egenvektInn), taFabrikantKg(data.egenvektUt), 'Vektfordelingsskjema', TS],
    ['Tillatt totalvekt', taFabrikantKg(data.totalvektInn), taFabrikantKg(data.totalvektUt), 'Egenerklæring', TS],
    ['Tillatt vogntogvekt', taFabrikantKg(data.vogntogInn), taFabrikantKg(data.vogntogUt), 'Egenerklæring', TS],
    ['Karosserikode', String(data.karosseriInn || ''), String(data.karosseriUt || ''), 'Egenerklæring', TS],
    ['Antall sitteplasser', String(data.sitteplasserInn || ''), String(data.sitteplasserUt || ''), 'Egenerklæring', TS],
    ['Varerommets lengde', '-', String(data.varerommetUt || ''), 'Egenerklæring', TS],
  ];
  return {
    tittelModell: String(modell || '').trim(),
    erBrukt,
    fabrikant1: { navn: String(data.fabrikantNavn || ''), adresse: String(data.fabrikantAdresse || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean) },
    kjoretoy: { type: data.kjType, variant: data.kjVariant, versjon: data.kjVersjon, chassis: data.kjChassis },
    typegodkjenning: String(data.typegodkjenning || ''),
    kravRader: fabrikantattestKravRaderVises(vm, erBrukt),
    endrRader: fabrikantattestAndreEndringer(rader, vm, erBrukt),
    saerligAnmerkning: String(data.saerligAnmerkning || '').trim(),
    dato: taDatoObj(data.dato),
  };
}
async function genModellFabrikantattestPDF(modell, data) {
  return tegnFabrikantattestPDF(modellFabrikantattestInn(modell, data));
}

// ── Vektfordeling (modell-nivå, rent utfyllingsskjema) ────────────────────────────────────────────────────
function taVektVerdi(v, desimaler) {
  const n = taTall(v);
  if (!Number.isFinite(n)) return String(v == null ? '' : v);
  return desimaler ? n.toFixed(desimaler).replace('.', ',') : vegvesenFmtKg(n);
}
async function genModellVektfordelingPDF(modell, data) {
  const ctx = await taNyPdf();
  const { rgb } = PDFLib;
  const ORANSJE = rgb(1, 0.753, 0);
  const page = ctx.pdfDoc.addPage(TA_A4);
  let y = (await taTegnBrevhode(ctx, page)) - 30;
  const x = 40, f = ctx.font, fb = ctx.fontBold;
  page.drawText('VEKTFORDELING', { x, y, size: 14, font: fb });
  page.drawText(String(modell || '').trim(), { x: x + 150, y, size: 14, font: fb });
  y -= 22;
  [['Type:', data.kjType], ['Variant:', data.kjVariant], ['Versjon:', data.kjVersjon], ['Ch. nr.', data.chassis]].forEach(([l, v]) => {
    page.drawText(l, { x, y, size: 10, font: f });
    page.drawText(String(v || ''), { x: x + 70, y, size: 10, font: f });
    y -= 13;
  });
  y -= 12;
  const stripe = (yy, h) => page.drawRectangle({ x, y: yy - h + 4, width: 515, height: h, color: ORANSJE });
  stripe(y + 3, 16);
  page.drawText('Beregning av jevntfordelt last N1', { x: x + 3, y, size: 11, font: fb });
  page.drawText('2021/535, Section B', { x: x + 300, y, size: 11, font: f });
  y -= 20;
  page.drawText('Definisjoner:', { x, y, size: 10, font: fb });
  page.drawText('Verdi:', { x: x + 330, y, size: 10, font: fb });
  y -= 15;
  const defRader = [
    ['Teknisk tillatt totalvekt', 'P', taVektVerdi(data.P), 'kg'],
    ['Teknisk tillatt totalvekt 1. aksel', 'P1', taVektVerdi(data.P1), 'kg'],
    ['Teknisk tillatt totalvekt 2. aksel', 'P2', taVektVerdi(data.P2), 'kg'],
    ['Masse i kjøreklar stand', 'M', taVektVerdi(data.M), 'kg'],
    ['Masse i kjøreklar stand 1. aksel', 'M1', taVektVerdi(data.M1), 'kg'],
    ['Masse i kjøreklar stand 2. aksel', 'M2', taVektVerdi(data.M2), 'kg'],
    ['Antall passasjerer', 'n', taVektVerdi(data.n, 2), 'stk'],
    ['Akselavstand', 'a', taVektVerdi(data.a, 3), 'm'],
    ['Avstand fra sete til senter foraksel', 'b', taVektVerdi(data.b, 3), 'm'],
    ['Avstand fra lastens tyngdepunkt til senter foraksel', 'c', taVektVerdi(data.c, 3), 'm'],
    ['Lengde lasterom', 'd', taVektVerdi(data.d, 3), 'm'],
  ];
  defRader.forEach(([navn, bokstav, verdi, enhet]) => {
    page.drawText(navn, { x, y, size: 9.5, font: f });
    page.drawText(bokstav, { x: x + 290, y, size: 9.5, font: f });
    page.drawText(verdi, { x: x + 330, y, size: 9.5, font: f });
    page.drawText(enhet, { x: x + 400, y, size: 9.5, font: f });
    y -= 14;
  });
  y -= 12;
  stripe(y + 3, 16);
  page.drawText('Beregnet verdi nyttelast i varerom for kjøretøyet', { x: x + 3, y, size: 10.5, font: fb });
  y -= 20;
  [0, 1, 2].forEach(n => {
    page.drawText(`Antall passasjerer "n" ${n}`, { x, y, size: 9.5, font: f });
    page.drawText(taVektVerdi(data['nyttelast' + n]) + ' kg', { x: x + 330, y, size: 9.5, font: f });
    y -= 14;
  });
  y -= 30;
  page.drawText(vegvesenDatoNorsk(taDatoObj(data.dato)), { x, y, size: 10, font: f });
  const s = taSkriver(ctx, page, y - 10);
  await taTegnSignatur(ctx, s);
  return ctx.pdfDoc.save();
}
