#!/usr/bin/env node
/**
 * Multi-board permissive Apache-2.0/MIT real-hardware fuzz harness.
 * Tests all local `.epcb2` boards plus optional external Apache-2.0/MIT GitHub boards when `--fetch-remote` is passed.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { forgeFixture } from '../dist/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const fetchRemote = process.argv.includes('--fetch-remote');

// Verified permissive Apache-2.0 / MIT real hardware repositories (A5 corpus audit)
const REMOTE_REPOS = [
  { repo: 'linbing-wolf/optochess-v2', license: 'MIT' },
  { repo: 'realRurichan/Ruri-Passport', license: 'MIT' },
  { repo: 'kevin03L/TSX-Link', license: 'MIT' },
  { repo: 'NewbieXvwu/maze-car', license: 'MIT' },
  { repo: 'lemonsana/layout-polish-agent', license: 'MIT' },
];

function findEpcb2Files(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...findEpcb2Files(full));
    else if (e.name.toLowerCase().endsWith('.epcb2') && !e.name.toLowerCase().includes('malformed')) {
      out.push(full);
    }
  }
  return out;
}

const corpusDirs = [path.join(ROOT, 'fixtures')];
const tmpCorpus = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-corpus-'));

if (fetchRemote) {
  console.log(`[Fuzz] Fetching ${REMOTE_REPOS.length} verified MIT real-hardware repos into ${tmpCorpus}...`);
  for (const item of REMOTE_REPOS) {
    const dest = path.join(tmpCorpus, item.repo.replace('/', '__'));
    try {
      execFileSync('git', ['clone', '--depth', '1', `https://github.com/${item.repo}.git`, dest], {
        stdio: 'ignore',
        timeout: 45000,
      });
      corpusDirs.push(dest);
    } catch (err) {
      console.warn(`[WARN] Skipped ${item.repo}: ${err.message}`);
    }
  }
}

const epcbFiles = corpusDirs.flatMap(findEpcb2Files).sort();
console.log(`[Fuzz] Testing ${epcbFiles.length} real .epcb2 boards...\n`);

const outBase = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-fuzz-out-'));
let passed = 0;
let failed = 0;

try {
  for (const file of epcbFiles) {
    const label = file.includes(ROOT) ? path.relative(ROOT, file) : path.relative(tmpCorpus, file);
    const t0 = Date.now();
    try {
      const res = forgeFixture({
        inputPath: file,
        outputDir: path.join(outBase, `run-${passed + failed}`),
        profile: 'bringup',
        side: 'auto',
        pogo: 'P75',
      });
      const dt = Date.now() - t0;
      const ok =
        res.ok &&
        res.verification.roundTripMaxResidualMm <= 0.002 &&
        res.verification.carrierGate.ok &&
        res.verification.guidePlateGate.ok &&
        res.verification.dutPouredLocked;
      if (ok) {
        passed += 1;
        console.log(
          `[PASS] ${label.padEnd(58)} | probes=${String(res.plan.probedNetsCount).padStart(2)}/${String(res.plan.targetNetsCount).padEnd(2)} | routed=${res.layout.routedNets.length}/${res.layout.probes.length} | res=${res.verification.roundTripMaxResidualMm.toFixed(3)}mm | ${dt}ms`,
        );
      } else {
        failed += 1;
        console.error(
          `[FAIL] ${label} | carrierOk=${res.verification.carrierGate.ok} guideOk=${res.verification.guidePlateGate.ok} res=${res.verification.roundTripMaxResidualMm}`,
        );
      }
    } catch (err) {
      failed += 1;
      console.error(`[CRASH] ${label}: ${err.message}`);
    }
  }
} finally {
  fs.rmSync(outBase, { recursive: true, force: true });
  fs.rmSync(tmpCorpus, { recursive: true, force: true });
}

console.log(`\n[Fuzz Summary] Total=${epcbFiles.length} | Pass=${passed} | Fail=${failed}`);
process.exitCode = failed === 0 && passed > 0 ? 0 : 1;
