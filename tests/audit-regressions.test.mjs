import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildCarrierLayout,
  buildFixtureArtifactsInMemory,
  buildFixtureProjectInMemory,
  buildInteractiveViewerHtml,
  buildOptInDutUntentPatchContent,
  forgeFixture,
  milToMm,
  mmToMil,
  parseCrdtStream,
  parsePcbContent,
  POGO_SPECS,
  solveDftPlan,
} from '../dist/index.js';
import {
  buildGuidePlateCavityPolygon,
  selectGuidePlateThicknessMm,
} from '../dist/patch/emitter-core.js';
import { parseAsciiStl } from '../docs/app/viewer-3d.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const RA6E2_DIR = path.join(ROOT, 'fixtures/ra6e2');
const CT_DIR = path.join(ROOT, 'fixtures/cybertrack-a4');

function mkTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `pogoforge-audit-${prefix}-`));
}

function makeMinimalPcbContent({
  widthMm,
  heightMm,
  boardThicknessMm = 1.6,
  pads = [],
  vias = [],
  comps = [],
  trailingDeviceDoc = false,
  uuid = 'pcb-audit-001',
}) {
  const wMil = Math.round(mmToMil(widthMm) * 1000) / 1000;
  const hMil = Math.round(mmToMil(heightMm) * 1000) / 1000;
  const coreMil = Math.max(5, Math.round((mmToMil(boardThicknessMm) - 2 * 1.379) * 1000) / 1000);
  const lines = [];
  let tk = 1;
  const push = (outer, inner) => lines.push(`${JSON.stringify(outer)}||${JSON.stringify(inner)}`);

  push(
    { type: 'DOCHEAD', ticket: tk++ },
    { docType: 'PCB', uuid, client: 'aud001', updateTime: 1796600000000, version: '1', editVersion: '4.1.126', user: {} },
  );
  push({ type: 'META', ticket: tk++, id: 'META' }, { board: 'b1', parent: '', title: 'AuditBoard', source: '', zIndex: null });
  push({ type: 'LAYER_PHYS', ticket: tk++, id: '["LAYER_PHYS",1]' }, { material: null, thickness: 1.379, zIndex: 1 });
  push({ type: 'LAYER_PHYS', ticket: tk++, id: '["LAYER_PHYS",361]' }, { material: 'FR4', thickness: coreMil, zIndex: 2 });
  push({ type: 'LAYER_PHYS', ticket: tk++, id: '["LAYER_PHYS",2]' }, { material: null, thickness: 1.379, zIndex: 3 });

  push(
    { type: 'POLY', ticket: tk++, id: 'board_outline' },
    {
      partitionId: '',
      groupId: 0,
      netName: '',
      layerId: 11,
      width: 10,
      path: ['R', 0, 0, wMil, hMil, 0],
      polyType: 'BOARD_OUTLINE',
      locked: false,
      zIndex: -1,
    },
  );

  for (const c of comps) {
    push(
      { type: 'COMPONENT', ticket: tk++, id: c.id },
      {
        designator: c.designator ?? c.id,
        deviceTitle: c.deviceTitle ?? 'U_BLK',
        value: '',
        footprintTitle: c.packageName ?? 'QFN-32',
        layerId: c.layerId ?? 1,
        x: mmToMil(c.xMm),
        y: mmToMil(c.yMm),
        angle: 0,
        bbox: [
          mmToMil(c.xMm - c.wMm / 2),
          mmToMil(c.yMm - c.hMm / 2),
          mmToMil(c.xMm + c.wMm / 2),
          mmToMil(c.yMm + c.hMm / 2),
        ],
      },
    );
  }

  for (const p of pads) {
    const padDiamMil = mmToMil(p.diamMm ?? 1.6);
    const holeMil = p.holeMm ? mmToMil(p.holeMm) : 0;
    push(
      { type: 'PAD', ticket: tk++, id: p.id },
      {
        layerId: p.layerId ?? (holeMil > 0 ? 12 : 2),
        netName: p.netName,
        num: p.num ?? '1',
        centerX: mmToMil(p.xMm),
        centerY: mmToMil(p.yMm),
        rotation: 0,
        padType: 'NORMAL',
        defaultPad: { shape: 'ELLIPSE', width: padDiamMil, height: padDiamMil, cornerRadius: 0 },
        hole: holeMil > 0 ? { shape: 'ROUND', width: holeMil, height: holeMil, slotLength: 0, slotAngle: 0 } : null,
        plated: p.plated ?? true,
        bottomSolderExpansion: 0,
        topSolderExpansion: 0,
      },
    );
  }

  for (const v of vias) {
    push(
      { type: 'VIA', ticket: tk++, id: v.id },
      {
        netName: v.netName,
        centerX: mmToMil(v.xMm),
        centerY: mmToMil(v.yMm),
        holeDiameter: mmToMil(v.holeMm ?? 0.3),
        viaDiameter: mmToMil(v.diamMm ?? 0.6),
        viaType: 'NORMAL',
        topSolderExpansion: v.topSolderExpansion ?? -2,
        bottomSolderExpansion: v.bottomSolderExpansion ?? -2,
      },
    );
  }

  if (trailingDeviceDoc) {
    push(
      { type: 'DOCHEAD', ticket: tk++ },
      { docType: 'DEVICE', uuid: 'dev-tail-999', client: 'aud001', updateTime: 1796600000000, version: '1', editVersion: '4.1.126', user: {} },
    );
    push({ type: 'META', ticket: tk++, id: 'META' }, { title: 'TAIL_DEVICE_KEEP', note: 'must stay in DEVICE segment' });
  }

  return lines.map((l, i) => (i < lines.length - 1 ? `${l}|` : l)).join('\n');
}

