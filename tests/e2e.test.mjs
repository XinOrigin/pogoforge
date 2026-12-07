import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { forgeFixture, parsePcbFile, planFixture, verifyFixture } from '../dist/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLI = path.join(ROOT, 'dist/cli/index.js');
const RA6E2_DIR = path.join(ROOT, 'fixtures/ra6e2');
const CT_DIR = path.join(ROOT, 'fixtures/cybertrack-a4');

function mkTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `pogoforge-${prefix}-`));
}

test('TC1 — Normal 2L Bring-Up Jig (RA6E2-eprj3): 2-board .eprj3, 0.000mm residual, JLCPCB <=100x100, 0 DRC errors', () => {
  const out = mkTmpDir('tc1-ra6e2');
  try {
    const res = forgeFixture({
      inputPath: RA6E2_DIR,
      outputDir: out,
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });

    assert.equal(res.ok, true);
    assert.equal(res.plan.selectedSide, 'bottom');
    assert.equal(res.layout.fitsJlc100x100Cap, true, 'RA6E2 bringup fixture must fit <=100x100mm JLCPCB ¥5 tier');
    assert.equal(res.layout.unroutedNets.length, 0, 'All bringup nets must be 100% routed');
    assert.equal(res.verification.roundTripMaxResidualMm, 0);
    assert.equal(res.verification.carrierGate.ok, true);
    assert.equal(res.verification.guidePlateGate.ok, true);
    assert.equal(res.verification.dutPouredLocked, true);

    // Check BOM, probe map, microscope HTML, and Python HIL script execution
    assert.ok(fs.existsSync(res.artifacts.bomCsvPath));
    assert.ok(fs.readFileSync(res.artifacts.bomCsvPath, 'utf8').includes('M3x14mm Brass Hex Standoff'));
    assert.ok(fs.existsSync(res.viewerHtmlPath));
    assert.ok(fs.readFileSync(res.viewerHtmlPath, 'utf8').includes('PogoForge 2.0'));

    const hilOut = execFileSync('python3', [res.artifacts.testScriptPath, '--dry-run'], { encoding: 'utf8' });
    assert.ok(hilOut.includes('SWDIO'));
    assert.ok(hilOut.includes('SWCLK'));

    // Independent verifier gate
    const ver = verifyFixture(out, { dutPath: RA6E2_DIR, minPitchMm: 1.91 });
    assert.equal(ver.ok, true);
    assert.equal(ver.faultCodes.length, 0);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC2 — 4L Multi-Layer Stress & POURED-Safe Untent (CyberTrack-A4): bringup + ict P50 with disk POURED lock', () => {
  const out = mkTmpDir('tc2-cybertrack');
  try {
    // 2A: Default read-only bringup bans populated SMD & tented vias honestly
    const planDefault = planFixture({
      inputPath: CT_DIR,
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });
    assert.ok(planDefault.plan.probedNetsCount >= 14);
    assert.ok(
      planDefault.plan.infeasible.some(
        (i) => i.reason === 'UNSAFE_SMD_FILLET_BLOCKED' || i.reason === 'TENTED_VIA_BLOCKED',
      ),
      'Must emit honest infeasibility certificates for blocked top-only SMD/tented-via nets',
    );

    // 2B: Full ICT with opt-in --untent-vias + --patch-dut unlocks deep 4L coverage while keeping POURED SHA-256 locked!
    const forged = forgeFixture({
      inputPath: CT_DIR,
      outputDir: out,
      profile: 'ict',
      side: 'auto',
      pogo: 'P50',
      untentVias: true,
      patchDut: true,
    });
    assert.equal(forged.ok, true);
    assert.ok(forged.plan.probedNetsCount >= 90, `Expected >=90 probed nets with P50+untent, got ${forged.plan.probedNetsCount}`);
    assert.equal(forged.layout.layerCount, 4);
    assert.equal(forged.verification.roundTripMaxResidualMm, 0);
    assert.equal(forged.verification.carrierGate.ok, true);
    assert.equal(forged.verification.guidePlateGate.ok, true);
    assert.equal(forged.verification.dutPouredLocked, true);
    assert.ok(forged.emitted.dutPatchedPcbPath && fs.existsSync(forged.emitted.dutPatchedPcbPath));

    // Confirm patched DUT re-parsed from disk genuinely untented vias while leaving POURED untouched
    const patchedPcb = parsePcbFile(forged.emitted.dutPatchedPcbPath);
    assert.equal(patchedPcb.pouredSha256, forged.dutPouredSha256);
    const untentedVias = patchedPcb.vias.filter(
      (v) => v.effectiveBottomExpansion > 0 || v.effectiveTopExpansion > 0,
    );
    assert.ok(untentedVias.length > 20, 'Patched DUT must have newly untented vias on disk');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC3 — Injected Fault Detection -> Closed-Loop Fix -> Clean Re-Verify', () => {
  const out = mkTmpDir('tc3-fault-loop');
  try {
    // Step 1: Forge a clean baseline fixture for RA6E2
    const forged = forgeFixture({
      inputPath: RA6E2_DIR,
      outputDir: out,
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });
    assert.equal(forged.ok, true);

    // Step 2: Inject two real faults into the carrier PCB:
    //   (a) a foreign-net track short crossing TP1/TP2 on Top layer
    //   (b) illegal PAD.layerId=15
    const carrierPath = forged.emitted.carrierPcbPath;
    const origCarrier = fs.readFileSync(carrierPath, 'utf8').trimEnd();
    const p1 = forged.layout.probes[0];
    const p2 = forged.layout.probes[1];
    const injectedTrack = `{"type":"LINE","ticket":99991,"id":"fault_short"}||{"groupId":0,"layerId":1,"locked":false,"zIndex":0,"netName":"FAULT_SHORT_NET","startX":${p1.x},"startY":${p1.y},"endX":${p2.x},"endY":${p2.y},"width":10}|`;
    const injectedPad = `{"type":"PAD","ticket":99992,"id":"fault_pad"}||{"groupId":0,"layerId":15,"locked":false,"zIndex":0,"netName":"FAULT_NET","num":"99","centerX":200,"centerY":200,"padAngle":0,"hole":{"holeType":"NONE","width":0,"height":0},"defaultPad":{"padType":"ELLIPSE","width":40,"height":40},"specialPad":[],"padOffsetX":0,"padOffsetY":0,"relativeAngle":0,"plated":true,"padType":"NORMAL","topSolderExpansion":2,"bottomSolderExpansion":2,"topPasteExpansion":0,"bottomPasteExpansion":0,"connectMode":null,"spokeSpace":null,"spokeWidth":null,"spokeAngle":null,"padLen":0}`;
    fs.writeFileSync(carrierPath, `${origCarrier}|\n${injectedTrack}\n${injectedPad}\n`, 'utf8');

    // Step 3: Verify MUST fail with exit code 2 and exact structured fault codes
    const badVer = verifyFixture(out, { dutPath: RA6E2_DIR, minPitchMm: 1.91 });
    assert.equal(badVer.ok, false);
    assert.ok(badVer.faultCodes.includes('DRC_TRACK_PAD_CLEARANCE'), 'Must catch injected foreign-net short');
    assert.ok(badVer.faultCodes.includes('ILLEGAL_PAD_LAYER'), 'Must catch injected illegal PAD layerId=15');

    // Step 4: Re-forge cleanly -> closed-loop re-verify MUST return ok:true and 0 faults
    const fixed = forgeFixture({
      inputPath: RA6E2_DIR,
      outputDir: out,
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });
    assert.equal(fixed.ok, true);
    const cleanVer = verifyFixture(out, { dutPath: RA6E2_DIR, minPitchMm: 1.91 });
    assert.equal(cleanVer.ok, true);
    assert.equal(cleanVer.faultCodes.length, 0);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC4 — Abnormal / Malformed Input Handling: graceful JSON error + exit code 3, zero crash', () => {
  const out = mkTmpDir('tc4-malformed');
  try {
    const brokenFile = path.join(out, 'corrupted.epcb2');
    fs.writeFileSync(brokenFile, 'NOT_A_VALID_CRDT_RECORD\n{"type":"BROKEN"\n', 'utf8');

    let exitCode = 0;
    let stderr = '';
    try {
      execFileSync(process.execPath, [CLI, 'plan', brokenFile, '--json'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      exitCode = err.status ?? -1;
      stderr = String(err.stderr ?? '');
    }
    assert.equal(exitCode, 3, 'Malformed .epcb2 must exit deterministically with code 3');
    const parsed = JSON.parse(stderr);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.code, 'FATAL_INPUT_ERROR');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
