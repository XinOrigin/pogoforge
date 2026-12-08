#!/usr/bin/env node
/**
 * Build a spec-compliant EasyEDA / JLCEDA Pro `.eext` extension package
 * (`dist/pogoforge-lceda-extension.eext`) reusing the pure-JS PogoForge core.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, zipSync } from 'fflate';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const EXT_DIST_JS = path.join(EXT_DIR, 'dist/index.js');
const OUT_EEXT = path.join(ROOT, 'dist/pogoforge-lceda-extension.eext');

fs.mkdirSync(path.dirname(EXT_DIST_JS), { recursive: true });
fs.mkdirSync(path.dirname(OUT_EEXT), { recursive: true });

// Bundle extension/src/index.ts using the official EasyEDA Pro SDK IIFE global export contract
execFileSync(
  path.join(ROOT, 'node_modules/.bin/esbuild'),
  [
    path.join(EXT_DIR, 'src/index.ts'),
    '--bundle',
    '--platform=browser',
    '--format=iife',
    '--global-name=edaEsbuildExportName',
    '--minify',
    '--target=es2020',
    `--outfile=${EXT_DIST_JS}`,
  ],
  { cwd: ROOT, stdio: 'inherit' },
);

const manifestText = fs.readFileSync(path.join(EXT_DIR, 'extension.json'), 'utf8');
const manifest = JSON.parse(manifestText);
if (!manifest.name || !manifest.entry || !manifest.headerMenus?.pcb) {
  throw new Error('Invalid extension.json manifest');
}

const files = {
  'extension.json': fs.readFileSync(path.join(EXT_DIR, 'extension.json')),
  'dist/index.js': fs.readFileSync(EXT_DIST_JS),
  'iframe/workbench.html': fs.readFileSync(path.join(EXT_DIR, 'iframe/workbench.html')),
  'README.md': fs.readFileSync(path.join(EXT_DIR, 'README.md')),
  'LICENSE': fs.readFileSync(path.join(ROOT, 'LICENSE')),
};

const zipped = zipSync(files, { level: 6 });
fs.writeFileSync(OUT_EEXT, zipped);

// Verify packaged .eext archive round-trips cleanly
const verifyEntries = Object.keys(unzipSync(fs.readFileSync(OUT_EEXT))).sort();
console.log(
  `[build:eext] Built ${OUT_EEXT} (${(zipped.length / 1024).toFixed(1)} KB) containing: ${verifyEntries.join(', ')}`,
);
