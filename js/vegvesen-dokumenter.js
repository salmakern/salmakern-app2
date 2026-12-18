// ════════════════════════════════════════════════════
// VEGVESEN-DOKUMENTER — automatisk generering av Egenerklæring, Vektfordeling,
// Fabrikantattest, Kjøretøyliste og Melding om registrering (trinn 2-lapp gjenstår).
// For ordre med o.ombygging.nyttKjoretoy=true ELLER o.ombygging.bruktKjoretoy=true, og
// kun for modeller det finnes mal + geometri for (se VEGVESEN_MODELLER under). Når
// ordren er del av en flåte (se vegvesenFlateKontext) deles Egenerklæring/
// Vektfordeling/Fabrikantattest/Melding om registrering for hele flåten i stedet for
// én per bil, og Kjøretøyliste genereres i tillegg med det faktiske chassisnummeret
// for hver bil (bekreftet av Henrik 2026-09-21).
//
// Brukt Kjøretøy lagt til 2026-09-23, etter å ha lest Henriks egne referansedokumenter
// i "Ombygging - Varebil - Brukt Kjøretøy"-undermappene for 6 av 7 modeller (Toyota
// Land Cruiser 250 og VW ID.BUZZ mangler fortsatt ekte referansedokumenter der). Reelle
// forskjeller fra Nytt Kjøretøy, bekreftet på tvers av alle 6 modeller (IKKE gjettet):
// - Egenerklæring: utelater ALLTID setningen om merkeplate/fabrikasjonsplate for trinn
//   2-påbygger (se vegvesenFjernMerkeplateSetning) - resten av teksten er ordrett lik.
// - Fabrikantattest: utelater ALLTID krav-raden "F7 Fabrikasjonsplate" (samme grunn -
//   ingen ny fabrikasjonsplate på en bil som allerede er registrert).
// - "Melding om registrering" ble en kort periode (2026-09-23 til 2026-10-08) IKKE
//   generert for Brukt Kjøretøy, ut fra en antakelse om at skjemaet kun gjaldt
//   førstegangsregistrering. Henrik bekreftet 2026-10-08 at antakelsen var feil - den
//   skal genereres for begge, se vegvesenGenererOgLagre().
// - "Andre endringer"-tabellen i Fabrikantattest er ellers lik Nytt Kjøretøy, MED ETT
//   UNNTAK: KGM Rexton sitt Brukt Kjøretøy-referansedokument har en egen "Høyde"-rad og
//   MANGLER "Tillatt totalvekt"/"Tillatt vogntogvekt" - se
//   andreEndringerBruktEkstra/Ekskluder på Rexton sin VEGVESEN_MODELLER-oppføring. Ikke
//   bekreftet om dette også gjelder Rexton sin Nytt Kjøretøy-variant (urørt, utenfor
//   scope for denne endringen).
// ════════════════════════════════════════════════════

// Per-modell data for Vegvesen-dokumentene - lagt inn etter hvert som Henrik gir
// ekte referansedokumenter for hver modell (se salmakern-app/Dokumenter til ordrer/).
// Alt under (geometri, produsentadresse, krav-rader, særlig anmerkning) er hentet
// direkte fra disse referansedokumentene 2026-09-18 - IKKE gjettet/interpolert.
// Toyota Land Cruiser 250 lagt til 2026-10-29 (se egen kommentar på oppføringen) - de
// tilsvarende mappene i "Dokumenter til ordrer" var fortsatt tomme, så dataene er i
// stedet hentet fra en faktisk ordres egne dokumenter (chassis JTEACDBJ10K019648).
//
// geometri: {a,b,d,cOffset} - a=akselavstand, b=avstand sete-foraksel, d=varerommets
// lengde (m), cOffset=konstanten i c = d/2 + cOffset (VARIERER per modell - bekreftet
// ved å lese selve Excel-formelen i hvert referanseark, IKKE en universell EU-konstant
// slik det først så ut fra KIA EV9 alene).
//
// kravRader: samme 6-kolonners form som før: [kravLinje1, kravLinje2, kravnivå,
// testrapport, testnr/kilde, utarbeidetAv] - alle modellers krav-tabeller er hentet
// rad for rad fra deres egne Fabrikantattest-referanseark.
//
// Brukt Kjøretøy-Egenerklæringer utelater ALLTID denne ene setningen om
// merkeplate/fabrikasjonsplate for trinn 2-påbygger - bekreftet ved å lese alle 6
// modellenes egne Brukt Kjøretøy-referansedokumenter 2026-09-23 (ingen av dem har
// den, resten av teksten er ordrett identisk med Nytt Kjøretøy-versjonen), siden det
// ikke festes noen ny merkeplate på en bil som allerede er registrert.
// ENDRET 2026-12-18 (del av «redigerbare Vegvesen-tekster»): fjernet nå etter POSISJON
// (indeks i den RÅ, uoverstyrte standard-lista), ikke lenger ved å gjenkjenne ORDLYDEN i
// setningen. Grunnen: skal denne setningen bli redigerbar (neste steg), må Brukt
// Kjøretøy-filtreringen tåle at en admin endrer ordlyden fritt - en tekst-gjenkjenning ville
// da kunne slutte å treffe (eller treffe feil setning) uten at noen merket det, og en setning
// som skal bort for Brukt Kjøretøy ville blitt stående. Hver kaller vet selv (fra sin egen,
// uendrede standardliste) hvilken indeks merkeplate-setningen har - se egne kommentarer der.
function vegvesenFjernMerkeplateSetning(avsnitt, erBruktKjoretoy, indeks) {
  if (!erBruktKjoretoy) return avsnitt;
  return avsnitt.filter((_, i) => i !== indeks);
}

// Land Rover-familien (Defender/Discovery 5) har en ekstra teknisk operasjon (bytte av
// støtdempertårn) som ikke finnes i noen andre modellers tekst, og avslutter
// skilleveggsetningen uten "tak"-prefikset på braketten - gjengitt eksakt fra
// referansedokumentene (Defender 110 og Discovery 5 sine tekster er ord-for-ord like).
// For flåteordrer settes chassis til den faste teksten 'Se kjøretøyliste' (se
// visningsOrdre i genererVegvesenDokumenter) - på selve Egenerklæringen skal det da i
// tillegg stå "Flåtegodkjenning" mellom merke/modell og "Se kjøretøyliste" (bedt om av
// Henrik 2026-10-01). For enkeltordrer (ekte chassisnummer) skal ingenting legges til.
function vegvesenFlaateTekst(chassis) {
  return chassis === 'Se kjøretøyliste' ? ', Flåtegodkjenning' : '';
}

function egenerklaeringAvsnittLandRover(chassis, merkeModell, erBruktKjoretoy) {
  return vegvesenFjernMerkeplateSetning([
    vegvesenTekstAvsnitt('ege_landrover_intro', `Ombyggingen gjelder en ${merkeModell}${vegvesenFlaateTekst(chassis)}, ${chassis}.`, { merkeModell, chassis, flaateTekst: vegvesenFlaateTekst(chassis) }),
    vegvesenTekstAvsnitt('ege_landrover_bekreftelse', 'Telemark Salmakerverksted, påbyggerverksted 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften, og at det ikke er laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av innredningen. Det er kun tatt i bruk originale fester.'),
    vegvesenTekstAvsnitt('ege_landrover_demontering', 'I forbindelse med ombygging av denne bilen blir andre og eventuelt tredje seterad, med tilhørende braketter og deksler demontert og fjernet. Sikkerhetsbelter blir løsnet i endefestene som er synlig i bilen, men selve belterullen blir stående. Så foldes beltestroppen sammen og en skumplast blir lagt rundt for å beskytte mot skader, så legges disse bak sidepanelene. Så blir de originale støtdempertårnene byttet ut med egentilvirkede støtdempertårn. Deretter blir støttebraketter montert i gulvet, og disse blir festet ved bruk av originale skruer og i de originale festene i gulvet. Så monteres to gulvplater på disse brakettene med nagler. Skilleveggen blir montert i framkant av gulvplaten med skruer og nagler, og i egne braketter som festes i de originale festene til håndtakene i taket.'),
    vegvesenTekstAvsnitt('ege_landrover_teppe', 'Bilen er vist med taktrekk, men uten et uoriginalt teppe som blir lagt løst inn i bilen etter godkjenning. Dette teppe må fjernes dersom «statskassen» skal plasseres i bilen på et senere tidspunkt. Takbrakettenes mål kan kontrolleres på vedlagt tegning dersom det er mistanke om at det er gjort endinger på disse. Når vi fremviser denne bilen så bruker vi beskyttelser i hjørnene på statskassen, og det er derfor viktig at det vises aktsomhet dersom denne skal plasseres på en senere kontroll slik at ikke taktrekket skades unødvendig.'),
    vegvesenTekstAvsnitt('ege_landrover_jevnt_fordelt', 'Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Section B.'),
    vegvesenTekstAvsnitt('ege_landrover_merkeplate', 'Bilen er merket med merkeplate for trinn 2 påbygger i henhold til direktiv 2021/535.'),
    vegvesenTekstAvsnitt('ege_landrover_fabrikantattest_henvisning', 'Se vedlagt Fabrikantattest for dokumentasjon av krav og endringer gjort på kjøretøyet.'),
    vegvesenTekstAvsnitt('ege_landrover_forretningshemmelighet', 'All vedlagt dokumentasjon inkludert denne egenerklæringen er som forretningshemmeligheter å regne og skal ikke utleveres til andre aktører.')
  ], erBruktKjoretoy, 5); // indeks 5 = «Bilen er merket med merkeplate...» (se vegvesenFjernMerkeplateSetning)
}
// Mercedes-familien (Geländewagen/GLS) - generisk tekst uten klimakanal-setningen
// (bekreftet bevisst av Henrik 2026-09-18: Mercedes-modellene har ingen slike
// takkanaler å fjerne), gjengitt fra GLS/Geländewagen sine referansedokumenter.
// Geländewagen (Henrik 2026-12-10/14, setning for setning mot originalen på serveren): bare
// ANDRE seterad fjernes (bilen har 5 seter), «Dette teppe må fjernes», og «Bilen er veid uten
// reservehjul.» som egen linje. Resten er lik GLS-teksten (Henriks valg: appens ordlyd).
function egenerklaeringAvsnittMercedes(chassis, merkeModell, erBruktKjoretoy, gelandewagen) {
  const modellSlug = gelandewagen ? 'gelandewagen' : 'gls';
  const seterad = gelandewagen
    ? 'andre seterad, med tilhørende braketter og deksler, demontert og fjernet.'
    : 'andre og tredje seteradene, med tilhørende braketter og deksler demontert og fjernet.';
  const teppe = gelandewagen ? 'Dette teppe må fjernes' : 'Dette må fjernes';
  const demonteringStandard = `I forbindelse med ombygging av denne bilen blir ${seterad} Sikkerhetsbelter blir løsnet i endefestene som er synlig i bilen, men selve belterullen blir stående. Så foldes beltestroppen sammen og en skumplast blir lagt rundt for å beskytte mot skader, og så legges disse bak sidepanelene. Deretter blir støttebraketter montert i gulvet, og disse blir festet ved bruk av originale skruer og i de originale festene i gulvet. Så monteres gulvplaten på disse brakettene med nagler. Skilleveggen blir montert i framkant av gulvplaten med skruer og nagler, og i egne braketter som festes i originale fester i taket.`;
  const teppeStandard = `Bilen er vist med taktrekk, men uten et uoriginalt teppe som legges løst inn etter godkjenning. ${teppe} dersom «statskassen» skal plasseres i bilen på et senere tidspunkt. Takbrakettenes mål kan kontrolleres på vedlagt tegning dersom det er mistanke om at det er gjort endinger på disse. Når vi fremviser denne bilen så bruker vi beskyttelser i hjørnene på «statskassen», og det er derfor viktig at det vises aktsomhet dersom denne skal plasseres på en senere kontroll slik at ikke taktrekket skades unødvendig.`;
  return vegvesenFjernMerkeplateSetning([
    vegvesenTekstAvsnitt('ege_mercedes_intro', `Ombyggingen gjelder en ${merkeModell}${vegvesenFlaateTekst(chassis)}, ${chassis}.`, { merkeModell, chassis, flaateTekst: vegvesenFlaateTekst(chassis) }),
    vegvesenTekstAvsnitt('ege_mercedes_bekreftelse', 'Telemark Salmakerverksted, påbyggerverksted 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften. Det er ikke laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av innredningen, da det her kun er tatt i bruk originale fester.'),
    vegvesenTekstAvsnitt(`ege_mercedes_${modellSlug}_demontering`, demonteringStandard),
    vegvesenTekstAvsnitt(`ege_mercedes_${modellSlug}_teppe`, teppeStandard),
    vegvesenTekstAvsnitt('ege_mercedes_jevnt_fordelt', 'Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Seksjon B.'),
    ...(gelandewagen ? [vegvesenTekstAvsnitt('ege_mercedes_gelandewagen_reservehjul', 'Bilen er veid uten reservehjul.')] : []),
    vegvesenTekstAvsnitt('ege_mercedes_merkeplate', 'Bilen er merket med merkeplate for trinn 2 påbygger i henhold til direktiv 2021/535.'),
    vegvesenTekstAvsnitt('ege_mercedes_fabrikantattest_henvisning', 'Se vedlagt Fabrikantattest for dokumentasjon av krav og endringer gjort på kjøretøyet.'),
    vegvesenTekstAvsnitt('ege_mercedes_forretningshemmelighet', 'All vedlagt dokumentasjon inkludert denne egenerklæringen er som forretningshemmeligheter å regne og skal ikke utleveres til andre aktører.')
  ], erBruktKjoretoy, gelandewagen ? 6 : 5); // merkeplate-setningen flytter én plass ned når reservehjul-linjen (Geländewagen) er med
}
// KGM Rexton - vesentlig avvikende fra alle andre (bekrefter et fysisk inngrep i
// karosseriet gjort av et eksternt skadeverksted, kun andre seterad fjernes (ikke
// tredje), og et eget avsnitt om at original sete-/beltefester ikke er rørt slik at
// bilen kan bygges tilbake til personbil senere) - gjengitt fra Rexton sitt eget
// referansedokument, IKKE forenklet til en av de andre malene.
// Brukt (Henrik 2026-12-10): originalen har «Dokumentasjon ligger vedlagt.» på plassen der
// fabrikasjonsplate-setningen står på Nytt (etter setningen om jevnt fordelt last).
function egenerklaeringAvsnittRexton(chassis, merkeModell, erBruktKjoretoy) {
  return [
    vegvesenTekstAvsnitt('ege_rexton_intro', `Ombyggingen gjelder en ${merkeModell}${vegvesenFlaateTekst(chassis)}, ${chassis}.`, { merkeModell, chassis, flaateTekst: vegvesenFlaateTekst(chassis) }),
    vegvesenTekstAvsnitt('ege_rexton_bekreftelse', 'Telemark Salmakerverksted, påbyggerverksted nr. 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften. Det er under ombyggingen til varebil klasse 2 av denne bilen blitt gjort et inngrep i bilens karosseri, se vedlagt dokumentasjon. Det er ikke laget nye fester eller gjort andre inngrep i bilens karosseri ved monteringen av den resterende innredningen, da det her kun er tatt i bruk originale fester.'),
    vegvesenTekstAvsnitt('ege_rexton_demontering', 'I forbindelse med den resterende ombygging av denne bilen blir andre seteraden med tilhørende braketter og deksler fjernet. Sikkerhetsbelter blir løsnet i endefestene som er synlig i bilen, men selve belterullen blir stående. Så foldes beltestroppen sammen og en skumplast blir lagt rundt for å beskytte mot skader, og så legges disse bak sidepanelene. Deretter blir støttebraketter montert i gulvet og disse blir festet ved bruk av originale skruer i de originale festene i gulvet, eller med montasje lim. Så monteres gulvplaten på disse brakettene med nagler. Skilleveggen blir montert i framkant av gulvplaten med skruer, og i egne takbraketter som festes i de originale festene til håndtakene i taket.'),
    vegvesenTekstAvsnitt('ege_rexton_teppe', 'Bilen er vist med taktrekk, men uten et uoriginalt teppe og en skumsats. Teppe og skumsatsen er lagt løst inn i bilen etter godkjenning, og disse må fjernes dersom «statskassen» skal plasseres i bilen på et senere tidspunkt. Takbrakettenes mål kan kontrolleres på vedlagt tegning dersom det er mistanke om at det er gjort endinger på disse. Når vi fremviser denne bilen så bruker vi beskyttelser i hjørnene på «statskassen», og det er derfor viktig at det vises aktsomhet dersom denne skal plasseres på en senere kontroll slik at ikke taktrekket skades unødvendig.'),
    vegvesenTekstAvsnitt('ege_rexton_inngrep', 'Inngrepet på karosseriet er gjort av Star Bilskade, skadeverksted 02 nr. 4835. Dokumentasjonen på dette ligger vedlagt. Det er ikke airbager i 2. seteraden på denne bilen.'),
    vegvesenTekstAvsnitt('ege_rexton_jevnt_fordelt', 'Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Section B.'),
    erBruktKjoretoy
      ? vegvesenTekstAvsnitt('ege_rexton_dokumentasjon_brukt', 'Dokumentasjon ligger vedlagt.')
      : vegvesenTekstAvsnitt('ege_rexton_merkeplate_nytt', 'Bilen er merket med fabrikasjonsplate for trinn 2 påbygger i henhold til direktiv 2021/535.'),
    vegvesenTekstAvsnitt('ege_rexton_fabrikantattest_henvisning', 'Se vedlagt Fabrikantattest for dokumentasjon av krav og endringer gjort på kjøretøyet.'),
    vegvesenTekstAvsnitt('ege_rexton_personbil_mulighet', 'Det er ikke gjort endringer på de originale festene til setene og sikkerhetsbeltene, slik at endringen ikke påvirker ombyggingen tilbake til personbil på et senere tidspunkt.'),
    vegvesenTekstAvsnitt('ege_rexton_forretningshemmelighet', 'All vedlagt dokumentasjon inkludert denne egenerklæringen er som forretningshemmeligheter å regne og skal ikke utleveres til andre aktører.')
  ];
}

// Delt mellom Land Rover Defender og Discovery 5 (bekreftet av Henrik 2026-09-23: "ja
// samme der" da spurt om samme AD-avhengige støtdempertårn-logikk skal gjelde begge) -
// se saerligAnmerkning-forklaringen på Defender-oppføringen under for hvor "AD" kommer
// fra.
function vegvesenStotdempertarnAnmerkning(o) {
  const ad = (o.utstyrSjekkliste||[]).some(p => p.punkt === 'AD' && p.ok);
  return ad
    ? 'Støtdempertårn er merket med delenummer: TS 034244 L/R'
    : 'Støtdempertårn er merket med delenummer: TS 095866';
}

// ── Redigerbare Vegvesen-tekster (2026-12-18, Henrik: «endre teksten som genereres, uten
// å be meg om kode-fiks hver gang») ──────────────────────────────────────────
// `vegvesen_tekster` (database) er en SPARSOM overstyringstabell: nøkkel -> tekst. Er en
// nøkkel ikke der, brukes ALLTID den hardkodede standardverdien som står i koden under
// (uendret) - dette er selve sikkerheten i opplegget: er tabellen tom (rett etter
// utrulling, eller mislykket henting), er output BEVISLIG byte-for-byte likt som FØR denne
// endringen, siden standard-grenen er det eksakt samme uttrykket som sto der fra før. KUN
// selve ORDLYDEN flyttes til databasen - hvilken rad/setning som vises, og all
// variabel-innsetting (chassis, merkeModell osv.), er og blir kode.
// `S.vegvesenTekster` lastes i core.js (loadFromSupabase) som et nøkkel->tekst-oppslag;
// mangler det (gammel PWA-cache, ikke lastet ennå), virker alt som før (samme fallback).
function vegvesenTekstOverride(nokkel, standard) {
  if (typeof S === 'undefined' || !S.vegvesenTekster) return standard;
  const v = S.vegvesenTekster[nokkel];
  return (v === undefined || v === null) ? standard : v;
}
// Fabrikantattestens krav-tabell: én nøkkel per CELLE (6 kolonner x N rader per modell),
// slik at Henrik kan rette akkurat én feil celle (som Annex-referansen 2026-12-16) uten å
// skrive hele raden på nytt. radIndeks er den ORIGINALE indeksen i modellens kravRader
// (FØR F7-filtrering for Brukt Kjøretøy) - se fabrikantattestKravRaderVises - slik at
// nøklene er stabile uansett Nytt/Brukt, og aldri kan påvirke HVILKE rader som filtreres
// bort (F7-sjekken bruker alltid den rå, uoverstyrte kodeverdien, se der).
function fabKravCelle(modellSlug, radIndeks, kolonneIndeks, standard) {
  return vegvesenTekstOverride(`fab_krav_${modellSlug}_${radIndeks}_${kolonneIndeks}`, standard);
}

