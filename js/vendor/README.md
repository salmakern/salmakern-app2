# js/vendor

Tredjepartsbibliotek som lastes ved behov av `js/lager-hylle.js` (ikke på hver sidelasting). Filene er hentet ferdig bygde og er IKKE endret.

| Fil | Bibliotek | Lisens | Brukt til |
|---|---|---|---|
| `qrcode.js` | qrcode-generator (Kazuhiko Arase, kazuhikoarase/qrcode-generator), hentet 2026-11-03 | MIT (se toppen av filen) | lage QR-koden på hylleetikettene |
| `jsQR.js` | jsQR (cozmo/jsQR), `dist/jsQR.js`, hentet 2026-11-03 | Apache-2.0 | lese QR-koden med kameraet der nettleseren ikke har innebygd `BarcodeDetector` (iPhone, PC) |
| `pdf.min.js` + `pdf.worker.min.js` | pdf.js (mozilla/pdf.js), versjon 3.11.174 fra cdnjs, hentet 2026-12-16 | Apache-2.0 | rendre PDF-sider til `<canvas>` i PDF-verktøyet (`js/pdf-verktoy.js`) — miniatyrer, tegneflate og PDF→bilde |

Oppdatering: bytt filen, kjør `npm test` (`test/lager-hylle.test.js` genererer en QR og leser den tilbake med jsQR) og se at skanningen fortsatt virker i en ekte nettleser. For pdf.js: last opp en PDF i PDF-verktøyet og se at sidene faktisk vises.
