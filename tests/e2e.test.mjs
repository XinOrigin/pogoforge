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

test('TC1 — Normal 2L Bring-Up Jig (RA6E2-eprj3): safe SWD pinout, CNC dogbone >=2.2mm, BOM, HIL CSV pass/fail', () => {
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
    assert.equal(res.layout.pinoutSafety.highVoltageAdjacentToLogic, false, '+5V/VBUS must NEVER abut 3.3V SWDIO/SWCLK/NRST');
    assert.equal(res.layout.pinoutSafety.gndGuardPresent, true, 'GND guard pin must isolate power rails from debug block');
    assert.ok(res.emitted.guidePlateStats.minDogboneThroatMm >= 2.2, 'Ø2.0mm CNC dogbone throat must be >= 2.2 mm');
    assert.ok(res.emitted.guidePlateStats.dogboneCornerCount >= 4);
    assert.equal(res.verification.roundTripMaxResidualMm, 0);
    assert.equal(res.verification.carrierGate.ok, true);
    assert.equal(res.verification.guidePlateGate.ok, true);
    assert.equal(res.verification.dutPouredLocked, true);

    // Verify zero slotted or negative/thin annular-ring THT pads (e.g. USB1.14 shield slot must be rejected!)
    for (const p of res.plan.probes) {
      assert.ok(!(p.designator === 'USB1' && p.padNum === '14'), 'Slotted USB-C shield pad USB1.14 must be rejected');
      if (p.sourceKind === 'pad' && p.holeDiameterMm > 0) {
        assert.ok(
          p.targetDiameterMm - p.holeDiameterMm >= 0.299,
          `THT pad ${p.designator}.${p.padNum} annular ring too thin: pad=${p.targetDiameterMm}mm hole=${p.holeDiameterMm}mm`,
        );
      }
    }

    // Verify guide_plate.epcb2 uses inner BOARD_OUTLINE POLY(11), 0-copper NPTH holes, and NO trailing LF
    const guideRaw = fs.readFileSync(res.emitted.guidePlatePcbPath, 'utf8');
    assert.ok(guideRaw.includes('"id":"dut_cradle_cutout"') && guideRaw.includes('"polyType":"BOARD_OUTLINE"'));
    assert.ok(!guideRaw.includes('"type":"FILL"'), 'guide_plate should use BOARD_OUTLINE cutout instead of MULTI FILL');
    assert.ok(!guideRaw.endsWith('\n'), 'CRDT .epcb2 must not end with trailing LF (prevents EasyEDA Pro dropping final record)');

    // Verify carrier.epcb2 includes SAFE 5mil RULE, RULE_TEMPLATE, RULE_SELECTOR, LAYER_PHYS, PREFERENCE, board META & no trailing LF
    const carrierRaw = fs.readFileSync(res.emitted.carrierPcbPath, 'utf8');
    assert.ok(carrierRaw.includes('"type":"RULE"'));
    assert.ok(carrierRaw.includes('copperThickness1oz') && carrierRaw.includes('safeSpacing'), 'Carrier must emit 5 mil SAFE clearance rule');
    assert.ok(carrierRaw.includes('"type":"RULE_TEMPLATE"') && carrierRaw.includes('"type":"RULE_SELECTOR"'));
    assert.ok(carrierRaw.includes('"type":"LAYER_PHYS"'));
    assert.ok(carrierRaw.includes('"type":"PREFERENCE"'));
    assert.ok(carrierRaw.includes('"id":"s_p1a"'), 'Header footprint must emit TOP_SILK Pin-1 marker');
    assert.ok(!carrierRaw.endsWith('\n'), 'carrier.epcb2 must not end with trailing LF');

    // Verify .eprj3 manifest includes CRDT config declaring both BOARD documents
    const manifestObj = JSON.parse(fs.readFileSync(res.emitted.manifestPath, 'utf8'));
    assert.equal(typeof manifestObj.config, 'string');
    assert.ok(manifestObj.config.includes('"docType":"BOARD"') && manifestObj.config.includes('CarrierPCB') && manifestObj.config.includes('FR4LocatingPlate'));

    // Check BOM integrity: procurement channel split, 1.2mm FR4 cradle, procurable integer standoff + 0.5mm shim, 2L cost tier, zero placeholder LCSC SKUs
    const bomText = fs.readFileSync(res.artifacts.bomCsvPath, 'utf8');
    assert.ok(bomText.startsWith('Item,Procurement_Channel,Category,'), 'BOM must include Procurement_Channel column');
    assert.ok(bomText.includes('JLCPCB_PCB_FAB'));
    assert.ok(bomText.includes('THT_HAND_SOLDER'));
    assert.ok(bomText.includes('MECH_CNC_3D_PRINT'));
    assert.ok(bomText.includes('MECH_FASTENER'));
    assert.ok(bomText.includes('2L <=100x100mm ¥5/Free-Coupon Tier'));
    assert.ok(bomText.includes('0-Cu 1.2mm FR4') && bomText.includes('mechanical jig, no copper'));
    assert.ok(bomText.includes('LCSC C124375/C492401'));
    assert.ok(bomText.includes('R75-3W'));
    assert.ok(bomText.includes('P75-H2') || bomText.includes('P75-E2'));
    assert.ok(bomText.includes('M3x15mm + 11mm Brass Hex Standoff (M-F) + M3x0.5mm Washer (15.5mm effective)'));
    assert.ok(bomText.includes('M3x15mm-MF11 + 0.5mm shim'));
    assert.ok(bomText.includes('DIN988-M3x0.5mm-SHIM'));
    assert.ok(bomText.includes('Hold-Down Clamp') && bomText.includes('Thumb-Nuts'));
    assert.ok(!bomText.includes('C2906441'), 'Must not duplicate C2906441 across receptacle and pogo pin');
    assert.ok(!bomText.includes('C2337'), 'Must not hardcode C2337 across arbitrary header pin counts');
    assert.ok(!bomText.includes('C2909800'), 'Must not emit synthetic sequential LCSC SKUs');

    // Check OpenSCAD press-plate documents 1.2 mm FR4 cradle clearance (0.4 mm proud DUT clamping)
    const scadText = fs.readFileSync(res.artifacts.pressPlateScadPath, 'utf8');
    assert.ok(scadText.includes('1.2 mm FR4') && scadText.includes('0.4 mm proud'));

    // Check microscope HTML renders true polygon cavity
    const html = fs.readFileSync(res.viewerHtmlPath, 'utf8');
    assert.ok(html.includes('PogoForge'));
    assert.ok(html.includes('<polygon points='));

    // Verify Python HIL --help exposes --run-flash, and --dry-run/--flash-cmd emit valid OpenOCD -f target/ command
    const hilHelp = execFileSync('python3', [res.artifacts.testScriptPath, '--help'], { encoding: 'utf8' });
    assert.ok(hilHelp.includes('--run-flash'), 'fixture_test.py must expose --run-flash CLI flag');
    const hilOut = execFileSync('python3', [res.artifacts.testScriptPath, '--dry-run'], { encoding: 'utf8' });
    assert.ok(hilOut.includes('SWDIO') && hilOut.includes('SWCLK'));
    assert.ok(hilOut.includes('openocd') && hilOut.includes('-f target/renesas_ra.cfg') && hilOut.includes('pyocd'));
    const hilDryRunFlash = execFileSync('python3', [res.artifacts.testScriptPath, '--dry-run', '--run-flash'], { encoding: 'utf8' });
    assert.ok(hilDryRunFlash.includes('DRY-RUN: --run-flash suppressed'));
    // --run-flash without --probe-csv gate must safely refuse (exit 2)
    assert.throws(
      () => execFileSync('python3', [res.artifacts.testScriptPath, '--run-flash'], { stdio: 'pipe' }),
      (e) => e.status === 2,
    );

    // Verify Python HIL --probe-csv PASSES valid measurements (both legacy net-keyed and probe_ref-keyed)
    const hil = JSON.parse(fs.readFileSync(res.artifacts.hilManifestPath, 'utf8'));
    const passRows = ['net,ohms_to_gnd,volts,continuity_ohms'];
    for (const r of hil.powerRails) {
      const nomV = r.expectedMinVolts !== null ? ((r.expectedMinVolts + r.expectedMaxVolts) / 2).toFixed(2) : '3.30';
      passRows.push(`${r.net},1500,${nomV},0.4`);
    }
    for (const g of hil.groundReferences) passRows.push(`${g.net},0.3,0.01,0.3`);
    for (const d of hil.debugInterface) passRows.push(`${d.net},10000,3.28,0.5`);
    const passCsv = path.join(out, 'pass.csv');
    fs.writeFileSync(passCsv, passRows.join('\n') + '\n', 'utf8');
    const passRun = execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', passCsv], { encoding: 'utf8' });
    assert.ok(passRun.includes('PASS'));

    // Probe-ref keyed CSV (multi-probe safe)
    const probeKeyRows = ['probe_ref,net,ohms_to_gnd,volts,continuity_ohms'];
    for (const r of hil.powerRails) {
      const nomV = r.expectedMinVolts !== null ? ((r.expectedMinVolts + r.expectedMaxVolts) / 2).toFixed(2) : '3.30';
      probeKeyRows.push(`${r.probe},${r.net},1500,${nomV},0.4`);
    }
    for (const g of hil.groundReferences) probeKeyRows.push(`${g.probe},${g.net},0.3,0.01,0.3`);
    for (const d of hil.debugInterface) probeKeyRows.push(`${d.probe},${d.net},10000,3.28,0.5`);
    const probeKeyCsv = path.join(out, 'pass_by_probe.csv');
    fs.writeFileSync(probeKeyCsv, probeKeyRows.join('\n') + '\n', 'utf8');
    const probeKeyRun = execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', probeKeyCsv], { encoding: 'utf8' });
    assert.ok(probeKeyRun.includes('PASS'));

    // Multi-probe duplicate-net isolation + --run-flash execution gate test (2x GND probes TP1 & TP2, 2x 3V3 probes TP3 & TP4)
    const multiDir = path.join(out, 'hil-multi');
    fs.mkdirSync(multiDir, { recursive: true });
    const multiScript = path.join(multiDir, 'fixture_test.py');
    fs.copyFileSync(res.artifacts.testScriptPath, multiScript);
    fs.writeFileSync(
      path.join(multiDir, 'hil_manifest.json'),
      JSON.stringify({
        ...hil,
        powerRails: [
          { net: '3V3', probe: 'TP3', headerPin: 'J1.1', expectedMinOhmsToGnd: 20, expectedMinVolts: 3.0, expectedMaxVolts: 3.6 },
          { net: '3V3', probe: 'TP4', headerPin: 'J1.2', expectedMinOhmsToGnd: 20, expectedMinVolts: 3.0, expectedMaxVolts: 3.6 },
        ],
        groundReferences: [
          { net: 'GND', probe: 'TP1', headerPin: 'J1.3' },
          { net: 'GND', probe: 'TP2', headerPin: 'J1.4' },
        ],
        debugInterface: [{ category: 'SWD_JTAG', net: 'SWDIO', probe: 'TP5', headerPin: 'J1.5' }],
        recommendedFlashCommands: [
          { tool: 'mockflash', command: 'python3 -c "print(\'MOCK_FLASH_OK\')"', notes: 'Safe mock flash test' },
          { tool: 'placeholder', command: 'openocd -f interface/cmsis-dap.cfg -f target/<YOUR_MCU>.cfg', notes: 'Placeholder guard' },
        ],
      }),
      'utf8',
    );
    // TP2 open GND listed BEFORE passing TP1 GND must NOT be overwritten/masked!
    const multiFailCsv = path.join(multiDir, 'multi_fail.csv');
    fs.writeFileSync(
      multiFailCsv,
      [
        'probe_ref,net,ohms_to_gnd,volts,continuity_ohms',
        'TP2,GND,99.0,0.01,0.3',
        'TP1,GND,0.2,0.01,0.2',
        'TP3,3V3,1500,3.30,0.4',
        'TP4,3V3,1500,3.31,0.4',
        'TP5,SWDIO,10000,3.28,0.5',
      ].join('\n') + '\n',
      'utf8',
    );
    assert.throws(
      () => execFileSync('python3', [multiScript, '--probe-csv', multiFailCsv], { stdio: 'pipe' }),
      (e) => e.status === 2 && String(e.stdout).includes('TP2/GND'),
    );
    // Probe-ref-only CSV (no net column) passes all 5 probes AND runs --run-flash safely via subprocess.run
    const multiPassCsv = path.join(multiDir, 'multi_pass.csv');
    fs.writeFileSync(
      multiPassCsv,
      [
        'probe_ref,ohms_to_gnd,volts,continuity_ohms',
        'TP1,0.2,0.01,0.2',
        'TP2,0.3,0.02,0.3',
        'TP3,1500,3.30,0.4',
        'TP4,1480,3.31,0.4',
        'TP5,10000,3.28,0.5',
      ].join('\n') + '\n',
      'utf8',
    );
    const flashOut = execFileSync('python3', [multiScript, '--probe-csv', multiPassCsv, '--run-flash'], { encoding: 'utf8' });
    assert.ok(flashOut.includes('PASS') && flashOut.includes('MOCK_FLASH_OK'));
    // Refuses executing <YOUR_MCU> placeholder command
    assert.throws(
      () => execFileSync('python3', [multiScript, '--probe-csv', multiPassCsv, '--run-flash', '--flash-tool', 'placeholder'], { stdio: 'pipe' }),
      (e) => e.status === 2,
    );

    // Verify Python HIL --probe-csv FAILS empty CSV and over-voltage / shorted rail CSV (exit 2)
    const emptyCsv = path.join(out, 'empty.csv');
    fs.writeFileSync(emptyCsv, 'net,ohms_to_gnd,volts\n', 'utf8');
    assert.throws(() => execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', emptyCsv], { stdio: 'pipe' }), (e) => e.status === 2);

    const badVoltsCsv = path.join(out, 'bad_volts.csv');
    fs.writeFileSync(badVoltsCsv, passRows.join('\n').replace(/3V3,1500,[^,]+/, '3V3,1500,4.95') + '\n', 'utf8');
    assert.throws(() => execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', badVoltsCsv], { stdio: 'pipe' }), (e) => e.status === 2);

    // Dead 0.0V rail MUST fail in default powered mode, and NaN / blank debug continuity MUST fail!
    const deadRailCsv = path.join(out, 'dead_rail.csv');
    fs.writeFileSync(deadRailCsv, passRows.join('\n').replace(/3V3,1500,[^,]+/, '3V3,1500,0.0') + '\n', 'utf8');
    assert.throws(() => execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', deadRailCsv], { stdio: 'pipe' }), (e) => e.status === 2);

    const nanCsv = path.join(out, 'nan_vals.csv');
    fs.writeFileSync(nanCsv, passRows.join('\n').replace(/3V3,1500,[^,]+/, '3V3,nan,3.30') + '\n', 'utf8');
    assert.throws(() => execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', nanCsv], { stdio: 'pipe' }), (e) => e.status === 2);

    const blankContCsv = path.join(out, 'blank_cont.csv');
    fs.writeFileSync(blankContCsv, passRows.join('\n').replace(/(SWDIO,10000,3\.28,)0\.5/, '$1') + '\n', 'utf8');
    assert.throws(() => execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', blankContCsv], { stdio: 'pipe' }), (e) => e.status === 2);

    // --unpowered mode PASSES when all rails are 0.0V and resistance/continuity pass
    const unpoweredRows = ['net,ohms_to_gnd,volts,continuity_ohms'];
    for (const r of hil.powerRails) unpoweredRows.push(`${r.net},1500,0.0,0.4`);
    for (const g of hil.groundReferences) unpoweredRows.push(`${g.net},0.3,0.0,0.3`);
    for (const d of hil.debugInterface) unpoweredRows.push(`${d.net},10000,0.0,0.5`);
    const unpoweredCsv = path.join(out, 'unpowered.csv');
    fs.writeFileSync(unpoweredCsv, unpoweredRows.join('\n') + '\n', 'utf8');
    const unpRun = execFileSync('python3', [res.artifacts.testScriptPath, '--probe-csv', unpoweredCsv, '--unpowered'], { encoding: 'utf8' });
    assert.ok(unpRun.includes('PASS'));

    // Independent verifier gate WITHOUT manual minPitchMm (auto-derived 1.91mm from hil_manifest.json!)
    const ver = verifyFixture(out, { dutPath: RA6E2_DIR });
    assert.equal(ver.ok, true);
    assert.equal(ver.faultCodes.length, 0);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC2 — 4L Multi-Layer Stress & L-Shaped Cavity (CyberTrack-A4): 108/108 100% routed, TRUE_POLYGON poka-yoke, POURED lock', () => {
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

    // 2B: Full ICT with opt-in --untent-vias + --patch-dut unlocks 108/108 4L routing + true L-shaped cavity!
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
    assert.equal(forged.layout.unroutedNets.length, 0, '4L A* escape router must route 100% of CyberTrack-A4 P50 probes with 0 DRC errors');
    assert.ok(forged.plan.supportPosts.length >= 1, 'High-force 8kgf CyberTrack-A4 must place >=1 interior anti-bow support post');
    assert.equal(forged.layout.pinoutSafety.highVoltageAdjacentToLogic, false, 'Multi-edge ICT headers must quarantine HV rails away from logic/debug pins');
    assert.ok(
      !forged.layout.pinoutSafety.swdContiguousBlock.some((s) => s.includes('AUX_EN')),
      'AUX_EN must not be misclassified into RESET_BOOT / SWD block',
    );
    const carrier4LRaw = fs.readFileSync(forged.emitted.carrierPcbPath, 'utf8');
    assert.ok(carrier4LRaw.includes('"layerId":15,"layerType":"SIGNAL"'), '4L Inner1 must use layerType SIGNAL for EasyEDA Pro');
    assert.ok(carrier4LRaw.includes('"layerId":16,"layerType":"SIGNAL"'), '4L Inner2 must use layerType SIGNAL for EasyEDA Pro');
    assert.ok(!carrier4LRaw.includes('"layerType":"INNER"'), 'Must not emit legacy layerType INNER which EasyEDA Pro drops');
    assert.equal(forged.emitted.guidePlateStats.cavityShape, 'TRUE_POLYGON', 'L-shaped CyberTrack-A4 must use true polygon poka-yoke cavity');
    assert.equal(forged.emitted.guidePlateStats.dogboneCornerCount, 5, 'L-shaped 6-vertex board has exactly 5 convex corners needing dogbones');
    assert.ok(forged.emitted.guidePlateStats.minDogboneThroatMm >= 2.2);
    assert.equal(forged.verification.roundTripMaxResidualMm, 0);
    assert.equal(forged.verification.carrierGate.ok, true);
    assert.equal(forged.verification.guidePlateGate.ok, true);
    assert.equal(forged.verification.dutPouredLocked, true);
    assert.equal(forged.verification.dutPatchDeltaZero, true, 'Opt-in --patch-dut must pass Delta-0 validation gate');
    assert.equal(forged.verification.dutPatchReport?.deltaErrors, 0);
    assert.equal(forged.verification.dutPatchReport?.deltaWarnings, 0);
    assert.ok(forged.emitted.dutPatchedPcbPath && fs.existsSync(forged.emitted.dutPatchedPcbPath));

    // Confirm patched DUT re-parsed from disk genuinely untented vias while leaving POURED untouched
    const patchedPcb = parsePcbFile(forged.emitted.dutPatchedPcbPath);
    assert.equal(patchedPcb.pouredSha256, forged.dutPouredSha256);
    const untentedVias = patchedPcb.vias.filter(
      (v) => v.effectiveBottomExpansion > 0 || v.effectiveTopExpansion > 0,
    );
    assert.ok(untentedVias.length > 20, 'Patched DUT must have newly untented vias on disk');

    // Confirm 4L BOM cost tier NEVER labels a 4L carrier PCB as ¥5 tier, and specifies 1.2mm FR4 cradle + procurable M3x13mm + 0.5mm shim
    const ctBom = fs.readFileSync(forged.artifacts.bomCsvPath, 'utf8');
    const carrierBomRow = ctBom.split('\n').find((line) => line.startsWith('1,JLCPCB_PCB_FAB,PCB,'));
    assert.ok(carrierBomRow, 'Expected PCB1 carrier row in 4L BOM');
    assert.ok(!carrierBomRow.includes('¥5'), `4L carrier PCB must NEVER be labeled ¥5 tier: ${carrierBomRow}`);
    assert.ok(
      carrierBomRow.includes(forged.layout.fitsJlc100x100Cap ? '4L <=100x100mm Economy Tier' : 'Standard Paid Tier'),
      `Unexpected 4L carrier cost tier: ${carrierBomRow}`,
    );
    assert.ok(ctBom.includes('0-Cu 1.2mm FR4'));
    assert.ok(ctBom.includes('M3x13mm + 12mm Brass Hex Standoff (M-F) + M3x0.5mm Washer (13.5mm effective)'));
    assert.ok(ctBom.includes('DIN988-M3x0.5mm-SHIM'));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC3 — Injected Fault Detection (Track-Pad, Track-Via, Pad-Pad, Illegal Layer) -> Closed-Loop Fix -> Clean Re-Verify', () => {
  const out = mkTmpDir('tc3-fault-loop');
  try {
    const forged = forgeFixture({
      inputPath: RA6E2_DIR,
      outputDir: out,
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });
    assert.equal(forged.ok, true);

    // Inject foreign-net track short, foreign-net via colliding with track, and illegal PAD.layerId=15
    const carrierPath = forged.emitted.carrierPcbPath;
    const origCarrier = fs.readFileSync(carrierPath, 'utf8').trimEnd();
    const p1 = forged.layout.probes[0];
    const p2 = forged.layout.probes[1];
    const firstTrack = forged.layout.tracks[0];
    const midTx = (firstTrack.x1 + firstTrack.x2) / 2;
    const midTy = (firstTrack.y1 + firstTrack.y2) / 2;
    const injectedTrack = `{"type":"LINE","ticket":99991,"id":"fault_short"}||{"groupId":0,"layerId":1,"locked":false,"zIndex":0,"netName":"FAULT_SHORT_NET","startX":${p1.x},"startY":${p1.y},"endX":${p2.x},"endY":${p2.y},"width":10}|`;
    const injectedVia = `{"type":"VIA","ticket":99992,"id":"fault_via"}||{"groupId":0,"locked":false,"netName":"FAULT_VIA_NET","ruleName":"","centerX":${midTx},"centerY":${midTy},"holeDiameter":12,"viaDiameter":24,"viaType":"NORMAL","topSolderExpansion":null,"bottomSolderExpansion":null}|`;
    const injectedPad = `{"type":"PAD","ticket":99993,"id":"fault_pad"}||{"groupId":0,"layerId":15,"locked":false,"zIndex":0,"netName":"FAULT_NET","num":"99","centerX":200,"centerY":200,"padAngle":0,"hole":{"holeType":"NONE","width":0,"height":0},"defaultPad":{"padType":"ELLIPSE","width":40,"height":40},"specialPad":[],"padOffsetX":0,"padOffsetY":0,"relativeAngle":0,"plated":true,"padType":"NORMAL","topSolderExpansion":2,"bottomSolderExpansion":2,"topPasteExpansion":0,"bottomPasteExpansion":0,"connectMode":null,"spokeSpace":null,"spokeWidth":null,"spokeAngle":null,"padLen":0}`;
    fs.writeFileSync(carrierPath, `${origCarrier}|\n${injectedTrack}\n${injectedVia}\n${injectedPad}\n`, 'utf8');

    const badVer = verifyFixture(out, { dutPath: RA6E2_DIR });
    assert.equal(badVer.ok, false);
    assert.ok(badVer.faultCodes.includes('DRC_TRACK_PAD_CLEARANCE'), 'Must catch injected Track-Pad short');
    assert.ok(badVer.faultCodes.includes('DRC_TRACK_VIA_CLEARANCE'), 'Must catch injected Track-Via short');
    assert.ok(badVer.faultCodes.includes('ILLEGAL_PAD_LAYER'), 'Must catch injected illegal PAD layerId=15');

    // Missing hil_manifest.json with --dut MUST fail (never false-positive dutPouredLocked: true!)
    fs.unlinkSync(forged.artifacts.hilManifestPath);
    const missingHilVer = verifyFixture(out, { dutPath: RA6E2_DIR });
    assert.equal(missingHilVer.dutPouredLocked, false);
    assert.ok(missingHilVer.faultCodes.includes('MISSING_HIL_MANIFEST_FOR_POURED_PROOF'));

    // Re-forge cleanly -> closed-loop re-verify MUST return ok:true and 0 faults
    const fixed = forgeFixture({
      inputPath: RA6E2_DIR,
      outputDir: out,
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });
    assert.equal(fixed.ok, true);
    const cleanVer = verifyFixture(out, { dutPath: RA6E2_DIR });
    assert.equal(cleanVer.ok, true);
    assert.equal(cleanVer.faultCodes.length, 0);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC4 — Malformed Inputs, Zod CLI Flag Validation & 0-Probe Edge Case: exit 3, zero crash', () => {
  const out = mkTmpDir('tc4-malformed');
  try {
    // 4A: Self-contained malformed .epcb2 fixture
    const runCliFail = (args) => {
      try {
        execFileSync(process.execPath, [CLI, ...args], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { exitCode: 0, stderr: '' };
      } catch (err) {
        return { exitCode: err.status ?? -1, stderr: String(err.stderr ?? '') };
      }
    };

    const malformed = runCliFail(['plan', path.join(ROOT, 'fixtures/malformed-sample.epcb2'), '--json']);
    assert.equal(malformed.exitCode, 3);
    assert.equal(JSON.parse(malformed.stderr).code, 'FATAL_INPUT_ERROR');

    // 4B: Zod CLI boundary validation (reject invalid --pogo, --profile, --side, --max-probes, missing --out value, unknown flags, = on bool flag, invalid JSON schema)
    const badHeightsJson = path.join(out, 'bad_heights.json');
    fs.writeFileSync(badHeightsJson, JSON.stringify({ U1: 'tall' }), 'utf8');
    for (const badArgs of [
      ['plan', RA6E2_DIR, '--pogo', 'P999', '--json'],
      ['plan', RA6E2_DIR, '--profile=bogus', '--json'],
      ['plan', RA6E2_DIR, '--side', 'left', '--json'],
      ['plan', RA6E2_DIR, '--max-probes', 'abc', '--json'],
      ['forge', RA6E2_DIR, '--out', '--json'],
      ['plan', RA6E2_DIR, '--unknown-flag', '--json'],
      ['plan', RA6E2_DIR, '--untent-vias=true', '--json'],
      ['plan', RA6E2_DIR, `--heights=${badHeightsJson}`, '--json'],
    ]) {
      const r = runCliFail(badArgs);
      assert.equal(r.exitCode, 3, `Expected exit 3 for ${badArgs.join(' ')}`);
      const payload = JSON.parse(r.stderr);
      assert.equal(payload.ok, false);
      assert.equal(payload.code, 'CLI_VALIDATION_ERROR');
    }

    // Valid --flag=value syntax and human vs --json output on info
    const eqPlanOut = execFileSync(process.execPath, [CLI, 'plan', RA6E2_DIR, '--profile=bringup', '--pogo=P75', '--json'], { encoding: 'utf8' });
    assert.equal(JSON.parse(eqPlanOut).ok, true);
    const infoHuman = execFileSync(process.execPath, [CLI, 'info', RA6E2_DIR], { encoding: 'utf8' });
    assert.ok(infoHuman.includes('[PogoForge INFO]'));
    const infoJson = execFileSync(process.execPath, [CLI, 'info', RA6E2_DIR, '--json'], { encoding: 'utf8' });
    assert.equal(JSON.parse(infoJson).ok, true);

    // 4C: 0-probe board must honestly report coveragePct === 0 (never 100%)
    const emptyPcb = path.join(out, 'empty_board.epcb2');
    fs.writeFileSync(
      emptyPcb,
      [
        '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"e0","client":"c1","updateTime":1,"version":"1","editVersion":"4.1.126","user":{}}|',
        '{"type":"META","ticket":2,"id":"META"}||{"board":"","parent":"","title":"empty","source":"","zIndex":0}|',
        '{"type":"CANVAS","ticket":3,"id":"CANVAS"}||{"originX":0,"originY":0,"unit":"mil","gridXSize":5,"gridYSize":5,"snapXSize":5,"snapYSize":5,"gridType":"OUTLETS","multiGridType":"NONE","highlightValue":0.5,"layerBrightness":1}|',
        '{"type":"POLY","ticket":4,"id":"o1"}||{"partitionId":"","groupId":0,"netName":"","layerId":11,"width":10,"path":[0,0,"L",1000,0,1000,1000,0,1000,0,0],"polyType":"BOARD_OUTLINE","locked":false,"zIndex":-1}',
      ].join('\n'),
      'utf8',
    );
    const zeroPlan = planFixture({ inputPath: emptyPcb, profile: 'bringup', side: 'auto', pogo: 'P75' });
    assert.equal(zeroPlan.plan.targetNetsCount, 0);
    assert.equal(zeroPlan.plan.coveragePct, 0, '0-probe board must report 0% coverage, not 100%');

    // 4D: High-speed stub true point-to-line-segment projection (A02):
    // Mid-trace pad on 40mm USB_DP track (20mm from both endpoints, 0mm off-segment) MUST NOT suffer false stub rejection,
    // while an off-trace 7.6mm stub pad on USB_DM MUST be rejected with STUB_BUDGET_EXCEEDED.
    const stubPcb = path.join(out, 'hs_stub_test.epcb2');
    fs.writeFileSync(
      stubPcb,
      [
        '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"hs1","client":"c1","updateTime":1,"version":"1","editVersion":"4.1.126","user":{}}|',
        '{"type":"META","ticket":2,"id":"META"}||{"board":"","parent":"","title":"hs_stub","source":"","zIndex":0}|',
        '{"type":"CANVAS","ticket":3,"id":"CANVAS"}||{"originX":0,"originY":0,"unit":"mil","gridXSize":5,"gridYSize":5,"snapXSize":5,"snapYSize":5,"gridType":"OUTLETS","multiGridType":"NONE","highlightValue":0.5,"layerBrightness":1}|',
        '{"type":"POLY","ticket":4,"id":"o1"}||{"partitionId":"","groupId":0,"netName":"","layerId":11,"width":10,"path":[0,0,"L",2000,0,2000,1500,0,1500,0,0],"polyType":"BOARD_OUTLINE","locked":false,"zIndex":-1}|',
        '{"type":"LINE","ticket":5,"id":"t_dp"}||{"groupId":0,"layerId":2,"locked":false,"zIndex":0,"netName":"USB_DP","startX":200,"startY":500,"endX":1800,"endY":500,"width":8}|',
        '{"type":"LINE","ticket":6,"id":"t_dm"}||{"groupId":0,"layerId":2,"locked":false,"zIndex":0,"netName":"USB_DM","startX":200,"startY":700,"endX":1800,"endY":700,"width":8}|',
        '{"type":"PAD","ticket":7,"id":"p_dp_mid"}||{"groupId":0,"layerId":2,"locked":false,"zIndex":0,"netName":"USB_DP","num":"1","centerX":1000,"centerY":500,"padAngle":0,"hole":{"holeType":"NONE","width":0,"height":0},"defaultPad":{"padType":"ELLIPSE","width":50,"height":50},"specialPad":[],"padOffsetX":0,"padOffsetY":0,"relativeAngle":0,"plated":true,"padType":"TEST","topSolderExpansion":2,"bottomSolderExpansion":2,"topPasteExpansion":0,"bottomPasteExpansion":0,"connectMode":null,"spokeSpace":null,"spokeWidth":null,"spokeAngle":null,"padLen":0}|',
        '{"type":"PAD","ticket":8,"id":"p_dm_stub"}||{"groupId":0,"layerId":2,"locked":false,"zIndex":0,"netName":"USB_DM","num":"1","centerX":1000,"centerY":1000,"padAngle":0,"hole":{"holeType":"NONE","width":0,"height":0},"defaultPad":{"padType":"ELLIPSE","width":50,"height":50},"specialPad":[],"padOffsetX":0,"padOffsetY":0,"relativeAngle":0,"plated":true,"padType":"TEST","topSolderExpansion":2,"bottomSolderExpansion":2,"topPasteExpansion":0,"bottomPasteExpansion":0,"connectMode":null,"spokeSpace":null,"spokeWidth":null,"spokeAngle":null,"padLen":0}|',
      ].join('\n'),
      'utf8',
    );
    const stubPlan = planFixture({ inputPath: stubPcb, profile: 'ict', side: 'bottom', pogo: 'P75' });
    const dpProbe = stubPlan.plan.probes.find((p) => p.netName === 'USB_DP');
    assert.ok(dpProbe, 'Mid-trace USB_DP pad must NOT be falsely rejected by endpoint-only stub calculation');
    assert.equal(dpProbe.estimatedStubMm, 0);
    const dmBlocked = stubPlan.plan.infeasible.find((i) => i.netName === 'USB_DM');
    assert.equal(dmBlocked?.reason, 'STUB_BUDGET_EXCEEDED', 'Off-trace 7.6mm USB_DM stub pad must be rejected');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