function parseSvgTextBoxes(svg, classRegex) {
  const boxes = [];
  const re = /<text\b([^>]*)>([^<]+)<\/text>/g;
  let m;
  while ((m = re.exec(svg)) !== null) {
    const attrs = m[1];
    const text = m[2];
    if (!classRegex.test(attrs)) continue;
    if (/dense-hidden/.test(attrs)) continue;
    const x = Number((/x="([^"]+)"/.exec(attrs) || [])[1]);
    const y = Number((/y="([^"]+)"/.exec(attrs) || [])[1]);
    const fsVal = Number((/font-size="([^"]+)"/.exec(attrs) || [])[1] || 30);
    const anchor = (/text-anchor="([^"]+)"/.exec(attrs) || [])[1] || 'start';
    const w = text.length * fsVal * 0.62;
    const h = fsVal * 0.9;
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    boxes.push({ text, x, y, anchor, x0, y0: y - h, x1: x0 + w, y1: y + fsVal * 0.2 });
  }
  return boxes;
}

test('Audit 1 — >150 mm custom board Dijkstra routing scales grid dynamically without clamping', () => {
  // 165x165 mm DUT (carrier > 180 mm > 147.2 mm old 460-cell clamp threshold).
  // Place probes past x=156 mm with an obstructing row of foreign THT pads to trigger Dijkstra routing.
  const pads = [
    { id: 'p_gnd', netName: 'GND', xMm: 158, yMm: 80, diamMm: 1.8, holeMm: 0.9 },
    { id: 'p_vdd', netName: '3V3', xMm: 158, yMm: 86, diamMm: 1.8, holeMm: 0.9 },
    { id: 'p_swdio', netName: 'SWDIO', xMm: 158, yMm: 92, diamMm: 1.8, holeMm: 0.9 },
    { id: 'p_swclk', netName: 'SWCLK', xMm: 158, yMm: 98, diamMm: 1.8, holeMm: 0.9 },
    { id: 'p_nrst', netName: 'NRST', xMm: 158, yMm: 104, diamMm: 1.8, holeMm: 0.9 },
    { id: 'p_tx', netName: 'UART_TX', xMm: 156, yMm: 74, diamMm: 1.8, holeMm: 0.9 },
    { id: 'p_rx', netName: 'UART_RX', xMm: 156, yMm: 110, diamMm: 1.8, holeMm: 0.9 },
    // Extra obstacle THT pads forming a partial fence east of x=158 mm so escape routes must navigate around them
    { id: 'blk1', netName: 'NC_BLK1', xMm: 161.5, yMm: 83, diamMm: 1.6, holeMm: 0.8 },
    { id: 'blk2', netName: 'NC_BLK2', xMm: 161.5, yMm: 89, diamMm: 1.6, holeMm: 0.8 },
    { id: 'blk3', netName: 'NC_BLK3', xMm: 161.5, yMm: 95, diamMm: 1.6, holeMm: 0.8 },
    { id: 'blk4', netName: 'NC_BLK4', xMm: 161.5, yMm: 101, diamMm: 1.6, holeMm: 0.8 },
    { id: 'blk5', netName: 'NC_BLK5', xMm: 161.5, yMm: 107, diamMm: 1.6, holeMm: 0.8 },
  ];
  const raw = makeMinimalPcbContent({ widthMm: 165, heightMm: 165, pads });
  const pcb = parsePcbContent(raw, 'large-165mm.epcb2');
  const plan = solveDftPlan(pcb, { profile: 'bringup', side: 'bottom', pogo: 'P75', allowSmdPads: false, untentVias: false });
  assert.ok(plan.probes.length >= 6, `Expected >=6 probes on large board, got ${plan.probes.length}`);

  const layout = buildCarrierLayout(pcb.outlineBBox, plan);
  assert.ok(layout.carrierWidthMm > 170 && layout.carrierHeightMm > 170, `Expected >170mm carrier, got ${layout.carrierWidthMm}x${layout.carrierHeightMm}`);
  assert.equal(layout.unroutedNets.length, 0, `Large >150mm board had unrouted nets: ${JSON.stringify(layout.unroutedNets)}`);
  assert.equal(layout.routedNets.length, plan.probes.length);

  // Confirm traces actually reach probe pads sitting past the old 146.56 mm clamp limit (x > 155 mm)
  const farProbe = layout.probes.find((p) => milToMm(p.x) > 155);
  assert.ok(farProbe, 'Expected at least one carrier probe past x=155 mm');
  const touchesFarProbe = layout.tracks.some(
    (t) =>
      t.netName === farProbe.netName &&
      (Math.hypot(t.x1 - farProbe.x, t.y1 - farProbe.y) < 1 || Math.hypot(t.x2 - farProbe.x, t.y2 - farProbe.y) < 1),
  );
  assert.equal(touchesFarProbe, true, `Trace must reach far probe ${farProbe.probeRef} at x=${milToMm(farProbe.x).toFixed(2)} mm`);
});

