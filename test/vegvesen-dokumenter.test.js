import { describe, it, expect } from 'vitest';
import { loadScript } from './helpers/load-script.js';

// Formlene her er hentet direkte fra Telemark Salmakerverksted sitt eget
// Vektfordeling-regneark (KIA EV9), ikke utledet på nytt - testene under bruker de
// SAMME tallene som står i deres referanseeksempel for å bekrefte at formlene er
// transkribert riktig, siden dette er tall som går videre til Statens vegvesen.
const {
  beregnVektfordeling, finnJustertTotalvekt, vegvesenGeometri, vegvesenFinnModell,
  egenerklaeringAvsnitt, egenerklaeringAvsnittRexton, egenerklaeringAvsnittLandRover, egenerklaeringAvsnittMercedes
} = loadScript('vegvesen-dokumenter.js');

// Regresjonstest for feil funnet 2026-09-23: "🔄 Regenerer Vegvesen-dokumenter"-knappen
// (genererVegvesenDokumenter) hadde INGEN sperre på o.ombygging.nyttKjoretoy, i motsetning
// til den automatiske genereringen (vegvesenAutoGenererHvisKomplett) - en admin kunne derfor
// trykke knappen på en ordre som faktisk var Brukt Kjøretøy og få genererte Nytt
// Kjøretøy-utformede dokumenter (reelt skjedd på ordre SALEA7BW7T2506245). Brukt Kjøretøy
// ble en gyldig, støttet kategori samme dag - testen under er oppdatert til å reflektere
// det (kun "verken/eller" skal nå avvises).
describe('genererVegvesenDokumenter - sperre på Nytt/Brukt Kjøretøy', () => {
  function nySandbox() {
    const toasts = [];
    const sandbox = loadScript('vegvesen-dokumenter.js', {
      visToast: (msg) => toasts.push(msg),
      db: null
    });
    return { sandbox, toasts };
  }

  it('slipper forbi sperren for en ordre som er Brukt Kjøretøy (ikke lenger avvist)', async () => {
    const { sandbox, toasts } = nySandbox();
    sandbox.S = { ordrer: [{ id: 'ord1', merke: 'KIA', modell: 'EV9', ombygging: { nyttKjoretoy: false, bruktKjoretoy: true } }] };
    await sandbox.genererVegvesenDokumenter('ord1');
    expect(toasts.some(t => /gjelder kun Nytt Kjøretøy/.test(t))).toBe(false);
  });

  it('nekter når verken nyttKjoretoy eller bruktKjoretoy er satt', async () => {
    const { sandbox, toasts } = nySandbox();
    sandbox.S = { ordrer: [{ id: 'ord1', merke: 'KIA', modell: 'EV9' }] };
    await sandbox.genererVegvesenDokumenter('ord1');
    expect(toasts.some(t => /Nytt Kjøretøy/.test(t))).toBe(true);
  });
});

const KIA_EV9_GEOMETRI = { a: 3.100, b: 1.480, d: 2.120, cOffset: 1.75 };

describe('vegvesenGeometri', () => {
  it('finner geometri for KIA EV9 uavhengig av store/små bokstaver', () => {
    expect(vegvesenGeometri('KIA', 'EV9')).toEqual(KIA_EV9_GEOMETRI);
    expect(vegvesenGeometri('kia', 'ev9')).toEqual(KIA_EV9_GEOMETRI);
  });
  it('returnerer null for ukjent modell', () => {
    expect(vegvesenGeometri('Mercedes', 'Sprinter')).toBeNull();
  });

  // cOffset er IKKE en universell EU-konstant (1.75), men varierer reelt per modell
  // (1.55-1.97) - verifisert direkte mot FORMELEN (ikke bare hurtigbufret verdi) i hvert
  // referanseregneark 2026-09-18. En feil her gir feil "jevnt fordelt last"-tall til
  // Statens vegvesen for disse modellene.
  it('bruker riktig per-modell cOffset for de nye modellene (ikke KIA sin 1.75)', () => {
    expect(vegvesenGeometri('KGM', 'Rexton')).toEqual({ a: 2.865, b: 1.430, d: 2.061, cOffset: 1.75 });
    expect(vegvesenGeometri('Land Rover', 'Defender 110')).toEqual({ a: 3.022, b: 1.600, d: 1.600, cOffset: 1.94 });
    expect(vegvesenGeometri('Land Rover', 'Discovery 5')).toEqual({ a: 2.923, b: 1.550, d: 1.860, cOffset: 1.97 });
    expect(vegvesenGeometri('Mercedes-Benz', 'GLS')).toEqual({ a: 3.135, b: 1.510, d: 2.080, cOffset: 1.88 });
    expect(vegvesenGeometri('Mercedes-Benz', 'Geländewagen')).toEqual({ a: 2.890, b: 1.490, d: 1.620, cOffset: 1.87 });
    expect(vegvesenGeometri('Volkswagen', 'ID.Buzz')).toEqual({ a: 3.239, b: 1.180, d: 2.416, cOffset: 1.55 });
    expect(vegvesenGeometri('Toyota', 'Land Cruiser 250')).toEqual({ a: 2.85, b: 1.45, d: 1.93, cOffset: 1.83 });
  });
});

const LAND_CRUISER_250_GEOMETRI = { a: 2.85, b: 1.45, d: 1.93, cOffset: 1.83 };

// Tallene er lest direkte ut av Henriks ekte Vektfordeling-regneark for chassis
// JTEACDBJ10K019648 (lagt til 2026-10-29) - både inndata og Excel-arkets egne
// hurtigbufrede resultater (C27-C29/C32-C34), ikke utledet eller gjettet. Bekrefter at
// cOffset=1.83 (lest rett ut av formelen c=C19/2+1.83, samme metode som de andre
// modellene) faktisk gjenskaper de eksakte tallene fra regnearket.
describe('beregnVektfordeling (mot Henriks ekte Land Cruiser 250-eksempel, chassis JTEACDBJ10K019648)', () => {
  const P=3100, P1=1605, P2=1860, M=2430, M1=1350, M2=1080;

  it('gjenskaper de eksakte tallene fra referanseregnearket', () => {
    const res = beregnVektfordeling(P, P1, P2, M, M1, M2, LAND_CRUISER_250_GEOMETRI);
    expect(res.frontMaks).toBeCloseTo(255, 1);   // C10-C13 = 1605-1350
    expect(res.bakMaks).toBeCloseTo(780, 1);     // C11-C14 = 1860-1080

    expect(res.rader[0].front).toBeCloseTo(48.3246, 3);
    expect(res.rader[1].front).toBeCloseTo(83.7193, 3);
    expect(res.rader[2].front).toBeCloseTo(119.1140, 3);
    expect(res.rader[0].frontOk).toBe(true);
    expect(res.rader[1].frontOk).toBe(true);
    expect(res.rader[2].frontOk).toBe(true);

    expect(res.rader[0].bak).toBeCloseTo(621.6754, 3);
    expect(res.rader[1].bak).toBeCloseTo(586.2807, 3);
    expect(res.rader[2].bak).toBeCloseTo(550.8860, 3);
    expect(res.rader[0].bakOk).toBe(true);
    expect(res.rader[1].bakOk).toBe(true);
    expect(res.rader[2].bakOk).toBe(true);

    expect(res.oppfylt).toBe(true);
  });
});

