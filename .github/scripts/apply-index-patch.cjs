// Applies the compact gift-link encoder patch to the checked-in index.html (no network needed).
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const file = path.join(root, 'index.html');
let html = fs.readFileSync(file, 'utf8');
if (html.includes('GIFT_ALPHABET')) { console.log('index.html already patched'); process.exit(0); }
const patch = JSON.parse(fs.readFileSync(path.join(root, '.github/patches/gift-compact.json'), 'utf8'));
for (const block of patch.blocks) {
  if (!html.includes(block.old)) throw new Error('patch anchor missing: ' + block.old.slice(0, 80));
  html = html.replace(block.old, () => block.new);
}
fs.writeFileSync(file, html);
console.log('patched index.html', Buffer.byteLength(html), 'bytes');