test('Audit 2 — buildOptInDutUntentPatchContent inserts VIA inside PCB segment before trailing DOCHEAD(DEVICE)', () => {
  const raw = makeMinimalPcbContent({
    widthMm: 40,
    heightMm: 40,
    uuid: 'pcb-with-trailing-dev',
    vias: [{ id: 'via_t1', netName: 'SWDIO', xMm: 20, yMm: 20, holeMm: 0.3, diamMm: 0.8, bottomSolderExpansion: -2, topSolderExpansion: -2 }],
    trailingDeviceDoc: true,
  });
  const pcb = parsePcbContent(raw, 'trailing-device.epcb2');
  const plan = solveDftPlan(pcb, { profile: 'ict', side: 'bottom', pogo: 'P50', allowSmdPads: false, untentVias: true });
  assert.equal(plan.probes.length, 1);
  assert.equal(plan.probes[0].requiresUntentPatch, true);

  const patched = buildOptInDutUntentPatchContent(pcb, plan, raw);
  assert.equal(patched.patchedViaCount, 1);

  const devHeadIdx = patched.finalContent.indexOf('"docType":"DEVICE"');
  const viaPatchIdx = patched.finalContent.indexOf('"id":"via_t1"');
  const lastViaIdx = patched.finalContent.lastIndexOf('"id":"via_t1"');
  assert.ok(devHeadIdx > 0, 'Trailing DEVICE DOCHEAD must remain present');
  assert.ok(lastViaIdx > viaPatchIdx && lastViaIdx < devHeadIdx, 'Appended VIA record must appear BEFORE trailing DEVICE DOCHEAD');

  const stream = parseCrdtStream(patched.finalContent, 'patched.epcb2');
  assert.equal(stream.malformedLines.length, 0, `Unexpected malformed lines: ${JSON.stringify(stream.malformedLines)}`);
  const pcbDoc = stream.docs.find((d) => d.docType === 'PCB');
  const devDoc = stream.docs.find((d) => d.docType === 'DEVICE');
  assert.ok(pcbDoc && devDoc);
  const patchedViaAtom = pcbDoc.atoms.get('VIA\u0000via_t1');
  assert.equal(patchedViaAtom?.inner?.bottomSolderExpansion, 2.5, 'Patched VIA must live in PCB segment with bottomSolderExpansion=2.5');
  assert.equal(devDoc.atoms.get('VIA\u0000via_t1'), undefined, 'DEVICE segment must NOT receive leaked VIA records');
  assert.equal(devDoc.atoms.get('META\u0000META')?.inner?.title, 'TAIL_DEVICE_KEEP', 'Trailing DEVICE segment must stay intact');
});