// Egenerklæring-avsnitt (trinn 2, 2026-12-18): som vegvesenTekstOverride, men for en
// avsnitt-tekst som kan ha variabler (chassis, merkeModell, flåtetekst) satt inn.
// `standardTekst` er alltid den FERDIG UTREGNEDE standardsetningen (template literal med
// variablene allerede satt inn, nøyaktig som før denne endringen) - mangler nøkkelen i
// S.vegvesenTekster, returneres den UENDRET (samme garanti som vegvesenTekstOverride/
// fabKravCelle: tom tabell -> byte-for-byte likt som før). Er avsnittet overstyrt,
// erstattes {{token}}-plassholdere i DEN LAGREDE teksten med samme variabler (`vars`) - så
// en admin som skriver «{{chassis}}» i overstyringen får bilens faktiske chassisnummer satt
// inn, akkurat som i standardteksten. Et avsnitt uten variabler (de fleste) sender ikke
// `vars` i det hele tatt, og overstyringen brukes da ordrett.
function vegvesenTekstAvsnitt(nokkel, standardTekst, vars) {
  if (typeof S === 'undefined' || !S.vegvesenTekster) return standardTekst;
  const v = S.vegvesenTekster[nokkel];
  if (v === undefined || v === null) return standardTekst;
  return vars ? v.replace(/\{\{(\w+)\}\}/g, (hele, token) => (token in vars) ? vars[token] : hele) : v;
}

