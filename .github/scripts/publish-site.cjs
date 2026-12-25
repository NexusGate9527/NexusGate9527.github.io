// Rebuild the GitHub Pages text-asset site from the online mirror.
//   SITE_INDEX_URL  plain-text copy of site-gh/index.html (platform leaves non-HTML assets untouched)
//   MIRROR_BASE     base URL of the dist site, serving webp card assets and woff2 fonts
//   LETTER_FONT_URL optional override URL for the LetterHand woff2 font
//   OUT_DIR         output directory
const fs = require('node:fs');
const path = require('node:path');
const SITE_INDEX_URL = process.env.SITE_INDEX_URL;
const MIRROR_BASE = (process.env.MIRROR_BASE || '').replace(/\/+$/, '');
const OUT_DIR = path.resolve(process.env.OUT_DIR || '.');
if (!SITE_INDEX_URL || !MIRROR_BASE) throw new Error('SITE_INDEX_URL and MIRROR_BASE are required');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function fetchBuffer(url, tries = 6) {
  let lastError;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const response = await fetch(url, {headers: {'User-Agent': 'Mozilla/5.0'}});
      if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + url);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < tries) await sleep(1500 * attempt);
    }
  }
  throw lastError;
}
const safe = value => JSON.stringify(value).replace(/</g, '\\u003c');
const CHUNK = 1.3e6;
const splitEntries = (entries, limit) => { const chunks = []; let cur = [], size = 0; for (const entry of entries) { const len = entry[1].length + 80; if (cur.length && size + len > limit) { chunks.push(cur); cur = []; size = 0; } cur.push(entry); size += len; } if (cur.length) chunks.push(cur); return chunks; };
(async () => {
  const indexText = (await fetchBuffer(SITE_INDEX_URL)).toString('utf8');
  const artMatch = indexText.match(/<script[^>]*\bid="art-data"[^>]*>([\s\S]*?)<\/script>/);
  const seedMatch = indexText.match(/<script[^>]*\bid="card-data"[^>]*>([\s\S]*?)<\/script>/);
  if (!artMatch || !seedMatch) throw new Error('index.html is missing art-data or card-data');
  const art = JSON.parse(artMatch[1]);
  const seed = JSON.parse(seedMatch[1]);
  if (seed.assetMode !== 'text' || !seed.assetPlan) throw new Error('index.html is not a text-asset build');
  const keys = Object.keys(art.files);
  fs.mkdirSync(path.join(OUT_DIR, 'assets/themes'), {recursive: true});
  fs.mkdirSync(path.join(OUT_DIR, 'assets/fonts'), {recursive: true});
  const plan = {themes: {}, fonts: {}};
  for (const id of Object.keys(art.layouts)) {
    const wanted = (seed.assetPlan.themes[id] && seed.assetPlan.themes[id].main) || 1;
    const entries = [];
    for (const key of keys.filter(k => k.startsWith('/assets/cards/' + id + '/'))) {
      const data = await fetchBuffer(MIRROR_BASE + key);
      entries.push([key, 'data:image/webp;base64,' + data.toString('base64')]);
    }
    if (!entries.length) throw new Error('no assets for theme ' + id);
    let chunks = splitEntries(entries, CHUNK);
    if (chunks.length !== wanted) {
      const per = Math.ceil(entries.length / wanted);
      chunks = Array.from({length: wanted}, (_, i) => entries.slice(i * per, (i + 1) * per)).filter(chunk => chunk.length);
      while (chunks.length < wanted) chunks.push([]);
    }
    chunks.forEach((pairs, i) => fs.writeFileSync(path.join(OUT_DIR, 'assets/themes', id + '-' + (i + 1) + '.js'), 'window.__WLArt=Object.assign(window.__WLArt||{},' + safe(Object.fromEntries(pairs)) + ');\n'));
    const coverKey = art.layouts[id].cover, coverPair = entries.find(e => e[0] === coverKey);
    if (!coverPair) throw new Error('missing cover for ' + id);
    fs.writeFileSync(path.join(OUT_DIR, 'assets/themes', id + '-cover.js'), 'window.__WLArt=Object.assign(window.__WLArt||{},' + safe({[coverKey]: coverPair[1]}) + ');\n');
    plan.themes[id] = {main: chunks.length};
  }
  for (const [fileName, family] of [['LongCang-common-l1.woff2', 'LetterHand'], ['PinyonScript-Regular.woff2', 'ChristmasScript']]) {
    const fontUrl = family === 'LetterHand' && process.env.LETTER_FONT_URL ? process.env.LETTER_FONT_URL : MIRROR_BASE + '/assets/fonts/' + fileName;
    const b64 = (await fetchBuffer(fontUrl)).toString('base64');
    const wanted = (seed.assetPlan.fonts && seed.assetPlan.fonts[family]) || 1;
    let parts = [];
    for (let i = 0; i < b64.length; i += CHUNK) parts.push(b64.slice(i, i + CHUNK));
    if (parts.length !== wanted) { const size = Math.ceil(b64.length / wanted); parts = Array.from({length: wanted}, (_, i) => b64.slice(i * size, (i + 1) * size)); }
    parts.forEach((part, i) => fs.writeFileSync(path.join(OUT_DIR, 'assets/fonts', family + '-' + (i + 1) + '.js'), 'window.__WLFontData=window.__WLFontData||{};window.__WLFontData.' + family + '=window.__WLFontData.' + family + '||[];window.__WLFontData.' + family + '[' + i + ']="' + part + '";\n'));
    plan.fonts[family] = parts.length;
  }
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), indexText);
  fs.writeFileSync(path.join(OUT_DIR, 'LICENSE'), (await fetchBuffer(new URL('LICENSE.txt', SITE_INDEX_URL).href)).toString('utf8'));
  fs.writeFileSync(path.join(OUT_DIR, 'THIRD_PARTY_NOTICES.txt'), (await fetchBuffer(MIRROR_BASE + '/THIRD_PARTY_NOTICES.txt')).toString('utf8'));
  fs.writeFileSync(path.join(OUT_DIR, '.nojekyll'), '\n');
  fs.writeFileSync(path.join(OUT_DIR, 'README.md'), '# 冬日来信\n\n纸雕贺卡与圣诞树网页。打开 https://nexusgate9527.github.io/ 使用。\n\n作品来源：Dear You · 冬日来信 — SteinaGate（https://github.com/SteinaGate/dear-you），仅作非商业使用，详见 LICENSE 与 THIRD_PARTY_NOTICES.txt。\n');
  console.log('Rebuilt text-asset site:', JSON.stringify({plan, indexBytes: Buffer.byteLength(indexText)}));
})().catch(error => { console.error(error); process.exit(1); });