describe('beregnVektfordeling (mot referanseeksempelet fra Henrik)', () => {
  // P=3240, P1=1590, P2=1860, M=2500, M1=1240, M2=1260 - de originale tallene fra
  // Vektfordeling - KIA EV9.xlsx. Regnearket viser her at aksel 2 for n=1 ("606,42 kg")
  // IKKE er sann (606,42 > 600), mens n=2 ("574,24 kg") ER sann - altså et eksempel som
  // FEILER Henrik sitt krav (de to nederste på bakaksel må begge være sanne).
  const P=3240, P1=1590, P2=1860, M=2500, M1=1240, M2=1260;

  it('gjenskaper de eksakte tallene fra referanseregnearket', () => {
    const res = beregnVektfordeling(P, P1, P2, M, M1, M2, KIA_EV9_GEOMETRI);
    expect(res.frontMaks).toBeCloseTo(350, 1);   // C10-C13 = 1590-1240
    expect(res.bakMaks).toBeCloseTo(600, 1);     // C11-C14 = 1860-1260

    expect(res.rader[0].nyttelast).toBeCloseTo(665, 1);
    expect(res.rader[1].nyttelast).toBeCloseTo(590, 1);
    expect(res.rader[2].nyttelast).toBeCloseTo(515, 1);

    expect(res.rader[0].front).toBeCloseTo(101.40, 1);
    expect(res.rader[1].front).toBeCloseTo(133.58, 1);
    expect(res.rader[2].front).toBeCloseTo(165.76, 1);
    expect(res.frontOppfylt).toBe(true);

    expect(res.rader[0].bak).toBeCloseTo(638.60, 1);
    expect(res.rader[1].bak).toBeCloseTo(606.42, 1);
    expect(res.rader[2].bak).toBeCloseTo(574.24, 1);
    expect(res.rader[1].bakOk).toBe(false); // 606.42 > 600
    expect(res.rader[2].bakOk).toBe(true);  // 574.24 <= 600
    expect(res.bakOppfylt).toBe(false); // n=1 feiler kravet
    expect(res.oppfylt).toBe(false);
  });

  it('finner en lavere totalvekt som gjør at kravet oppfylles', () => {
    const justertP = finnJustertTotalvekt(P, P1, P2, M, M1, M2, KIA_EV9_GEOMETRI);
    expect(justertP).toBeLessThan(P);
    expect(Number.isInteger(justertP)).toBe(true);

    // Med den justerte totalvekten skal ALLE kravene være oppfylt.
    const res = beregnVektfordeling(justertP, P1, P2, M, M1, M2, KIA_EV9_GEOMETRI);
    expect(res.oppfylt).toBe(true);

    // Justeringen skal være minst mulig (justertP+1 skal IKKE lenger tilfredsstille -
    // runder ned til nærmeste hele kg, ikke lenger enn nødvendig).
    const resPluss1 = beregnVektfordeling(justertP + 1, P1, P2, M, M1, M2, KIA_EV9_GEOMETRI);
    expect(resPluss1.oppfylt).toBe(false);
  });

  it('rører ikke en totalvekt som allerede tilfredsstiller kravet', () => {
    // Svært høy P1/P2 (aksel-rating) gir rikelig klaring uansett P/M - garantert sann.
    const romsligP1 = 5000, romsligP2 = 5000;
    const res = beregnVektfordeling(P, romsligP1, romsligP2, M, M1, M2, KIA_EV9_GEOMETRI);
    expect(res.oppfylt).toBe(true);
    const justertP = finnJustertTotalvekt(P, romsligP1, romsligP2, M, M1, M2, KIA_EV9_GEOMETRI);
    expect(justertP).toBe(P);
  });
});

describe('beregnVektfordeling (mot et andre ekte eksempel, chassis KNAAD8156T6076001)', () => {
  const P=3111, P1=1590, P2=1860, M=2500, M1=1230, M2=1260;
  it('gjenskaper tallene og alt er SANN uten justering', () => {
    const res = beregnVektfordeling(P, P1, P2, M, M1, M2, {a:3.100,b:1.480,d:2.120,cOffset:1.75});
    expect(res.rader[0].nyttelast).toBeCloseTo(536, 0);
    expect(res.rader[1].nyttelast).toBeCloseTo(461, 0);
    expect(res.rader[2].nyttelast).toBeCloseTo(386, 0);
    expect(res.rader[0].front).toBeCloseTo(89.34, 1);
    expect(res.rader[1].front).toBeCloseTo(121.51, 1);
    expect(res.rader[2].front).toBeCloseTo(153.69, 1);
    expect(res.rader[0].bak).toBeCloseTo(521.66, 1);
    expect(res.rader[1].bak).toBeCloseTo(489.49, 1);
    expect(res.rader[2].bak).toBeCloseTo(457.31, 1);
    expect(res.oppfylt).toBe(true);
    const justertP = finnJustertTotalvekt(P, P1, P2, M, M1, M2, {a:3.100,b:1.480,d:2.120,cOffset:1.75});
    expect(justertP).toBe(P);
  });
});

// vegvesenErKomplett/vegvesenFingerprint/vegvesenFlateKontext trenger en egen S -
// lastes i en egen sandbox (samme fil, men denne gangen med S i ekstraGlobals) i
// stedet for å gjenbruke instansen over, som bevisst har ingen S.
function nyFlateSandbox() {
  const S = { ordrer: [], flater: [] };
  const env = loadScript('vegvesen-dokumenter.js', { S });
  return { S, ...env };
}

function komplettOrdre(overrides = {}) {
  return {
    id: 'ord_1', merke: 'KIA', modell: 'EV9', chassis: 'KNAAD8159S6071163',
    farge: 'Hvit', kunde: 'Testforhandler AS', forhandlerOrgnr: '999888777',
    vekter: {
      totalvekt: { a: '3240', v: '2500' },
      foraksel: { a: '1590', v: '1240' },
      bakaksel: { a: '1860', v: '1260' },
    },
    ...overrides,
  };
}

describe('vegvesenErKomplett', () => {
  it('er komplett når chassis/farge/forhandler/org.nr og alle 6 vektfelt er fylt ut', () => {
    const { vegvesenErKomplett } = nyFlateSandbox();
    expect(vegvesenErKomplett(komplettOrdre())).toBe(true);
  });

  it.each(['chassis', 'farge', 'kunde', 'forhandlerOrgnr'])('er IKKE komplett når %s mangler', (felt) => {
    const { vegvesenErKomplett } = nyFlateSandbox();
    expect(vegvesenErKomplett(komplettOrdre({ [felt]: '' }))).toBe(false);
  });

  it.each(['totalvekt', 'foraksel', 'bakaksel'])('er IKKE komplett når vekt-feltet %s mangler "Ved ankomst"', (akse) => {
    const { vegvesenErKomplett } = nyFlateSandbox();
    const o = komplettOrdre();
    o.vekter[akse].a = '';
    expect(vegvesenErKomplett(o)).toBe(false);
  });

  it.each(['totalvekt', 'foraksel', 'bakaksel'])('er IKKE komplett når vekt-feltet %s mangler "Før visning"', (akse) => {
    const { vegvesenErKomplett } = nyFlateSandbox();
    const o = komplettOrdre();
    o.vekter[akse].v = '';
    expect(vegvesenErKomplett(o)).toBe(false);
  });
});

