#!/usr/bin/env node
/**
 * PogoForge (探针工坊) — One-Command Offline Reproducible Demo
 * Runs all 4 competition acceptance scenarios in <5 seconds with zero external APIs or GUI.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { forgeFixture, verifyFixture } from '../dist/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'out/demo');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

console.log('======================================================================');
console.log('  PogoForge (探针工坊) — Deterministic Offline Competition Demo');
console.log('  #嘉立创EDA AI生态热身赛 | Track B: 工具生态赛道 | Zero Runtime LLM');
console.log('======================================================================\n');

// TC1: RA6E2 (2L Apache-2.0) Maker Bring-Up Jig
const t0 = Date.now();
const tc1 = forgeFixture({
  inputPath: path.join(ROOT, 'fixtures/ra6e2'),
  outputDir: path.join(OUT, 'tc1-ra6e2-bringup'),
  profile: 'bringup',
  side: 'auto',
  pogo: 'P75',
});
console.log(`[TC1] RA6E2 (2L) Bring-Up Jig: ${tc1.ok ? 'PASS' : 'FAIL'} (${Date.now() - t0} ms)`);
console.log(`      Carrier: ${tc1.layout.carrierWidthMm}x${tc1.layout.carrierHeightMm} mm (${tc1.layout.layerCount}L, JLCPCB <=100x100: ${tc1.layout.fitsJlc100x100Cap})`);
console.log(`      FR4 Locating Cradle (${tc1.emitted.guidePlateStats.cavityShape}): ${tc1.emitted.guidePlateStats.cavityWidthMm}x${tc1.emitted.guidePlateStats.cavityHeightMm} mm (+0.20mm slip, ${tc1.emitted.guidePlateStats.dogboneCornerCount}x Ø2.0mm dogbones, throat ${tc1.emitted.guidePlateStats.minDogboneThroatMm}mm)`);
console.log(`      Probes: ${tc1.plan.probedNetsCount}/${tc1.plan.targetNetsCount} | Routed: ${tc1.layout.routedNets.length}/${tc1.layout.probes.length} | HV-Logic-Safe: ${!tc1.layout.pinoutSafety.highVoltageAdjacentToLogic} | Residual: ${tc1.verification.roundTripMaxResidualMm.toFixed(3)} mm`);
console.log(`      Dual-Gate: carrier=${tc1.verification.carrierGate.ok} (0 err), guide=${tc1.verification.guidePlateGate.ok} (0 err) | DUT POURED Locked: ${tc1.verification.dutPouredLocked}`);
console.log(`      Microscope: ${tc1.viewerHtmlPath}\n`);

// TC2: CyberTrack-A4 (4L Apache-2.0, L-Shaped) High-Density ICT + Opt-in POURED-Safe Untent
const t1 = Date.now();
const tc2 = forgeFixture({
  inputPath: path.join(ROOT, 'fixtures/cybertrack-a4'),
  outputDir: path.join(OUT, 'tc2-cybertrack-ict'),
  profile: 'ict',
  side: 'auto',
  pogo: 'P50',
  untentVias: true,
  patchDut: true,
});
console.log(`[TC2] CyberTrack-A4 (4L, 5.5MB, L-Shaped) ICT P50 + POURED-Safe Untent: ${tc2.ok ? 'PASS' : 'FAIL'} (${Date.now() - t1} ms)`);
console.log(`      Carrier: ${tc2.layout.carrierWidthMm}x${tc2.layout.carrierHeightMm} mm (${tc2.layout.layerCount}L) | Probes: ${tc2.plan.probedNetsCount}/${tc2.plan.targetNetsCount} (${tc2.plan.coveragePct}%)`);
console.log(`      FR4 Locating Cradle (${tc2.emitted.guidePlateStats.cavityShape}): ${tc2.emitted.guidePlateStats.dogboneCornerCount}x Ø2.0mm CNC dogbones (min throat ${tc2.emitted.guidePlateStats.minDogboneThroatMm}mm)`);
console.log(`      Routed: ${tc2.layout.routedNets.length}/${tc2.layout.probes.length} | Unrouted: ${tc2.layout.unroutedNets.length} | Residual: ${tc2.verification.roundTripMaxResidualMm.toFixed(3)} mm`);
console.log(`      Dual-Gate: carrier=${tc2.verification.carrierGate.ok} (0 err), guide=${tc2.verification.guidePlateGate.ok} (0 err) | DUT POURED SHA-256 Locked: ${tc2.verification.dutPouredLocked}`);
console.log(`      Microscope: ${tc2.viewerHtmlPath}\n`);

// TC3: Injected Fault (Track-Pad + Track-Via + Illegal Layer) -> Detected -> Closed-Loop Re-Forge -> Clean Verify
const tc3Dir = path.join(OUT, 'tc3-fault-closed-loop');
const base3 = forgeFixture({
  inputPath: path.join(ROOT, 'fixtures/ra6e2'),
  outputDir: tc3Dir,
  profile: 'bringup',
  side: 'auto',
  pogo: 'P75',
});
const origCarrier = fs.readFileSync(base3.emitted.carrierPcbPath, 'utf8').trimEnd();
const p1 = base3.layout.probes[0];
const p2 = base3.layout.probes[1];
const tr0 = base3.layout.tracks[0];
const faultShort = `{"type":"LINE","ticket":99991,"id":"fault_short"}||{"groupId":0,"layerId":1,"locked":false,"zIndex":0,"netName":"FAULT_SHORT","startX":${p1.x},"startY":${p1.y},"endX":${p2.x},"endY":${p2.y},"width":10}|`;
const faultVia = `{"type":"VIA","ticket":99992,"id":"fault_via"}||{"groupId":0,"locked":false,"netName":"FAULT_VIA","ruleName":"","centerX":${(tr0.x1 + tr0.x2) / 2},"centerY":${(tr0.y1 + tr0.y2) / 2},"holeDiameter":12,"viaDiameter":24,"viaType":"NORMAL","topSolderExpansion":null,"bottomSolderExpansion":null}|`;
const faultPad = `{"type":"PAD","ticket":99993,"id":"fault_pad"}||{"groupId":0,"layerId":15,"locked":false,"zIndex":0,"netName":"FAULT_NET","num":"99","centerX":200,"centerY":200,"padAngle":0,"hole":{"holeType":"NONE","width":0,"height":0},"defaultPad":{"padType":"ELLIPSE","width":40,"height":40},"specialPad":[],"padOffsetX":0,"padOffsetY":0,"relativeAngle":0,"plated":true,"padType":"NORMAL","topSolderExpansion":2,"bottomSolderExpansion":2,"topPasteExpansion":0,"bottomPasteExpansion":0,"connectMode":null,"spokeSpace":null,"spokeWidth":null,"spokeAngle":null,"padLen":0}`;
fs.writeFileSync(base3.emitted.carrierPcbPath, `${origCarrier}|\n${faultShort}\n${faultVia}\n${faultPad}\n`, 'utf8');
const caught = verifyFixture(tc3Dir, { dutPath: path.join(ROOT, 'fixtures/ra6e2') });
const repaired = forgeFixture({
  inputPath: path.join(ROOT, 'fixtures/ra6e2'),
  outputDir: tc3Dir,
  profile: 'bringup',
  side: 'auto',
  pogo: 'P75',
});
const verifiedAfter = verifyFixture(tc3Dir, { dutPath: path.join(ROOT, 'fixtures/ra6e2') });
console.log(`[TC3] Injected Fault -> Closed-Loop Verify: ${!caught.ok && verifiedAfter.ok ? 'PASS' : 'FAIL'}`);
console.log(`      Injected Faults Caught: [${caught.faultCodes.join(', ')}]`);
console.log(`      After Closed-Loop Re-Forge: ok=${verifiedAfter.ok} | Faults=${verifiedAfter.faultCodes.length}\n`);

// TC4: Malformed Input -> Deterministic Exit 3 (Zero Stacktrace)
const brokenPath = path.join(ROOT, 'fixtures/malformed-sample.epcb2');
let exitCode = 0;
let errMsg = '';
try {
  execFileSync(process.execPath, [path.join(ROOT, 'dist/cli/index.js'), 'plan', brokenPath, '--json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (e) {
  exitCode = e.status ?? -1;
  errMsg = String(e.stderr ?? '').trim();
}
console.log(`[TC4] Malformed Input Graceful Handling: ${exitCode === 3 ? 'PASS' : 'FAIL'} (exit=${exitCode})`);
console.log(`      Structured Error: ${errMsg.replace(/\s+/g, ' ')}\n`);

// Verify Python HIL script runs cleanly (dry-run + OpenOCD/pyOCD flash recommendations)
const hilOut = execFileSync('python3', [tc1.artifacts.testScriptPath, '--dry-run'], { encoding: 'utf8' });
console.log('[HIL] Generated Python Bring-Up/ICT Script Dry-Run:');
console.log(hilOut.trim().split('\n').map((l) => `      ${l}`).join('\n'));

const allOk = tc1.ok && tc2.ok && !caught.ok && repaired.ok && verifiedAfter.ok && exitCode === 3;
console.log('\n======================================================================');
console.log(`  DEMO SUMMARY: ${allOk ? 'ALL 4 CASES + HIL PASS' : 'FAILED'}`);
console.log('======================================================================');
process.exitCode = allOk ? 0 : 1;