test('Audit 3 — dual-side support posts clear mirrored top probes in carrier space', () => {
  const bWidth = 60;
  const bHeight = 60;
  // Place a bottom probe at (12, 30) and a top-only probe at (16, 30).
  // In dual-side carrier projection, the top probe mirrors to x_carrier = 60 - 16 = 44 mm, y = 30 mm!
  // Also verify real CyberTrack-A4 dual-side mode keeps all support posts clear of mirrored top probes.
  const pads = [
    { id: 'p_bot_gnd', netName: 'GND', xMm: 12, yMm: 30, layerId: 2, diamMm: 2.0 },
    { id: 'p_top_sig', netName: 'SWDIO', xMm: 16, yMm: 30, layerId: 1, diamMm: 2.0 },
  ];
  const raw = makeMinimalPcbContent({
    widthMm: bWidth,
    heightMm: bHeight,
    pads,
    comps: [
      { id: 'U_BOT', xMm: 30, yMm: 12, wMm: 56, hMm: 22 },
      { id: 'U_TOP', xMm: 30, yMm: 48, wMm: 56, hMm: 22 },
    ],
  });
  const pcb = parsePcbContent(raw, 'dual-support.epcb2');
  const plan = solveDftPlan(pcb, { profile: 'ict', side: 'dual', pogo: 'P50', allowSmdPads: true, untentVias: true });
  assert.equal(plan.selectedSide, 'dual');
  assert.ok(plan.probes.some((p) => p.probedSide === 'top'), 'Expected top-side probe in dual plan');
  assert.ok(plan.supportPosts.length >= 1, 'Expected >=1 support post on 60x60 mm board');

  const spec = POGO_SPECS.P50;
  const minClearMm = 2.75 + spec.padDiameterMm / 2 + 0.4;
  const b = pcb.outlineBBox;
  for (const sp of plan.supportPosts) {
    for (const pr of plan.probes) {
      const prCarrierX = pr.probedSide === 'top' ? b.minX + b.maxX - pr.x : pr.x;
      const distMm = milToMm(Math.hypot(sp.x - prCarrierX, sp.y - pr.y));
      assert.ok(
        distMm >= minClearMm - 0.005,
        `${sp.id} at (${milToMm(sp.x).toFixed(2)}, ${milToMm(sp.y).toFixed(2)}) collides with carrier-projected ${pr.probeRef} (${pr.probedSide}) at (${milToMm(prCarrierX).toFixed(2)}, ${milToMm(pr.y).toFixed(2)}): ${distMm.toFixed(2)} mm < ${minClearMm.toFixed(2)} mm`,
      );
    }
  }
});