describe('vegvesenFingerprint', () => {
  it('gir samme fingerprint for identiske data (idempotent - ingen unødvendig regenerering)', () => {
    const { vegvesenFingerprint } = nyFlateSandbox();
    const o1 = komplettOrdre();
    const o2 = komplettOrdre();
    expect(vegvesenFingerprint(o1, null)).toBe(vegvesenFingerprint(o2, null));
  });

  it('endrer fingerprint når en vekt endres', () => {
    const { vegvesenFingerprint } = nyFlateSandbox();
    const o = komplettOrdre();
    const fp1 = vegvesenFingerprint(o, null);
    o.vekter.totalvekt.a = '3250';
    expect(vegvesenFingerprint(o, null)).not.toBe(fp1);
  });

  it('endrer fingerprint når chassis endres', () => {
    const { vegvesenFingerprint } = nyFlateSandbox();
    const o = komplettOrdre();
    const fp1 = vegvesenFingerprint(o, null);
    o.chassis = 'ANNET-CHASSIS';
    expect(vegvesenFingerprint(o, null)).not.toBe(fp1);
  });

  it('endrer fingerprint når et flåtemedlem legges til, selv om primær-dataene er uendret', () => {
    const { vegvesenFingerprint } = nyFlateSandbox();
    const primaer = komplettOrdre();
    const flate = { id: 'flate_1', flatenummer: '1032', primaerOrdreId: primaer.id };
    const fp1 = vegvesenFingerprint(primaer, { flate, primaer, medlemmer: [primaer] });
    const annen = komplettOrdre({ id: 'ord_2', chassis: 'ANNET-CHASSIS-2' });
    const fp2 = vegvesenFingerprint(primaer, { flate, primaer, medlemmer: [primaer, annen] });
    expect(fp2).not.toBe(fp1);
  });
});

describe('vegvesenFlateKontext', () => {
  it('returnerer null for en ordre uten flateId', () => {
    const { S, vegvesenFlateKontext } = nyFlateSandbox();
    S.ordrer = [komplettOrdre()];
    expect(vegvesenFlateKontext(S.ordrer[0])).toBeNull();
  });

  it('returnerer null hvis flateId peker på en flåte som ikke finnes', () => {
    const { S, vegvesenFlateKontext } = nyFlateSandbox();
    const o = komplettOrdre({ flateId: 'finnes_ikke' });
    S.ordrer = [o];
    S.flater = [];
    expect(vegvesenFlateKontext(o)).toBeNull();
  });

  it('finner primær- og medlemslista for en flåte', () => {
    const { S, vegvesenFlateKontext } = nyFlateSandbox();
    const primaer = komplettOrdre({ id: 'ord_primaer', flateId: 'flate_1' });
    const sekundaer = komplettOrdre({ id: 'ord_sek', chassis: 'ANNET-CHASSIS', flateId: 'flate_1' });
    S.ordrer = [primaer, sekundaer];
    S.flater = [{ id: 'flate_1', flatenummer: '1032', primaerOrdreId: 'ord_primaer' }];

    const kontekst = vegvesenFlateKontext(sekundaer);
    expect(kontekst.primaer.id).toBe('ord_primaer');
    expect(kontekst.medlemmer.map(m => m.id).sort()).toEqual(['ord_primaer', 'ord_sek']);
  });

  it('faller tilbake til første medlem som primær hvis primaerOrdreId mangler eller peker på en ordre som ikke lenger er i flåten', () => {
    const { S, vegvesenFlateKontext } = nyFlateSandbox();
    const a = komplettOrdre({ id: 'ord_a', chassis: 'AAA', flateId: 'flate_1' });
    const b = komplettOrdre({ id: 'ord_b', chassis: 'BBB', flateId: 'flate_1' });
    S.ordrer = [a, b];
    S.flater = [{ id: 'flate_1', flatenummer: '1032', primaerOrdreId: 'ordre_som_er_fjernet' }];

    const kontekst = vegvesenFlateKontext(a);
    expect(kontekst.primaer.id).toBe('ord_a'); // sortert på chassis - "AAA" før "BBB"
  });
});

// Defender sin saerligAnmerkning/antallSitteplasser er funksjoner av ordren (unntak fra
// resten av modellene, som har faste verdier) - bekreftet av Henrik 2026-09-23 ut fra
// hakene i Utstyr->Ved ankomst. Eksakte punkt-tekster hentet fra den ekte utstyr-malen
// "Land Rover Defender" (u104) i databasen: "AD", "3-seter foran", "4-seter bak",
// "5-seter bak" - feil skrivemåte her ville stille sluttet å virke.
describe('Land Rover Defender - dynamisk særlig anmerkning og antall sitteplasser', () => {
  const defender = vegvesenFinnModell('Land Rover', 'Defender 110');
  const ordreMed = (...punkter) => ({ utstyrSjekkliste: punkter.map(p => ({ punkt: p, ok: true })) });

  it('bruker TS 095866 og 5/2 seter når ingenting er huket av', () => {
    const o = ordreMed();
    expect(defender.saerligAnmerkning(o)).toBe('Støtdempertårn er merket med delenummer: TS 095866');
    expect(defender.antallSitteplasser(o)).toEqual({ inn: '5', ut: '2' });
  });

  it('bruker TS 034244 L/R når AD er huket av', () => {
    const o = ordreMed('AD');
    expect(defender.saerligAnmerkning(o)).toBe('Støtdempertårn er merket med delenummer: TS 034244 L/R');
  });

  it('gir 6/2 seter for "4-seter bak"', () => {
    expect(defender.antallSitteplasser(ordreMed('4-seter bak'))).toEqual({ inn: '6', ut: '2' });
  });

  it('gir 7/2 seter for "5-seter bak"', () => {
    expect(defender.antallSitteplasser(ordreMed('5-seter bak'))).toEqual({ inn: '7', ut: '2' });
  });

  it('gir 6/3 seter for "3-seter foran"', () => {
    expect(defender.antallSitteplasser(ordreMed('3-seter foran'))).toEqual({ inn: '6', ut: '3' });
  });

  it('ignorerer punkter som ikke er huket av', () => {
    const o = { utstyrSjekkliste: [{ punkt: '5-seter bak', ok: false }, { punkt: 'AD', ok: false }] };
    expect(defender.antallSitteplasser(o)).toEqual({ inn: '5', ut: '2' });
    expect(defender.saerligAnmerkning(o)).toBe('Støtdempertårn er merket med delenummer: TS 095866');
  });
});

// Discovery 5 deler samme AD-avhengige støtdempertårn-logikk som Defender (bekreftet av
// Henrik 2026-09-23: "ja samme der") - antallSitteplasser er UBERØRT (fast verdi), siden
// Discovery 5 sin egen utstyr-mal ("Land Rover Discovery 5", u108) ikke har noen
// tilsvarende sitteplass-avkrysninger.
describe('Land Rover Discovery 5 - dynamisk særlig anmerkning', () => {
  const discovery5 = vegvesenFinnModell('Land Rover', 'Discovery 5');
  const ordreMed = (...punkter) => ({ utstyrSjekkliste: punkter.map(p => ({ punkt: p, ok: true })) });

  it('bruker TS 095866 når AD ikke er huket av', () => {
    expect(discovery5.saerligAnmerkning(ordreMed())).toBe('Støtdempertårn er merket med delenummer: TS 095866');
  });

  it('bruker TS 034244 L/R når AD er huket av', () => {
    expect(discovery5.saerligAnmerkning(ordreMed('AD'))).toBe('Støtdempertårn er merket med delenummer: TS 034244 L/R');
  });

  it('antallSitteplasser er fortsatt en fast verdi, ikke en funksjon av utstyr', () => {
    expect(discovery5.antallSitteplasser()).toEqual({ inn: '5/7', ut: '2' });
  });
});

