#!/usr/bin/env node
/**
 * Builds the wide store artwork: the App Store product page header (iOS 27)
 * and the Google Play feature graphic. Illustration + headline, no device and
 * no logo: Google advises against both in the feature graphic.
 *
 *   node scripts/store-shots/header.js
 *
 * In:  store-screenshots/header/<lang>.jpeg           illustration, no text
 *      store-screenshots/header/<lang>-app-store.png  same, bird smaller and
 *                                                     closer to the centre
 * Out: store-screenshots/header/store/<store>-<lang>.png
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");

const ROOT = path.resolve(__dirname, "../..");
const DIR = path.join(ROOT, "store-screenshots/header");
const CHROME =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FONT = path.join(
  ROOT,
  "node_modules/expo-dev-menu/android/src/debug/res/font/inter_bold.ttf",
);

// `text` is the headline box; line breaks are explicit because each store has
// a different width left of the bird.
const TARGETS = {
  // Apple crops the header per device and keeps only the safe area:
  // 1646x661 at x 1097, y 493. The headline and the bird's head stay inside.
  "app-store": {
    width: 3840,
    height: 1646,
    art: (lang) => `${lang}-app-store.png`,
    background: "0 0/100% 100%",
    text: { left: 1150, top: 493, height: 661 },
    en: { fontSize: 176, lines: ["Keep", "every bird", "you meet"] },
    ru: { fontSize: 142, lines: ["Сохрани", "каждую", "встречу", "с птицей"] },
  },
  "google-play": {
    width: 1024,
    height: 500,
    art: (lang) => `${lang}.jpeg`,
    background: "-102px 0/auto 100%",
    text: { left: 130, top: 60, height: 360 },
    en: { fontSize: 72, lines: ["Keep", "every bird", "you meet"] },
    ru: { fontSize: 66, lines: ["Сохрани", "каждую", "встречу", "с птицей"] },
  },
};

const url = (file) => pathToFileURL(file).href;

function page(target, lang) {
  const t = TARGETS[target];
  const { fontSize, lines } = t[lang];
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
@font-face{font-family:Inter;font-weight:700;src:url("${url(FONT)}")}
*{box-sizing:border-box;margin:0}
body{width:${t.width}px;height:${t.height}px;overflow:hidden;position:relative;
  background:url("${url(path.join(DIR, t.art(lang)))}") ${t.background} no-repeat}
h1{position:absolute;left:${t.text.left}px;top:${t.text.top}px;height:${t.text.height}px;
  display:flex;flex-direction:column;justify-content:center;white-space:nowrap;
  font:700 ${fontSize}px/1.1 Inter;letter-spacing:-.025em;color:#111c2b}
</style><body><h1>${lines.map((l) => `<span>${l}</span>`).join("")}</h1></body></html>`;
}

function build(target, lang, tmp) {
  const t = TARGETS[target];
  // A missing image would render as an empty box, not as an error.
  const art = path.join(DIR, t.art(lang));
  if (!fs.existsSync(art)) throw new Error(`Missing ${art}`);
  const html = path.join(tmp, "page.html");
  const out = path.join(DIR, "store", `${target}-${lang}.png`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(html, page(target, lang));
  fs.rmSync(out, { force: true });
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--force-color-profile=srgb",
      `--user-data-dir=${path.join(tmp, "profile")}`,
      `--window-size=${t.width},${t.height}`,
      `--screenshot=${out}`,
      url(html),
    ],
    { stdio: "ignore", timeout: 60000 },
  );
  const png = fs.readFileSync(out);
  const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
  // IHDR colour type 2 is RGB; both stores reject an alpha channel (6).
  if (size !== `${t.width}x${t.height}` || png[25] !== 2) {
    throw new Error(`${out}: got ${size}, colour type ${png[25]}`);
  }
  console.log(
    `${path.relative(ROOT, out)}  ${size}  ${(png.length / 1e6).toFixed(1)} MB`,
  );
}

for (const file of [CHROME, FONT]) {
  if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "store-header-"));
try {
  for (const target of Object.keys(TARGETS)) {
    for (const lang of ["en", "ru"]) build(target, lang, tmp);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