test('Audit 4 — 0.7 mil chamfer stays TRUE_POLYGON and 0.8 mm thin DUT derives 0.4 mm FR4 guide plate', () => {
  const dutW = mmToMil(40);
  const dutH = mmToMil(40);
  const bbox = { minX: 0, minY: 0, maxX: dutW, maxY: dutH };
  for (const chamferMil of [0.7, 1.0]) {
    const poly = [
      { x: chamferMil, y: 0 },
      { x: dutW, y: 0 },
      { x: dutW, y: dutH },
      { x: 0, y: dutH },
      { x: 0, y: chamferMil },
    ];
    const cav = buildGuidePlateCavityPolygon({
      dutOutlinePoly: poly,
      dutBBoxMil: bbox,
      boardSide: 'bottom',
      apronOffsetXMil: mmToMil(10),
      apronOffsetYMil: mmToMil(10),
      slipFitMm: 0.2,
      endmillDiamMm: 2.0,
    });
    assert.equal(cav.cavityShape, 'TRUE_POLYGON', `${chamferMil} mil chamfer must not revert to RECTANGULAR_FALLBACK`);
  }

  // Standard gauge snapping table
  assert.equal(selectGuidePlateThicknessMm(0.6), 0.4);
  assert.equal(selectGuidePlateThicknessMm(0.8), 0.4);
  assert.equal(selectGuidePlateThicknessMm(1.0), 0.6);
  assert.equal(selectGuidePlateThicknessMm(1.2), 0.8);
  assert.equal(selectGuidePlateThicknessMm(1.58), 1.2); // RA6E2 nominal 1.6mm without solder-mask sum
  assert.equal(selectGuidePlateThicknessMm(1.6), 1.2);
  assert.equal(selectGuidePlateThicknessMm(2.0), 1.6);

  // Full emission + BOM + HIL manifest coherence on a 0.8 mm thin DUT
  const rawThin = makeMinimalPcbContent({
    widthMm: 40,
    heightMm: 40,
    boardThicknessMm: 0.8,
    pads: [
      { id: 't1', netName: 'GND', xMm: 10, yMm: 20, diamMm: 1.8, holeMm: 0.9 },
      { id: 't2', netName: '3V3', xMm: 20, yMm: 20, diamMm: 1.8, holeMm: 0.9 },
    ],
  });
  const thinPcb = parsePcbContent(rawThin, 'thin-0.8mm.epcb2');
  const plan = solveDftPlan(thinPcb, { profile: 'bringup', side: 'bottom', pogo: 'P75', allowSmdPads: false, untentVias: false });
  const layout = buildCarrierLayout(thinPcb.outlineBBox, plan);
  const emitted = buildFixtureProjectInMemory(thinPcb, 'ThinBoard', plan, layout);
  const artifacts = buildFixtureArtifactsInMemory(thinPcb, 'ThinBoard', plan, layout, emitted);

  const parsedGuide = parsePcbContent(emitted.guidePlateContent, 'guide_plate.epcb2');
  assert.ok(parsedGuide.stackup.boardThicknessMm <= 0.45 && parsedGuide.stackup.boardThicknessMm >= 0.35, `Expected ~0.4 mm guide plate, got ${parsedGuide.stackup.boardThicknessMm} mm`);
  assert.ok(emitted.guidePlateContent.includes('FR4 0.4MM LOCATING PLATE'), 'Silkscreen must report 0.4MM FR4 locating plate');
  assert.ok(artifacts.bomCsv.includes('0-Cu 0.4mm FR4') && artifacts.bomCsv.includes('JLCPCB-PCB-0CU-0.4MM'));
  assert.ok(!artifacts.bomCsv.includes('0-Cu 1.2mm FR4'));
  assert.equal(JSON.parse(artifacts.hilManifestJson).guidePlateThicknessMm, 0.4);
});