// Brukt Kjøretøy lagt til 2026-09-23, etter å ha lest Henriks egne referansedokumenter for
// 6 av 7 modeller. Bekreftet forskjell på tvers av ALLE 6: Egenerklæringen utelater alltid
// setningen om merkeplate/fabrikasjonsplate for trinn 2-påbygger, resten er ordrett likt.
describe('Egenerklæring - Brukt Kjøretøy utelater merkeplate/fabrikasjonsplate-setningen', () => {
  it('egenerklaeringAvsnitt (KIA EV9/VW): setningen er med for Nytt, borte for Brukt', () => {
    const nytt = egenerklaeringAvsnitt('standard', 'CHASSIS123', 'KIA EV9', false);
    const brukt = egenerklaeringAvsnitt('standard', 'CHASSIS123', 'KIA EV9', true);
    expect(nytt.some(t => /merket med merkeplate for trinn 2/.test(t))).toBe(true);
    expect(brukt.some(t => /merket med merkeplate for trinn 2/.test(t))).toBe(false);
    expect(brukt.length).toBe(nytt.length - 1);
    // Alt annet skal være ordrett uendret, ikke bare kortere.
    expect(brukt).toEqual(nytt.filter(t => !/merket med merkeplate for trinn 2/.test(t)));
  });

  it('egenerklaeringAvsnittRexton: bruker "fabrikasjonsplate", ikke "merkeplate"', () => {
    const nytt = egenerklaeringAvsnittRexton('CHASSIS123', 'KGM Rexton', false);
    const brukt = egenerklaeringAvsnittRexton('CHASSIS123', 'KGM Rexton', true);
    expect(nytt.some(t => /merket med fabrikasjonsplate for trinn 2/.test(t))).toBe(true);
    expect(brukt.some(t => /merket med fabrikasjonsplate for trinn 2/.test(t))).toBe(false);
    // Henrik 2026-12-10: på Brukt står «Dokumentasjon ligger vedlagt.» på plassen til fabrikasjonsplate-setningen.
    expect(brukt).toEqual(nytt.map(t => /merket med fabrikasjonsplate for trinn 2/.test(t) ? 'Dokumentasjon ligger vedlagt.' : t));
  });

  it('egenerklaeringAvsnittLandRover (Defender/Discovery 5)', () => {
    const nytt = egenerklaeringAvsnittLandRover('CHASSIS123', 'Land Rover Defender', false);
    const brukt = egenerklaeringAvsnittLandRover('CHASSIS123', 'Land Rover Defender', true);
    expect(brukt).toEqual(nytt.filter(t => !/merket med merkeplate for trinn 2/.test(t)));
  });

  it('egenerklaeringAvsnittMercedes (Geländewagen/GLS)', () => {
    const nytt = egenerklaeringAvsnittMercedes('CHASSIS123', 'Mercedes-Benz GLS', false);
    const brukt = egenerklaeringAvsnittMercedes('CHASSIS123', 'Mercedes-Benz GLS', true);
    expect(brukt).toEqual(nytt.filter(t => !/merket med merkeplate for trinn 2/.test(t)));
  });

  it('erBruktKjoretoy=undefined oppfører seg som false (ikke krasje/fjerne noe)', () => {
    const uten = egenerklaeringAvsnitt('standard', 'CHASSIS123', 'KIA EV9');
    const eksplisittFalse = egenerklaeringAvsnitt('standard', 'CHASSIS123', 'KIA EV9', false);
    expect(uten).toEqual(eksplisittFalse);
  });
});

// For flåteordrer settes chassis til den faste teksten 'Se kjøretøyliste' (se
// visningsOrdre i genererVegvesenDokumenter) - åpningssetningen på Egenerklæringen skal da
// vise "Flåtegodkjenning" mellom merke/modell og "Se kjøretøyliste" (bedt om av Henrik
// 2026-10-01). For en vanlig enkeltordre (ekte chassisnummer) skal ingenting legges til.
describe('Egenerklæring - "Flåtegodkjenning" for flåteordrer', () => {
  it('egenerklaeringAvsnitt: med for "Se kjøretøyliste", borte for ekte chassis', () => {
    const flate = egenerklaeringAvsnitt('standard', 'Se kjøretøyliste', 'KIA EV9', false);
    const enkelt = egenerklaeringAvsnitt('standard', 'CHASSIS123', 'KIA EV9', false);
    expect(flate[0]).toBe('Ombyggingen gjelder en KIA EV9, Flåtegodkjenning, Se kjøretøyliste.');
    expect(enkelt[0]).toBe('Ombyggingen gjelder en KIA EV9, CHASSIS123.');
  });

  it('egenerklaeringAvsnittRexton/LandRover/Mercedes: samme oppførsel', () => {
    expect(egenerklaeringAvsnittRexton('Se kjøretøyliste', 'KGM Rexton', false)[0])
      .toBe('Ombyggingen gjelder en KGM Rexton, Flåtegodkjenning, Se kjøretøyliste.');
    expect(egenerklaeringAvsnittLandRover('Se kjøretøyliste', 'Land Rover Defender', false)[0])
      .toBe('Ombyggingen gjelder en Land Rover Defender, Flåtegodkjenning, Se kjøretøyliste.');
    expect(egenerklaeringAvsnittMercedes('Se kjøretøyliste', 'Mercedes-Benz GLS', false)[0])
      .toBe('Ombyggingen gjelder en Mercedes-Benz GLS, Flåtegodkjenning, Se kjøretøyliste.');
  });
});

// F7 Fabrikasjonsplate-raden skal finnes i ALLE modellers kravRader for Nytt Kjøretøy
// (selve F7-filtreringen for Brukt Kjøretøy skjer inline i genFabrikantattestPDF - dekket
// av manuell PDF-verifisering, se commit - denne testen er en sikkerhetsnett-sjekk på at
// F7-koden faktisk finnes å filtrere bort for hver modell som har ekte Fabrikantattest-data).
describe('kravRader - F7 Fabrikasjonsplate finnes for alle modeller med Fabrikantattest-data', () => {
  const modellerMedF7 = ['KIA EV9', 'KGM Rexton', 'Land Rover Defender 110', 'Land Rover Discovery 5', 'Mercedes-Benz GLS', 'Mercedes-Benz Geländewagen'];
  it.each(modellerMedF7)('%s har en F7-kodet krav-rad', navn => {
    const modell = vegvesenFinnModell('', navn);
    expect(modell.kravRader.some(([kode]) => kode === 'F7')).toBe(true);
  });
});

// KGM Rexton sitt Brukt Kjøretøy-referansedokument har en egen "Andre endringer"-tabell
// (Høyde i stedet for Tillatt totalvekt/vogntogvekt) - bekreftet 2026-09-23, se
// andreEndringerBruktEkstra/Ekskluder-forklaringen på selve VEGVESEN_MODELLER-oppføringen.
describe('KGM Rexton - Andre endringer-overstyring for Brukt Kjøretøy', () => {
  const rexton = vegvesenFinnModell('KGM', 'Rexton');

  it('har en Høyde-rad definert for Brukt Kjøretøy', () => {
    expect(rexton.andreEndringerBruktEkstra).toEqual([['Høyde', '1825mm', '1845mm', 'Egenerklæring', 'Telemark Salmakerverksted']]);
  });

  it('ekskluderer Tillatt totalvekt og Tillatt vogntogvekt for Brukt Kjøretøy', () => {
    expect(rexton.andreEndringerBruktEkskluder).toEqual(['Tillatt totalvekt', 'Tillatt vogntogvekt']);
  });

  it('andre modeller har INGEN slik overstyring (standardoppsettet gjelder)', () => {
    const ev9 = vegvesenFinnModell('KIA', 'EV9');
    expect(ev9.andreEndringerBruktEkstra).toBeUndefined();
    expect(ev9.andreEndringerBruktEkskluder).toBeUndefined();
  });
});