const VEGVESEN_MODELLER = [
  {
    match: /\bev9\b/i, navn: 'KIA EV9', slug: 'kia-ev9',
    geometri: { a: 3.100, b: 1.480, d: 2.120, cOffset: 1.75 },
    fabrikant1: { navn: 'KIA Coporation', adresse: ['12, Heolleung-ro, Seocho-gu', 'Seoul', 'Korea'] },
    // "Sideairbagers konflikt"-raden hadde "No. 812439217" (manglet et siffer) i stedet for
    // "No. 8124392177" som resten av radene på denne modellen - en skrivefeil, ikke et ekte
    // annet testnummer. Funnet og rettet 2026-10-09 ved å faktisk generere og lese innholdet
    // på alle 7 modellenes Fabrikantattest (bedt om av Henrik etter "5/7"-spørsmålet).
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177', 'TÜV NORD'],
      ['A6', 'Bilbeltevarslere', 'FN-Reg. 16', 'Annex 2 og 6', 'No. 8124392177', 'TÜV NORD'],
      ['A2', 'Seterygger', 'FN-Reg. 17', 'Annex 7', 'No. 8124392177', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177', 'TÜV NORD'],
      ['Airbager i 2. seterad', '', '', 'Annex 5 og 6', 'No. 8124392177', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177 / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    saerligAnmerkning: 'Det er gjort en endring på baksiden av seteryggene på framstolene',
    antallSitteplasser: o => ({ inn: String(fabrikantattestSitteplasser(o)), ut: '2' }),
    // egenerklaeringAvsnitt() er definert lenger ned i filen (Standard/Panorama-varianten
    // som allerede fantes for KIA EV9 - urørt) - function-deklarasjoner heises, så det er
    // trygt å referere til den herfra.
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnitt(variant, chassis, merkeModell, erBrukt)
  },
  {
    match: /\brexton\b/i, navn: 'KGM Rexton', slug: 'kgm-rexton',
    geometri: { a: 2.865, b: 1.430, d: 2.061, cOffset: 1.75 },
    fabrikant1: { navn: 'KGM Mobility Corp.', adresse: ['455-12, Dongsak-ro, Pyeongtaek-21', 'Gyeonggi-do', 'Korea'] },
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8123999128-YK', 'TÜV NORD'],
      ['C7', 'Stabilitetskontroll', 'FN-Reg. 13-H / FN-Reg. 140', 'Annex 2', 'No. 8123999128-YK', 'TÜV NORD'],
      ['G1', 'Støynivå', 'FN-Reg. 51', 'Annex 3', 'No. 8123999128-YK', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 4', 'No. 8123999128-YK', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 5', 'No. 8123999128-YK', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8123999128-YK / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted'],
      ['Airbager i 2. seterad', '', '', 'Egenerklæring', '', 'Telemark Salmakerverksted']
    ],
    saerligAnmerkning: 'Bakre eksosanlegg er merket med delenummer: TS 2430036411',
    antallSitteplasser: () => ({ inn: '5', ut: '2' }),
    // "Andre endringer"-tabellen i Rexton sitt EGET Brukt Kjøretøy-referansedokument
    // (Fabrikantattest - KGM Rexton - Varebil - Brukt Kjøretøy.xlsx, lest 2026-09-23)
    // avviker fra standardoppsettet i genFabrikantattestPDF: har en egen "Høyde"-rad og
    // mangler "Tillatt totalvekt"/"Tillatt vogntogvekt" helt. Ikke bekreftet om dette også
    // gjelder Rexton sin Nytt Kjøretøy-variant - rører derfor ikke den.
    andreEndringerBruktEkstra: [['Høyde', '1825mm', '1845mm', 'Egenerklæring', 'Telemark Salmakerverksted']],
    andreEndringerBruktEkskluder: ['Tillatt totalvekt', 'Tillatt vogntogvekt'],
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnittRexton(chassis, merkeModell, erBrukt)
  },
  {
    match: /defender\b/i, navn: 'Land Rover Defender', slug: 'defender',
    geometri: { a: 3.022, b: 1.600, d: 1.600, cOffset: 1.94 },
    fabrikant1: { navn: 'Jaguar Land Rover Ireland Ltd', adresse: ['Abbey Road Whitley', 'Coventry CV3 4LF', 'United Kingdom'] },
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177-LE', 'TÜV NORD'],
      ['A6', 'Bilbeltevarslere', 'FN-Reg. 16', 'Annex 2', 'No. 8124392177-LE', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177-LE', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177-LE', 'TÜV NORD'],
      // Henrik 2026-12-16 (funnet via SALEA7BE5N2088245): sto feilaktig 'Annex 5 og 6 / 7 og 8'.
      ['Støtdempertårn', '', '', 'Annex 7 og 8', 'No. 8124392177-LE', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177-LE / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    // saerligAnmerkning og antallSitteplasser er begge funksjoner av o for Defender
    // (unntak fra resten av modellene, som har faste verdier) - bekreftet av Henrik
    // 2026-09-23 ut fra hakene i Utstyr->Ved ankomst (o.utstyrSjekkliste, se
    // Land Rover Defender sin utstyr-mal "u104" for de eksakte punkt-tekstene):
    // - "AD" avgjør hvilket støtdempertårn-delenummer som faktisk ble montert (se også
    //   vegvesenStotdempertarnAnmerkning under, gjenbrukt av Discovery 5 - samme logikk,
    //   bekreftet av Henrik 2026-09-23).
    // - "3-seter foran"/"4-seter bak"/"5-seter bak" avgjør faktisk sitteplass-antall,
    //   i stedet for å alltid vise hele spennet 5/6/7 -> 2/3 slik det gjorde før.
    //   Antar disse tre er gjensidig utelukkende (kun ett faktisk montert per bil) -
    //   ikke bekreftet hva som skal skje om flere er huket av samtidig.
    saerligAnmerkning: vegvesenStotdempertarnAnmerkning,
    antallSitteplasser: o => {
      const harPunkt = navn => (o.utstyrSjekkliste||[]).some(p => p.punkt === navn && p.ok);
      if (harPunkt('5-seter bak')) return { inn: '7', ut: '2' };
      if (harPunkt('4-seter bak')) return { inn: '6', ut: '2' };
      if (harPunkt('3-seter foran')) return { inn: '6', ut: '3' };
      return { inn: '5', ut: '2' };
    },
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnittLandRover(chassis, merkeModell, erBrukt)
  },
  {
    match: /discovery\s*5\b/i, navn: 'Land Rover Discovery 5', slug: 'discovery-5',
    geometri: { a: 2.923, b: 1.550, d: 1.860, cOffset: 1.97 },
    fabrikant1: { navn: 'Jaguar Land Rover Ireland Ltd', adresse: ['Abbey Road Whitley', 'Coventry CV3 4LF', 'United Kingdom'] },
    // De to siste radene hadde "-LE" (Defender sitt testnummer-suffiks, se der) i stedet for
    // "-LR" som resten av Discovery 5 sine egne rader bruker - sannsynligvis fra at denne
    // modellen ble satt opp ved å kopiere Defender (de deler Støtdempertårn-logikken via
    // vegvesenStotdempertarnAnmerkning). Funnet og rettet 2026-10-09, se samme runde som
    // KIA EV9-fiksen over.
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177-LR', 'TÜV NORD'],
      ['A6', 'Bilbeltevarslere', 'FN-Reg. 16', 'Annex 2', 'No. 8124392177-LR', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177-LR', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177-LR', 'TÜV NORD'],
      // Samme rettelse som Defender over (delt rad, se kommentaren der).
      ['Støtdempertårn', '', '', 'Annex 7 og 8', 'No. 8124392177-LR', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177-LR / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    saerligAnmerkning: vegvesenStotdempertarnAnmerkning,
    antallSitteplasser: () => ({ inn: '5/7', ut: '2' }),
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnittLandRover(chassis, merkeModell, erBrukt)
  },
  {
    match: /\bgls\b/i, navn: 'Mercedes-Benz GLS', slug: 'mercedes-gls',
    geometri: { a: 3.135, b: 1.510, d: 2.080, cOffset: 1.88 },
    fabrikant1: { navn: 'Mercedes-Benz AG', adresse: ['DE-70372 Stuttgart', 'Germany'] },
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177_M-GLS', 'TÜV NORD'],
      ['A6', 'Bilbeltevarslere', 'FN-Reg. 16', 'Annex 2 og 6', 'No. 8124392177_M-GLS', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177_M-GLS', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177_M-GLS', 'TÜV NORD'],
      ['Airbager i 2. seterad', '', '', 'Annex 5 og 6', 'No. 8124392177_M-GLS', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177_M-GLS / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    saerligAnmerkning: null,
    antallSitteplasser: () => ({ inn: '7', ut: '2' }),
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnittMercedes(chassis, merkeModell, erBrukt)
  },
  {
    match: /gel[aä]ndewagen/i, navn: 'Mercedes-Benz Geländewagen', slug: 'mercedes-gelandewagen',
    geometri: { a: 2.890, b: 1.490, d: 1.620, cOffset: 1.87 },
    fabrikant1: { navn: 'Mercedes-Benz AG', adresse: ['DE-70372 Stuttgart', 'Germany'] },
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177_M-G', 'TÜV NORD'],
      ['A6', 'Bilbeltevarslere', 'FN-Reg. 16', 'Annex 2 og 6', 'No. 8124392177_M-G', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177_M-G', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177_M-G', 'TÜV NORD'],
      ['Airbager i 2. seterad', '', '', 'Annex 5 og 6', 'No. 8124392177_M-G', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177_M-G / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    saerligAnmerkning: null,
    antallSitteplasser: () => ({ inn: '5', ut: '2' }),
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnittMercedes(chassis, merkeModell, erBrukt, true)
  },
  {
    match: /id\.?\s*buzz/i, navn: 'Volkswagen ID.Buzz', slug: 'vw-id-buzz',
    geometri: { a: 3.239, b: 1.180, d: 2.416, cOffset: 1.55 },
    fabrikant1: { navn: 'Volkswagen AG', adresse: ['Berliner Ring 2', '38 440 Wolfsburg', 'Germany'] },
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177-EB', 'TÜV NORD'],
      ['A6', 'Bilbeltevarslere', 'FN-Reg. 16', 'Annex 2', 'No. 8124392177-EB', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177-EB', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177-EB', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177-EB / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    // Henrik 2026-09-18: referansedokumentet for ID.Buzz var et ufullstendig utkast
    // (motsatt betydning på teppe-setningen, manglet hele avsnitt) - bruk derfor samme
    // fulle standardmal som KIA/Mercedes i stedet for å gjenskape utkastet.
    saerligAnmerkning: null,
    antallSitteplasser: () => ({ inn: '7', ut: '2' }),
    // Henrik 2026-12-10 (setning for setning mot originalen): egen ID. Buzz-tekst, se
    // egenerklaeringAvsnittIdBuzz. Ingen egen Panorama-variant for VW (som før).
    egenerklaering: (chassis, merkeModell, variant, erBrukt) => egenerklaeringAvsnittIdBuzz(chassis, merkeModell, erBrukt)
  },
  {
    // Lagt inn 2026-10-29 fra Henriks egne referansedokumenter for chassis
    // JTEACDBJ10K019648 (Vektfordeling.xlsx - geometri lest rett ut av selve Excel-
    // formelen c=C19/2+1.83, IKKE gjettet - samme metode som de andre modellene;
    // Fabrikantattest.xlsx; Egenerklæring.doc). Disse dokumentene er Brukt Kjøretøy-
    // varianten (mangler F7/merkeplate-setningen, bekreftet av Henrik) - F7-raden under
    // er derfor gjenopprettet i grunnoppsettet siden den uansett fjernes automatisk for
    // Brukt Kjøretøy (vegvesenFjernMerkeplateSetning/F7-ekskludering), samme mønster som
    // alle andre modeller. Egenerklæringsteksten var ordrett lik "standard"-malen
    // (inkl. panorama-varianten av demonterings-setningen) - ingen egen tekstfunksjon
    // trengs, samme som KIA EV9.
    match: /land\s*cruiser\s*250/i, navn: 'Toyota Land Cruiser 250', slug: 'toyota-lc250',
    geometri: { a: 2.85, b: 1.45, d: 1.93, cOffset: 1.83 },
    fabrikant1: { navn: 'Toyota Motor Corporation', adresse: ['12, Toyota-Cho', 'Toyota City Aichi', 'Japan'] },
    kravRader: [
      ['A25', 'Sidekollisjon', 'FN-Reg. 95', 'Annex 1', 'No. 8124392177_J25M(T)', 'TÜV NORD'],
      ['F7', 'Fabrikasjonsplate', 'EU 2021/535', 'Seksjon B', 'Egenerklæring', 'Telemark Salmakerverksted'],
      ['F11', 'Masser og dimensjoner', 'EU 2021/535', 'Seksjon B', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
      ['Skilleveggens styrke', '', 'EU 2018/858', 'Punkt 3.4.2 / Annex 3', 'No. 8124392177_J25M(T)', 'TÜV NORD'],
      ['Sideairbagers konflikt', 'med skilleveggen', 'Forskrift om engangsavgift', 'Annex 4', 'No. 8124392177_J25M(T)', 'TÜV NORD'],
      ['Konvertering fra', 'M1 til N1', '', 'No. 8124392177_J25M(T) / Egenerklæring', '', 'TÜV NORD / Telemark Salmakerverksted']
    ],
    saerligAnmerkning: null,
    antallSitteplasser: () => ({ inn: '5', ut: '2' }),
    // Henrik 2026-12-10/14: egen tekst, se egenerklaeringAvsnittLandCruiser250 (Hybrid og
    // takluke leses fra «Har ved ankomst»-sjekklista).
    egenerklaering: (chassis, merkeModell, variant, erBrukt, o) => egenerklaeringAvsnittLandCruiser250(chassis, merkeModell, erBrukt, landCruiser250Valg(o, variant))
  }
];
function vegvesenFinnModell(merke, modell) {
  const tekst = `${merke || ''} ${modell || ''}`.trim();
  return VEGVESEN_MODELLER.find(m => m.match.test(tekst)) || null;
}
function vegvesenGeometri(merke, modell) {
  const m = vegvesenFinnModell(merke, modell);
  return m ? m.geometri : null;
}

// Selve jevnt-fordelt-last-beregningen (EU 2021/535, Section B / N1 2018/858 pk 3.6.1) -
// gjenskaper formlene fra Telemark Salmakerverksted sitt eget Vektfordeling-regneark.
// P/P1/P2 = Teknisk tillatt totalvekt/aksel 1/aksel 2 (fra Vekter -> Ved ankomst).
// M/M1/M2 = Masse i kjøreklar stand totalt/aksel 1/aksel 2 (fra Vekter -> Før visning).
// geometri = {a: akselavstand, b: avstand sete-foraksel, d: lengde lasterom, cOffset}.
// cOffset (konstanten i c = d/2 + cOffset) er IKKE en universell EU-konstant slik det
// først så ut fra KIA EV9 alene - bekreftet ved å lese Excel-formelen i hvert
// referanseark, og den varierer reelt per modell (1.55-1.97) - se VEGVESEN_MODELLER.
function beregnVektfordeling(P, P1, P2, M, M1, M2, geometri) {
  const { a, b, d, cOffset } = geometri;
  const c = d / 2 + cOffset;
  const nyttelast = n => P - M - (n + 1) * 75;
  const frontLast = n => ((n + 1) * 75 * (a - b) + nyttelast(n) * (a - c)) / a;
  const bakLast = n => ((n + 1) * 75 * b + nyttelast(n) * c) / a;
  const frontMaks = P1 - M1;
  const bakMaks = P2 - M2;
  const rader = [0, 1, 2].map(n => {
    const front = frontLast(n);
    const bak = bakLast(n);
    return { n, nyttelast: nyttelast(n), front, frontOk: front <= frontMaks, bak, bakOk: bak <= bakMaks };
  });
  // Krav (spesifisert av Henrik): alle tre "n" for framaksel må være sanne, men for
  // bakaksel er det kun de to øverste passasjertallene (n=1 og n=2 - "de to nederste
  // radene" i regnearket) som må være sanne. n=0 på bakaksel kan være usann.
  const frontOppfylt = rader.every(r => r.frontOk);
  const bakOppfylt = rader[1].bakOk && rader[2].bakOk;
  return { rader, frontMaks, bakMaks, frontOppfylt, bakOppfylt, oppfylt: frontOppfylt && bakOppfylt, c };
}

// Finner den høyeste heltalls-totalvekten (P) som tilfredsstiller kravet over, uten å
// prøve-og-feile - løst algebraisk ut fra de samme formlene (se beregnVektfordeling).
// Returnerer alltid <= opprinnelig P (senker aldri en verdi som allerede er lav nok,
// og runder alltid NED til nærmeste hele kg, som spesifisert av Henrik).
function finnJustertTotalvekt(P, P1, P2, M, M1, M2, geometri) {
  const { a, b, d, cOffset } = geometri;
  const c = d / 2 + cOffset;
  const frontMaks = P1 - M1;
  const bakMaks = P2 - M2;
  // Løser P <= ... for hvert krav som MÅ være sant (front: n=0,1,2 / bak: n=1,2).
  const maksPFront = n => M + (n + 1) * 75 + (a * frontMaks - (n + 1) * 75 * (a - b)) / (a - c);
  const maksPBak = n => M + (n + 1) * 75 + (a * bakMaks - (n + 1) * 75 * b) / c;
  const kandidater = [maksPFront(0), maksPFront(1), maksPFront(2), maksPBak(1), maksPBak(2)];
  const grense = Math.floor(Math.min(...kandidater));
  return Math.min(P, grense);
}

// ── PDF-oppsett (pdf-lib) ──────────────────────────────────────────────────

// Logo og signatur hentes én gang og caches - begge er små, statiske filer som
// brukes på alle genererte dokumenter.
const vegvesenAssetCache = {};
async function vegvesenLastAsset(sti) {
  if (vegvesenAssetCache[sti]) return vegvesenAssetCache[sti];
  const res = await fetch(sti);
  if (!res.ok) throw new Error('Fant ikke ' + sti);
  const bytes = await res.arrayBuffer();
  vegvesenAssetCache[sti] = bytes;
  return bytes;
}

function vegvesenDatoNorsk(d) {
  const MAANEDER = ['januar','februar','mars','april','mai','juni','juli','august','september','oktober','november','desember'];
  d = d || new Date();
  return `Skien, ${d.getDate()}. ${MAANEDER[d.getMonth()]} ${d.getFullYear()}`;
}

// Bryter en tekststreng til flere linjer som passer innenfor maksBredde ved gitt
// skriftstørrelse - pdf-lib har ingen innebygd automatisk tekstbryting.
function vegvesenOmbrytTekst(tekst, font, storrelse, maksBredde) {
  const ord = tekst.split(' ');
  const linjer = [];
  let gjeldende = '';
  for (const w of ord) {
    const test = gjeldende ? gjeldende + ' ' + w : w;
    if (gjeldende && font.widthOfTextAtSize(test, storrelse) > maksBredde) {
      linjer.push(gjeldende);
      gjeldende = w;
    } else {
      gjeldende = test;
    }
  }
  if (gjeldende) linjer.push(gjeldende);
  return linjer;
}

// Tegner det felles brevhodet (logo øverst venstre, adresse øverst høyre) som brukes
// på Egenerklæring/Vektfordeling/Fabrikantattest - alle er brevark fra Salmakerverksted.
async function vegvesenTegnBrevhode(page, font, fontBold, logoImg, bredde, toppY) {
  const H = 3734;
  if (logoImg) {
    // Økt fra 130 (bedt om av Henrik 2026-10-01: "logoen blitt en del større sånn at den
    // fyller hjørnet litt bedre") - god plass helt til adresseblokken (bredde-260≈335),
    // så fortsatt rikelig luft mellom logo og adresse ved denne bredden.
    const logoBredde = 220;
    const logoHoyde = logoImg.height * (logoBredde / logoImg.width);
    page.drawImage(logoImg, { x: 40, y: toppY - logoHoyde, width: logoBredde, height: logoHoyde });
  }
  const adresseLinjer = [
    ['Bataljonvegen 25', ''], ['3734 Skien', ''],
    ['Telefon', '35 59 33 95'], ['Mobil', '915 67 363'],
    ['E-post', 'post@salmaker.as'], ['Internet', 'www.salmaker.as'],
    ['Bank', '2801.56.52790'], ['Org.nr.', '983 885 713 MVA'],
    ['Innehaver', 'Jan Børre Sigurdsen']
  ];
  let y = toppY;
  adresseLinjer.forEach(([lbl, verdi]) => {
    if (verdi) {
      page.drawText(lbl, { x: bredde - 260, y, size: 9, font });
      page.drawText(verdi, { x: bredde - 175, y, size: 9, font });
    } else {
      page.drawText(lbl, { x: bredde - 260, y, size: 9, font });
    }
    y -= 13;
  });
  return Math.min(toppY - 9 * 13, toppY - 60) - 20;
}

// ── Egenerklæring ────────────────────────────────────────────────────────

// Kun teksten om hva som demonteres/fjernes skiller Standard fra Panorama-varianten
// (Panorama har i tillegg en bakre sjalusi på glasstaket som må fjernes).
const EGENERKLAERING_AVSNITT3_FELLES_START = 'I forbindelse med ombygging av denne bilen blir andre og tredje seteradene med tilhørende braketter/deksler';
function egenerklaeringAvsnitt(variant, chassis, merkeModell, erBruktKjoretoy) {
  const variantSlug = variant === 'panorama' ? 'panorama' : 'standard';
  const demontering = variant === 'panorama'
    ? ', kanaler til klima i taket og bakre sjalusi på glasstak demontert og fjernet.'
    : ' og kanaler til klima i taket demontert og fjernet.';
  const demonteringStandard = `${EGENERKLAERING_AVSNITT3_FELLES_START}${demontering} Sikkerhetsbelter blir løsnet i endefestene som er synlig i bilen, men selve belterullen blir stående. Så foldes beltestroppen sammen og en skumplast blir lagt rundt for å beskytte mot skader, og så legges disse bak sidepanelene. Deretter blir støttebraketter montert i gulvet, og disse blir festet ved bruk av originale skruer og i de originale festene i gulvet. Så monteres gulvplatene på disse brakettene med nagler. Skilleveggen blir montert i framkant av gulvplaten med skruer, og i egne takbraketter som festes i de originale festene til håndtakene i taket.`;
  return vegvesenFjernMerkeplateSetning([
    vegvesenTekstAvsnitt('ege_ev9_intro', `Ombyggingen gjelder en ${merkeModell}${vegvesenFlaateTekst(chassis)}, ${chassis}.`, { merkeModell, chassis, flaateTekst: vegvesenFlaateTekst(chassis) }),
    vegvesenTekstAvsnitt('ege_ev9_bekreftelse', 'Telemark Salmakerverksted, påbyggerverksted nr. 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften, og at det ikke er laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av innredningen, da det her kun er tatt i bruk originale fester.'),
    vegvesenTekstAvsnitt(`ege_ev9_demontering_${variantSlug}`, demonteringStandard),
    vegvesenTekstAvsnitt('ege_ev9_teppe', 'Bilen er vist med taktrekk, men uten et uoriginalt teppe som legges løst inn etter godkjenning. Dette må fjernes dersom «statskassen» skal plasseres i bilen på et senere tidspunkt. Takbrakettenes mål kan kontrolleres på vedlagt tegning dersom det er mistanke om at det er gjort endinger på disse. Når vi fremviser denne bilen så bruker vi beskyttelser i hjørnene på «statskassen», og det er derfor viktig at det vises aktsomhet dersom denne skal plasseres på en senere kontroll slik at ikke taktrekket skades unødvendig.'),
    vegvesenTekstAvsnitt('ege_ev9_jevnt_fordelt', 'Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Seksjon B.'),
    vegvesenTekstAvsnitt('ege_ev9_merkeplate', 'Bilen er merket med merkeplate for trinn 2 påbygger i henhold til direktiv 2021/535.'),
    vegvesenTekstAvsnitt('ege_ev9_fabrikantattest_henvisning', 'Se vedlagt Fabrikantattest for dokumentasjon av krav og endringer gjort på kjøretøyet.'),
    vegvesenTekstAvsnitt('ege_ev9_forretningshemmelighet', 'All vedlagt dokumentasjon inkludert denne egenerklæringen er som forretningshemmeligheter å regne og skal ikke utleveres til andre aktører.')
  ], erBruktKjoretoy, 5); // indeks 5 = «Bilen er merket med merkeplate...»
}

// Felles setninger i standardmalen (ordrett som i egenerklaeringAvsnitt over), brukt av de
// modell-egne tekstene under så de ikke kan drive fra hverandre.
const EGENERKLAERING_BELTER_OG_GULV = 'Sikkerhetsbelter blir løsnet i endefestene som er synlig i bilen, men selve belterullen blir stående. Så foldes beltestroppen sammen og en skumplast blir lagt rundt for å beskytte mot skader, og så legges disse bak sidepanelene. Deretter blir støttebraketter montert i gulvet, og disse blir festet ved bruk av originale skruer og i de originale festene i gulvet. Så monteres gulvplatene på disse brakettene med nagler.';
const EGENERKLAERING_TEPPE = 'Bilen er vist med taktrekk, men uten et uoriginalt teppe som legges løst inn etter godkjenning. Dette må fjernes dersom «statskassen» skal plasseres i bilen på et senere tidspunkt. Takbrakettenes mål kan kontrolleres på vedlagt tegning dersom det er mistanke om at det er gjort endinger på disse.';
const EGENERKLAERING_STATSKASSEN = 'Når vi fremviser denne bilen så bruker vi beskyttelser i hjørnene på «statskassen», og det er derfor viktig at det vises aktsomhet dersom denne skal plasseres på en senere kontroll slik at ikke taktrekket skades unødvendig.';
const EGENERKLAERING_APNING = 'Telemark Salmakerverksted, påbyggerverksted nr. 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften, og at det ikke er laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av innredningen, da det her kun er tatt i bruk originale fester.';
const EGENERKLAERING_SLUTT = [
  'Bilen er merket med merkeplate for trinn 2 påbygger i henhold til direktiv 2021/535.',
  'Se vedlagt Fabrikantattest for dokumentasjon av krav og endringer gjort på kjøretøyet.',
  'All vedlagt dokumentasjon inkludert denne egenerklæringen er som forretningshemmeligheter å regne og skal ikke utleveres til andre aktører.'
];

// VW ID. Buzz (Henrik 2026-12-10, setning for setning mot originalen på serveren): «andre og
// eventuelt tredje seteradene» uten klimakanaler, «festene i taket» (ikke «til håndtakene»),
// teppe-setningene som i standardmalen, men UTEN setningen «Når vi fremviser denne bilen …».
function egenerklaeringAvsnittIdBuzz(chassis, merkeModell, erBruktKjoretoy) {
  return vegvesenFjernMerkeplateSetning([
    vegvesenTekstAvsnitt('ege_idbuzz_intro', `Ombyggingen gjelder en ${merkeModell}${vegvesenFlaateTekst(chassis)}, ${chassis}.`, { merkeModell, chassis, flaateTekst: vegvesenFlaateTekst(chassis) }),
    vegvesenTekstAvsnitt('ege_idbuzz_apning', EGENERKLAERING_APNING),
    vegvesenTekstAvsnitt('ege_idbuzz_demontering', `I forbindelse med ombygging av denne bilen blir andre og eventuelt tredje seteradene med tilhørende braketter/deksler demontert og fjernet. ${EGENERKLAERING_BELTER_OG_GULV} Skilleveggen blir montert i framkant av gulvplaten med skruer, og i egne takbraketter som festes i de originale festene i taket.`),
    vegvesenTekstAvsnitt('ege_idbuzz_teppe', EGENERKLAERING_TEPPE),
    vegvesenTekstAvsnitt('ege_idbuzz_jevnt_fordelt', 'Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Seksjon B.'),
    vegvesenTekstAvsnitt('ege_idbuzz_merkeplate', EGENERKLAERING_SLUTT[0]),
    vegvesenTekstAvsnitt('ege_idbuzz_fabrikantattest_henvisning', EGENERKLAERING_SLUTT[1]),
    vegvesenTekstAvsnitt('ege_idbuzz_forretningshemmelighet', EGENERKLAERING_SLUTT[2])
  ], erBruktKjoretoy, 5); // indeks 5 = merkeplate-setningen
}

// Toyota Land Cruiser 250 (Henrik 2026-12-10/14, setning for setning mot originalene på serveren):
//  * «andre og eventuelt tredje seteradene … kanaler til klima i taket bak»; med takluke står i
//    stedet originalens «kanaler til klima i taket, motorene til glasstak og sjalusi, og feste
//    til taktrekk i bakkant av glasstaket» (originalen «Hybrid med takluke»).
//  * Alle: setningene om sideairbagene, skilleveggens styrke og «ikke airbager i 2. seteraden»
//    (fra «Varebil - Standard»; «uformet» der er rettet til «utformet»), og «Section B».
//  * Hybrid: det er gjort et inngrep i karosseriet (Star Bilskade), så åpningen sier «andre
//    inngrep» og «den resterende innredningen», og setningen om hvem som gjorde inngrepet er med.
function egenerklaeringAvsnittLandCruiser250(chassis, merkeModell, erBruktKjoretoy, valg) {
  const hybrid = !!(valg && valg.hybrid), takluke = !!(valg && valg.takluke);
  const apningStandard = hybrid
    ? 'Telemark Salmakerverksted, påbyggerverksted nr. 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften. Det er under ombyggingen til varebil klasse 2 av denne bilen blitt gjort et inngrep i bilens karosseri, se vedlagt dokumentasjon. Det er ikke laget nye fester eller gjort andre inngrep i bilens karosseri ved monteringen av den resterende innredningen, da det her kun er tatt i bruk originale fester.'
    : EGENERKLAERING_APNING;
  const apning = vegvesenTekstAvsnitt(hybrid ? 'ege_lc250_apning_hybrid' : 'ege_lc250_apning_vanlig', apningStandard);
  const demontering = takluke
    ? ', kanaler til klima i taket, motorene til glasstak og sjalusi, og feste til taktrekk i bakkant av glasstaket demontert og fjernet.'
    : ' og kanaler til klima i taket bak demontert og fjernet.';
  const demonteringStandard = `I forbindelse med ombygging av denne bilen blir andre og eventuelt tredje seteradene med tilhørende braketter/deksler${demontering} ${EGENERKLAERING_BELTER_OG_GULV} Skilleveggen blir montert i framkant av gulvplaten med skruer, og i egne takbraketter som festes i de originale festene til håndtakene i taket.`;
  return vegvesenFjernMerkeplateSetning([
    vegvesenTekstAvsnitt('ege_lc250_intro', `Ombyggingen gjelder en ${merkeModell}${vegvesenFlaateTekst(chassis)}, ${chassis}.`, { merkeModell, chassis, flaateTekst: vegvesenFlaateTekst(chassis) }),
    apning,
    vegvesenTekstAvsnitt(takluke ? 'ege_lc250_demontering_takluke' : 'ege_lc250_demontering_vanlig', demonteringStandard),
    vegvesenTekstAvsnitt('ege_lc250_teppe_statskassen', `${EGENERKLAERING_TEPPE} ${EGENERKLAERING_STATSKASSEN}`),
    ...(hybrid ? [vegvesenTekstAvsnitt('ege_lc250_inngrep', 'Inngrepet på karosseriet er gjort av Star Bilskade, skadeverksted 02 nr. 4835. Dokumentasjonen på dette ligger vedlagt.')] : []),
    vegvesenTekstAvsnitt('ege_lc250_sideairbag', 'Skilleveggen er utformet slik at det må dokumenteres at sideairbagene kan være tilkoblet. Dokumentasjonen på dette ligger vedlagt.'),
    vegvesenTekstAvsnitt('ege_lc250_skillevegg_styrke', 'Dokumentasjon av skilleveggens styrke er vurdert i henhold til direktiv 2018/858 punkt 3.4.2. Dokumentasjonen på dette ligger vedlagt.'),
    vegvesenTekstAvsnitt('ege_lc250_ikke_airbager', 'Det er ikke airbager i 2. seteraden på denne bilen.'),
    vegvesenTekstAvsnitt('ege_lc250_jevnt_fordelt', 'Beregning av jevnt fordelt last er gjort i henhold til direktiv 2021/535, Section B.'),
    vegvesenTekstAvsnitt('ege_lc250_merkeplate', EGENERKLAERING_SLUTT[0]),
    vegvesenTekstAvsnitt('ege_lc250_fabrikantattest_henvisning', EGENERKLAERING_SLUTT[1]),
    vegvesenTekstAvsnitt('ege_lc250_forretningshemmelighet', EGENERKLAERING_SLUTT[2])
  ], erBruktKjoretoy, hybrid ? 9 : 8); // merkeplate-setningen flytter én plass ned når hybrid-linjen er med
}

// Hybrid og takluke for Land Cruiser 250 leses fra «Har ved ankomst»-sjekklista (malen har
// punktene «Hybrid» og «Takluke elektrisk»). «Panorama» godtas også (variant fra
// egenerklaeringVariant), så en eldre avkrysning med det ordet gir samme tekst.
function landCruiser250Valg(o, variant) {
  const huket = re => ((o && o.utstyrSjekkliste) || []).some(p => p && p.ok && re.test(p.punkt || ''));
  return { hybrid: huket(/hybrid/i), takluke: variant === 'panorama' || huket(/takluke/i) };
}

// Avgjør Standard/Panorama ut fra ordrens utstyrsjekkliste (huket punkt som inneholder
// "panorama") - se Henriks forklaring: valget følger utstyrsmalen, ikke et eget felt.
function egenerklaeringVariant(o) {
  const harPanorama = (o.utstyrSjekkliste || []).some(p => p.ok && /panorama/i.test(p.punkt || ''));
  return harPanorama ? 'panorama' : 'standard';
}

// Antall sitteplasser (Inn) på Fabrikantattest avhenger av hvilken seterad-variant som er
// huket av på Utstyr - Har ved ankomst: "5-seter bak" -> 7 seter totalt, "4-seter bak" ->
// 6 seter totalt (bekreftet av Henrik 2026-09-14). Fallback 7 (vanligste variant) hvis
// ingen av punktene er huket av.
function fabrikantattestSitteplasser(o) {
  const punkt = (o.utstyrSjekkliste || []).find(p => p.ok && /\d\s*-?\s*seter\s*bak/i.test(p.punkt || ''));
  if (!punkt) return 7;
  const antall = parseInt(punkt.punkt.match(/(\d)\s*-?\s*seter\s*bak/i)[1], 10);
  return antall === 4 ? 6 : 7;
}

// Velger største skrift der hele egenerklæringen (avsnitt + dato + signatur) får plass over
// bunnmargen. yStart er y-posisjonen til første avsnitt. Høyden under er nøyaktig den
// genEgenerklaeringPDF bruker: linjer * linjehøyde + 8 per avsnitt, så 10 + 45 + 5 og to linjer à 14
// ned til siste tekstlinje.
const EGENERKLAERING_SKRIFTTRINN = [[10.5, 14], [10, 13.5], [9.5, 13], [9, 12]];
const EGENERKLAERING_BUNNMARG = 40;
function egenerklaeringSkrift(avsnitt, font, tekstBredde, yStart) {
  let valgt = null;
  for (const [storrelse, linjeHoyde] of EGENERKLAERING_SKRIFTTRINN) {
    valgt = { storrelse, linjeHoyde };
    const hoyde = avsnitt.reduce((sum, tekst) => sum + vegvesenOmbrytTekst(tekst, font, storrelse, tekstBredde).length * linjeHoyde + 8, 0) + 10 + 45 + 5 + 28;
    if (yStart - hoyde >= EGENERKLAERING_BUNNMARG) break;
  }
  return valgt;
}

async function genEgenerklaeringPDF(o, overstyr) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = await vegvesenLastAsset('logoer/SALMAKERN LOGOFORSLAG NY.png');
  const logoImg = await pdfDoc.embedPng(logoBytes);

  const BREDDE = 595.28, HOYDE = 841.89; // A4 punkter
  const page = pdfDoc.addPage([BREDDE, HOYDE]);
  const venstreMarg = 40, hoyreMarg = 40;
  const tekstBredde = BREDDE - venstreMarg - hoyreMarg;

  let y = await vegvesenTegnBrevhode(page, font, fontBold, logoImg, BREDDE, HOYDE - 40);

  const variant = egenerklaeringVariant(o);
  const merkeModell = `${o.merke || ''} ${o.modell || ''}`.trim();
  const tittel = (overstyr && overstyr.tittel) || 'EGENERKLÆRING PÅ OMBYGGING TIL VAREBIL N1.';
  page.drawText(tittel, { x: venstreMarg, y, size: 12, font: fontBold });
  y -= 26;

  // Hver modell(-familie) har sin egen, reelt forskjellige avsnitt-tekst (ikke bare
  // modellnavn byttet ut - bekreftet ved å lese ekte referansedokumenter for hver
  // modell 2026-09-18) - se VEGVESEN_MODELLER. Faller tilbake til en generisk mal hvis
  // ingen modell er funnet (skrivefeil i Merke/Modell, eller en reell modell som ennå
  // ikke er lagt inn i VEGVESEN_MODELLER) - IKKE lenger sjekket/blokkert før kallet (den
  // sjekken ble fjernet 2026-09-30, se kommentaren i vegvesenGenererOgLagre). Kalleren
  // varsler nå i stedet synlig om dette (s09-012-relatert funn 31.10) - se
  // vegvesenGenererOgLagre, som legger på en advarsel i meldingen den returnerer.
  const vegvesenModell = vegvesenFinnModell(o.merke, o.modell);
  const erBrukt = !!o.ombygging?.bruktKjoretoy;
  // overstyr.avsnitt: ferdig tekst fra en annen egenerklæring (Personbil, se
  // genererPersonbilEgenerklaering) - samme brevhode, skrift, dato og signatur.
  const avsnitt = (overstyr && overstyr.avsnitt) || (vegvesenModell
    ? vegvesenModell.egenerklaering(o.chassis || '', merkeModell, variant, erBrukt, o)
    : egenerklaeringAvsnitt(variant, o.chassis || '', merkeModell, erBrukt));
  // Lange tekster (Land Cruiser 250 Hybrid, 2026-12-14) gikk helt ned til 7 mm fra arkkanten med
  // fast skrift. Skriften krympes derfor trinnvis til siste linje (signaturblokken) står minst
  // 40 punkter fra bunnen. Tekster som fikk plass fra før treffer første trinn og er uendret.
  const { storrelse, linjeHoyde } = egenerklaeringSkrift(avsnitt, font, tekstBredde, y);
  avsnitt.forEach(tekst => {
    const linjer = vegvesenOmbrytTekst(tekst, font, storrelse, tekstBredde);
    linjer.forEach(linje => { page.drawText(linje, { x: venstreMarg, y, size: storrelse, font }); y -= linjeHoyde; });
    y -= 8;
  });

  y -= 10;
  // Rødt i Henriks originaldokumenter markerer bare "dette er en variabel verdi i
  // malen" - i det ferdig genererte dokumentet er alt reelt utfylt, så alt skal være
  // vanlig sort tekst, ikke bare denne datoen.
  page.drawText(vegvesenDatoNorsk(), { x: venstreMarg, y, size: 10.5, font });
  y -= 45;

  const sigBytes = await vegvesenLastAsset('assets/signatur-jbs.png');
  const sigImg = await pdfDoc.embedPng(sigBytes);
  const sigBredde = 110, sigHoyde = sigImg.height * (sigBredde / sigImg.width);
  y -= 5;
  // Signaturen skal ligge i gapet MELLOM sted/dato-linjen og navnet under, ikke overlappe
  // navnet (rapportert av Henrik 2026-10-01: streken gikk rett gjennom "Jan"). +10 gir et
  // par punkter klaring over navnets overhøyde, regnet ut fra signaturbildets ekte
  // pikselmål (431x107).
  page.drawImage(sigImg, { x: venstreMarg - 5, y: y + 10, width: sigBredde, height: sigHoyde });
  ['Jan Børre Sigurdsen', 'Teknisk leder', 'Telemark Salmakerverksted'].forEach(linje => {
    page.drawText(linje, { x: venstreMarg, y, size: 10.5, font });
    y -= 14;
  });

  return pdfDoc.save();
}

// ── Egenerklæring for ombygging TILBAKE til personbil (M1) ───────────────
// Henrik 2026-12-14 («Ja, bygg det»): en varebil vi har bygget om, bygges tilbake til personbil.
// Tekstene er ordrett fra originalene på serveren («Egenerklæring - <modell> - Personbil.doc»),
// per modell. Det som varierer per bil: chassis og reg.nr, antall sitteplasser (velges av den som
// lager dokumentet, aldri gjettet) og støtdempertårnets delenummer (samme «AD»-regel som
// fabrikantattesten, vegvesenStotdempertarnAnmerkning).
// BEVISST IKKE MED (ingen original å bygge på, ikke gjett): KGM Rexton (Personbil-fila er tom),
// VW ID. Buzz (fila er en kopi av KIA EV9-fila), Toyota Land Cruiser 250 (bygges ikke tilbake),
// og Discovery 5 bygget av Lafinto (egen original, ikke bygget ennå).
const PERSONBIL_TITTEL = 'EGENERKLÆRING PÅ OMBYGGING TIL PERSONBIL M1.';
const PERSONBIL_APNING = 'Telemark Salmakerverksted, påbyggerverksted 31067, bekrefter herved at ombyggingen av denne bilen tilfredsstiller de krav som er beskrevet i Bilforskriften, og at det ikke er laget nye fester eller gjort inngrep i bilens karosseri ved monteringen av de originale setene. Det er kun tatt i bruk originale fester.';
const PERSONBIL_SETER = 'I forbindelse med ombygging av denne bilen blir varebilinnredningen fjernet. Originale seter blir så montert, med tilhørende original deler. Sikkerhetsbelter og seter blir festet i originale festepunkter.';
const PERSONBIL_EMULATOR = 'Da bilen ble bygget om til varebil klasse 2 ble det montert emulatorer på airbagkontaktene til 2. seteraden for å unngå feilmeldinger i bilens display. Disse er nå fjernet og originale airbagkontakter er koblet til setene, slik at dette er som originalt igjen.';
const PERSONBIL_TOTALVEKT = 'Tillatt totalvekt ble senket da denne bilen ble bygget om til varebil klasse 2, men må endres tilbake til typegodkjent vekt som er beskrevet i bilens COC dokumentet.';
const PERSONBIL_TOTALVEKT_MERCEDES = 'Tillatt totalvekt ble senket da denne bilen ble bygget om til varebil klasse 2, men denne må endres tilbake til typegodkjent vekt som er beskrevet i bilens COC dokumentet.';
function personbilStotdempertarn(o) {
  const ad = (o.utstyrSjekkliste || []).some(p => p.punkt === 'AD' && p.ok);
  return `Da denne bilen ble bygget om til varebil ble støtdempertårnene byttet med våre egenutviklede støtdempertårn merket ${ad ? 'TS 034244 L/R' : 'TS 095866'}. Disse er nå fjernet og de originale støtdempertårnene er montert.`;
}
// Nøkkelen er modellens navn i VEGVESEN_MODELLER. sitteplasser = valgene som står i originalen.
const VEGVESEN_PERSONBIL = {
  'KIA EV9': {
    sitteplasser: () => ['5', '6', '7'],
    avsnitt: () => [PERSONBIL_SETER, PERSONBIL_EMULATOR,
      'Da bilen ble bygget om til varebil klasse 2 ble det gjort endringer på baksiden av seteryggene foran. Disse er nå fjernet og de originale dekkplatene er montert, slik at dette er som originalt igjen.',
      PERSONBIL_TOTALVEKT]
  },
  'Land Rover Defender': {
    sitteplasser: o => /\b130\b/.test(o.modell || '') ? ['5', '6', '7', '8'] : ['5', '6', '7'],
    avsnitt: o => [PERSONBIL_SETER, personbilStotdempertarn(o), PERSONBIL_EMULATOR, PERSONBIL_TOTALVEKT]
  },
  'Land Rover Discovery 5': {
    sitteplasser: () => ['5', '7'],
    avsnitt: o => ['I forbindelse med ombygging av denne bilen blir varebilinnredningen fjernet. De originale setene blir så montert, med tilhørende original deler. Sikkerhetsbelter og seter blir festet i originale festepunkter.',
      personbilStotdempertarn(o), PERSONBIL_EMULATOR, PERSONBIL_TOTALVEKT]
  },
  'Mercedes-Benz GLS': {
    sitteplasser: () => ['7'],
    avsnitt: () => ['I forbindelse med ombygging av denne bilen blir varebilinnredningen fjernet. Originale seter blir så montert med tilhørende original deler. Sikkerhetsbelter og seter blir festet i originale festepunkter.',
      PERSONBIL_EMULATOR, PERSONBIL_TOTALVEKT_MERCEDES]
  },
  'Mercedes-Benz Geländewagen': {
    sitteplasser: () => ['5'],
    avsnitt: () => [PERSONBIL_SETER, PERSONBIL_EMULATOR, PERSONBIL_TOTALVEKT_MERCEDES]
  }
};
function personbilMal(o) {
  const m = o && vegvesenFinnModell(o.merke, o.modell);
  return (m && VEGVESEN_PERSONBIL[m.navn]) || null;
}
// Hele teksten, eller null når modellen mangler Personbil-tekst eller antallet ikke er et av
// originalens valg.
function egenerklaeringAvsnittPersonbil(o, sitteplasser) {
  const mal = personbilMal(o);
  if (!mal || !mal.sitteplasser(o).includes(String(sitteplasser))) return null;
  const merkeModell = `${o.merke || ''} ${o.modell || ''}`.trim();
  return [
    `Ombyggingen gjelder en ${merkeModell}, ${o.chassis} - ${o.regnr}.`,
    `Bilen har ${sitteplasser} sitteplasser etter endt ombygging.`,
    PERSONBIL_APNING,
    ...mal.avsnitt(o)
  ];
}
function vegvesenPersonbilFilnavn(chassis) { return `Egenerklæring Personbil-${chassis || 'UKJENT'}.pdf`; }
// Knappen i Dokumenter-kortet: bare admin, bare når «Personbil» er huket av i Ombygging.
function personbilEgenerklaeringKnappHTML(o) {
  if (!(typeof me !== 'undefined' && me && me.rolle === 'admin') || !o || !o.ombygging || !o.ombygging.personbil) return '';
  return `<button class="btn sm" style="margin-top:6px;width:100%" onclick="genererPersonbilEgenerklaering('${o.id}')" title="Lager egenerklæringen for ombygging tilbake til personbil (M1) og legger den i dokumentlista">📄 Lag egenerklæring (Personbil)</button>`;
}
async function genererPersonbilEgenerklaering(ordreId) {
  const o = S.ordrer.find(x => x.id === ordreId); if (!o) return;
  if (!(me && me.rolle === 'admin')) { visToast('Bare admin kan lage Vegvesen-dokumenter.'); return; }
  if (!o.ombygging?.personbil) { visToast('Egenerklæringen for personbil gjelder bare ordrer der «Personbil» er huket av i Ombygging.'); return; }
  const mal = personbilMal(o);
  if (!mal) { visToast(`Ingen Personbil-egenerklæring er lagt inn for ${o.merke || '?'} ${o.modell || '?'} ennå.`); return; }
  if (!String(o.chassis || '').trim() || !String(o.regnr || '').trim()) { visToast('Fyll inn både chassis.nr og reg.nr på ordren først (begge står i egenerklæringen).'); return; }
  const valg = mal.sitteplasser(o);
  let sitteplasser = valg[0];
  if (valg.length > 1) {
    const svar = window.prompt(`Hvor mange sitteplasser har bilen etter ombyggingen? (${valg.join(', ')})`, '');
    if (svar === null) return;
    sitteplasser = String(svar).trim();
    if (!valg.includes(sitteplasser)) { visToast(`Ugyldig antall sitteplasser. Velg ${valg.join(', ')}.`); return; }
  }
  const id = 'personbil:' + o.id;
  if (vegvesenGenererer.has(id)) { visToast('Genererer allerede - vent til det er ferdig før du prøver igjen.'); return; }
  vegvesenGenererer.add(id);
  ignorerRealtimeFor.add(o.id);
  setTimeout(() => ignorerRealtimeFor.delete(o.id), 10000);
  visToast('Genererer egenerklæring...', 'ok');
  try {
    const bytes = await genEgenerklaeringPDF(o, { tittel: PERSONBIL_TITTEL, avsnitt: egenerklaeringAvsnittPersonbil(o, sitteplasser) });
    const ok = await vegvesenLagreGenerertDokument(o.id, vegvesenPersonbilFilnavn(o.chassis), bytes);
    visToast(ok ? 'Egenerklæring (Personbil) generert og lagret i dokumentlista - åpne den der for å skrive ut' : 'Kunne ikke lagre egenerklæringen - prøv igjen.', ok ? 'ok' : undefined);
  } catch (e) {
    console.error('Feil ved generering av egenerklæring (Personbil):', e);
    visToast('Feil ved generering: ' + e.message);
  } finally {
    vegvesenGenererer.delete(id);
  }
}

// ── Vektfordeling ────────────────────────────────────────────────────────

function vegvesenFmtKg(n) {
  const avrundet = Math.round(n * 100) / 100;
  return (Number.isInteger(avrundet) ? avrundet : avrundet.toFixed(2)).toString().replace('.', ',');
}
function vegvesenFmtM(n) { return n.toFixed(3).replace('.', ','); }

async function genVektfordelingPDF(o, P, P1, P2, M, M1, M2, geometri) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const BREDDE = 841.89, HOYDE = 595.28; // A4 liggende
  const page = pdfDoc.addPage([BREDDE, HOYDE]);
  // Samme fargepalett som i Henriks ekte referansedokumenter (Excel sitt
  // standard oransje/grønn/blå-tema for seksjonsoverskrifter og SANN/USANN-celler).
  const ORANSJE = rgb(1, 0.753, 0), GRONN_BG = rgb(0.573, 0.816, 0.314), BLA_BG = rgb(0, 0.690, 0.941);
  const ROD_BG = rgb(0.957, 0.502, 0.502);
  const sannTekst = v => v ? 'SANN' : 'USANN';
  const sannBg = v => v ? GRONN_BG : ROD_BG;

  const beregning = beregnVektfordeling(P, P1, P2, M, M1, M2, geometri);
  const { a, b, d } = geometri, c = beregning.c;

  // Tegner en fylt bakgrunnsstripe bak en rad med tekst (radhøyde ~11.5pt).
  function fylturRad(x, yTop, bredde, farge, hoyde = 11.5) {
    page.drawRectangle({ x, y: yTop - hoyde + 2.5, width: bredde, height: hoyde, color: farge });
  }

  const merkeModell = `${o.merke||''} ${o.modell||''}`.trim();
  let y = HOYDE - 40;
  const vX = 40, hX = 460;
  page.drawText(merkeModell, { x: vX, y, size: 13, font: fontBold }); y -= 16;
  [['Type:', o.type||''], ['Variant:', o.variant||''], ['Versjon:', o.versjon||''], ['Ch. nr.', o.chassis||'']].forEach(([lbl,val]) => {
    page.drawText(lbl, { x: vX, y, size: 9.5, font });
    page.drawText(val, { x: vX+65, y, size: 9.5, font });
    y -= 12;
  });
  y -= 10;

  fylturRad(vX, y+3, 355, ORANSJE, 15);
  page.drawText('Beregning av jevntfordelt last N1', { x: vX, y, size: 10.5, font: fontBold });
  page.drawText('2021/535, Section B', { x: vX+230, y, size: 10.5, font });
  y -= 16;
  page.drawText('Defenisjoner:', { x: vX, y, size: 9.5, font: fontBold });
  page.drawText('Verdi:', { x: vX+230, y, size: 9.5, font: fontBold });
  y -= 13;
  const defRader = [
    ['Teknisk tillatt totalvekt', 'P', vegvesenFmtKg(P), 'kg'],
    ['Teknisk tillatt totalvekt 1. aksel', 'P1', vegvesenFmtKg(P1), 'kg'],
    ['Teknisk tillatt totalvekt 2. aksel', 'P2', vegvesenFmtKg(P2), 'kg'],
    ['Masse i kjøreklar stand', 'M', vegvesenFmtKg(M), 'kg'],
    ['Masse i kjøreklar stand 1. aksel', 'M1', vegvesenFmtKg(M1), 'kg'],
    ['Masse i kjøreklar stand 2. aksel', 'M2', vegvesenFmtKg(M2), 'kg'],
    ['Antall passasjerer', 'n', '1,00', 'stk'],
    ['Akselavstand', 'a', vegvesenFmtM(a), 'm'],
    ['Avstand fra sete til senter foraksel', 'b', vegvesenFmtM(b), 'm'],
    ['Avstand fra lastens tyngdepunkt til senter foraksel', 'c', vegvesenFmtM(c), 'm'],
    ['', 'd', vegvesenFmtM(d), 'm']
  ];
  defRader.forEach(([navn,bokstav,verdi,enhet]) => {
    page.drawText(navn, { x: vX, y, size: 8.5, font });
    page.drawText(bokstav, { x: vX+200, y, size: 8.5, font });
    page.drawText(verdi, { x: vX+230, y, size: 8.5, font });
    page.drawText(enhet, { x: vX+275, y, size: 8.5, font });
    y -= 11.5;
  });
  y -= 8;

  fylturRad(vX, y+3, 355, ORANSJE);
  page.drawText('Beregnet verdi nyttelast i varerom for kjøretøyet', { x: vX, y, size: 9.5, font: fontBold });
  page.drawText('n', { x: vX+340, y, size: 9.5, font: fontBold });
  y -= 13.5;
  beregning.rader.forEach(r => {
    page.drawText(`Antall passasjerer "n" ${r.n}`, { x: vX, y, size: 8.5, font });
    page.drawText(vegvesenFmtKg(r.nyttelast) + ' kg', { x: vX+230, y, size: 8.5, font });
    y -= 11.5;
  });
  y -= 8;

  fylturRad(vX, y+3, 355, ORANSJE);
  page.drawText('Beregnet verdi "P1" på 1.aksel (framaksel)', { x: vX, y, size: 9.5, font: fontBold });
  page.drawText('n', { x: vX+230, y, size: 8.5, font: fontBold });
  page.drawText('Belastning', { x: vX+255, y, size: 8.5, font: fontBold });
  page.drawText('NA', { x: vX+330, y, size: 8.5, font: fontBold });
  page.drawText('Tilfredsstilt', { x: vX+360, y, size: 8.5, font: fontBold });
  y -= 13.5;
  // n/Belastning/NA var tidligere limt sammen til ÉN tekststreng ("96,73 kg  <= 330") i
  // stedet for egne kolonner - siden kg-verdien har ulikt antall tegn fra rad til rad,
  // hoppet "<= 330"-delen frem og tilbake i stedet for å stå rett under hverandre som i
  // referansearket (rapportert av Henrik 2026-10-01: "kolonnene er feil"). Hver verdi får
  // nå sin egen faste x, rett under kolonneoverskriften over.
  beregning.rader.forEach(r => {
    page.drawText('Antall passasjerer "n"', { x: vX, y, size: 8.5, font });
    page.drawText(String(r.n), { x: vX+230, y, size: 8.5, font });
    page.drawText(vegvesenFmtKg(r.front) + ' kg', { x: vX+255, y, size: 8.5, font });
    page.drawText('<= ' + vegvesenFmtKg(beregning.frontMaks), { x: vX+330, y, size: 8.5, font });
    fylturRad(vX+360, y+3, 40, sannBg(r.frontOk));
    page.drawText(sannTekst(r.frontOk), { x: vX+362, y, size: 8.5, font: fontBold });
    y -= 11.5;
  });
  y -= 8;

  fylturRad(vX, y+3, 355, GRONN_BG);
  page.drawText('Beregnet verdi "P2" på 2.aksel (bakaksel)', { x: vX, y, size: 9.5, font: fontBold });
  page.drawText('n', { x: vX+230, y, size: 8.5, font: fontBold });
  y -= 13.5;
  beregning.rader.forEach(r => {
    page.drawText('Antall passasjerer "n"', { x: vX, y, size: 8.5, font });
    page.drawText(String(r.n), { x: vX+230, y, size: 8.5, font });
    page.drawText(vegvesenFmtKg(r.bak) + ' kg', { x: vX+255, y, size: 8.5, font });
    page.drawText('<= ' + vegvesenFmtKg(beregning.bakMaks), { x: vX+330, y, size: 8.5, font });
    fylturRad(vX+360, y+3, 40, sannBg(r.bakOk));
    page.drawText(sannTekst(r.bakOk), { x: vX+362, y, size: 8.5, font: fontBold });
    y -= 11.5;
  });

  // ── Høyre kolonne: gjenværende nyttelast (N1 2018/858, pk 3.6.1) + bildiagram ──
  let hy = HOYDE - 40;
  try {
    const diagramBytes = await vegvesenLastAsset('assets/vektfordeling-diagram.jpg');
    const diagramImg = await pdfDoc.embedJpg(diagramBytes);
    const diagramBredde = 280, diagramHoyde = diagramImg.height * (diagramBredde / diagramImg.width);
    page.drawImage(diagramImg, { x: hX + 60, y: hy - diagramHoyde, width: diagramBredde, height: diagramHoyde });
    hy -= diagramHoyde + 15;
  } catch (e) { console.error('Fant ikke bildiagram:', e.message); }

  const Kp = P, Km = M + 75, Kn = 1;
  fylturRad(hX, hy+3, 340, ORANSJE);
  page.drawText('Beregning av gjenværende nyttelast for N1 2018/858, pk 3.6.1', { x: hX, y: hy, size: 9, font: fontBold }); hy -= 16;
  [['Tillatt totalvekt', 'P', vegvesenFmtKg(Kp)+' kg'], ['Egenvekt inklusiv fører', 'M', vegvesenFmtKg(Km)+' kg'], ['Antall passasjerer', 'N', '1,00 Stk.']].forEach(([lbl,b_,v]) => {
    page.drawText(lbl, { x: hX, y: hy, size: 9, font });
    page.drawText(b_, { x: hX+190, y: hy, size: 9, font });
    page.drawText(v, { x: hX+215, y: hy, size: 9, font });
    hy -= 13;
  });
  hy -= 6;

  const metodeA_relevant = false; // N>0 -> alltid Urelevant (n er alltid 1 i malen)
  const vilkarA = Kp - Km >= 100;
  fylturRad(hX, hy+3, 340, ORANSJE, 38);
  page.drawText('Beregningsmetode a', { x: hX, y: hy, size: 9, font: fontBold });
  page.drawText(metodeA_relevant?'Relevant':'Urelevant', { x: hX+180, y: hy, size: 9, font }); hy -= 12;
  page.drawText('kun førerplass N=0', { x: hX, y: hy, size: 8, font }); hy -= 11;
  page.drawText('P-M>=100kg', { x: hX, y: hy, size: 8, font });
  page.drawText(sannTekst(vilkarA), { x: hX+180, y: hy, size: 8, font: fontBold }); hy -= 20;

  const metodeB_relevant = true; // N===1 -> alltid Relevant
  const vilkarB = (Kp - (Km + Kn*68)) >= 150;
  fylturRad(hX, hy+3, 340, GRONN_BG, 38);
  page.drawText('Beregnings metode b', { x: hX, y: hy, size: 9, font: fontBold });
  page.drawText(metodeB_relevant?'Relevant':'Urelevant', { x: hX+180, y: hy, size: 9, font }); hy -= 12;
  page.drawText('Antall sitteplasser (N) uten fører er 1 eller 2', { x: hX, y: hy, size: 8, font }); hy -= 11;
  page.drawText('P-(M+(Nx68))>=150kg', { x: hX, y: hy, size: 8, font });
  page.drawText(sannTekst(vilkarB), { x: hX+180, y: hy, size: 8, font: fontBold }); hy -= 20;

  const metodeC_relevant = false; // N===1 (ikke >2) -> alltid Urelevant
  const vilkarC = (Kp - (Km + Kn*68)) >= (Kn*68);
  fylturRad(hX, hy+3, 340, BLA_BG, 38);
  page.drawText('Beregnings metode c', { x: hX, y: hy, size: 9, font: fontBold });
  page.drawText(metodeC_relevant?'Relevant':'Urelevant', { x: hX+180, y: hy, size: 9, font }); hy -= 12;
  page.drawText('Antall sitteplasser (N) er mer enn 2. N>2', { x: hX, y: hy, size: 8, font }); hy -= 11;
  page.drawText('P-(M+(Nx68))>=Nx68', { x: hX, y: hy, size: 8, font });
  page.drawText(sannTekst(vilkarC), { x: hX+180, y: hy, size: 8, font: fontBold }); hy -= 26;

  page.drawText(vegvesenDatoNorsk(), { x: hX, y: hy, size: 9.5, font }); hy -= 40;
  const sigBytes = await vegvesenLastAsset('assets/signatur-jbs.png');
  const sigImg = await pdfDoc.embedPng(sigBytes);
  const sigBredde = 90, sigHoyde = sigImg.height * (sigBredde / sigImg.width);
  hy -= 4;
  // Se samme fiks i genEgenerklaeringPDF - signaturen skal ligge mellom dato og navn,
  // ikke overlappe navnet.
  page.drawImage(sigImg, { x: hX-5, y: hy + 9, width: sigBredde, height: sigHoyde });
  ['Jan Børre Sigurdsen', 'Teknisk leder', 'Telemark Salmakerverksted'].forEach(linje => {
    page.drawText(linje, { x: hX, y: hy, size: 9.5, font });
    hy -= 12;
  });

  return { bytes: await pdfDoc.save(), beregning };
}

// ── Fabrikantattest ─────────────────────────────────────────────────────────

// Delt mellom per-ordre-attesten (genFabrikantattestPDF under) og modell-attesten på siden «Tester og attester»
// (js/tester-attester.js, 2026-12-15). Krav-rad-logikken og selve tegningen finnes bare ÉN gang, så de to aldri kan drive fra
// hverandre: hvilke krav-rader som vises (F7 utelates for Brukt), modellens unntak i «Andre endringer» for Brukt (Rexton), og
// hele PDF-oppsettet.
// "F7 Fabrikasjonsplate" utelates ALLTID for Brukt Kjøretøy - bekreftet på tvers av alle 6 modellene som har ekte Brukt
// Kjøretøy-referansedokumenter 2026-09-23 (ingen ny fabrikasjonsplate festes på en bil som allerede er registrert).
// Radindeksen brukt til overstyringsnøklene (fabKravCelle) er ALLTID indeksen i den RÅ,
// uoverstyrte vegvesenModell.kravRader - regnet ut og filtrert (F7 for Brukt) FØR cellene
// overstyres, slik at: (1) nøklene aldri endrer seg uansett Nytt/Brukt, og (2) F7-filteret
// alltid ser den opprinnelige kodeverdien, aldri en tekst Henrik har redigert (en overstyrt
// "F7" ville ellers kunnet stille slå av/på filtreringen).
function fabrikantattestKravRaderVises(vegvesenModell, erBrukt) {
  const synlige = vegvesenModell.kravRader
    .map((rad, i) => ({ rad, i }))
    .filter(({ rad }) => !erBrukt || rad[0] !== 'F7');
  return synlige.map(({ rad, i }) => rad.map((celle, j) => fabKravCelle(vegvesenModell.slug, i, j, celle)));
}
// Modellspesifikt avvik for Brukt Kjøretøy (kun KGM Rexton pr. 2026-09-23, se andreEndringerBruktEkstra/Ekskluder på
// VEGVESEN_MODELLER) - de fleste modeller har ingen av feltene satt, og da er dette en no-op.
function fabrikantattestAndreEndringer(endrRader, vegvesenModell, erBrukt) {
  if (!erBrukt) return endrRader;
  const ekskluder = vegvesenModell.andreEndringerBruktEkskluder || [];
  let rader = endrRader.filter(([label]) => !ekskluder.includes(label));
  if (vegvesenModell.andreEndringerBruktEkstra) rader = [...vegvesenModell.andreEndringerBruktEkstra, ...rader];
  return rader;
}
// Særlig anmerkning er en fast streng for de fleste modeller, men en funksjon av o for Defender/Discovery 5
// (avhenger av AD-huken i Utstyr->Ved ankomst, se VEGVESEN_MODELLER).
function fabrikantattestSaerligAnmerkning(vegvesenModell, o) {
  return typeof vegvesenModell.saerligAnmerkning === 'function'
    ? vegvesenModell.saerligAnmerkning(o)
    : vegvesenModell.saerligAnmerkning;
}

// Tegner selve attesten. inn = { tittelModell, erBrukt, fabrikant1: {navn, adresse[]}, kjoretoy: {type, variant, versjon,
// chassis}, typegodkjenning, kravRader (allerede filtrert, fabrikantattestKravRaderVises), endrRader (ferdige rader,
// fabrikantattestAndreEndringer), saerligAnmerkning (tekst eller tom), dato (Date, valgfri: i dag) }.
async function tegnFabrikantattestPDF(inn) {
  const erBrukt = !!inn.erBrukt;
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const ORANSJE = rgb(1, 0.753, 0);
  const SORT = rgb(0,0,0);

  const BREDDE = 595.28, HOYDE = 841.89; // A4 stående
  const page = pdfDoc.addPage([BREDDE, HOYDE]);
  const vX = 40, tabellBredde = 515;

  function ramme(x, y, bredde, hoyde) {
    page.drawRectangle({ x, y, width: bredde, height: hoyde, borderColor: SORT, borderWidth: 0.75 });
  }
  function tekstLinjer(x, yTop, linjer, storrelse=8.5, linjeHoyde=11) {
    linjer.forEach((l, i) => { if (l) page.drawText(l, { x, y: yTop - i*linjeHoyde, size: storrelse, font }); });
  }
  // Som tekstLinjer, men bryter HVER linje til flere ved behov i stedet for å la lang
  // tekst flyte inn i neste kolonne - brukt for kolonner som kan inneholde tekst av
  // varierende lengde (Kravnivå/Testrapport/Utarbeidet av), i motsetning til Kravområde-
  // kolonnen, som alltid får nøyaktig to manuelt forhåndsdelte, korte linjer. Manglet
  // tidligere (rapportert av Henrik 2026-10-01: "her også stemmer ikke alt med
  // kolonnene") - "Forskrift om engangsavgift" og "TÜV NORD / Telemark Salmakerverksted"
  // fløt rett inn i nabokolonnen/utenfor siden i stedet for å brytes om.
  function tekstLinjerOmbrutt(x, yTop, linjer, maksBredde, storrelse=8, linjeHoyde=10) {
    const alleLinjer = linjer.filter(Boolean).flatMap(l => vegvesenOmbrytTekst(l, font, storrelse, maksBredde));
    alleLinjer.forEach((l, i) => page.drawText(l, { x, y: yTop - i*linjeHoyde, size: storrelse, font }));
  }

  let y = HOYDE - 40;
  page.drawText('FABRIKANTATTEST', { x: vX, y, size: 13, font: fontBold });
  page.drawText(inn.tittelModell || '', { x: vX+220, y, size: 13, font: fontBold });
  y -= 24;

  // Fabrikant 1 / Kjøretøyet / Typegodkjenning
  const kol1X = vX, kol2X = vX+175, kol3X = vX+350;
  page.drawText('FABRIKANT 1', { x: kol1X, y, size: 9, font: fontBold });
  page.drawText('KJØRETØYET', { x: kol2X, y, size: 9, font: fontBold });
  page.drawText('TYPEGODKJENNING', { x: kol3X, y, size: 9, font: fontBold });
  y -= 13;
  const kj = inn.kjoretoy || {};
  tekstLinjer(kol1X, y, [inn.fabrikant1.navn, ...inn.fabrikant1.adresse]);
  tekstLinjer(kol2X, y, [`Type:  ${kj.type||''}`, `Variant:  ${kj.variant||''}`, `Versjon:  ${kj.versjon||''}`, `Understellnummer:  ${kj.chassis||''}`]);
  tekstLinjer(kol3X, y, [inn.typegodkjenning || '']);
  y -= 4*11 + 10;

  // Brukt Kjøretøy: en allerede registrert bil får ikke en ny "fabrikant 2" i
  // typegodkjenningsforstand - det er en OMBYGGING av et kjøretøy som finnes fra før
  // (Henrik 2026-11-23). Nytt Kjøretøy beholder "FABRIKANT 2" (ekte trinn 2-fabrikant
  // på en fabrikkny bil).
  page.drawText(erBrukt ? 'OMBYGGING' : 'FABRIKANT 2', { x: kol1X, y, size: 9, font: fontBold });
  page.drawText('KJØRETØYET', { x: kol2X, y, size: 9, font: fontBold });
  y -= 13;
  tekstLinjer(kol1X, y, ['Telemark Salmakerverksted', 'Bataljonvegen 25', '3734 SKIEN', 'Org. nr. 983 885 713 MVA']);
  tekstLinjer(kol2X, y, ['Konvertering fra M1 til N1']);
  y -= 4*11 + 14;

  // Krav-tabellen
  // Bredden på "Typegodkjenning" (85, var 60) økt så selve OVERSKRIFTEN får plass uten å
  // flyte inn i "Testrapport" sin overskrift ved siden av - kolonnens egne VERDIER er
  // alltid bare "NEI", så den trengte ikke bredden for innholdets skyld (rapportert av
  // Henrik 2026-10-01, se skjermbildet: "TypegodkjenningTestrapport" uten mellomrom).
  const kravKolBredder = [135, 85, 85, 110, 100];
  const kravKolX = [vX]; kravKolBredder.forEach(b => kravKolX.push(kravKolX[kravKolX.length-1]+b));
  const hodeHoyde = 13;
  page.drawRectangle({ x: vX, y: y-hodeHoyde+3, width: tabellBredde, height: hodeHoyde, color: ORANSJE });
  ['Kravområde','Kravnivå','Typegodkjenning','Testrapport','Utarbeidet av'].forEach((t,i) => {
    page.drawText(t, { x: kravKolX[i]+3, y: y-9, size: 8, font: fontBold });
  });
  y -= hodeHoyde;
  const kravRadHoyde = 26;
  // F7-filtreringen for Brukt Kjøretøy er gjort av kalleren (fabrikantattestKravRaderVises).
  inn.kravRader.forEach(([l1a,l1b,kravniva,testrapp,testnr,utarbeidet]) => {
    ramme(vX, y-kravRadHoyde, tabellBredde, kravRadHoyde);
    kravKolBredder.forEach((b,i) => { if (i>0) ramme(kravKolX[i], y-kravRadHoyde, 0.01, kravRadHoyde); });
    tekstLinjer(kravKolX[0]+3, y-9, [l1a, l1b], 8, 10);
    tekstLinjerOmbrutt(kravKolX[1]+3, y-9, [kravniva], kravKolBredder[1]-6, 8, 10);
    tekstLinjer(kravKolX[2]+3, y-9, ['NEI'], 8, 10);
    tekstLinjerOmbrutt(kravKolX[3]+3, y-9, [testnr, testrapp], kravKolBredder[3]-6, 8, 10);
    tekstLinjerOmbrutt(kravKolX[4]+3, y-9, [utarbeidet], kravKolBredder[4]-6, 7.5, 10);
    y -= kravRadHoyde;
  });
  y -= 10;

  // "Andre endringer"-tabellen - Egenvekt/Tillatt totalvekt/Tillatt vogntogvekt/Karosserikode/
  // Antall sitteplasser/Varerommets lengde er fast tekst per modell, kun selve tallene varierer.
  // Bruker SAMME kolonnebredder som Krav-tabellen over (kravKolBredder) - hadde tidligere
  // sin egen, avvikende [140,70,70,120,115]-fordeling, som gjorde at de to tabellenes
  // kolonner (og de oransje overskriftsfeltene) ikke stod rett under hverandre (rapportert
  // av Henrik 2026-10-01: "fargene er ikke på linje... kolonnene er ikke rett under
  // hverandre") - i Henriks egen referanse-Excel er dette alltid de SAMME kolonnene (A-E).
  const endrKolBredder = kravKolBredder;
  const endrKolX = [vX]; endrKolBredder.forEach(b => endrKolX.push(endrKolX[endrKolX.length-1]+b));
  page.drawRectangle({ x: vX, y: y-hodeHoyde+3, width: tabellBredde, height: hodeHoyde, color: ORANSJE });
  ['Andre endringer','Inn','Ut','Testrapport','Utarbeidet av'].forEach((t,i) => {
    page.drawText(t, { x: endrKolX[i]+3, y: y-9, size: 8, font: fontBold });
  });
  y -= hodeHoyde;
  // Radene er bygget av kalleren (inkl. modellens Brukt-unntak via fabrikantattestAndreEndringer).
  const endrRader = inn.endrRader;
  // Radhøyde økt (var 13.5, kun plass til én linje) og tekst brytes nå om i stedet for å
  // flyte utenfor cellen - samme fiks som Krav-tabellen over. Nødvendig etter at kolonnene
  // ble delt med Krav-tabellen: "Utarbeidet av" sin bredde (100, var 115 kun her) er nå for
  // smal til at "Telemark Salmakerverksted" alltid er garantert å få plass på én linje.
  const endrRadHoyde = 20;
  endrRader.forEach(rad => {
    ramme(vX, y-endrRadHoyde, tabellBredde, endrRadHoyde);
    rad.forEach((verdi,i) => tekstLinjerOmbrutt(endrKolX[i]+3, y-9.5, [verdi], endrKolBredder[i]-6, 8, 10));
    y -= endrRadHoyde;
  });
  y -= 14;

  page.drawText('Disse kravområdene bekreftes oppfylt i henhold til', { x: vX, y, size: 9, font }); y -= 12;
  page.drawText('Forskrift om godkjenning av bil og tilhenger til bil - FOR-2022-06-28-1233.', { x: vX, y, size: 9, font }); y -= 20;

  const saerligAnmerkningTekst = inn.saerligAnmerkning;
  if (saerligAnmerkningTekst) {
    page.drawText('Særlig anmerkninger', { x: vX, y, size: 9.5, font: fontBold });
    page.drawLine({ start:{x:vX,y:y-2}, end:{x:vX+90,y:y-2}, thickness:0.5, color: SORT }); y -= 13;
    page.drawText(saerligAnmerkningTekst, { x: vX, y, size: 9, font }); y -= 22;
  } else {
    y -= 14;
  }

  page.drawText(vegvesenDatoNorsk(inn.dato), { x: vX, y, size: 9.5, font }); y -= 40;
  const sigBytes = await vegvesenLastAsset('assets/signatur-jbs.png');
  const sigImg = await pdfDoc.embedPng(sigBytes);
  const sigBredde = 90, sigHoyde = sigImg.height * (sigBredde / sigImg.width);
  y -= 4;
  // Se samme fiks i genEgenerklaeringPDF - signaturen skal ligge mellom dato og navn,
  // ikke overlappe navnet.
  page.drawImage(sigImg, { x: vX-5, y: y + 9, width: sigBredde, height: sigHoyde });
  ['Jan Børre Sigurdsen', 'Teknisk leder', 'Telemark Salmakerverksted'].forEach(linje => {
    page.drawText(linje, { x: vX, y, size: 9.5, font });
    y -= 12;
  });

  return pdfDoc.save();
}

// Per-ordre-attesten (Vegvesen-dokumentene på en ordre). Bygger inn-dataene fra ordren og tegner med den delte
// tegnFabrikantattestPDF (oppførselen er uendret fra før 2026-12-15, se test/fabrikantattest-delt.test.js).
async function genFabrikantattestPDF(o, endringP, endringVogntog, egenvektUt) {
  const vegvesenModell = vegvesenFinnModell(o.merke, o.modell);
  const erBrukt = !!o.ombygging?.bruktKjoretoy;
  // Inn-verdiene for totalvekt/vogntogvekt hentes fra ordrens egen Vekter -> Ved ankomst
  // (IKKE et fast modell-tall) - bekreftet av Henrik 2026-09-14: "alt må hentes fra
  // vekter". Ut = Endring (samme kg trukket fra som i Vektfordeling, se endringP/endringVogntog).
  const innTotalvekt = parseFloat(String(o.vekter?.totalvekt?.a||'').replace(',','.')) || 0;
  const sitteplasser = vegvesenModell.antallSitteplasser(o);
  const varerommetUtMm = Math.round(vegvesenModell.geometri.d * 1000) + 'mm';
  // Varerommets lengde FØR ombygging skal alltid vises som bare "-" (bekreftet eksplisitt
  // av Henrik 2026-10-01 - en tidligere antagelse om at denne skulle vise en reell
  // per-modell måling for enkelte modeller var feil, se git-historikk).
  const varerommetInnMm = '-';
  const endrRader = [
    ['Egenvekt', vegvesenFmtKg(o.egenvektCoc||0)+'kg', vegvesenFmtKg(egenvektUt)+'kg', 'Vektfordelingsskjema', 'Telemark Salmakerverksted'],
    ['Tillatt totalvekt', vegvesenFmtKg(innTotalvekt)+'kg', vegvesenFmtKg(endringP)+'kg', 'Egenerklæring', 'Telemark Salmakerverksted'],
    fabrikantattestVogntogRad(o, endringVogntog),
    ['Karosserikode', 'AC', 'BB', 'Egenerklæring', 'Telemark Salmakerverksted'],
    ['Antall sitteplasser', sitteplasser.inn, sitteplasser.ut, 'Egenerklæring', 'Telemark Salmakerverksted'],
    ['Varerommets lengde', varerommetInnMm, varerommetUtMm, 'Egenerklæring', 'Telemark Salmakerverksted']
  ];
  return tegnFabrikantattestPDF({
    tittelModell: `${o.merke||''} ${o.modell||''}`.trim(),
    erBrukt,
    fabrikant1: vegvesenModell.fabrikant1,
    kjoretoy: { type: o.type, variant: o.variant, versjon: o.versjon, chassis: o.chassis },
    typegodkjenning: o.typegodkjenning || '',
    kravRader: fabrikantattestKravRaderVises(vegvesenModell, erBrukt),
    endrRader: fabrikantattestAndreEndringer(endrRader, vegvesenModell, erBrukt),
    saerligAnmerkning: fabrikantattestSaerligAnmerkning(vegvesenModell, o)
  });
}

// ── Melding om registrering ──────────────────────────────────────────────
// I motsetning til de tre over er dette IKKE et Salmakerverksted-brevark, men det
// offisielle skjemaet fra Statens vegvesen selv (samme layout på alle ekte eksempler
// Henrik har delt) - derfor Vegvesen-logoen sentrert øverst i stedet for
// vegvesenTegnBrevhode(). Signaturen ligger inni selve underskrift-cellene i tabellen,
// IKKE nede ved navn/dato som på de andre dokumentene (bekreftet av Henrik 2026-09-14:
// "signaturen på alt utenom melding om registring skal signaturen være nede ved navn og
// dato" - dette dokumentet er det uttalte unntaket). Melder er alltid Telemark
// Salmakerverksted selv (fast org.nr/navn/signatur i alle ekte referanseeksempler), og
// Eier er forhandleren på ordren, signert av samme signatur på forhandlerens vegne i
// alle referanseeksemplene (også når det ikke er noen Fullmakt-kobling å sjekke mot).
function vegvesenFormaterOrgnr(v) {
  const siffer = String(v || '').replace(/\D/g, '');
  return siffer.length === 9 ? siffer.slice(0,3) + ' ' + siffer.slice(3,6) + ' ' + siffer.slice(6) : (v || '');
}
async function genMeldingOmRegistreringPDF(o) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const SORT = rgb(0,0,0), GRA = rgb(0.941,0.941,0.941), BLA = rgb(0.078,0.353,0.694);

  const BREDDE = 595.28, HOYDE = 841.89; // A4 stående
  const page = pdfDoc.addPage([BREDDE, HOYDE]);
  const vX = 40, tabellBredde = 515, labelBredde = 225, verdiBredde = tabellBredde - labelBredde;

  function ramme(x, y, bredde, hoyde, fyll) {
    if (fyll) page.drawRectangle({ x, y, width: bredde, height: hoyde, color: fyll });
    page.drawRectangle({ x, y, width: bredde, height: hoyde, borderColor: SORT, borderWidth: 0.75 });
  }
  // Tegner én tabellrad: labelLinjer (1-2 strenger) i venstre (grå) celle, og kaller
  // verdiTegn(x, y, bredde) for å fylle høyre celle - ulikt innhold per rad (vanlig
  // tekst, radioknapper, eller en signatur-bilde) uten å gjenta ramme-/posisjoneringskode.
  function rad(y, hoyde, labelLinjer, verdiTegn) {
    ramme(vX, y - hoyde, labelBredde, hoyde, GRA);
    ramme(vX + labelBredde, y - hoyde, verdiBredde, hoyde, null);
    const labelY = y - hoyde/2 + (labelLinjer.length===1 ? -3 : 4);
    labelLinjer.forEach((l,i) => page.drawText(l, { x: vX+8, y: labelY - i*11, size: 9, font: fontBold }));
    verdiTegn(vX + labelBredde + 10, y - hoyde/2 - 5, verdiBredde - 20);
    return y - hoyde;
  }

  let y = HOYDE - 40;
  const logoBytes = await vegvesenLastAsset('assets/statens-vegvesen-logo.png');
  const logoImg = await pdfDoc.embedPng(logoBytes);
  const logoBredde = 100, logoHoyde = logoImg.height * (logoBredde / logoImg.width);
  page.drawImage(logoImg, { x: (BREDDE - logoBredde)/2, y: y - logoHoyde, width: logoBredde, height: logoHoyde });
  y -= logoHoyde + 30;

  page.drawText('Melding om registrering', { x: vX, y, size: 14, font: fontBold }); y -= 22;

  const introBredde = tabellBredde;
  [
    'Skjemaet skal benyttes for å bekrefte melder og/eller kjøretøyeiers identitet (legitimering og signatur) ved førstegangsregistrering i Norge, jf. forskrift om bruk av kjøretøy § 2-5.',
    'Feltet for melder fylles ut av den som er ansvarlig for avgiften og melder kjøretøyet til registrering.'
  ].forEach(avsnitt => {
    vegvesenOmbrytTekst(avsnitt, font, 9.5, introBredde).forEach(linje => { page.drawText(linje, { x: vX, y, size: 9.5, font }); y -= 13; });
    y -= 6;
  });
  const forVegvesenLenke = 'Eierskapet kan enklest bekreftes digitalt via ';
  page.drawText(forVegvesenLenke, { x: vX, y, size: 9.5, font: fontBold });
  page.drawText('vegvesen.no', { x: vX + fontBold.widthOfTextAtSize(forVegvesenLenke, 9.5), y, size: 9.5, font: fontBold, color: BLA });
  y -= 24;

  // ── Kjøretøy ──
  y = rad(y, 22, ['Understellsnummer*'], (x,ty,w) => page.drawText(o.chassis||'', { x, y: ty, size: 14, font }));
  y = rad(y, 22, ['Merke*'], (x,ty,w) => page.drawText(o.merke||'', { x, y: ty, size: 14, font }));
  y = rad(y, 22, ['Kjøretøygruppe*'], (x,ty,w) => page.drawText('N1', { x, y: ty, size: 14, font }));
  y = rad(y, 22, ['Farge på kjøretøy'], (x,ty,w) => page.drawText(o.farge||'', { x, y: ty, size: 14, font }));
  // Denne raden har et bredere label-felt (selve spørsmålet) og radioknappene helt til
  // høyre - egen layout i stedet for den vanlige rad()-hjelperen sin faste kolonnedeling.
  {
    const hoyde = 22;
    ramme(vX, y-hoyde, tabellBredde, hoyde, GRA);
    page.drawText('Skal registrering fullføres på trafikkstasjonen?', { x: vX+8, y: y-hoyde/2-3, size: 9, font: fontBold });
    const radioY = y - hoyde/2, neiX = vX + 360, jaX = vX + 430;
    page.drawText('Nei', { x: neiX, y: radioY-3, size: 9.5, font });
    page.drawCircle({ x: neiX+28, y: radioY+1, size: 5, borderColor: SORT, borderWidth: 0.75, color: SORT });
    page.drawText('Ja', { x: jaX, y: radioY-3, size: 9.5, font });
    page.drawCircle({ x: jaX+22, y: radioY+1, size: 5, borderColor: SORT, borderWidth: 0.75 });
    y -= hoyde;
  }
  y -= 18;

  const sigBytes = await vegvesenLastAsset('assets/signatur-jbs.png');
  const sigImg = await pdfDoc.embedPng(sigBytes);
  function tegnSignatur(x, ty, w) {
    const sigBredde = 85, sigHoyde = sigImg.height * (sigBredde / sigImg.width);
    page.drawImage(sigImg, { x, y: ty - sigHoyde/2 + 10, width: sigBredde, height: sigHoyde });
  }

  // ── Melder (alltid Telemark Salmakerverksted) ──
  y = rad(y, 24, ['Melders fødselsnummer/','organisasjonsnummer*'], (x,ty,w) => page.drawText('983 885 713', { x, y: ty-4, size: 14, font }));
  y = rad(y, 22, ['Navn på melder*'], (x,ty,w) => page.drawText('Telemark Salmakerverksted', { x, y: ty, size: 14, font }));
  y = rad(y, 48, ['Melders underskrift*','(Legitimasjon må fremvises)'], tegnSignatur);
  y -= 18;

  // ── Eier (forhandleren på ordren) ──
  y = rad(y, 24, ['fødselsnummer/','organisasjonsnummer eier*'], (x,ty,w) => page.drawText(vegvesenFormaterOrgnr(o.forhandlerOrgnr), { x, y: ty-4, size: 14, font }));
  y = rad(y, 22, ['Navn på eier*'], (x,ty,w) => page.drawText(o.kunde||'', { x, y: ty, size: 14, font }));
  y = rad(y, 48, ['Eiers underskrift*','(Legitimasjon må fremvises)'], tegnSignatur);
  y -= 18;

  // ── Medeier (aldri i bruk her - alltid tomt) ──
  y = rad(y, 24, ['fødselsnummer/','organisasjonsnummer medeier'], () => {});
  y = rad(y, 22, ['Navn på medeier'], () => {});
  y = rad(y, 24, ['Medeiers underskrift','(Legitimasjon må fremvises)'], () => {});
  y -= 20;

  page.drawText('Punkter/felter med * MÅ fylles ut, med mindre de er bekreftet digitalt.', { x: vX, y, size: 9, font: fontBold }); y -= 16;
  vegvesenOmbrytTekst('Punktene/feltene uten stjerne KAN fylles ut ved behov. Dersom kjøretøyet skal ha medeier, MÅ de nederste punktene/feltene fylles ut.', font, 9, introBredde)
    .forEach(linje => { page.drawText(linje, { x: vX, y, size: 9, font }); y -= 13; });

  return pdfDoc.save();
}

// ── Kjøretøyliste ────────────────────────────────────────────────────────────
// Kun generert når ordren er del av en flåte (se vegvesenFlateKontext) - siden alle
// biler i en flåte er samme modell, deles Egenerklæring/Vektfordeling/Fabrikantattest/
// Melding om registrering for hele flåten i stedet for én per bil (bekreftet av Henrik
// 2026-09-21), med "Se kjøretøyliste" i stedet for et enkelt chassisnummer der. Denne
// lista er stedet det faktiske chassisnummeret for hver bil i flåten står.
async function genKjoretoylistePDF(flate, primaer, medlemmer) {
  const { PDFDocument, StandardFonts } = PDFLib;
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = await vegvesenLastAsset('logoer/SALMAKERN LOGOFORSLAG NY.png');
  const logoImg = await pdfDoc.embedPng(logoBytes);

  const BREDDE = 595.28, HOYDE = 841.89; // A4 stående
  const page = pdfDoc.addPage([BREDDE, HOYDE]);
  const venstreMarg = 40;

  let y = await vegvesenTegnBrevhode(page, font, fontBold, logoImg, BREDDE, HOYDE - 40);

  const merkeModell = `${primaer.merke||''} ${primaer.modell||''}`.trim();
  page.drawText('KJØRETØYLISTE', { x: venstreMarg, y, size: 12, font: fontBold });
  y -= 18;
  page.drawText(`${merkeModell} — Flåte ${flate.flatenummer||''}`, { x: venstreMarg, y, size: 10.5, font });
  y -= 28;

  // Rekkefølge/kolonner matcher Henriks egen referanse-Kjøretøyliste (Excel) - Farge
  // manglet her tidligere (rapportert av Henrik 2026-10-01: "hvis du ser på
  // kjøretøyliste så skal det være farge med også").
  const kolX = [venstreMarg, venstreMarg+110, venstreMarg+170, venstreMarg+380];
  function seksjonshode(tittel) {
    page.drawText(tittel, { x: venstreMarg, y, size: 10.5, font: fontBold });
    y -= 15;
    ['Chassis-nr', 'Farge', 'Forhandler', 'Org.nr'].forEach((t,i) => page.drawText(t, { x: kolX[i], y, size: 8.5, font: fontBold }));
    y -= 12;
  }
  function kjoretoyRad(m) {
    page.drawText(m.chassis||'', { x: kolX[0], y, size: 9.5, font });
    page.drawText(m.farge||'', { x: kolX[1], y, size: 9.5, font });
    page.drawText(m.kunde||'', { x: kolX[2], y, size: 9.5, font });
    page.drawText(vegvesenFormaterOrgnr(m.forhandlerOrgnr), { x: kolX[3], y, size: 9.5, font });
    y -= 14;
  }

  seksjonshode('Primærkjøretøy');
  kjoretoyRad(primaer);
  y -= 12;

  const sekundaere = medlemmer.filter(m => m.id !== primaer.id);
  seksjonshode('Sekundærkjøretøy');
  if (sekundaere.length) sekundaere.forEach(kjoretoyRad);
  else { page.drawText('Ingen', { x: kolX[0], y, size: 9.5, font }); y -= 14; }

  y -= 20;
  page.drawText(vegvesenDatoNorsk(), { x: venstreMarg, y, size: 10.5, font });
  y -= 45;
  const sigBytes = await vegvesenLastAsset('assets/signatur-jbs.png');
  const sigImg = await pdfDoc.embedPng(sigBytes);
  const sigBredde = 110, sigHoyde = sigImg.height * (sigBredde / sigImg.width);
  y -= 5;
  // Se samme fiks i genEgenerklaeringPDF - signaturen skal ligge mellom dato og navn,
  // ikke overlappe navnet.
  page.drawImage(sigImg, { x: venstreMarg - 5, y: y + 10, width: sigBredde, height: sigHoyde });
  ['Jan Børre Sigurdsen', 'Teknisk leder', 'Telemark Salmakerverksted'].forEach(linje => {
    page.drawText(linje, { x: venstreMarg, y, size: 9.5, font });
    y -= 12;
  });

  return pdfDoc.save();
}

// «-» i Vekter → Vogntog → Ved ankomst betyr at bilen aldri kan ha hengerfeste, så vogntogvekt er ikke aktuelt
// (Henrik 2026-12-10). Da regnes ingen Endring ut (tall('-') ville gitt 0 og et regnet minustall), og
// Fabrikantattesten viser «-» i Inn og Ut, samme konvensjon som «Varerommets lengde» Inn.
function vogntogIkkeAktuelt(o) {
  return String(o?.vekter?.vogntog?.a ?? '').trim() === '-';
}
// Raden «Tillatt vogntogvekt» i Fabrikantattestens «Andre endringer». Sjekker kildefeltet selv, ikke bare endringVogntog.
function fabrikantattestVogntogRad(o, endringVogntog) {
  if (vogntogIkkeAktuelt(o)) return ['Tillatt vogntogvekt', '-', '-', 'Egenerklæring', 'Telemark Salmakerverksted'];
  const innVogntog = parseFloat(String(o.vekter?.vogntog?.a||'').replace(',','.')) || 0;
  return ['Tillatt vogntogvekt', vegvesenFmtKg(innVogntog)+'kg', vegvesenFmtKg(endringVogntog)+'kg', 'Egenerklæring', 'Telemark Salmakerverksted'];
}

// ── Vektberegning + Endring-oppdatering ─────────────────────────────────────
// Kjører jevnt-fordelt-last-beregningen (P/P1/P2 fra Vekter->Ved ankomst,
// M/M1/M2 fra Vekter->Før visning), justerer totalvekt ned til den blir gyldig hvis
// nødvendig, og skriver resultatet til Endring-kolonnen under Vekter på ordren -
// disse 4 verdiene er det som siden brukes i Fabrikantattest sine Ut-felt og på
// trinn 2-lappen (spesifisert av Henrik 2026-09-14). Aksel 1/2 sin Endring er alltid
// lik Ved ankomst (aldri selv justert). Returnerer null hvis vektfelt mangler.
async function vegvesenBeregnOgSettEndring(o) {
  const geometri = vegvesenGeometri(o.merke, o.modell);
  if (!geometri) return null;
  const tall = v => parseFloat(String(v||'').replace(',','.')) || 0;
  const P = tall(o.vekter?.totalvekt?.a), P1 = tall(o.vekter?.foraksel?.a), P2 = tall(o.vekter?.bakaksel?.a);
  const M = tall(o.vekter?.totalvekt?.v), M1 = tall(o.vekter?.foraksel?.v), M2 = tall(o.vekter?.bakaksel?.v);
  const vogntogVedAnkomst = tall(o.vekter?.vogntog?.a);
  if (!P || !P1 || !P2 || !M || !M1 || !M2) return null;

  const justertP = finnJustertTotalvekt(P, P1, P2, M, M1, M2, geometri);
  const delta = P - justertP;
  const justertVogntog = vogntogIkkeAktuelt(o) ? '-' : vogntogVedAnkomst - delta;
  const beregning = beregnVektfordeling(justertP, P1, P2, M, M1, M2, geometri);

  o.vekter.totalvekt.e = String(justertP);
  o.vekter.vogntog.e = String(justertVogntog);
  o.vekter.foraksel.e = String(P1);
  o.vekter.bakaksel.e = String(P2);
  logChange(o, 'Vektfordeling beregnet' + (delta>0 ? ` - totalvekt justert ned ${delta} kg` : ''));
  planleggLocalSpeiling();
  // Skriver nå kun de 4 "Endring"-delfeltene atomisk via oppdater_ordre_vekter_felt() (se
  // sv() sin kommentar i ordre-detalj.js for selve kappløps-bakgrunnen - samme fiks her,
  // bare for denne automatiske beregningen i stedet for manuell inntasting).
  if (db) {
    const { data, error } = await db.rpc('oppdater_ordre_vekter_felt', {
      p_ordre_id: o.id,
      p_felter: { 'totalvekt.e': o.vekter.totalvekt.e, 'vogntog.e': o.vekter.vogntog.e, 'foraksel.e': o.vekter.foraksel.e, 'bakaksel.e': o.vekter.bakaksel.e }
    });
    if (error) console.error('Kunne ikke lagre beregnet vektfordeling:', error.message);
    else o.vekter = data || o.vekter;
  }
  // Denne beregningen kjører alltid på FLÅTENS PRIMÆRKJØRETØY (se kilde = kontekst ?
  // kontekst.primaer : o i kalleren) - uten dette kallet sto Endring-tallene fortsatt med
  // gamle/tomme verdier på resten av flåten etter en automatisk beregning, selv om manuell
  // vektinntasting allerede synker riktig (sv() i ordre-detalj.js kaller det samme).
  // synkroniserFraPrimaer() no-oper trygt hvis o ikke faktisk er en flåte-primær (Henrik
  // 11.11: bekreftet at det er nettopp denne automatiske beregningen som ikke synket ut).
  if (typeof synkroniserFraPrimaer === 'function') synkroniserFraPrimaer(o.id);
  // Oppdaterer de synlige "Endring"-inputfeltene med en gang - uten dette sto de med
  // gammel/tom verdi helt til noe HELT ANNET tilfeldigvis trigget en ny full rendering av
  // ordresiden (se oppdaterVektInputVerdierIDOM() i ordre-detalj.js, funnet 2026-10-22).
  if (typeof oppdaterVektInputVerdierIDOM === 'function') oppdaterVektInputVerdierIDOM(o);

  return { geometri, P, P1, P2, M, M1, M2, justertP, justertVogntog, beregning };
}

// De 5 dokumentnavn-prefiksene automatikken selv genererer - brukt til å identifisere
// (og evt. fjerne igjen) tidligere auto-genererte Vegvesen-dokumenter uten å røre
// manuelt opplastede dokumenter med andre navn. Samme rekkefølge som vegvesenSkrivUt().
const VEGVESEN_DOKUMENTTYPER = ['Egenerklæring-', 'Vektfordeling-', 'Fabrikantattest-', 'Melding om registrering-', 'Kjøretøyliste-'];

// Fjerner tidligere auto-genererte Vegvesen-dokumenter fra en ordre (og eventuelle
// søsken-ordre i samme flåte som deler dem, samme fjerningsmønster som slettDokument()
// i ordre-diverse.js) - kalt fra sfOmbygging() når nyttKjoretoy ELLER bruktKjoretoy skrus
// AV. Uten dette blir tidligere genererte dokumenter stående og se gyldige ut for en
// kategori ordren ikke lenger tilhører (funnet via en ekte ordre 2026-09-23 - en "Brukt
// Kjøretøy"-ordre som fortsatt viste "Nytt Kjøretøy"-papirer generert før kategorien ble
// rettet). Renser IKKE bare fordi man bytter FRA nytt TIL brukt (eller omvendt) - kun
// hvis INGEN av de to kategoriene lenger er aktuelle (fingerprinten i
// vegvesenAutoGenererHvisKomplett fanger opp selve kategoribyttet og regenererer med
// riktig innhold automatisk).
// Sjekker kilde.ombygging (primær hvis flåte, ellers ordren selv) - samme kilde som
// avgjør om automatikken genererer i utgangspunktet (se vegvesenAutoGenererHvisKomplett)
// - rører ingenting hvis det er et SEKUNDÆRKJØRETØY i flåten som fikk sin egen,
// funksjonsløse nyttKjoretoy/bruktKjoretoy-hake endret, ikke den som faktisk styrer
// generering.
async function vegvesenFjernGenererteDokumenterHvisIkkeLengerAktuelt(o) {
  const kontekst = vegvesenFlateKontext(o);
  const kilde = kontekst ? kontekst.primaer : o;
  if (kilde.ombygging?.nyttKjoretoy || kilde.ombygging?.bruktKjoretoy) return;

  const gamle = (o.dokumenter || []).filter(d => VEGVESEN_DOKUMENTTYPER.some(p => d.navn.startsWith(p)));
  if (!gamle.length) return;

  // Samme rotårsak-fiks som vegvesenGenererOgLagre (se kommentaren der) - denne løkken gjør
  // også flere separate lagringer til "ordrer" etter hverandre, så uten denne markeringen
  // kan et forsinket Realtime-ekko fra en TIDLIGERE fjerning overskrive dokumentlisten
  // lokalt og la et dokument se ut som det fortsatt finnes, selv om filen allerede er
  // slettet fra Storage (funnet 2026-10-14).
  const malOrdreIder = kontekst ? kontekst.medlemmer.map(m => m.id) : [o.id];
  malOrdreIder.forEach(id => ignorerRealtimeFor.add(id));
  setTimeout(() => malOrdreIder.forEach(id => ignorerRealtimeFor.delete(id)), 10000);
  dokumentTapBevisst(malOrdreIder, gamle.length, 60); // diagnostikk i core.js: alle genererte dokumenter fjernes med vilje her

  // Fjerning av hver dokumentlinje går nå via den atomiske oppdater_ordre_dokument()-
  // funksjonen (p_dokument=null = slett), én gang PER berørt ordre - samme radlås som
  // beskytter vegvesenLagreGenerertDokument() (se migrasjonen 20261022130000) i stedet for
  // den tidligere "les hele lista lokalt, filtrer, skriv hele lista tilbake"-formen, som
  // hadde nøyaktig samme kappløpsrisiko som den allerede bekreftede 2026-10-22-hendelsen
  // (funnet i full gjennomgang samme dag).
  for (const dok of gamle) {
    const beroerte = kontekst
      ? kontekst.medlemmer.filter(m => (m.dokumenter||[]).some(d => d.navn===dok.navn && d.url===dok.url))
      : [o];
    if (db && dok.url) {
      const filnavn = dok.url.split('/ordre-dokumenter/')[1];
      if (filnavn) await db.storage.from('ordre-dokumenter').remove([filnavn]);
    }
    for (const m of beroerte) {
      if (db) {
        const { data, error } = await db.rpc('oppdater_ordre_dokument', { p_ordre_id: m.id, p_navn: dok.navn, p_dokument: null });
        if (error) { console.error('Dokument-fjerning feilet:', error.message); continue; }
        m.dokumenter = data?.dokumenter ?? [];
      } else {
        m.dokumenter = (m.dokumenter||[]).filter(d => !(d.navn===dok.navn && d.url===dok.url));
      }
      logChange(m, 'Fjernet utdatert Vegvesen-dokument (verken Nytt eller Brukt Kjøretøy lenger valgt): ' + dok.navn);
      const listEl = document.getElementById('dokumenterListe_' + m.id);
      if (listEl) listEl.innerHTML = dokumenterListeHTML(m);
    }
  }

  // Nullstiller fingerprint slik at automatikken regenererer helt friskt igjen hvis
  // "Nytt Kjøretøy" hukes av på nytt senere, i stedet for å tro alt fortsatt stemmer.
  kilde.vegvesenFingerprint = null;
  if (db) db.from('ordrer').update({vegvesen_fingerprint:null}).eq('id', kilde.id)
    .then(r=>{if(r.error) console.error('Nullstilling av fingerprint feilet:', r.error.message);});
  if (kontekst) {
    kontekst.flate.vegvesenFingerprint = null;
    ignorerRealtimeFlate.add(kontekst.flate.id);
    setTimeout(()=>ignorerRealtimeFlate.delete(kontekst.flate.id), 10000);
    if (db) db.from('flater').update({vegvesen_fingerprint:null}).eq('id', kontekst.flate.id)
      .then(r=>{if(r.error) console.error('Nullstilling av flåte-fingerprint feilet:', r.error.message);});
  }
  planleggLocalSpeiling();
  visToast(`Fjernet ${gamle.length} utdatert${gamle.length===1?'':'e'} Vegvesen-dokument${gamle.length===1?'':'er'} siden verken Nytt eller Brukt Kjøretøy lenger er valgt`, 'ok');
}

// ── Lagring i ordrens dokument-mappe ────────────────────────────────────────
// Samme lagringsmekanikk (bucket, samme-filnavn-erstatter-forrige-versjon) som
// lastOppDokument() i ordre-diverse.js bruker for manuelt opplastede filer - her bare
// fra genererte PDF-byte i stedet for en fil valgt i en input.
// Returnerer true/false for om dokumentet faktisk endte opp trygt lagret i databasen -
// kalleren (vegvesenGenererOgLagre) bruker dette til å avgjøre om genereringen som helhet
// faktisk lyktes (bekreftet av Henrik 2026-10-01: en ordre hadde en lagret fingerprint
// som om alt var i orden, men TOMT dokumenter-felt i databasen - selve PDF-opplastingen
// til Storage lyktes, men den etterfølgende lagringen av selve dokumentlisten på ordren
// feilet stille i bakgrunnen (fire-and-forget .then(), aldri awaitet) uten at noe fanget
// det opp eller hindret fingerprinten i å bli lagret som om alt var ferdig).
async function vegvesenLagreGenerertDokument(ordreId, filnavn, pdfBytes) {
  const o = S.ordrer.find(x => x.id === ordreId); if (!o) return false;
  if (!db) { visToast('Ikke koblet til Supabase'); return false; }
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const tryggNavn = filnavn.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9.\-]/g, '_');
  const lagringsnavn = `${ordreId}/${Date.now()}_${tryggNavn}`;
  const { error } = await db.storage.from('ordre-dokumenter').upload(lagringsnavn, blob, { contentType: 'application/pdf', cacheControl: '31536000' });
  if (error) { visToast('Feil ved lagring av ' + filnavn + ': ' + error.message); return false; }
  const { data } = db.storage.from('ordre-dokumenter').getPublicUrl(lagringsnavn);
  const nyttDok = { navn: filnavn, url: data.publicUrl, lastetOppAv: me?.navn || 'Automatisk', dato: new Date().toISOString() };
  // Selve les-endre-skriv-steget på dokumenter-lista skjer nå ATOMISK i databasen
  // (oppdater_ordre_dokument, se migrasjonen 20261022120000) i stedet for her i
  // nettleseren. Tidligere leste denne funksjonen o.dokumenter FRA NETTLESERENS EGET
  // MINNE, la til/erstattet én linje, og skrev hele lista tilbake - et klassisk
  // les-endre-skriv-kappløp. Reell, bekreftet hendelse 2026-10-22: to ansatte genererte
  // Vegvesen-dokumenter på samme ordre ~40 sekunder fra hverandre, og den som lagret SIST
  // overskrev hele lista med sin egen (eldre) kopi - kun ÉN av fire dokumentlinjer overlevde,
  // og selve PDF-filen den pekte til var i tillegg allerede slettet som "gammel versjon" av
  // den andre, tapte skrivingen. Databasefunksjonen radlåser ordren til den er ferdig, slik
  // at et overlappende kall fra en annen ansatt/nettleser venter og ser den OPPDATERTE
  // lista før det legger til sin egen linje - uavhengig av hvor lenge PDF-generering/
  // opplasting tar.
  const { data: rpcData, error: dbError } = await db.rpc('oppdater_ordre_dokument', { p_ordre_id: ordreId, p_navn: filnavn, p_dokument: nyttDok });
  if (dbError) { visToast('Kunne ikke lagre dokumentlisten for ' + filnavn + ': ' + dbError.message); return false; }
  const forrige = rpcData?.forrige || null;
  o.dokumenter = rpcData?.dokumenter || [...(o.dokumenter || []), nyttDok];
  merkLokalOrdreEndring(ordreId);
  dokLogg('dok_lagre', {id: ordreId, antall: o.dokumenter.length});
  if (forrige?.url) {
    const gammeltFilnavn = forrige.url.split('/ordre-dokumenter/')[1];
    // Feil her ble tidligere ikke sjekket i det hele tatt - en mislykket sletting (f.eks.
    // RLS-avvist fordi innlogget ansatt ikke er admin/godkjenner, se storage-policyen
    // "dokumenter_sletting") forsvant sporløst, og gamle PDF-er hopet seg opp i storage uten
    // at noen fikk vite det. Den nye referansen i dokumenter-lista er uansett allerede trygt
    // lagret over - dette er bare opprydding av den gamle filen, så en feil her skal logges,
    // ikke avbryte funksjonen.
    if (gammeltFilnavn) {
      const { error: sletteFeil } = await db.storage.from('ordre-dokumenter').remove([gammeltFilnavn]);
      if (sletteFeil) console.error('Kunne ikke slette gammel versjon av ' + filnavn + ':', sletteFeil.message);
    }
    logChange(o, 'Erstattet dokument med ny versjon: ' + filnavn);
  } else {
    logChange(o, 'Generert dokument: ' + filnavn);
  }
  await vegvesenFjernAndreVersjonerAvType([ordreId], filnavn);
  planleggLocalSpeiling();
  const listEl = document.getElementById('dokumenterListe_' + ordreId);
  if (listEl) listEl.innerHTML = dokumenterListeHTML(o);
  return true;
}

// Et Vegvesen-dokument heter "<type>-<chassis eller flåtenummer>.pdf", og nøkkelen kan endre
// seg: flåtenummeret er et fritt redigerbart navn, og en bil kan flyttes inn i/ut av en flåte.
// Lagringen erstatter bare en linje med SAMME navn, så et nytt navn ga et ekstra sett ved
// siden av det gamle (reell hendelse 2026-11-02: flåte 26 omdøpt til 25 ga både "-26" og
// "-25" på alle fire ordrene, og "Skriv ut" tok første treff = det gamle settet). Kalles etter
// at et nytt dokument er lagret: fjerner andre linjer av SAMME type med et annet navn fra
// disse ordrene. Filen i Storage slettes bare hvis ingen annen ordre (utenfor ordreIder, f.eks.
// en bil som er flyttet ut av flåten) fortsatt peker på den. Feil logges, avbryter ikke -
// det nye dokumentet er allerede trygt lagret.
async function vegvesenFjernAndreVersjonerAvType(ordreIder, filnavn) {
  const prefiks = VEGVESEN_DOKUMENTTYPER.find(p => filnavn.startsWith(p));
  if (!prefiks || !db) return;
  const utdaterte = [];
  for (const id of ordreIder) {
    const o = S.ordrer.find(x => x.id === id); if (!o) continue;
    (o.dokumenter || []).filter(d => d.navn !== filnavn && d.navn.startsWith(prefiks)).forEach(dok => utdaterte.push({ o, dok }));
  }
  if (!utdaterte.length) return;
  dokumentTapBevisst(ordreIder, utdaterte.length); // diagnostikk i core.js: disse fjernes med vilje
  const urlFeilet = new Set();
  const urlFjernet = new Set();
  for (const { o, dok } of utdaterte) {
    const { data, error } = await db.rpc('oppdater_ordre_dokument', { p_ordre_id: o.id, p_navn: dok.navn, p_dokument: null });
    if (error) { console.error('Kunne ikke fjerne utdatert versjon av ' + dok.navn + ':', error.message); if (dok.url) urlFeilet.add(dok.url); continue; }
    o.dokumenter = data?.dokumenter ?? o.dokumenter;
    if (dok.url) urlFjernet.add(dok.url);
    logChange(o, 'Fjernet utdatert versjon av dokument (nytt filnavn): ' + dok.navn);
  }
  for (const url of urlFjernet) {
    if (urlFeilet.has(url)) continue;
    const brukesAvAndre = S.ordrer.some(x => !ordreIder.includes(x.id) && (x.dokumenter || []).some(d => d.url === url));
    if (brukesAvAndre) continue;
    const sti = url.split('/ordre-dokumenter/')[1];
    if (!sti) continue;
    const { error } = await db.storage.from('ordre-dokumenter').remove([sti]);
    if (error) console.error('Kunne ikke slette utdatert fil ' + sti + ':', error.message);
  }
}

// Alle genererte dokumentnavn følger mønsteret "<Dokumenttype>-<chassis>.pdf" - eller
// "<Dokumenttype>-<flåtenummer>.pdf" når dokumentet gjelder en hel flåte (se
// vegvesenFlateKontext), siden det da ikke finnes ett enkelt chassisnummer å bruke.
function vegvesenFilnavn(dokumenttype, chassisEllerFlatenummer) {
  return `${dokumenttype}-${chassisEllerFlatenummer || 'UKJENT'}.pdf`;
}

// Løser opp flåte-tilhørighet for en ordre. Returnerer null hvis ordren ikke er i noen
// (aktiv) flåte, ellers {flate, primaer, medlemmer} - primaer er samme kildeordre som
// flate.js allerede henter type/variant/versjon/vekter fra (leggOrdreIFlate/
// settFlatePrimaer), så Vegvesen-dokumentene bruker konsekvent samme kilde som resten
// av appen. medlemmer er ALLE ordre i flåten, inkl. primær, sortert stabilt på chassis.
function vegvesenFlateKontext(o) {
  if (!o.flateId) return null;
  // «Kun ekstrautstyr» (Henrik 2026-11-19): ingen Vegvesen-dokumenter i en kun-ordre. Den er ikke del av en flåtekontekst (ingen kontekst for ordren selv), og en kun-ordre
  // som står i en flåte er ikke medlem (medlemslista under) så flåtens dokumenter aldri legges på den.
  if (o.kunEkstrautstyr === true) return null;
  const flate = (S.flater || []).find(f => f.id === o.flateId);
  if (!flate) return null;
  // Vanlig strengsammenligning (ikke localeCompare) med vilje - chassisnummer/VIN er
  // rent ASCII uten språkspesifikk betydning, og localeCompare() uten eksplisitt locale
  // ga overraskende ikke-alfabetisk rekkefølge for repeterte bokstaver under nb-NO
  // (f.eks. "AAA" > "BBB") - oppdaget i test 2026-09-21.
  const medlemmer = (S.ordrer || []).filter(x => x.flateId === flate.id && x.kunEkstrautstyr !== true).sort((a, b) => {
    const ca = (a.chassis || '').toUpperCase(), cb = (b.chassis || '').toUpperCase();
    return ca < cb ? -1 : ca > cb ? 1 : 0;
  });
  if (!medlemmer.length) return null;
  const primaer = medlemmer.find(x => x.id === flate.primaerOrdreId) || medlemmer[0];
  return { flate, primaer, medlemmer };
}

// Som vegvesenLagreGenerertDokument, men for et dokument som gjelder en hel flåte -
// lastes opp ÉN gang (under den første ordreId-en i lista), men samme offentlige URL
// legges inn i dokumentlisten til ALLE ordrene i flåten (bekreftet av Henrik
// 2026-09-21: skal være synlig uansett hvilken ordre i flåten man åpner). Faller
// tilbake til den vanlige enkelt-ordre-varianten når det bare er én ordreId.
async function vegvesenLagreGenerertDokumentFlere(ordreIder, filnavn, pdfBytes) {
  if (ordreIder.length === 1) return vegvesenLagreGenerertDokument(ordreIder[0], filnavn, pdfBytes);
  if (!db) { visToast('Ikke koblet til Supabase'); return false; }

  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const tryggNavn = filnavn.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9.\-]/g, '_');
  const lagringsnavn = `${ordreIder[0]}/${Date.now()}_${tryggNavn}`;
  const { error } = await db.storage.from('ordre-dokumenter').upload(lagringsnavn, blob, { contentType: 'application/pdf', cacheControl: '31536000' });
  if (error) { visToast('Feil ved lagring av ' + filnavn + ': ' + error.message); return false; }
  const { data } = db.storage.from('ordre-dokumenter').getPublicUrl(lagringsnavn);
  const nyttDok = { navn: filnavn, url: data.publicUrl, lastetOppAv: me?.navn || 'Automatisk', dato: new Date().toISOString() };

  // Samme atomiske databasefunksjon (oppdater_ordre_dokument, se vegvesenLagreGenerertDokument()
  // sin kommentar for selve kappløps-bakgrunnen) - kalt én gang PER ordre i flåten (samme
  // dokument/URL til alle), siden hver ordre-rad radlåses og oppdateres for seg i stedet for
  // én felles batch-upsert som overskrev hele lista basert på nettleserens (potensielt
  // utdaterte) kopi.
  let forrige = null;
  const oppdaterte = [];
  for (const id of ordreIder) {
    const o = S.ordrer.find(x => x.id === id); if (!o) continue;
    const { data: rpcData, error: dbError } = await db.rpc('oppdater_ordre_dokument', { p_ordre_id: id, p_navn: filnavn, p_dokument: nyttDok });
    if (dbError) {
      visToast(`Kunne ikke lagre dokumentlisten (flåte) for ${filnavn} (${o.chassis || id}): ${dbError.message}`);
      return false;
    }
    if (rpcData?.forrige && !forrige) forrige = rpcData.forrige;
    o.dokumenter = rpcData?.dokumenter || [...(o.dokumenter || []), nyttDok];
    merkLokalOrdreEndring(id);
    dokLogg('dok_lagre', {id, antall: o.dokumenter.length});
    logChange(o, 'Generert dokument (flåte): ' + filnavn);
    oppdaterte.push(o);
  }
  if (forrige?.url) {
    const gammeltFilnavn = forrige.url.split('/ordre-dokumenter/')[1];
    // Se tilsvarende kommentar i vegvesenLagreGenerertDokument() - feil her ble tidligere
    // ikke sjekket, og forsvant sporløst i stedet for å logges.
    if (gammeltFilnavn) {
      const { error: sletteFeil } = await db.storage.from('ordre-dokumenter').remove([gammeltFilnavn]);
      if (sletteFeil) console.error('Kunne ikke slette gammel versjon (flåte) av ' + filnavn + ':', sletteFeil.message);
    }
  }
  await vegvesenFjernAndreVersjonerAvType(ordreIder, filnavn);
  planleggLocalSpeiling();
  oppdaterte.forEach(o => {
    const listEl = document.getElementById('dokumenterListe_' + o.id);
    if (listEl) listEl.innerHTML = dokumenterListeHTML(o);
  });
  return true;
}

// Selve genererings-kjernen, delt mellom det manuelle "Regenerer"-trykket og den
// automatiske trigger-funksjonen under. kilde er ordren dataene faktisk hentes fra
// (primærkjøretøyet hvis flåte, ellers ordren selv). kontekst er null for en
// frittstående ordre, ellers {flate, primaer, medlemmer} fra vegvesenFlateKontext.
// Når kontekst finnes deles Egenerklæring/Vektfordeling/Fabrikantattest/Melding om
// registrering for hele flåten (bekreftet av Henrik 2026-09-21 - alle biler i en flåte
// er samme modell), med "Se kjøretøyliste" i stedet for et enkelt chassisnummer, og en
// egen Kjøretøyliste med det faktiske chassisnummeret for hver bil i flåten.
async function vegvesenGenererOgLagre(kilde, kontekst) {
  const visningsOrdre = kontekst ? { ...kilde, chassis: 'Se kjøretøyliste' } : kilde;
  const malOrdreIder = kontekst ? kontekst.medlemmer.map(m => m.id) : [kilde.id];
  // Denne funksjonen gjør FLERE separate lagringer etter hverandre (Egenerklæring, Melding
  // om registrering, Vektfordeling, Fabrikantattest, ev. Kjøretøyliste) - uten denne
  // markeringen kommer Realtime-echoet fra et TIDLIGERE dokument tilbake og overskriver
  // o.dokumenter i S.ordrer[] i sin HELHET (se S.ordrer[i]=dbToOrdre(p.new) i core.js) etter
  // at et SENERE dokument allerede er lagt til lokalt - dokumentet er fortsatt trygt i
  // databasen, men forsvinner fra det lokale objektet "Skriv ut" leser fra, inntil neste
  // reload. Samme rotårsak-mønster som ignorerRealtimeFor andre steder i appen (bedt om av
  // Henrik 2026-10-14: "noen ganger når dokumentene blir laget ferdig ... får jeg ikke
  // skrevet dem ut, sånn at jeg må genere de på nytt").
  malOrdreIder.forEach(id => ignorerRealtimeFor.add(id));
  setTimeout(() => malOrdreIder.forEach(id => ignorerRealtimeFor.delete(id)), 10000);
  const filnavnNokkel = kontekst ? (kontekst.flate.flatenummer || kontekst.flate.id) : (kilde.chassis || 'UKJENT');
  // Generert for ALLE modeller (ikke bare de med mal+geometri, se geometri-sjekken under) -
  // bedt om av Henrik 2026-09-30: "Melding skal brukes på alle nytt kjøretøy på alle
  // modellene", og skjemaet krever uansett ingen modell-spesifikk geometridata. Gjelder nå
  // BÅDE Nytt og Brukt Kjøretøy (til og med 2026-10-08 ble den feilaktig utelatt for Brukt
  // Kjøretøy - se toppkommentaren i filen - Henrik bekreftet at den skal være med på begge).
  // Farge/eier/org.nr varierer per bil i en flåte (ulikt Merke/Modell, som er likt for
  // alle) - viser derfor "Se kjøretøyliste" på disse feltene også, akkurat som Chassis
  // allerede gjorde (bedt om av Henrik 2026-10-01: "skal det være Se kjøretøyliste på
  // farge og navn eier" + "og samme på org.nr over").
  // Ukjent modell (skrivefeil i Merke/Modell, eller en reell modell uten mal ennå) gir i dag
  // en Egenerklæring med en generisk mal i stedet for modellens egen tekst (se kommentaren i
  // genEgenerklaeringPDF) - uten dette varselet ville det skjedd helt stille. Beregnes FØR
  // selve genereringen siden meldingen under skal gjelde uansett hvilken gren som returnerer.
  const kjentModell = !!vegvesenFinnModell(kilde.merke, kilde.modell);
  const modellAdvarsel = kjentModell ? '' : `⚠ Ukjent modell (${kilde.merke || '?'} ${kilde.modell || '?'}) - Egenerklæringen bruker en generisk mal, ikke modellens egen tekst. Sjekk innholdet manuelt før bruk. `;

  const egenerklaeringBytes = await genEgenerklaeringPDF(visningsOrdre);
  const egenerklaeringOk = await vegvesenLagreGenerertDokumentFlere(malOrdreIder, vegvesenFilnavn('Egenerklæring', filnavnNokkel), egenerklaeringBytes);

  const visningsOrdreForMelding = kontekst
    ? { ...visningsOrdre, farge: 'Se kjøretøyliste', kunde: 'Se kjøretøyliste', forhandlerOrgnr: 'Se kjøretøyliste' }
    : visningsOrdre;
  const meldingBytes = await genMeldingOmRegistreringPDF(visningsOrdreForMelding);
  const meldingOk = await vegvesenLagreGenerertDokumentFlere(malOrdreIder, vegvesenFilnavn('Melding om registrering', filnavnNokkel), meldingBytes);
  // Stopper her (i stedet for å fortsette til Vektfordeling/Fabrikantattest) hvis selve
  // lagringen feilet - en 'feil'-status lagrer IKKE fingerprinten hos kalleren, slik at
  // neste forsøk (auto-trigger eller et nytt knappetrykk) prøver på nytt i stedet for å
  // tro jobben er unnagjort (se kommentaren på vegvesenLagreGenerertDokument).
  if (!egenerklaeringOk || !meldingOk) {
    return { status: 'feil', melding: 'Kunne ikke lagre ett eller flere dokumenter - prøv igjen.' };
  }

  // Vektfordeling/Fabrikantattest krever modell-spesifikk geometridata (akselavstand osv,
  // se VEGVESEN_MODELLER) - i motsetning til Egenerklæring/Melding om registrering over,
  // som er identiske uansett modell. Skiller "mangler geometri" (permanent til Henrik/jeg
  // legger inn mal for modellen - se egen status under) fra "mangler vekter" (løses av
  // seg selv når noen fyller inn Vekter-feltene) siden vegvesenAutoGenererHvisKomplett()
  // trenger å vite hvilket for å avgjøre om den skal fortsette å prøve på nytt.
  if (!vegvesenGeometri(kilde.merke, kilde.modell)) {
    return { status: 'delvis_geometri_mangler', melding: `${modellAdvarsel}Egenerklæring og Melding om registrering generert. Ingen mal/geometri lagt inn for ${kilde.merke||'?'} ${kilde.modell||'?'} ennå - Vektfordeling/Fabrikantattest kan ikke genereres.` };
  }
  const resultat = await vegvesenBeregnOgSettEndring(kilde);
  if (!resultat) {
    return { status: 'delvis_vekt_mangler', melding: `${modellAdvarsel}Egenerklæring og Melding om registrering generert. Mangler Vekter (Ved ankomst/Før visning) for Vektfordeling/Fabrikantattest.` };
  }
  const { P1, P2, M, M1, M2, justertP, justertVogntog, geometri: geom } = resultat;
  const { bytes: vektfordelingBytes } = await genVektfordelingPDF(visningsOrdre, justertP, P1, P2, M, M1, M2, geom);
  const vektfordelingOk = await vegvesenLagreGenerertDokumentFlere(malOrdreIder, vegvesenFilnavn('Vektfordeling', filnavnNokkel), vektfordelingBytes);

  const fabrikantattestBytes = await genFabrikantattestPDF(visningsOrdre, justertP, justertVogntog, M);
  const fabrikantattestOk = await vegvesenLagreGenerertDokumentFlere(malOrdreIder, vegvesenFilnavn('Fabrikantattest', filnavnNokkel), fabrikantattestBytes);
  if (!vektfordelingOk || !fabrikantattestOk) {
    return { status: 'feil', melding: 'Kunne ikke lagre ett eller flere dokumenter - prøv igjen.' };
  }

  if (kontekst) {
    const kjoretoylisteBytes = await genKjoretoylistePDF(kontekst.flate, kontekst.primaer, kontekst.medlemmer);
    const kjoretoylisteOk = await vegvesenLagreGenerertDokumentFlere(malOrdreIder, vegvesenFilnavn('Kjøretøyliste', filnavnNokkel), kjoretoylisteBytes);
    if (!kjoretoylisteOk) return { status: 'feil', melding: 'Kunne ikke lagre Kjøretøyliste - prøv igjen.' };
  }

  const dokumentliste = `Egenerklæring, Vektfordeling, Fabrikantattest og Melding om registrering`;
  return { status: 'ok', melding: `${modellAdvarsel}${kontekst ? 'Vegvesen-dokumenter generert og lagret for hele flåten (inkl. Kjøretøyliste)' : `${dokumentliste} generert og lagret`}` };
}

// Manuell knapp - tvinger fram en ny generering uansett om noe faktisk har endret seg
// siden sist (i motsetning til vegvesenAutoGenererHvisKomplett under, som kun kjører
// når fingerprinten er annerledes). Oppdaterer fingerprinten etterpå slik at
// auto-triggeren ikke umiddelbart regenererer på nytt av seg selv.
async function genererVegvesenDokumenter(ordreId) {
  const o = S.ordrer.find(x => x.id === ordreId); if (!o) return;
  const kontekst = vegvesenFlateKontext(o);
  const kilde = kontekst ? kontekst.primaer : o;
  // Samme sperre som vegvesenAutoGenererHvisKomplett - uten denne kunne "tvungen"
  // regenerering via knappen lage Nytt Kjøretøy-utformede dokumenter på en ordre som
  // faktisk er Brukt Kjøretøy (reell bug funnet 2026-09-23: ordre SALEA7BW7T2506245 fikk
  // nye Fabrikantattest/Egenerklæring/Vektfordeling-dokumenter generert via denne knappen
  // TIMER etter at ombygging-kategorien var byttet til Brukt Kjøretøy, siden knappen selv
  // ikke sjekket nyttKjoretoy i det hele tatt - kun auto-triggeren gjorde det). Brukt
  // Kjøretøy lagt til som gyldig kategori 2026-09-23 - genFabrikantattestPDF/
  // genEgenerklaeringPDF slår da om til riktig utforming selv (se erBrukt der).
  if (!kilde.ombygging?.nyttKjoretoy && !kilde.ombygging?.bruktKjoretoy) { visToast('Vegvesen-dokumenter gjelder kun Nytt Kjøretøy- eller Brukt Kjøretøy-ombygginger - denne ordren er ikke det.'); return; }
  // Geometri-sjekken som lå her tidligere er fjernet (bedt om av Henrik 2026-09-30) -
  // manglende mal/geometri for modellen blokkerte FØR genereringen av Egenerklæring og
  // Melding om registrering også, selv om ingen av dem faktisk trenger geometridata (kun
  // Vektfordeling/Fabrikantattest gjør). vegvesenGenererOgLagre() genererer nå det som er
  // mulig og gir en forklarende delvis-melding tilbake i stedet.
  // Samme vegvesenGenererer-sperre som vegvesenAutoGenererHvisKomplett() bruker (se under
  // i filen - deklarert med const, men trygt å referere her siden denne funksjonen uansett
  // først kjører ved et brukerklikk, lenge etter at HELE scriptet er lastet). Uten denne
  // kunne et manuelt klikk på "Generer på nytt" starte SAMTIDIG med en pågående automatisk
  // generering - begge leser da samme (foreldede) o.dokumenter som utgangspunkt, og den som
  // lagrer SIST overskriver den andres akkurat oppdaterte dokumentreferanse med sin egen,
  // eldre kopi. Reell, bekreftet årsak til "Fant ikke dokumentet... lenger (400)"-feilen
  // Henrik meldte 2026-10-12 - et nå slettet dokument endte tilbake i o.dokumenter via
  // nøyaktig denne tapt-oppdatering-racen (bekreftet ved å sammenligne storage.objects mot
  // ordrer.dokumenter direkte i databasen: alle tidligere genererte filer lå fortsatt igjen
  // i storage, mens ordre-raden pekte på en annen, nyere generering - to overlappende kall
  // hadde begge lykkes med å laste opp, men bare det siste DB-skrivet vant).
  const id = kontekst ? 'flate:' + kontekst.flate.id : 'ordre:' + kilde.id;
  if (vegvesenGenererer.has(id)) { visToast('Genererer allerede - vent til det er ferdig før du prøver igjen.'); return; }
  vegvesenGenererer.add(id);
  visToast('Genererer dokumenter...', 'ok');
  try {
    const resultat = await vegvesenGenererOgLagre(kilde, kontekst);
    if (resultat.status === 'feil') { visToast(resultat.melding); return; }
    await vegvesenLagreFingerprint(kilde, kontekst);
    visToast(resultat.melding, 'ok');
  } catch (e) {
    console.error('Feil ved generering av Vegvesen-dokumenter:', e);
    visToast('Feil ved generering: ' + e.message);
  } finally {
    vegvesenGenererer.delete(id);
  }
}

// Sjekker at alt som faktisk trengs for å generere dokumentene er fylt ut på kilde-
// ordren (primærkjøretøyet hvis flåte, ellers ordren selv) - chassis, farge, forhandler
// og alle 6 vektfeltene (Ved ankomst + Før visning for total/for/bak-aksel).
function vegvesenErKomplett(o) {
  const tall = v => parseFloat(String(v || '').replace(',', '.'));
  const vekt = felt => o.vekter?.[felt]?.a && o.vekter?.[felt]?.v && !isNaN(tall(o.vekter[felt].a)) && !isNaN(tall(o.vekter[felt].v));
  return !!(o.chassis && o.farge && o.kunde && o.forhandlerOrgnr && vekt('totalvekt') && vekt('foraksel') && vekt('bakaksel'));
}

// Fingerprint av alt som faktisk påvirker de genererte dokumentene. Endres ett av disse
// feltene skal dokumentene regenereres, ellers ikke - billig strengsammenligning på
// hver render i stedet for å bygge PDF-er på nytt hver gang buildOrdreDetail() kjører.
// For en flåte inngår hele medlemslista (chassis/forhandler/org.nr per bil) også, siden
// Kjøretøylisten skal oppdateres når noen legges til/fjernes fra flåten.
// bruktKjoretoy er MED (nyttKjoretoy trengs ikke i tillegg - kun det ene kan være sant om
// gangen for at auto-triggeren i det hele tatt skal kjøre, se vegvesenAutoGenererHvisKomplett)
// slik at et kategoribytte Nytt<->Brukt alene (uten at noe annet felt endres) fanges opp
// og trigger regenerering med riktig utforming - ellers ville fingerprinten stått uendret
// og automatikken trodd alt fortsatt stemte.
function vegvesenFingerprint(kilde, kontekst) {
  const felt = o => [o.merke, o.modell, o.type, o.variant, o.versjon, o.typegodkjenning, o.chassis, o.farge, o.kunde, o.forhandlerOrgnr, o.egenvektCoc, JSON.stringify(o.vekter), !!o.ombygging?.bruktKjoretoy];
  const deler = felt(kilde);
  // Land Cruiser 250: Hybrid og takluke (sjekklista) endrer egenerklæringen. Legges BARE til når
  // minst én er huket av, så fingerprinten til alle andre ordrer er uendret (ingen masse-
  // regenerering ved utrulling).
  if (/land\s*cruiser\s*250/i.test(`${kilde.merke || ''} ${kilde.modell || ''}`)) {
    const v = landCruiser250Valg(kilde, egenerklaeringVariant(kilde));
    if (v.hybrid || v.takluke) deler.push(`lc250:${v.hybrid ? 'hybrid' : ''}:${v.takluke ? 'takluke' : ''}`);
  }
  if (kontekst) deler.push(kontekst.flate.flatenummer, ...kontekst.medlemmer.map(m => `${m.id}:${m.chassis}:${m.kunde}:${m.forhandlerOrgnr}`));
  return JSON.stringify(deler);
}

// Awaitet (ikke lenger fire-and-forget) av samme grunn som dokument-lagringen over -
// en fingerprint som ser ut til å ha lagret seg selv om DB-skrivingen faktisk feilet,
// ville latt denne fanen tro jobben er gjort (den lokale kopien er jo satt), mens en
// FRISK fane/innlasting fortsatt har den gamle fingerprinten liggende og prøver på nytt -
// ufarlig i seg selv, men villedende at kallerens egen feilhåndtering ikke fikk vite om det.
async function vegvesenLagreFingerprint(kilde, kontekst) {
  const fp = vegvesenFingerprint(kilde, kontekst);
  if (kontekst) {
    kontekst.flate.vegvesenFingerprint = fp;
    ignorerRealtimeFlate.add(kontekst.flate.id);
    setTimeout(()=>ignorerRealtimeFlate.delete(kontekst.flate.id), 10000);
    if (db) {
      const { error } = await db.from('flater').update({ vegvesen_fingerprint: fp }).eq('id', kontekst.flate.id);
      if (error) console.error('Flåte-fingerprint feilet:', error.message);
    }
  } else {
    kilde.vegvesenFingerprint = fp;
    ignorerRealtimeFor.add(kilde.id);
    setTimeout(()=>ignorerRealtimeFor.delete(kilde.id), 10000);
    if (db) {
      const { error } = await db.from('ordrer').update({ vegvesen_fingerprint: fp }).eq('id', kilde.id);
      if (error) console.error('Vegvesen-fingerprint feilet:', error.message);
    }
  }
}

// Ordre/flåte-id-er med en genererings-jobb i gang akkurat nå - unngår at flere raske
// re-render-kall (f.eks. Realtime-echo) starter samme jobb dobbelt før fingerprinten
// er lagret. Samme mønster som ignorerRealtimeFor andre steder i appen.
const vegvesenGenererer = new Set();

// Selvhelbredende auto-trigger - kalt fra buildOrdreDetail() på hver render (se
// ordre-detalj.js). Genererer automatisk Vegvesen-dokumentene så snart alt nødvendig
// er fylt ut, og regenererer hvis noe som påvirker dem endres etterpå. Bekreftet av
// Henrik 2026-09-21: automatikk fremfor manuell knapp, men brukeren må selv trykke
// "Skriv ut" siden nettlesere ikke kan skrive ut helt stille uten et brukerklikk.
async function vegvesenAutoGenererHvisKomplett(o) {
  if (o && o.kunEkstrautstyr === true) return; // «Kun ekstrautstyr» (Henrik 2026-11-19): ingen dokumenter i ordren, så ingenting genereres og legges på den
  // Sjekker kilde.ombygging (primær hvis flåte), IKKE o.ombygging direkte - flate.js
  // kopierer kun type/variant/versjon/vekter fra primær til resten av flåten, ikke
  // ombygging-flaggene, så et sekundærkjøretøy kan mangle nyttKjoretoy=true på seg
  // selv selv om flåten faktisk skal ha Vegvesen-dokumenter (funnet i test 2026-09-21).
  // Brukt Kjøretøy lagt til som gyldig kategori 2026-09-23 (se vegvesenGenererOgLagre/
  // genFabrikantattestPDF/genEgenerklaeringPDF for hvordan innholdet faktisk avviker).
  const kontekst = vegvesenFlateKontext(o);
  const kilde = kontekst ? kontekst.primaer : o;
  if (!kilde.ombygging?.nyttKjoretoy && !kilde.ombygging?.bruktKjoretoy) return;
  // Geometri-sjekken som lå her tidligere er fjernet (bedt om av Henrik 2026-09-30: se
  // vegvesenGenererOgLagre() sin kommentar om Egenerklæring/Melding om registrering) -
  // fingerprint-lagringen under skiller nå på om resultatet var 'delvis_geometri_mangler'
  // (permanent til geometri legges inn - lagres likevel, ellers ville denne prøvd på nytt
  // for alltid) eller 'delvis_vekt_mangler' (løses av seg selv - lagres bevisst IKKE).
  if (!vegvesenErKomplett(kilde)) return;

  const id = kontekst ? 'flate:' + kontekst.flate.id : 'ordre:' + kilde.id;
  if (vegvesenGenererer.has(id)) return;
  const fp = vegvesenFingerprint(kilde, kontekst);
  const lagretFp = kontekst ? kontekst.flate.vegvesenFingerprint : kilde.vegvesenFingerprint;
  if (fp === lagretFp) return;

  vegvesenGenererer.add(id);
  try {
    const resultat = await vegvesenGenererOgLagre(kilde, kontekst);
    if (resultat.status === 'ok' || resultat.status === 'delvis_geometri_mangler') {
      // 'delvis_geometri_mangler' lagres også - modellen mangler mal/geometri, noe som
      // ikke løser seg av at brukeren fyller ut mer på ordren, så det er ikke noe vits i
      // å prøve på nytt ved hver eneste render (det ville regenerert og lagret
      // Egenerklæring/Melding om registrering på nytt kontinuerlig, se advarselen under).
      await vegvesenLagreFingerprint(kilde, kontekst);
      if (resultat.status === 'ok') {
        visToast('📄 Vegvesen-dokumenter generert automatisk' + (kontekst ? ' for hele flåten' : '') + ' - husk å skrive ut', 'ok');
      } else {
        visToast('📄 ' + resultat.melding + ' - husk å skrive ut', 'ok');
      }
    } else if (resultat.status === 'feil') {
      // Lagrer bevisst IKKE fingerprinten - neste render prøver automatisk på nytt.
      // Ingen toast her (ville spammet brukeren på hver mislykkede stille bakgrunns-
      // retry) - men logget til konsollen for feilsøking.
      console.error('Automatisk generering av Vegvesen-dokumenter: ' + resultat.melding);
    }
    // status 'delvis_vekt_mangler' lagrer bevisst IKKE fingerprinten - da prøver
    // auto-triggeren på nytt neste gang noe endres, helt til vektene også er fylt ut.
  } catch (e) {
    console.error('Automatisk generering av Vegvesen-dokumenter feilet:', e);
  } finally {
    vegvesenGenererer.delete(id);
  }
}

// Slår sammen de genererte Vegvesen-PDF-ene (i lesbar rekkefølge) til ett dokument og
// åpner det i en ny fane med utskriftsdialogen klar - nettlesere krever uansett at
// brukeren selv klikker i den dialogen, det finnes ingen helt stille utskrift.
//
// window.open() MÅ kalles synkront, FØR noen "await" i det hele tatt (bekreftet av Henrik
// 2026-10-01: "får ikke skrevet ut dokumentene") - henting av flere PDF-er fra Supabase
// Storage tar reell tid, og moderne nettlesere trekker tilbake lov til å åpne en ny fane
// (popup-blokkering) så snart klikket sitt "ferske brukerhandling"-vindu har rukket å gå
// ut før window.open() faktisk kjører. Løsningen er å åpne fanen med en gang (med en enkel
// "laster"-melding), og heller navigere DEN samme fanen til PDF-en når den er ferdig
// sammenslått - fanen er allerede åpen innen noe asynkront skjer, så den blokkeres aldri.
async function vegvesenSkrivUt(ordreId) {
  const o = S.ordrer.find(x => x.id === ordreId); if (!o) return;
  const kontekst = vegvesenFlateKontext(o);
  const kildeDok = (kontekst ? kontekst.primaer : o).dokumenter || [];
  const REKKEFOLGE = ['Egenerklæring-', 'Vektfordeling-', 'Fabrikantattest-', 'Melding om registrering-', 'Kjøretøyliste-'];
  // Nyeste per type (ikke første treff): har en ordre to sett (f.eks. etter at flåtenummeret
  // ble endret, før opprydding) skal det siste genererte skrives ut, ikke det eldste.
  const nyeste = p => kildeDok.filter(d => d.navn.startsWith(p)).sort((a, b) => String(b.dato || '').localeCompare(String(a.dato || '')))[0];
  const relevante = REKKEFOLGE.map(nyeste).filter(Boolean);
  if (!relevante.length) { visToast('Ingen Vegvesen-dokumenter å skrive ut ennå'); return; }

  const vindu = window.open('', '_blank');
  if (!vindu) { visToast('Kunne ikke åpne utskriftsvindu - sjekk om popup ble blokkert'); return; }
  vindu.document.write('<p style="font:14px sans-serif;padding:20px">Henter dokumenter for utskrift …</p>');

  visToast('Henter dokumenter for utskrift...', 'ok');
  try {
    const { PDFDocument } = PDFLib;
    const samlet = await PDFDocument.create();
    for (const d of relevante) {
      const res = await filHent(d.url);
      // Uten denne sjekken ga en død/slettet lagringslenke en kryptisk "No PDF header
      // found"-feil fra pdf-lib lenger ned (Supabase Storage sitt 404-svar - vanlig JSON/
      // tekst, ikke PDF-bytes - ble forsøkt tolket som en PDF-fil). Navngir nå hvilket
      // dokument som faktisk feilet, i stedet for en generisk parse-feil uten kontekst.
      if (!res.ok) throw new Error(`Fant ikke dokumentet "${d.navn}" lenger (${res.status}) - prøv å generere Vegvesen-dokumentene på nytt`);
      const bytes = await res.arrayBuffer();
      const kildedoc = await PDFDocument.load(bytes);
      const sider = await samlet.copyPages(kildedoc, kildedoc.getPageIndices());
      sider.forEach(s => samlet.addPage(s));
    }
    const ferdig = await samlet.save();
    const url = URL.createObjectURL(new Blob([ferdig], { type: 'application/pdf' }));
    vindu.onload = () => vindu.print();
    vindu.location.href = url;
  } catch (e) {
    console.error('Feil ved sammenslåing/utskrift av Vegvesen-dokumenter:', e);
    visToast('Feil ved utskrift: ' + e.message);
    vindu.close();
  }
}
