import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { unzipSync } from 'fflate';
import { buildFixtureZipBytes, forgeFixtureInBrowser } from '../docs/app/pogoforge-web.js';
import { forgeFixture, loadProject, parsePcbContent } from '../dist/index.js';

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

  // 9B: Official EasyEDA/JLCEDA Pro .eext extension bundle builds, exports official IIFE global, & ACTUALLY EXECUTES in sandbox!
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-eext.mjs')], { cwd: ROOT, stdio: 'pipe' });
  const eextPath = path.join(ROOT, 'dist/pogoforge-lceda-extension.eext');
  assert.ok(fs.existsSync(eextPath), '.eext archive must exist');
  const eextEntries = unzipSync(fs.readFileSync(eextPath));
  assert.ok(eextEntries['extension.json'], '.eext must contain extension.json');
  assert.ok(eextEntries['iframe/workbench.html'], '.eext must bundle local iframe/workbench.html');
  assert.ok(eextEntries['dist/index.js'] && eextEntries['dist/index.js'].length > 50_000, '.eext must bundle pure-JS compiler');
  const extManifest = JSON.parse(new TextDecoder().decode(eextEntries['extension.json']));
  assert.equal(extManifest.name, 'pogoforge-dft-fixture');
  assert.equal(extManifest.engines.eda, '>=2.2.0');
  assert.equal(extManifest.categories, 'Other');
  assert.ok(extManifest.headerMenus?.pcb?.length >= 1, 'extension.json must register PCB top menu');

  // Execute the compiled IIFE bundle inside node:vm against real RA6E2 .epcb2 source!
  const bundleCode = new TextDecoder().decode(eextEntries['dist/index.js']);
  const raEpcb2Text = fs.readFileSync(path.join(ROOT, 'fixtures/ra6e2/pcb/PCB1.epcb2'), 'utf8');
  let savedBlob = null;
  let savedName = '';
  const dialogMsgs = [];
  const iframeCalls = [];
  const sandbox = {
    console,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Int32Array,
    Uint32Array,
    Uint16Array,
    DataView,
    ArrayBuffer,
    Blob,
    Math,
    Date,
    JSON,
    Map,
    Set,
    Promise,
    Error,
    eda: {
      dmt_Pcb: { getCurrentPcbInfo: async () => ({ name: 'RA6E2-Live', uuid: 'u1' }) },
      sys_FileManager: { getDocumentSource: async () => raEpcb2Text },
      sys_FileSystem: {
        saveFile: async (blob, name) => {
          savedBlob = blob;
          savedName = name;
          return true;
        },
      },
      sys_IFrame: {
        openIFrame: async (htmlPath) => {
          iframeCalls.push(htmlPath);
          return true;
        },
      },
      sys_Dialog: { showInformationMessage: async (msg) => { dialogMsgs.push(msg); } },
      sys_Message: { showToastMessage: () => {} },
    },
  };
  vm.runInNewContext(bundleCode, sandbox);
  assert.ok(sandbox.edaEsbuildExportName, '.eext IIFE must expose official global edaEsbuildExportName');
  assert.equal(typeof sandbox.edaEsbuildExportName.forgeBringup, 'function');
  assert.equal(typeof sandbox.edaEsbuildExportName.forgeIct, 'function');
  assert.equal(typeof sandbox.edaEsbuildExportName.openWorkbench, 'function');
  return Promise.all([
    sandbox.edaEsbuildExportName.forgeBringup(),
    sandbox.edaEsbuildExportName.openWorkbench(),
  ]).then(async () => {
    assert.ok(savedBlob && savedName.endsWith('.zip'), `.eext forgeBringup must save a .zip (got ${savedName}, dialogs=${JSON.stringify(dialogMsgs)})`);
    const savedBuf = new Uint8Array(await savedBlob.arrayBuffer());
    const savedFiles = Object.keys(unzipSync(savedBuf));
    assert.ok(savedFiles.includes('top_press_plate.stl'), '.eext saved ZIP must include 3D top_press_plate.stl');
    assert.ok(savedFiles.includes('fixture_bom.csv'), '.eext saved ZIP must include fixture_bom.csv');
    assert.equal(iframeCalls[0], '/iframe/workbench.html', '.eext openWorkbench must open packaged local iframe path');

    // 9C: CLI `verify --eda-drc` gracefully degrades offline AND passes `--path` + `--destroy` with noisy stdout when desktop CLI is present!
    const out = mkTmpDir('eda-drc');
    try {
      const zipPatchRes = forgeFixture({
        inputPath: CYBER_ZIP,
        outputDir: path.join(out, 'zip-patch'),
        profile: 'ict',
        side: 'auto',
        pogo: 'P50',
        untentVias: true,
        patchDut: true,
      });
      assert.equal(zipPatchRes.ok, true, '.zip + --patch-dut must succeed in-memory without ENOENT');
      assert.equal(zipPatchRes.verification.dutPatchDeltaZero, true, '.zip + --patch-dut must pass Delta-0');

      const guideParsed = parsePcbContent(fs.readFileSync(zipPatchRes.emitted.guidePlatePcbPath, 'utf8'), 'guide_plate.epcb2');
      assert.ok(
        guideParsed.stackup.boardThicknessMm >= 1.15 && guideParsed.stackup.boardThicknessMm <= 1.25,
        `guide_plate LAYER_PHYS must be ~1.2mm FR4 (got ${guideParsed.stackup.boardThicknessMm}mm)`,
      );

      execFileSync(process.execPath, [CLI, 'forge', RA6E2_ZIP, '--profile=bringup', '--pogo=P75', `--out=${out}`], { stdio: 'pipe' });
      const verOut = execFileSync(process.execPath, [CLI, 'verify', out, '--eda-drc', '--json'], { encoding: 'utf8' });
      const verParsed = JSON.parse(verOut);
      assert.equal(verParsed.ok, true);
      assert.ok(verParsed.desktopDrc && typeof verParsed.desktopDrc.ran === 'boolean');

      // Mock LCEDA_PRO_CLI proving `--path` is passed to `open`, Electron noise is stripped, and `--destroy` is passed on close
      const mockBin = path.join(out, 'mock-lceda-pro.mjs');
      const argsLog = path.join(out, 'mock-args.jsonl');
      fs.writeFileSync(
        mockBin,
        `#!${process.execPath}
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(argsLog)}, JSON.stringify(args) + '\\n');
if (args[0] === '--help') { console.log('EasyEDA Pro CLI mock 4.1.126'); process.exit(0); }
if (args[0] === 'doctor') { console.log('Electron noise\\n{"ok":true,"value":{"connected":true}}'); process.exit(0); }
if (args[0] === 'open') {
  if (!args.includes('--path') || !args.includes('--headless')) { console.error('Missing --path'); process.exit(2); }
  console.log('[X11 warn]\\n{"ok":true,"value":{"sessionId":"sess-mock-1"}}');
  process.exit(0);
}
if (args[0] === 'invoke') {
  if (!args.includes('--code-file')) { console.error('Missing --code-file'); process.exit(2); }
  console.log('GTK log\\n{"ok":true,"value":{"boardsCount":2,"totalViolations":0,"allPassed":true,"details":[]}}');
  process.exit(0);
}
if (args[0] === 'session' && args[1] === 'close') {
  if (!args.includes('--destroy')) { console.error('Missing --destroy'); process.exit(2); }
  console.log('{"ok":true}');
  process.exit(0);
}
process.exit(0);
`,
        { mode: 0o755 },
      );
      const mockVer = JSON.parse(
        execFileSync(process.execPath, [CLI, 'verify', out, '--eda-drc', '--json'], {
          encoding: 'utf8',
          env: { ...process.env, LCEDA_PRO_CLI: mockBin },
        }),
      );
      assert.equal(mockVer.ok, true);
      assert.equal(mockVer.desktopDrc.ran, true);
      assert.equal(mockVer.desktopDrc.ok, true);
      assert.equal(mockVer.desktopDrc.boardsCount, 2);
      const loggedCalls = fs.readFileSync(argsLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      assert.ok(loggedCalls.some((a) => a[0] === 'open' && a[1] === '--path' && a.includes('--headless')));
      assert.ok(loggedCalls.some((a) => a[0] === 'invoke' && a.includes('--code-file')));
      assert.ok(loggedCalls.some((a) => a[0] === 'session' && a[1] === 'close' && a.includes('--destroy')));
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }

    // 9D: Security regression — Python docstring injection & --patch-dut path traversal neutralization
    const secTmp = mkTmpDir('sec-guard');
    try {
      const evilProj = path.join(secTmp, 'evil-in');
      fs.mkdirSync(path.join(evilProj, 'pcb'), { recursive: true });
      fs.copyFileSync(path.join(ROOT, 'fixtures/ra6e2/pcb/PCB1.epcb2'), path.join(evilProj, 'pcb/PCB1.epcb2'));
      const canary = path.join(secTmp, 'rce-canary.txt');
      fs.writeFileSync(
        path.join(evilProj, 'evil.eprj3'),
        JSON.stringify({ name: `../../../pwn"""\nopen(${JSON.stringify(canary)},"w").write("1")\n"""`, format: 'folder' }),
      );
      const secOut = path.join(secTmp, 'out');
      const secRes = forgeFixture({
        inputPath: evilProj,
        outputDir: secOut,
        profile: 'bringup',
        side: 'auto',
        pogo: 'P75',
        patchDut: true,
        untentVias: true,
      });
      if (secRes.emitted.dutPatchedPcbPath) {
        assert.ok(
          path.resolve(secRes.emitted.dutPatchedPcbPath).startsWith(path.resolve(secOut) + path.sep),
          'Patched DUT path must never escape outputDir',
        );
      }
      const pyText = fs.readFileSync(secRes.artifacts.testScriptPath, 'utf8');
      const pyHeader = pyText.slice(0, 400);
      assert.ok(!pyHeader.includes('open('), 'Python docstring header must sanitize injected open() call');
      assert.ok(!pyHeader.includes('"""\nopen'), 'Triple-quote breakout must be neutralized');
      execFileSync('python3', ['-m', 'py_compile', secRes.artifacts.testScriptPath], { stdio: 'pipe' });
      execFileSync('python3', [secRes.artifacts.testScriptPath, '--dry-run'], { stdio: 'pipe' });
      assert.equal(fs.existsSync(canary), false, 'Executing generated fixture_test.py must never execute injected payload');
    } finally {
      fs.rmSync(secTmp, { recursive: true, force: true });
    }
  });
});
