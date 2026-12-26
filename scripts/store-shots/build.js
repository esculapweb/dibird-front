#!/usr/bin/env node
/**
 * Builds the framed store screenshots: background + headline + device frame
 * around the untouched raw capture. Rendered by headless Chrome, so the UI in
 * the frame is always the real one — an image model redraws the text in it.
 *
 *   node scripts/store-shots/build.js [device] [lang] [frame]
 *   node scripts/store-shots/build.js ipad-13 ru 06
 *
 * In:  store-screenshots/<device>/<lang>/NN-name.png      raw capture
 *      store-screenshots/backgrounds/<device>/NN-name.png  plants, no text
 * Out: store-screenshots/<device>/<lang>/store/NN-name.png
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const captions = require("./captions.json");

const ROOT = path.resolve(__dirname, "../..");
const SHOTS = path.join(ROOT, "store-screenshots");
const CHROME =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FONT = path.join(
  ROOT,
  "node_modules/expo-dev-menu/android/src/debug/res/font/inter_bold.ttf",
);
const ICON = path.join(ROOT, "assets/icon.png");

// `width`/`height` are the sizes the stores accept. The screen in the frame
// keeps the proportions of the capture itself: an Android capture is 20:9,
// taller than its 9:16 store file.
const DEVICES = {
  "iphone-6.9": {
    width: 1320,
    height: 2868,
    screenWidth: 956,
    bezel: 24,
    radius: 128,
    bottom: 64,
    fontSize: 94,
    // Wide side margins keep the headline off the plants in the corners.
    sidePadding: 220,
    logo: 100,
    camera: "island",
  },
  "ipad-13": {
    width: 2064,
    height: 2752,
    screenWidth: 1500,
    bezel: 44,
    radius: 44,
    bottom: 56,
    fontSize: 124,
    sidePadding: 124,
    logo: 116,
    camera: "none",
  },
  "android-phone": {
    width: 1080,
    height: 1920,
    screenWidth: 650,
    bezel: 16,
    radius: 60,
    bottom: 40,
    fontSize: 74,
    sidePadding: 65,
    logo: 72,
    camera: "hole",
  },
};

const pngSize = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];

const url = (file) => pathToFileURL(file).href;

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Keeps short Russian words and the dash from hanging at a line end/start.
const glue = (text) =>
  text
    .replace(/(^|\s)([а-яё]{1,2}) /gi, "$1$2\u00a0")
    .replace(/ —/g, "\u00a0—");

function page(device, lang, frame) {
  const d = DEVICES[device];
  const capture = path.join(SHOTS, device, lang, `${frame}.png`);
  const [captureWidth, captureHeight] = pngSize(fs.readFileSync(capture));
  const screenHeight = Math.round(
    (d.screenWidth * captureHeight) / captureWidth,
  );
  const frameHeight = screenHeight + 2 * d.bezel;
  const headerHeight = d.height - d.bottom - frameHeight;
  const cameras = {
    island: `width:${d.screenWidth * 0.285}px;height:${d.screenWidth * 0.084}px;top:${d.screenWidth * 0.032}px`,
    hole: `width:${d.screenWidth * 0.05}px;height:${d.screenWidth * 0.05}px;top:${d.screenWidth * 0.036}px`,
    none: "display:none",
  };
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
@font-face{font-family:Inter;font-weight:700;src:url("${url(FONT)}")}
*{box-sizing:border-box;margin:0}
body{width:${d.width}px;height:${d.height}px;overflow:hidden;position:relative;
  background:url("${url(path.join(SHOTS, "backgrounds", device, `${frame}.png`))}") 0 0/100% 100%;
  font:700 ${d.fontSize}px/1.12 Inter;color:#111c2b}
header{height:${headerHeight}px;display:flex;flex-direction:column;align-items:center;
  justify-content:center;gap:${d.logo * 0.36}px;padding:0 ${d.sidePadding}px}
.logo{display:flex;align-items:center;gap:.28em;background:#fff;font-size:${d.logo * 0.62}px;
  line-height:1;padding:.32em .6em .32em .4em;border-radius:.6em;box-shadow:0 .1em .5em #1c2b3a26}
.logo img{width:${d.logo * 0.82}px;border-radius:22%}
h1{font-size:1em;text-align:center;text-wrap:balance;letter-spacing:-.025em}
.device{position:absolute;left:50%;transform:translateX(-50%);bottom:${d.bottom}px;
  padding:${d.bezel}px;background:#0b0c0e;border-radius:${d.radius + d.bezel}px;
  box-shadow:0 0 0 ${d.bezel * 0.18}px #565b61,0 ${d.width * 0.012}px ${d.width * 0.035}px #1c2b3a59}
.screen{display:block;width:${d.screenWidth}px;height:${screenHeight}px;border-radius:${d.radius}px}
.camera{position:absolute;left:50%;transform:translateX(-50%);margin-top:${d.bezel}px;
  background:#000;border-radius:999px;${cameras[d.camera]}}
</style><body><header><div class="logo"><img src="${url(ICON)}">dibird</div>
<h1>${escapeHtml(glue(captions[frame][lang]))}</h1></header>
<div class="device"><img class="screen" src="${url(capture)}">
<div class="camera"></div></div></body></html>`;
}

function build(device, lang, frame, tmp) {
  const d = DEVICES[device];
  // A missing image would render as an empty box, not as an error.
  for (const file of [
    path.join(SHOTS, device, lang, `${frame}.png`),
    path.join(SHOTS, "backgrounds", device, `${frame}.png`),
  ]) {
    if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
  }
  const outDir = path.join(SHOTS, device, lang, "store");
  fs.mkdirSync(outDir, { recursive: true });
  const html = path.join(tmp, "page.html");
  const out = path.join(outDir, `${frame}.png`);
  fs.writeFileSync(html, page(device, lang, frame));
  fs.rmSync(out, { force: true });
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--force-color-profile=srgb",
      `--user-data-dir=${path.join(tmp, "profile")}`,
      `--window-size=${d.width},${d.height}`,
      `--screenshot=${out}`,
      url(html),
    ],
    { stdio: "ignore", timeout: 60000 },
  );
  const png = fs.readFileSync(out);
  const size = pngSize(png).join("x");
  // IHDR colour type 2 is RGB; both stores reject an alpha channel (6).
  if (size !== `${d.width}x${d.height}` || png[25] !== 2) {
    throw new Error(`${out}: got ${size}, colour type ${png[25]}`);
  }
  console.log(
    `${path.relative(ROOT, out)}  ${size}  ${(png.length / 1e6).toFixed(1)} MB`,
  );
}

const [onlyDevice, onlyLang, onlyFrame] = process.argv.slice(2);
for (const file of [CHROME, FONT, ICON]) {
  if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "store-screenshots-"));
let built = 0;
try {
  for (const device of Object.keys(DEVICES)) {
    for (const lang of ["en", "ru"]) {
      for (const frame of Object.keys(captions)) {
        if (onlyDevice && onlyDevice !== device) continue;
        if (onlyLang && onlyLang !== lang) continue;
        if (onlyFrame && !frame.startsWith(onlyFrame)) continue;
        build(device, lang, frame, tmp);
        built += 1;
      }
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
}
if (!built) throw new Error("Nothing matched the device/lang/frame filter");
console.log(`Built ${built}`);
