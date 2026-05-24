// Copy non-TS assets (SQL migrations, the boot.js loader) into dist/ so the
// production runtime can find them next to the compiled output.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..');
const src = path.join(pkgRoot, 'src');
const dist = path.join(pkgRoot, 'dist');

function copyTree(from, to, predicate) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from)) {
      copyTree(path.join(from, entry), path.join(to, entry), predicate);
    }
  } else if (predicate(from)) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
}

copyTree(src, dist, (f) => f.endsWith('.sql') || f.endsWith('.js'));
console.log('copy-assets: ok');
