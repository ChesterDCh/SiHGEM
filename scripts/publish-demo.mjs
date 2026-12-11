/**
 * Publica la demostración estática dentro de demo/.
 *
 * GitHub Pages puede estar configurado para desplegar desde la rama (en cuyo
 * caso serviría el README). Este script compila la web en modo demostración
 * con la base /<repo>/demo/ y copia el resultado a demo/, de modo que
 * https://<usuario>.github.io/<repo>/ muestre el login de SiHGEM.
 *
 * Uso: npm run demo:publish
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.join(root, 'apps', 'web');
const repoName = process.env.PAGES_REPO ?? 'SiHGEM';
const base = `/${repoName}/demo/`;

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
console.log(`Compilando demostración (VITE_BASE=${base})…`);
execSync(`${npm} run build`, {
  cwd: webDir,
  stdio: 'inherit',
  env: { ...process.env, VITE_DEMO_MODE: 'true', VITE_BASE: base },
});

const dist = path.join(webDir, 'dist');
const target = path.join(root, 'demo');
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(dist, target, { recursive: true });
console.log(`Demostración copiada a ${target}`);