// «-» i Vekter → Vogntog betyr at bilen aldri kan ha hengerfeste (Henrik 2026-12-10). Før dette
// gjorde tall('-') = 0 at den automatiske beregningen skrev et regnet minustall i vogntog.e,
// og Fabrikantattesten viste «0kg» inn og et minustall ut.
describe('Vogntog markert «-» (ikke aktuelt, ingen hengerfeste)', () => {
  function nySandbox() {
    const logg = [];
    const env = loadScript('vegvesen-dokumenter.js', {
      db: null, logChange: (_o, t) => logg.push(t), planleggLocalSpeiling: () => {},
    });
    return { env, logg };
  }
  function ev9(vogntogA, vogntogE = '') {
    return {
      id: 'ord_v', merke: 'KIA', modell: 'EV9',
      vekter: {
        totalvekt: { a: '3240', e: '', v: '2500' },
        vogntog: { a: vogntogA, e: vogntogE, v: '' },
        foraksel: { a: '1590', e: '', v: '1240' },
        bakaksel: { a: '1860', e: '', v: '1260' },
      },
    };
  }

  it('beregningen skriver «-» i vogntog.e og returnerer justertVogntog «-»', async () => {
    const { env } = nySandbox();
    const o = ev9('-', '4000');
    const res = await env.vegvesenBeregnOgSettEndring(o);
    expect(o.vekter.vogntog.e).toBe('-');
    expect(res.justertVogntog).toBe('-');
    // Totalvekt og aksler regnes som før.
    expect(o.vekter.foraksel.e).toBe('1590');
    expect(o.vekter.bakaksel.e).toBe('1860');
    expect(o.vekter.totalvekt.e).toBe(String(res.justertP));
  });

  it('godtar mellomrom rundt «-»', async () => {
    const { env } = nySandbox();
    const o = ev9(' - ');
    const res = await env.vegvesenBeregnOgSettEndring(o);
    expect(o.vekter.vogntog.e).toBe('-');
    expect(res.justertVogntog).toBe('-');
  });

  it('et vanlig tall regnes som før (ankomst minus nedjustering av totalvekt)', async () => {
    const { env } = nySandbox();
    const o = ev9('5000');
    const res = await env.vegvesenBeregnOgSettEndring(o);
    const delta = 3240 - res.justertP;
    expect(res.justertVogntog).toBe(5000 - delta);
    expect(o.vekter.vogntog.e).toBe(String(5000 - delta));
  });

  it('tomt felt regnes som før (0 minus nedjustering), ikke som «-»', async () => {
    const { env } = nySandbox();
    const o = ev9('');
    const res = await env.vegvesenBeregnOgSettEndring(o);
    expect(typeof res.justertVogntog).toBe('number');
    expect(o.vekter.vogntog.e).toBe(String(0 - (3240 - res.justertP)));
  });

  it('Fabrikantattest: «Tillatt vogntogvekt» viser «-» i Inn og Ut når vogntog er markert', () => {
    const { env } = nySandbox();
    // Selv om endringVogntog skulle komme inn som et tall, avgjør kildefeltet.
    expect(env.fabrikantattestVogntogRad(ev9('-'), 1234))
      .toEqual(['Tillatt vogntogvekt', '-', '-', 'Egenerklæring', 'Telemark Salmakerverksted']);
    expect(env.fabrikantattestVogntogRad(ev9('-'), '-'))
      .toEqual(['Tillatt vogntogvekt', '-', '-', 'Egenerklæring', 'Telemark Salmakerverksted']);
  });

  it('Fabrikantattest: vanlige kg-tall når vogntog ikke er markert', () => {
    const { env } = nySandbox();
    const rad = env.fabrikantattestVogntogRad(ev9('5000'), 4950);
    expect(rad[0]).toBe('Tillatt vogntogvekt');
    expect(rad[1]).toBe(env.vegvesenFmtKg(5000) + 'kg');
    expect(rad[2]).toBe(env.vegvesenFmtKg(4950) + 'kg');
    expect(rad.slice(3)).toEqual(['Egenerklæring', 'Telemark Salmakerverksted']);
    expect(env.fabrikantattestVogntogRad(ev9(''), 0)[1]).toBe(env.vegvesenFmtKg(0) + 'kg');
  });
});

