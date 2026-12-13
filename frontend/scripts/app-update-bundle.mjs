// Prépare une mise à jour à distance des écrans de l'app mobile (Capgo auto-hébergé).
// À lancer après `vite build` (et avant `npx cap sync` pour un nouvel AAB) :
//   node scripts/app-update-bundle.mjs [--min-native 1.0.1] [--native 1.0.1]
// --native X : ces écrans sont ceux embarqués dans l'AAB de version X (évite
//   que les téléphones avec cet AAB re-téléchargent ce qu'ils ont déjà).
// Produit dans ../app-update/ :
//   procura-web-<version>.zip  (contenu de build/, index.html à la racine)
//   manifest.json              ({version, file, checksum (SHA-256), min_native})
// Puis on copie ces deux fichiers dans media/app-updates/ sur le serveur.
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'fs';
import { join, resolve } from 'path';

const BUILD = resolve('build');
const OUT = resolve('..', 'app-update');
if (!existsSync(join(BUILD, 'index.html'))) {
  console.error('build/index.html absent : lancez d\'abord npm run build');
  process.exit(1);
}
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : def;
};
// Version croissante et lisible : 1.AAMMJJ.HHMM (comparée numériquement côté serveur).
const d = new Date();
const p2 = (n) => String(n).padStart(2, '0');
const version = `1.${String(d.getFullYear()).slice(2)}${p2(d.getMonth() + 1)}${p2(d.getDate())}.${d.getHours() * 100 + d.getMinutes()}`;
const minNative = arg('--min-native', '1.0.1');

writeFileSync(join(BUILD, 'app-version.json'), JSON.stringify({ version }) + '\n');
mkdirSync(OUT, { recursive: true });
const file = `procura-web-${version}.zip`;
const zipPath = join(OUT, file);
rmSync(zipPath, { force: true });
// tar (bsdtar, présent sur Windows 10+ / macOS / Linux) sait écrire un zip.
// Entrées à la racine du zip (index.html, assets/...), sans préfixe « ./ ».
// Sous Windows on force le tar du système (bsdtar) : celui de Git Bash ne fait pas de zip.
const TAR = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const entries = readdirSync(BUILD).filter((f) => f !== '.vite');
execFileSync(TAR, ['-a', '-c', '-f', zipPath, '-C', BUILD, ...entries], { stdio: 'inherit' });
const checksum = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
let builtin = {};
try { builtin = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')).builtin || {}; } catch { /* premier manifeste */ }
const native = arg('--native', null);
if (native) builtin[native] = version;
const manifest = { version, file, checksum, min_native: minNative, builtin };
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Mise à jour prête : ${file} (${(readFileSync(zipPath).length / 1e6).toFixed(1)} Mo), version ${version}`);
