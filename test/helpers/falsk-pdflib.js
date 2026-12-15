// En falsk pdf-lib som LOGGER alt som tegnes (tekst, bilder, linjer, rektangler) i stedet for å lage en ekte PDF. Brukes for å
// sammenligne hva to versjoner av en PDF-generator tegner (test/fabrikantattest-delt.test.js) og for å sjekke innholdet i PDF-ene
// fra «Tester og attester» (test/tester-attester.test.js). Skriftbredden er en enkel tilnærming (0,5 x størrelse per tegn), lik
// for begge versjonene som sammenlignes.
export function lagFalskPdfLib() {
  const logg = [];
  let sider = 0;
  const font = (navn) => ({ navn, widthOfTextAtSize: (t, s) => String(t).length * s * 0.5 });
  const nySide = () => {
    const nr = ++sider;
    return {
      nr,
      getWidth: () => 595.28,
      drawText: (t, o) => logg.push(['tekst', nr, t, round(o.x), round(o.y), o.size, o.font && o.font.navn]),
      drawImage: (img, o) => logg.push(['bilde', nr, img.navn, round(o.x), round(o.y), round(o.width), round(o.height)]),
      drawLine: (o) => logg.push(['linje', nr, round(o.start.x), round(o.start.y), round(o.end.x), round(o.end.y)]),
      drawRectangle: (o) => logg.push(['rekt', nr, round(o.x), round(o.y), round(o.width), round(o.height), o.color ? 'fylt' : 'ramme']),
    };
  };
  const PDFLib = {
    StandardFonts: { Helvetica: 'Helvetica', HelveticaBold: 'Helvetica-Bold' },
    rgb: (r, g, b) => ({ r, g, b }),
    PDFDocument: {
      create: async () => {
        sider = 0;
        let antall = 0;
        return {
          embedFont: async (n) => font(n),
          embedPng: async () => ({ navn: 'png', width: 300, height: 125 }),
          embedJpg: async () => ({ navn: 'jpg', width: 1000, height: 750 }),
          addPage: () => { antall++; return nySide(); },
          getPageCount: () => antall,
          save: async () => new Uint8Array([37, 80, 68, 70]),
        };
      },
    },
  };
  return { PDFLib, logg };
}
function round(n) { return Math.round(n * 100) / 100; }

// Hjelper for «hentet» filer (logo, segl, signatur, bilder): alltid et OK-svar med noen bytes.
export function falskFetch(hentet = []) {
  return async (url) => { hentet.push(String(url)); return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }; };
}