// Henrik 2026-12-10/14: egenerklæringene gått gjennom setning for setning mot originalene på
// serveren (Z:), og Henrik valgte hva som skal stå for hver setning som avvek. Testene under
// låser de valgene. Tekstene går signert til Statens vegvesen: endre dem bare etter Henriks ord.
describe('Egenerklæring - tekstene Henrik valgte setning for setning (2026-12-14)', () => {
  const s = loadScript('vegvesen-dokumenter.js');
  const tekst = (merke, modell, erBrukt, o = {}) =>
    s.vegvesenFinnModell(merke, modell).egenerklaering('CHASSIS123', `${merke} ${modell}`, s.egenerklaeringVariant(o), erBrukt, o);
  const har = (avsnitt, t) => avsnitt.join('\n').includes(t);
  const huket = (...punkter) => ({ utstyrSjekkliste: punkter.map(punkt => ({ punkt, ok: true })) });

  describe('Mercedes-Benz Geländewagen', () => {
    it('bare andre seterad, «Dette teppe må fjernes» og «Bilen er veid uten reservehjul.»', () => {
      const a = tekst('Mercedes-Benz', 'Geländewagen', false);
      expect(har(a, 'blir andre seterad, med tilhørende braketter og deksler, demontert og fjernet.')).toBe(true);
      expect(har(a, 'tredje')).toBe(false);
      expect(har(a, 'Dette teppe må fjernes dersom «statskassen» skal plasseres')).toBe(true);
      expect(a).toContain('Bilen er veid uten reservehjul.');
      // Står rett etter setningen om jevnt fordelt last, som i originalen.
      expect(a[a.indexOf('Bilen er veid uten reservehjul.') - 1]).toMatch(/^Beregning av jevnt fordelt last/);
    });
    it('Brukt: reservehjul-setningen er med, merkeplate-setningen er borte, Fabrikantattest-setningen står', () => {
      const a = tekst('Mercedes-Benz', 'Geländewagen', true);
      expect(a).toContain('Bilen er veid uten reservehjul.');
      expect(har(a, 'merkeplate for trinn 2')).toBe(false);
      expect(har(a, 'Se vedlagt Fabrikantattest')).toBe(true);
      expect(har(a, 'Karosserikode')).toBe(false);
    });
    it('åpningen og «originale fester i taket» er som før (Henriks valg: appens ordlyd)', () => {
      const a = tekst('Mercedes-Benz', 'Geländewagen', false);
      expect(har(a, 'Det er ikke laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av innredningen, da det her kun er tatt i bruk originale fester.')).toBe(true);
      expect(har(a, 'i egne braketter som festes i originale fester i taket.')).toBe(true);
      expect(har(a, 'som legges løst inn etter godkjenning')).toBe(true);
    });
  });

  it('Mercedes-Benz GLS er uendret (ingen av Geländewagen-rettelsene)', () => {
    const a = tekst('Mercedes-Benz', 'GLS', false);
    expect(har(a, 'blir andre og tredje seteradene, med tilhørende braketter og deksler demontert og fjernet.')).toBe(true);
    expect(har(a, 'Dette må fjernes dersom «statskassen»')).toBe(true);
    expect(har(a, 'reservehjul')).toBe(false);
    expect(a).toEqual(egenerklaeringAvsnittMercedes('CHASSIS123', 'Mercedes-Benz GLS', false));
    expect(a.length).toBe(8);
  });

  describe('Volkswagen ID. Buzz', () => {
    const a = tekst('Volkswagen', 'ID. Buzz', false);
    it('«andre og eventuelt tredje seteradene» uten klimakanaler', () => {
      expect(har(a, 'blir andre og eventuelt tredje seteradene med tilhørende braketter/deksler demontert og fjernet.')).toBe(true);
      expect(har(a, 'klima')).toBe(false);
    });
    it('«festene i taket», ikke «til håndtakene»', () => {
      expect(har(a, 'i egne takbraketter som festes i de originale festene i taket.')).toBe(true);
      expect(har(a, 'håndtakene')).toBe(false);
    });
    it('teppe-setningene står, men ikke «Når vi fremviser denne bilen …»', () => {
      expect(har(a, 'men uten et uoriginalt teppe som legges løst inn etter godkjenning. Dette må fjernes dersom «statskassen» skal plasseres i bilen på et senere tidspunkt. Takbrakettenes mål kan kontrolleres på vedlagt tegning')).toBe(true);
      expect(har(a, 'Når vi fremviser')).toBe(false);
      expect(har(a, 'aktsomhet')).toBe(false);
    });
    it('et huket panorama-punkt endrer ingenting (ingen egen variant for VW)', () => {
      expect(tekst('Volkswagen', 'ID. Buzz', false, huket('Panorama glasstak'))).toEqual(a);
    });
    it('Brukt mangler bare merkeplate-setningen', () => {
      const b = tekst('Volkswagen', 'ID. Buzz', true);
      expect(b).toEqual(a.filter(t => !/merkeplate/.test(t)));
      expect(b.length).toBe(a.length - 1);
    });
  });

  describe('Toyota Land Cruiser 250', () => {
    const diesel = tekst('Toyota', 'Land Cruiser 250', false);
    it('«Section B», «andre og eventuelt tredje» og «kanaler til klima i taket bak»', () => {
      expect(diesel).toContain('Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Section B.');
      expect(har(diesel, 'Seksjon B')).toBe(false);
      expect(har(diesel, 'blir andre og eventuelt tredje seteradene med tilhørende braketter/deksler og kanaler til klima i taket bak demontert og fjernet.')).toBe(true);
    });
    it('alle: sideairbager («utformet»), skilleveggens styrke og «ikke airbager i 2. seteraden»', () => {
      for (const a of [diesel, tekst('Toyota', 'Land Cruiser 250', true), tekst('Toyota', 'Land Cruiser 250', false, huket('Hybrid', 'Takluke elektrisk'))]) {
        expect(a).toContain('Skilleveggen er utformet slik at det må dokumenteres at sideairbagene kan være tilkoblet. Dokumentasjonen på dette ligger vedlagt.');
        expect(a).toContain('Dokumentasjon av skilleveggens styrke er vurdert i henhold til direktiv 2018/858 punkt 3.4.2. Dokumentasjonen på dette ligger vedlagt.');
        expect(a).toContain('Det er ikke airbager i 2. seteraden på denne bilen.');
        expect(har(a, 'uformet')).toBe(false);
      }
    });
    it('Diesel: appens åpning, ingen setning om inngrep eller Star Bilskade', () => {
      expect(har(diesel, 'og at det ikke er laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av innredningen, da det her kun er tatt i bruk originale fester.')).toBe(true);
      expect(har(diesel, 'Star Bilskade')).toBe(false);
      expect(har(diesel, 'andre inngrep')).toBe(false);
    });
    it('Hybrid (haken «Hybrid» i utstyrslista): originalens åpning og Star Bilskade-setningen', () => {
      const a = tekst('Toyota', 'Land Cruiser 250', false, huket('Hybrid'));
      expect(a[1]).toBe('Telemark Salmakerverksted, påbyggerverksted nr. 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften. Det er under ombyggingen til varebil klasse 2 av denne bilen blitt gjort et inngrep i bilens karosseri, se vedlagt dokumentasjon. Det er ikke laget nye fester eller gjort andre inngrep i bilens karosseri ved monteringen av den resterende innredningen, da det her kun er tatt i bruk originale fester.');
      expect(a).toContain('Inngrepet på karosseriet er gjort av Star Bilskade, skadeverksted 02 nr. 4835. Dokumentasjonen på dette ligger vedlagt.');
      expect(a.length).toBe(diesel.length + 1);
    });
    it('en Hybrid-hake som ikke er huket av gir Diesel-teksten', () => {
      expect(tekst('Toyota', 'Land Cruiser 250', false, { utstyrSjekkliste: [{ punkt: 'Hybrid', ok: false }] })).toEqual(diesel);
    });
    it('med takluke: originalens setning om motorene til glasstak og sjalusi', () => {
      const a = tekst('Toyota', 'Land Cruiser 250', false, huket('Takluke elektrisk'));
      expect(har(a, 'med tilhørende braketter/deksler, kanaler til klima i taket, motorene til glasstak og sjalusi, og feste til taktrekk i bakkant av glasstaket demontert og fjernet.')).toBe(true);
      expect(har(a, 'bakre sjalusi på glasstak')).toBe(false);
      expect(har(a, 'i taket bak')).toBe(false);
      expect(tekst('Toyota', 'Land Cruiser 250', false, huket('Panorama glasstak'))).toEqual(a);
    });
    it('sluttsetningen, «vedlagt tegning» og ingen setning om totalvekt (Henriks valg: appens)', () => {
      expect(diesel[diesel.length - 1]).toBe('All vedlagt dokumentasjon inkludert denne egenerklæringen er som forretningshemmeligheter å regne og skal ikke utleveres til andre aktører.');
      expect(har(diesel, 'kan kontrolleres på vedlagt tegning dersom')).toBe(true);
      expect(har(diesel, 'totalvekt')).toBe(false);
    });
    it('Brukt mangler bare merkeplate-setningen', () => {
      expect(tekst('Toyota', 'Land Cruiser 250', true)).toEqual(diesel.filter(t => !/merkeplate/.test(t)));
    });
    it('Hybrid/takluke endrer fingerprinten (dokumentene lages på nytt), en annen modell påvirkes ikke', () => {
      const lc = x => ({ merke: 'Toyota', modell: 'Land Cruiser 250', chassis: 'C', vekter: {}, ...x });
      const uten = s.vegvesenFingerprint(lc({}), null);
      expect(s.vegvesenFingerprint(lc(huket('Hybrid')), null)).not.toBe(uten);
      expect(s.vegvesenFingerprint(lc(huket('Takluke elektrisk')), null)).not.toBe(uten);
      expect(s.vegvesenFingerprint(lc(huket('Reservehjul')), null)).toBe(uten);
      const ev9 = x => ({ merke: 'KIA', modell: 'EV9', chassis: 'C', vekter: {}, ...x });
      expect(s.vegvesenFingerprint(ev9(huket('Hybrid', 'Takluke')), null)).toBe(s.vegvesenFingerprint(ev9({}), null));
    });
  });

  describe('KGM Rexton', () => {
    it('Brukt: «Dokumentasjon ligger vedlagt.» rett etter setningen om jevnt fordelt last', () => {
      const b = tekst('KGM', 'Rexton', true);
      const i = b.indexOf('Dokumentasjon ligger vedlagt.');
      expect(i).toBeGreaterThan(0);
      expect(b[i - 1]).toBe('Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Section B.');
      expect(har(b, 'fabrikasjonsplate')).toBe(false);
    });
    it('Nytt: fabrikasjonsplate-setningen på samme plass, og ingen «Dokumentasjon ligger vedlagt.»', () => {
      const n = tekst('KGM', 'Rexton', false);
      expect(n).not.toContain('Dokumentasjon ligger vedlagt.');
      expect(n).toContain('Bilen er merket med fabrikasjonsplate for trinn 2 påbygger i henhold til direktiv 2021/535.');
      expect(n.length).toBe(tekst('KGM', 'Rexton', true).length);
    });
  });

  it('KIA EV9, Defender og Discovery 5 er uendret (ordrett som før)', () => {
    const ev9 = tekst('KIA', 'EV9', false);
    expect(har(ev9, 'blir andre og tredje seteradene med tilhørende braketter/deksler og kanaler til klima i taket demontert og fjernet.')).toBe(true);
    expect(har(ev9, 'Seksjon B')).toBe(true);
    expect(har(tekst('KIA', 'EV9', false, huket('Panorama glasstak')), 'kanaler til klima i taket og bakre sjalusi på glasstak demontert og fjernet.')).toBe(true);
    expect(ev9.length).toBe(8);
    expect(har(tekst('Land Rover', 'Defender 110', false), 'Section B')).toBe(true);
    expect(tekst('Land Rover', 'Discovery 5', false).length).toBe(8);
  });
});

