import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { buildFixtureZipBytes, forgeFixtureInBrowser } from '../docs/app/pogoforge-web.js';
import { forgeFixture, loadProject } from '../dist/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLI = path.join(ROOT, 'dist/cli/index.js');
const RA6E2_ZIP = path.join(ROOT, 'docs/samples/ra6e2.zip');
const CYBER_ZIP = path.join(ROOT, 'docs/samples/cybertrack-a4.zip');

function mkTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `pogoforge-ext-${prefix}-`));
}

test('TC6 — Electromechanical Top Press-Plate CAD (.dxf / .stl / .scad): watertight manifold & R12 DXF', () => {
  const out = mkTmpDir('pressplate');
  try {
    const res1 = forgeFixture({
      inputPath: path.join(ROOT, 'fixtures/ra6e2'),
      outputDir: path.join(out, 'tc1'),
      profile: 'bringup',
      side: 'auto',
      pogo: 'P75',
    });
    const res2 = forgeFixture({
      inputPath: path.join(ROOT, 'fixtures/cybertrack-a4'),
      outputDir: path.join(out, 'tc2'),
      profile: 'ict',
      side: 'auto',
      pogo: 'P50',
      untentVias: true,
    });

    for (const [label, res, expectedThick] of [
      ['TC1', res1, 3.0],
      ['TC2', res2, 4.0],
    ]) {
      const pp = res.artifacts.pressPlateStats;
      assert.equal(pp.thicknessMm, expectedThick, `${label}: expected ${expectedThick}mm press-plate`);
      assert.equal(pp.watertightCheck.manifold, true, `${label}: STL must be watertight manifold`);
      assert.equal(pp.watertightCheck.openEdges, 0, `${label}: STL must have 0 open edges`);
      assert.ok(pp.stlTriangles >= 150, `${label}: STL triangle count too low (${pp.stlTriangles})`);
      assert.ok(pp.stlVolumeMm3 > 1000, `${label}: STL volume must be positive`);
      assert.ok(pp.reliefWindowMm && pp.reliefWindowMm.w >= 12 && pp.reliefWindowMm.h >= 12, `${label}: relief window expected`);

      // Verify files exist on disk & have valid ASCII headers/entities
      const dxf = fs.readFileSync(res.artifacts.pressPlateDxfPath, 'utf8');
      assert.ok(dxf.includes('AC1009') && dxf.includes('ENTITIES') && dxf.includes('EOF'), `${label}: invalid R12 DXF`);
      const circleMatches = dxf.match(/\nCIRCLE\n/g) ?? [];
      assert.equal(circleMatches.length, 4, `${label}: DXF must have 4x M3 stud CIRCLE entities`);
      assert.ok(dxf.includes('RELIEF_WINDOW'), `${label}: DXF must emit RELIEF_WINDOW layer`);

      const stl = fs.readFileSync(res.artifacts.pressPlateStlPath, 'utf8');
      assert.ok(stl.startsWith('solid ') && stl.trimEnd().endsWith('endsolid ' + stl.split('\n')[0].slice(6).trim()));
      assert.ok(!stl.includes('NaN') && !stl.includes('Infinity'), `${label}: STL must contain zero NaN/Infinity`);
      const facetCount = (stl.match(/facet normal /g) ?? []).length;
      assert.equal(facetCount, pp.stlTriangles, `${label}: STL facet count must match stats`);

      const scad = fs.readFileSync(res.artifacts.pressPlateScadPath, 'utf8');
      assert.ok(scad.includes('linear_extrude') && scad.includes('MH1'), `${label}: valid OpenSCAD expected`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC7 — Direct .zip Archive Input (CLI + SDK) & Zero-Install Browser Bundle Parity', () => {
  const out = mkTmpDir('zip-web');
  try {
    // 7A: Direct .zip loading in Node SDK & CLI
    const proj = loadProject(RA6E2_ZIP);
    assert.equal(proj.projectName, 'RA6E2');
    assert.ok(proj.pcbs.length >= 1);

    const cliOut = execFileSync(
      process.execPath,
      [CLI, 'forge', RA6E2_ZIP, '--profile=bringup', '--pogo=P75', `--out=${out}`, '--json'],
      { encoding: 'utf8' },
    );
    const cliParsed = JSON.parse(cliOut);
    assert.equal(cliParsed.ok, true);
    assert.equal(cliParsed.layout.routedNets.length, 9);
    assert.equal(cliParsed.layout.unroutedNets.length, 0);

    // 7B: Exact minified browser bundle (docs/app/pogoforge-web.js) compiles BOTH RA6E2 & CyberTrack-A4 in-memory!
    const raZipBytes = new Uint8Array(fs.readFileSync(RA6E2_ZIP));
    const webRa = forgeFixtureInBrowser(
      { kind: 'zip', name: 'ra6e2.zip', bytes: raZipBytes },
      { profile: 'bringup', pogo: 'P75', side: 'auto', untentVias: false },
    );
    assert.equal(webRa.ok, true);
    assert.equal(webRa.layout.routedNets.length, 9);
    assert.equal(webRa.layout.unroutedNets.length, 0);
    assert.equal(webRa.verification.roundTripMaxResidualMm, 0);
    assert.equal(webRa.verification.carrierGate.summary.totalErrors, 0);
    assert.equal(webRa.artifacts.pressPlate.stats.watertightCheck.manifold, true);

    const ctZipBytes = new Uint8Array(fs.readFileSync(CYBER_ZIP));
    const webCt = forgeFixtureInBrowser(
      { kind: 'zip', name: 'cybertrack-a4.zip', bytes: ctZipBytes },
      { profile: 'ict', pogo: 'P50', side: 'auto', untentVias: true },
    );
    assert.equal(webCt.ok, true);
    assert.equal(webCt.layout.layerCount, 4);
    assert.equal(webCt.layout.routedNets.length, 108);
    assert.equal(webCt.layout.unroutedNets.length, 0);
    assert.ok(webCt.plan.supportPosts.length >= 1);
    assert.equal(webCt.layout.pinoutSafety.highVoltageAdjacentToLogic, false);
    assert.equal(webCt.verification.roundTripMaxResidualMm, 0);
    assert.equal(webCt.verification.carrierGate.summary.totalErrors, 0);

    // 7C: Browser ZIP packaging produces all 11 complete deliverables cleanly!
    const outZipBytes = buildFixtureZipBytes(webCt);
    const unzipped = unzipSync(outZipBytes);
    const names = Object.keys(unzipped).sort();
    for (const required of [
      'CyberTrack-A4-fixture/CyberTrack-A4-fixture.eprj3',
      'CyberTrack-A4-fixture/pcb/carrier.epcb2',
      'CyberTrack-A4-fixture/pcb/guide_plate.epcb2',
      'top_press_plate.dxf',
      'top_press_plate.stl',
      'top_press_plate.scad',
      'fixture_bom.csv',
      'probe_map.csv',
      'hil_manifest.json',
      'fixture_test.py',
      'microscope.html',
    ]) {
      assert.ok(names.includes(required), `Browser ZIP missing required deliverable: ${required}`);
      assert.ok(unzipped[required].length > 100, `Browser ZIP deliverable too small: ${required}`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('TC8 — Hardware Stackup, Multi-Edge Header Sizing, Dual-Side Guard & Support-Post Courtyard Regressions', () => {
  const raZipBytes = new Uint8Array(fs.readFileSync(RA6E2_ZIP));
  const ctZipBytes = new Uint8Array(fs.readFileSync(CYBER_ZIP));

  // 8A: Skewed multi-edge sizing (allowSmdPads=true adds extra pins to one edge without overflowing into MH1..MH4)
  const smdCt = forgeFixtureInBrowser(
    { kind: 'zip', name: 'cybertrack-a4.zip', bytes: ctZipBytes },
    { profile: 'ict', pogo: 'P50', side: 'auto', untentVias: true, allowSmdPads: true },
  );
  assert.equal(smdCt.ok, true);
  assert.equal(smdCt.layout.unroutedNets.length, 0);
  assert.equal(smdCt.verification.carrierGate.summary.totalErrors, 0);
  assert.equal(smdCt.verification.guidePlateGate.summary.totalErrors, 0);

  // 8B: Dual-side carrier-XY collision guard + clamshell warning (both CyberTrack-A4 and RA6E2)
  for (const [label, bytes, extra] of [
    ['CyberTrack dual', ctZipBytes, { allowSmdPads: false }],
    ['RA6E2 dual+smd', raZipBytes, { allowSmdPads: true }],
  ]) {
    const dualRes = forgeFixtureInBrowser(
      { kind: 'zip', name: 'dut.zip', bytes },
      { profile: 'ict', pogo: 'P50', side: 'dual', untentVias: true, ...extra },
    );
    assert.equal(dualRes.ok, true, `${label}: expected ok=true`);
    assert.equal(dualRes.layout.unroutedNets.length, 0, `${label}: expected 0 unrouted`);
    assert.equal(dualRes.verification.carrierGate.summary.totalErrors, 0, `${label}: expected 0 carrier DRC errors`);
    assert.ok(
      dualRes.plan.warnings.some((w) => w.includes('DUAL_SIDE_CLAMSHELL_NOTE')),
      `${label}: expected DUAL_SIDE_CLAMSHELL_NOTE warning`,
    );
  }

  // 8C: Underside M3 screw-head courtyard (>= 3.71 mm for P50) + exact working-height M-F brass standoff Z-stackup
  const stdCt = forgeFixtureInBrowser(
    { kind: 'zip', name: 'cybertrack-a4.zip', bytes: ctZipBytes },
    { profile: 'ict', pogo: 'P50', side: 'auto', untentVias: true },
  );
  assert.equal(stdCt.plan.supportPosts.length, 4);
  for (const sp of stdCt.plan.supportPosts) {
    for (const pr of stdCt.plan.probes) {
      const distMm = Math.hypot(sp.x - pr.x, sp.y - pr.y) / 39.37007874;
      assert.ok(distMm >= 3.71, `${sp.id} too close to ${pr.ref}: ${distMm.toFixed(2)} mm < 3.71 mm`);
    }
  }
  assert.ok(stdCt.artifacts.bomCsv.includes('M3x13mm + 12mm Brass Hex Standoff (M-F) + M3x0.5mm Washer (13.5mm effective)'));
  assert.ok(stdCt.artifacts.bomCsv.includes('DIN988-M3x0.5mm-SHIM'));
  assert.ok(stdCt.artifacts.bomCsv.includes('0-Cu 1.2mm FR4'));
});

test('TC9 — 3D Sandwich Scene Payload, Native JLCEDA Pro .eext Extension & --eda-drc Graceful Fallback', () => {
  const ctZipBytes = new Uint8Array(fs.readFileSync(CYBER_ZIP));
  const webCt = forgeFixtureInBrowser(
    { kind: 'zip', name: 'cybertrack-a4.zip', bytes: ctZipBytes },
    { profile: 'ict', pogo: 'P50', side: 'auto', untentVias: true },
  );

  // 9A: Live 3D exploded sandwich geometry payload exposed cleanly for viewer-3d.js
  assert.ok(Array.isArray(webCt.pcbNames) && webCt.pcbNames.length >= 1);
  assert.ok(webCt.scene3d, 'scene3d must be returned by browser bundle');
  assert.ok(webCt.scene3d.dutOutlineMm.length >= 6, 'CyberTrack-A4 L-shape outline expected (>=6 verts)');
  assert.ok(webCt.scene3d.cradleCavityMm.length >= 20, 'CyberTrack-A4 dogbone cavity polygon expected');
  assert.equal(webCt.scene3d.probesMm.length, 108);
  assert.equal(webCt.scene3d.supportPostsMm.length, 4);
  assert.ok(webCt.scene3d.stlText.startsWith('solid '), 'scene3d must include raw watertight STL mesh');

  // 9B: Official EasyEDA/JLCEDA Pro .eext extension bundle builds & validates
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-eext.mjs')], { cwd: ROOT, stdio: 'pipe' });
  const eextPath = path.join(ROOT, 'dist/pogoforge-lceda-extension.eext');
  assert.ok(fs.existsSync(eextPath), '.eext archive must exist');
  const eextEntries = unzipSync(fs.readFileSync(eextPath));
  assert.ok(eextEntries['extension.json'], '.eext must contain extension.json');
  assert.ok(eextEntries['dist/index.js'] && eextEntries['dist/index.js'].length > 50_000, '.eext must bundle pure-JS compiler');
  const extManifest = JSON.parse(new TextDecoder().decode(eextEntries['extension.json']));
  assert.equal(extManifest.name, 'pogoforge-dft-fixture');
  assert.ok(extManifest.headerMenus?.pcb?.length >= 1, 'extension.json must register PCB top menu');

  // 9C: CLI `verify --eda-drc` gracefully degrades offline without crashing
  const out = mkTmpDir('eda-drc');
  try {
    execFileSync(process.execPath, [CLI, 'forge', RA6E2_ZIP, '--profile=bringup', '--pogo=P75', `--out=${out}`], { stdio: 'pipe' });
    const verOut = execFileSync(process.execPath, [CLI, 'verify', out, '--eda-drc', '--json'], { encoding: 'utf8' });
    const verParsed = JSON.parse(verOut);
    assert.equal(verParsed.ok, true);
    assert.ok(verParsed.desktopDrc && typeof verParsed.desktopDrc.ran === 'boolean');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