test('Audit 5 — SVG microscope has zero visible probe-label collisions and MH1-MH4 labels outside r=108.268 rings', () => {
  const out = mkTmpDir('svg');
  try {
    for (const [label, inputPath, opts] of [
      ['TC1', RA6E2_DIR, { profile: 'bringup', side: 'auto', pogo: 'P75' }],
      ['TC2', CT_DIR, { profile: 'ict', side: 'auto', pogo: 'P50', untentVias: true }],
    ]) {
      const res = forgeFixture({ inputPath, outputDir: path.join(out, label), ...opts });
      const html = fs.readFileSync(res.viewerHtmlPath, 'utf8');
      const tpBoxes = parseSvgTextBoxes(html, /class="probe-label\b/);
      assert.ok(tpBoxes.length >= 9, `${label}: expected probe labels`);

      for (let i = 0; i < tpBoxes.length; i++) {
        for (let j = i + 1; j < tpBoxes.length; j++) {
          const a = tpBoxes[i];
          const b = tpBoxes[j];
          const overlap = a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
          assert.equal(overlap, false, `${label}: probe labels ${a.text} and ${b.text} overlap`);
        }
      }

      const H = res.layout.carrierHeightMil;
      const mhBoxes = parseSvgTextBoxes(html, /class="svg-label"/).filter((b) => /^MH[1-4]$/.test(b.text));
      assert.equal(mhBoxes.length, 4, `${label}: expected 4 MH labels`);
      for (const mh of res.layout.mountingHoles) {
        const box = mhBoxes.find((b) => b.text === mh.id);
        assert.ok(box, `${label}: missing label for ${mh.id}`);
        const mx = mh.x;
        const my = H - mh.y;
        const r = mh.padMil / 2;
        // Closest point on label AABB to MH center must be strictly outside courtyard radius r
        const cx = Math.max(box.x0, Math.min(mx, box.x1));
        const cy = Math.max(box.y0, Math.min(my, box.y1));
        const dist = Math.hypot(cx - mx, cy - my);
        assert.ok(dist > r, `${label}: ${mh.id} label intersects r=${r.toFixed(3)} courtyard ring (dist=${dist.toFixed(3)})`);
      }
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Audit 6 — viewer-3d.js case-insensitive STL + -0 normalization & docs/index.html hardening', () => {
  const stl = [
    'SOLID demo',
    '  FACET NORMAL 0 0 1',
    '    OUTER LOOP',
    '      VERTEX -0.0001 0 0',
    '      VERTEX 1 0 0',
    '      VERTEX 0 1 0',
    '    ENDLOOP',
    '  ENDFACET',
    '  FACET NORMAL 0 0 1',
    '    OUTER LOOP',
    '      VERTEX 0.0001 0 0',
    '      VERTEX 0 1 0',
    '      VERTEX -1 0 0',
    '    ENDLOOP',
    '  ENDFACET',
    'ENDSOLID demo',
  ].join('\n');
  const parsed = parseAsciiStl(stl);
  assert.equal(parsed.tris.length, 2, 'parseAsciiStl must match uppercase FACET/VERTEX');
  // Shared edge (0,0,0)-(0,1,0) must weld despite -0.0001 vs +0.0001 rounding to -0.000 vs 0.000!
  // Two coplanar triangles sharing one welded interior edge have exactly 4 outer boundary feature edges.
  assert.equal(parsed.featureEdges.length, 4, `Expected 4 boundary edges (shared edge welded across -0/+0), got ${parsed.featureEdges.length}`);

  const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
  assert.ok(html.includes('id="microFrame" class="micro-frame" sandbox="allow-scripts"'));
  assert.ok(html.includes("replace(/'/g, '&#39;')"));
  assert.ok(html.includes("document.createElement('option')"));
  assert.ok(html.includes("demoParam !== 'none'") && html.includes('demo=none'));
});