// Land Cruiser 250 Hybrid ble så lang at siste linje sto 7 mm fra arkkanten (2026-12-14).
describe('Egenerklæring - skriften krympes når teksten ellers går for nær bunnen', () => {
  const s = loadScript('vegvesen-dokumenter.js');
  // Falsk skrift: hvert tegn er 0,5 x skriftstørrelsen bredt (nok til å teste trinnene).
  const font = { widthOfTextAtSize: (t, str) => t.length * str * 0.5 };
  const linje = n => Array.from({ length: n }, () => 'ord').join(' ');

  it('kort tekst: vanlig skrift (10,5 / 14), altså uendret fra før', () => {
    expect(s.egenerklaeringSkrift([linje(20), linje(20)], font, 515, 700)).toEqual({ storrelse: 10.5, linjeHoyde: 14 });
  });
  it('lang tekst: mindre skrift, og siste linje står minst 40 punkter fra bunnen', () => {
    const avsnitt = Array.from({ length: 9 }, () => linje(95));
    const valgt = s.egenerklaeringSkrift(avsnitt, font, 515, 700);
    expect(valgt.storrelse).toBeLessThan(10.5);
    const hoyde = avsnitt.reduce((sum, t) => sum + s.vegvesenOmbrytTekst(t, font, valgt.storrelse, 515).length * valgt.linjeHoyde + 8, 0) + 88;
    expect(700 - hoyde).toBeGreaterThanOrEqual(40);
  });
  it('alt for lang tekst: minste trinn (9 / 12), aldri mindre', () => {
    expect(s.egenerklaeringSkrift(Array.from({ length: 40 }, () => linje(95)), font, 515, 700)).toEqual({ storrelse: 9, linjeHoyde: 12 });
  });
});

// Henrik 2026-12-14: «sørg for at det er sånn på alle modellene». Forskjellen mellom Nytt og
// Brukt i fabrikantattesten er: «FABRIKANT 2» blir «OMBYGGING» (felles kode), raden F7
// Fabrikasjonsplate er bare med på Nytt, og bare Rexton har egne rader i «Andre endringer».
describe('Fabrikantattest - Nytt/Brukt er likt bygget på alle modellene', () => {
  const s = loadScript('vegvesen-dokumenter.js', {});
  const modeller = [['KIA', 'EV9'], ['KGM', 'Rexton'], ['Land Rover', 'Defender 110'], ['Land Rover', 'Discovery 5'],
    ['Mercedes-Benz', 'GLS'], ['Mercedes-Benz', 'Geländewagen'], ['Volkswagen', 'ID. Buzz'], ['Toyota', 'Land Cruiser 250']]
    .map(([merke, modell]) => s.vegvesenFinnModell(merke, modell));
  it('alle åtte modellene finnes, og hver har nøyaktig én F7-rad (den som utelates for Brukt)', () => {
    expect(new Set(modeller.map(m => m.navn)).size).toBe(8);
    for (const m of modeller) {
      expect(m.kravRader.filter(([kode]) => kode === 'F7').length, m.navn).toBe(1);
      expect(m.kravRader.find(([kode]) => kode === 'F7')[1], m.navn).toBe('Fabrikasjonsplate');
    }
  });
  it('bare KGM Rexton har egne Brukt-rader i «Andre endringer»', () => {
    for (const m of modeller) {
      const harEgne = !!(m.andreEndringerBruktEkstra || m.andreEndringerBruktEkskluder);
      expect(harEgne, m.navn).toBe(m.navn === 'KGM Rexton');
    }
  });
});

// Henrik 2026-12-14 («Ja, bygg det»): egenerklæring for ombygging TILBAKE til personbil (M1).
// Tekstene er ordrett fra originalene på serveren. Endre dem bare etter Henriks ord.
describe('Egenerklæring - Personbil (ombygging tilbake til M1)', () => {
  function sandkasse(ekstra = {}) {
    const toasts = [];
    const s = loadScript('vegvesen-dokumenter.js', {
      visToast: m => toasts.push(m), db: {}, me: { rolle: 'admin', navn: 'TEST' },
      ignorerRealtimeFor: new Set(), setTimeout: () => 0, window: { prompt: () => null }, ...ekstra
    });
    return { s, toasts };
  }
  const { s } = sandkasse();
  const bil = (merke, modell, x = {}) => ({ id: 'ord1', merke, modell, chassis: 'CHASSIS123', regnr: 'AB 12345', ombygging: { personbil: true }, ...x });
  const EMULATOR = 'Da bilen ble bygget om til varebil klasse 2 ble det montert emulatorer på airbagkontaktene til 2. seteraden for å unngå feilmeldinger i bilens display. Disse er nå fjernet og originale airbagkontakter er koblet til setene, slik at dette er som originalt igjen.';

  it('KIA EV9: hele teksten ordrett, med seterygg-setningen', () => {
    expect(s.egenerklaeringAvsnittPersonbil(bil('KIA', 'EV9'), '6')).toEqual([
      'Ombyggingen gjelder en KIA EV9, CHASSIS123 - AB 12345.',
      'Bilen har 6 sitteplasser etter endt ombygging.',
      'Telemark Salmakerverksted, påbyggerverksted 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften, og at det ikke er laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av de originale setene. Det er kun tatt i bruk originale fester.',
      'I forbindelse med ombygging av denne bilen blir varebilinnredningen fjernet. Originale seter blir så montert, med tilhørende original deler. Sikkerhetsbelter og seter blir festet i originale festepunkter.',
      EMULATOR,
      'Da bilen ble bygget om til varebil klasse 2 ble det gjort endringer på baksiden av seteryggene foran. Disse er nå fjernet og de originale dekkplatene er montert, slik at dette er som originalt igjen.'
    ]);
  });
  it('Defender: støtdempertårn-setningen med delenummer etter «AD»-haken, ingen seterygg-setning', () => {
    const uten = s.egenerklaeringAvsnittPersonbil(bil('Land Rover', 'Defender 110'), '5');
    expect(uten[4]).toBe('Da denne bilen ble bygget om til varebil ble støtdempertårnene byttet med våre egenutviklede støtdempertårn merket TS 095866. Disse er nå fjernet og de originale støtdempertårnene er montert.');
    expect(uten[5]).toBe(EMULATOR);
    expect(uten.join(' ')).not.toMatch(/seteryggene/);
    const medAd = s.egenerklaeringAvsnittPersonbil(bil('Land Rover', 'Defender 110', { utstyrSjekkliste: [{ punkt: 'AD', ok: true }] }), '5');
    expect(medAd[4]).toContain('merket TS 034244 L/R.');
  });
  it('sitteplasser: bare originalens valg per modell (Defender 130 kan ha 8, 110 ikke)', () => {
    const valg = (merke, modell) => s.personbilMal(bil(merke, modell)).sitteplasser(bil(merke, modell));
    expect(valg('KIA', 'EV9')).toEqual(['5', '6', '7']);
    expect(valg('Land Rover', 'Defender 110')).toEqual(['5', '6', '7']);
    expect(valg('Land Rover', 'Defender 130')).toEqual(['5', '6', '7', '8']);
    expect(valg('Land Rover', 'Discovery 5')).toEqual(['5', '7']);
    expect(valg('Mercedes-Benz', 'GLS')).toEqual(['7']);
    expect(valg('Mercedes-Benz', 'Geländewagen')).toEqual(['5']);
    expect(s.egenerklaeringAvsnittPersonbil(bil('Land Rover', 'Defender 110'), '8')).toBeNull();
    expect(s.egenerklaeringAvsnittPersonbil(bil('Land Rover', 'Discovery 5'), '6')).toBeNull();
    expect(s.egenerklaeringAvsnittPersonbil(bil('KIA', 'EV9'), '')).toBeNull();
  });
  it('Discovery 5: «De originale setene blir så montert»; GLS uten komma', () => {
    const disc = s.egenerklaeringAvsnittPersonbil(bil('Land Rover', 'Discovery 5'), '7');
    expect(disc[3]).toContain('De originale setene blir så montert, med tilhørende original deler.');
    expect(disc[4]).toContain('støtdempertårn merket TS 095866.');
    const gls = s.egenerklaeringAvsnittPersonbil(bil('Mercedes-Benz', 'GLS'), '7');
    expect(gls[3]).toContain('Originale seter blir så montert med tilhørende original deler.');
    expect(gls[gls.length - 1]).toBe(EMULATOR);
    expect(gls.length).toBe(5);
    const g = s.egenerklaeringAvsnittPersonbil(bil('Mercedes-Benz', 'Geländewagen'), '5');
    expect(g[1]).toBe('Bilen har 5 sitteplasser etter endt ombygging.');
    expect(g[3]).toContain('Originale seter blir så montert, med tilhørende original deler.');
    expect(g[g.length - 1]).toBe(EMULATOR);
  });
  it('ingen av de fem modellene nevner tillatt totalvekt (Henrik 2026-12-22: setningen stemte ikke)', () => {
    for (const [merke, modell, sitteplasser] of [
      ['KIA', 'EV9', '6'], ['Land Rover', 'Defender 110', '5'], ['Land Rover', 'Discovery 5', '7'],
      ['Mercedes-Benz', 'GLS', '7'], ['Mercedes-Benz', 'Geländewagen', '5']
    ]) {
      const avsnitt = s.egenerklaeringAvsnittPersonbil(bil(merke, modell), sitteplasser);
      expect(avsnitt.join(' '), `${merke} ${modell}`).not.toMatch(/totalvekt/i);
    }
  });
  it('Rexton, ID. Buzz og Land Cruiser 250 har ingen Personbil-tekst (ingen original å bygge på)', () => {
    for (const [merke, modell] of [['KGM', 'Rexton'], ['Volkswagen', 'ID. Buzz'], ['Toyota', 'Land Cruiser 250'], ['Ukjent', 'Bil']]) {
      expect(s.personbilMal(bil(merke, modell)), modell).toBeNull();
      expect(s.egenerklaeringAvsnittPersonbil(bil(merke, modell), '5'), modell).toBeNull();
    }
  });
  it('filnavnet rammes ikke av oppryddingen av Vegvesen-dokumenter (begynner ikke på «Egenerklæring-»)', () => {
    expect(s.vegvesenPersonbilFilnavn('ABC')).toBe('Egenerklæring Personbil-ABC.pdf');
    expect(s.vegvesenPersonbilFilnavn('ABC').startsWith('Egenerklæring-')).toBe(false);
  });
  it('knappen: bare admin og bare når Personbil er huket av', () => {
    expect(s.personbilEgenerklaeringKnappHTML(bil('KIA', 'EV9'))).toContain("genererPersonbilEgenerklaering('ord1')");
    expect(s.personbilEgenerklaeringKnappHTML(bil('KIA', 'EV9', { ombygging: { nyttKjoretoy: true } }))).toBe('');
    expect(sandkasse({ me: { rolle: 'ansatt' } }).s.personbilEgenerklaeringKnappHTML(bil('KIA', 'EV9'))).toBe('');
  });

  describe('genererPersonbilEgenerklaering', () => {
    async function kjor(ordre, { svar = null, me } = {}) {
      const { s: sb, toasts } = sandkasse({ window: { prompt: () => svar }, ...(me ? { me } : {}) });
      const laget = [], lagret = [];
      sb.S = { ordrer: [ordre] };
      sb.genEgenerklaeringPDF = async (o, overstyr) => { laget.push(overstyr); return new Uint8Array([1]); };
      sb.vegvesenLagreGenerertDokument = async (id, navn) => { lagret.push([id, navn]); return true; };
      await sb.genererPersonbilEgenerklaering(ordre.id);
      return { toasts, laget, lagret };
    }
    it('lager og lagrer med valgt antall sitteplasser og Personbil-tittelen', async () => {
      const r = await kjor(bil('KIA', 'EV9'), { svar: ' 7 ' });
      expect(r.lagret).toEqual([['ord1', 'Egenerklæring Personbil-CHASSIS123.pdf']]);
      expect(r.laget[0].tittel).toBe('EGENERKLÆRING PÅ OMBYGGING TIL PERSONBIL M1.');
      expect(r.laget[0].avsnitt[1]).toBe('Bilen har 7 sitteplasser etter endt ombygging.');
    });
    it('modell med ett fast antall spør ikke', async () => {
      const r = await kjor(bil('Mercedes-Benz', 'GLS'), { svar: null });
      expect(r.laget[0].avsnitt[1]).toBe('Bilen har 7 sitteplasser etter endt ombygging.');
      expect(r.lagret.length).toBe(1);
    });
    it('Avbryt eller ugyldig antall: ingenting lages', async () => {
      expect((await kjor(bil('KIA', 'EV9'), { svar: null })).lagret).toEqual([]);
      const ugyldig = await kjor(bil('KIA', 'EV9'), { svar: '4' });
      expect(ugyldig.lagret).toEqual([]);
      expect(ugyldig.toasts.join(' ')).toMatch(/Ugyldig antall sitteplasser/);
    });
    it('stopper uten Personbil-haken, uten reg.nr, for modell uten tekst og for andre enn admin', async () => {
      for (const [ordre, opts, re] of [
        [bil('KIA', 'EV9', { ombygging: { bruktKjoretoy: true } }), { svar: '7' }, /Personbil.*huket av/],
        [bil('KIA', 'EV9', { regnr: ' ' }), { svar: '7' }, /chassis\.nr og reg\.nr/],
        [bil('KIA', 'EV9', { chassis: '' }), { svar: '7' }, /chassis\.nr og reg\.nr/],
        [bil('KGM', 'Rexton'), { svar: '5' }, /Ingen Personbil-egenerklæring er lagt inn for KGM Rexton/],
        [bil('KIA', 'EV9'), { svar: '7', me: { rolle: 'godkjenner' } }, /Bare admin/]
      ]) {
        const r = await kjor(ordre, opts);
        expect(r.lagret).toEqual([]);
        expect(r.laget).toEqual([]);
        expect(r.toasts.join(' ')).toMatch(re);
      }
    });
  });
});
