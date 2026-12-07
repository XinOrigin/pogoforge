import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import {
  buildCarrierLayout,
  buildInteractiveViewerHtml,
  carrierToDutWorld,
  dist2D,
  extractPolygonPoints,
  loadProject,
  loadProjectFromZipBytes,
  mapDutToCarrier,
  milToMm,
  parseCrdtStream,
  parsePcbContent,
  parsePcbFile,
  solveDftPlan,
  validatePcbDualGate,
} from '../dist/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const RA6E2_DIR = path.join(ROOT, 'fixtures/ra6e2');
const CT_DIR = path.join(ROOT, 'fixtures/cybertrack-a4');

test('CRDT parser handles DOCHEAD segmentation, ticket resolution, and tombstones', () => {
  const sample = [
    '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"u1","client":"c1"}|',
    '{"type":"NET","ticket":1,"id":"[\\"NET\\",\\"A\\"]"}||{"netType":null}|',
    '{"type":"NET","ticket":3,"id":"[\\"NET\\",\\"A\\"]"}||{"netType":"电源"}|',
    '{"type":"NET","ticket":2,"id":"[\\"NET\\",\\"A\\"]"}||{"netType":"stale"}|',
    '{"type":"NET","ticket":1,"id":"[\\"NET\\",\\"DEL\\"]"}||{"netType":null}|',
    '{"type":"NET","ticket":5,"id":"[\\"NET\\",\\"DEL\\"]"}||',
  ].join('\n');
  const stream = parseCrdtStream(sample);
  assert.equal(stream.malformedLines.length, 0);
  assert.equal(stream.docs.length, 1);
  const netA = stream.docs[0].atoms.get('NET\u0000["NET","A"]');
  assert.equal(netA?.inner?.netType, '电源');
  const netDel = stream.docs[0].atoms.get('NET\u0000["NET","DEL"]');
  assert.equal(netDel?.inner, null);
});

test('RA6E2-eprj3 (Apache-2.0, 2L) parses accurately and R(+theta)*M_y hits routed bottom tracks', () => {
  const proj = loadProject(RA6E2_DIR);
  assert.equal(proj.projectName, 'RA6E2');
  assert.ok(proj.pcbs.length >= 2, 'RA6E2 should expose multiple PCBs');
  const pcb1 = proj.pcbs[0];
  assert.equal(pcb1.pcbTitle, 'PCB1');
  assert.equal(pcb1.components.length, 35);
  assert.ok(pcb1.vias.length >= 100);
  assert.ok(pcb1.tracks.length >= 400);
  assert.equal(pcb1.npthHoles.length, 0, 'RA6E2 has 0 NPTH tooling holes');
  assert.ok(pcb1.nets.has('SWDIO'));
  assert.ok(pcb1.nets.has('SWCLK'));
  assert.ok(pcb1.nets.has('NRST'));
  assert.equal(pcb1.nets.get('P814_USB_DP')?.differentialName, 'USB_DP');

  // Empirical R(+theta)*M_y transform proof: bottom 90/270 deg pads must land on their net track endpoints!
  const bottomRotComps = new Set(
    pcb1.components
      .filter((c) => c.layerId === 2 && (Math.abs(c.angle % 180) === 90))
      .map((c) => c.id),
  );
  const rotBottomPads = pcb1.pads.filter((p) => p.compId && bottomRotComps.has(p.compId) && p.netName);
  let hits = 0;
  for (const pad of rotBottomPads) {
    const matched = pcb1.tracks.some(
      (t) =>
        t.netName === pad.netName &&
        (dist2D(pad, { x: t.x1, y: t.y1 }) < 3 || dist2D(pad, { x: t.x2, y: t.y2 }) < 3),
    );
    if (matched) hits += 1;
  }
  assert.ok(hits >= 20, `Expected >=20 bottom 90/270 deg pad->track hits via R(+theta)*M_y, got ${hits}/${rotBottomPads.length}`);

  // Exact 3D registration kinematics:
  // - bottom probing (DUT Top-Up on Carrier Top): X is UNFLIPPED (right stays right!)
  // - top probing (DUT inverted Top-Down on Carrier Top): X IS MIRRORED (right maps to left!)
  const midX = (pcb1.outlineBBox.minX + pcb1.outlineBBox.maxX) / 2;
  const rightPad = pcb1.pads.find((p) => p.x > midX + 200);
  assert.ok(rightPad, 'Expected pad on right half of RA6E2');
  const botMapped = mapDutToCarrier(rightPad, pcb1.outlineBBox, 'bottom', 393.7, 472.4);
  const topMapped = mapDutToCarrier(rightPad, pcb1.outlineBBox, 'top', 393.7, 472.4);
  const carrierMidX = (pcb1.outlineBBox.maxX - pcb1.outlineBBox.minX) / 2 + 393.7;
  assert.ok(botMapped.x > carrierMidX, 'Bottom probing (DUT Top-Up) MUST keep right-side pad on right half of carrier');
  assert.ok(topMapped.x < carrierMidX, 'Top probing (DUT Top-Down) MUST mirror right-side pad to left half of carrier');

  for (const side of ['bottom', 'top']) {
    for (const pad of pcb1.pads) {
      const mp = mapDutToCarrier(pad, pcb1.outlineBBox, side, 393.7, 472.4);
      const back = carrierToDutWorld(mp, pcb1.outlineBBox, side, 393.7, 472.4);
      assert.ok(milToMm(dist2D(pad, back)) < 1e-6);
    }
  }
});

test('CyberTrack-A4 (Apache-2.0, 4L) parses 218 comps, 920 vias, 4 NPTH holes, and flags missing inner LAYER_PHYS', () => {
  const proj = loadProject(CT_DIR);
  const pcb = proj.pcbs[0];
  assert.equal(pcb.components.length, 218);
  assert.equal(pcb.vias.length, 920);
  assert.ok(pcb.tracks.length > 10000);
  assert.equal(pcb.npthHoles.length, 4);
  assert.equal(pcb.stackup.assumedProfile, true, 'Must flag missing inner 15/16 LAYER_PHYS explicitly');
  assert.ok(pcb.stackup.assumedProfileHash.length === 16);
  assert.equal(pcb.solderRule.viaBotExpanMil, -1000);
});

test('Strict semantic validator catches illegal PAD.layerId=15 blindspot missed by validate-source.js', () => {
  const tmpFile = path.join(os.tmpdir(), `pogoforge-bad-layer-${Date.now()}.epcb2`);
  const bad = [
    '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"bad1","client":"c1","updateTime":1,"version":"1","editVersion":"4.1.126","user":{}}|',
    '{"type":"META","ticket":2,"id":"META"}||{"board":"","parent":"","title":"bad","source":"","zIndex":0}|',
    '{"type":"CANVAS","ticket":3,"id":"CANVAS"}||{"originX":0,"originY":0,"unit":"mil","gridXSize":5,"gridYSize":5,"snapXSize":5,"snapYSize":5,"gridType":"OUTLETS","multiGridType":"NONE","highlightValue":0.5,"layerBrightness":1}|',
    '{"type":"PAD","ticket":4,"id":"p1"}||{"groupId":0,"layerId":15,"locked":false,"zIndex":0,"netName":"N1","num":"1","centerX":0,"centerY":0,"padAngle":0,"hole":{"holeType":"NONE","width":0,"height":0},"defaultPad":{"padType":"ELLIPSE","width":40,"height":40},"specialPad":[],"padOffsetX":0,"padOffsetY":0,"relativeAngle":0,"plated":true,"padType":"BOGUS_ENUM","topSolderExpansion":2,"bottomSolderExpansion":2,"topPasteExpansion":0,"bottomPasteExpansion":0,"connectMode":null,"spokeSpace":null,"spokeWidth":null,"spokeAngle":null,"padLen":0}',
  ].join('\n');
  fs.writeFileSync(tmpFile, bad, 'utf8');
  try {
    const report = validatePcbDualGate(tmpFile, { strict: true, parsedPcb: parsePcbFile(tmpFile) });
    assert.equal(report.ok, false);
    const codes = report.semanticIssues.map((i) => i.code);
    assert.ok(codes.includes('ILLEGAL_PAD_LAYER'), 'Must catch illegal PAD.layerId=15');
    assert.ok(codes.includes('INVALID_PAD_TYPE'), 'Must catch bogus padType enum');
  } finally {
    fs.unlinkSync(tmpFile);
  }
});

test('Layer 11 4-LINE board outline with 1-mil jitter stitches into exact closed rectangle (not pad bbox)', () => {
  // Board outline is [100..2100] x [200..1200] (2000x1000 mil), drawn ONLY as 4 unordered/reversed Layer 11 LINEs
  // with ~1 mil endpoint jitter, while pads sit tightly clustered inside [900..1100] x [600..700].
  const epcb2 = [
    '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"line_outline_1","client":"c1","updateTime":1,"version":"1","editVersion":"4.1.126","user":{}}|',
    '{"type":"META","ticket":2,"id":"META"}||{"board":"","parent":"","title":"line_outline_board","source":"","zIndex":0}|',
    '{"type":"CANVAS","ticket":3,"id":"CANVAS"}||{"originX":0,"originY":0,"unit":"mil"}|',
    // Interior pads (tiny bbox 200x100 mil vs true 2000x1000 mil outline)
    '{"type":"PAD","ticket":4,"id":"p1"}||{"groupId":0,"layerId":12,"locked":false,"zIndex":0,"netName":"VCC","num":"1","centerX":900,"centerY":600,"padAngle":0,"hole":{"holeType":"ROUND","width":30,"height":30},"defaultPad":{"padType":"ELLIPSE","width":60,"height":60},"plated":true,"padType":"NORMAL"}|',
    '{"type":"PAD","ticket":5,"id":"p2"}||{"groupId":0,"layerId":12,"locked":false,"zIndex":0,"netName":"GND","num":"2","centerX":1100,"centerY":700,"padAngle":0,"hole":{"holeType":"ROUND","width":30,"height":30},"defaultPad":{"padType":"ELLIPSE","width":60,"height":60},"plated":true,"padType":"NORMAL"}|',
    // 4 Layer 11 LINE segments (unordered, reversed direction, ~1 mil jitter at corners)
    '{"type":"LINE","ticket":10,"id":"ol_bottom"}||{"groupId":0,"layerId":11,"locked":false,"zIndex":0,"netName":"","startX":100,"startY":200,"endX":2100,"endY":200,"width":10}|',
    '{"type":"LINE","ticket":11,"id":"ol_top_rev"}||{"groupId":0,"layerId":11,"locked":false,"zIndex":0,"netName":"","startX":100,"startY":1200,"endX":2099.4,"endY":1200.6,"width":10}|',
    '{"type":"LINE","ticket":12,"id":"ol_right"}||{"groupId":0,"layerId":11,"locked":false,"zIndex":0,"netName":"","startX":2100.7,"startY":200.5,"endX":2100,"endY":1200,"width":10}|',
    '{"type":"LINE","ticket":13,"id":"ol_left"}||{"groupId":0,"layerId":11,"locked":false,"zIndex":0,"netName":"","startX":100.5,"startY":1199.5,"endX":99.6,"endY":200.4,"width":10}|',
  ].join('\n');

  const pcb = parsePcbContent(epcb2, 'line_outline_board.epcb2');
  assert.equal(pcb.outlinePolyType, 'BOARD_OUTLINE_STITCHED');
  assert.equal(pcb.outlinePoly.length, 4, '4 jittered Layer 11 LINEs must stitch into a 4-vertex closed rectangle');
  assert.ok(Math.abs(pcb.outlineBBox.minX - 100) <= 1.5, `minX=${pcb.outlineBBox.minX}`);
  assert.ok(Math.abs(pcb.outlineBBox.maxX - 2100) <= 1.5, `maxX=${pcb.outlineBBox.maxX}`);
  assert.ok(Math.abs(pcb.outlineBBox.minY - 200) <= 1.5, `minY=${pcb.outlineBBox.minY}`);
  assert.ok(Math.abs(pcb.outlineBBox.maxY - 1200) <= 1.5, `maxY=${pcb.outlineBBox.maxY}`);
  assert.equal(pcb.tracks.length, 0, 'Layer 11 outline LINEs must not pollute copper tracks');
  assert.ok(
    !(pcb.parseWarnings ?? []).some((w) => w.includes('OUTLINE_FALLBACK_TO_PAD_BBOX')),
    'Stitched Layer 11 outline must not emit OUTLINE_FALLBACK_TO_PAD_BBOX warning',
  );
});

test('POLY ARC/CARC tessellation, Layer 11 LINE+ARC stadium outline, largest-loop selection, and bbox fallback warning', () => {
  // 1. Direct POLY ARC/CARC smooth tessellation check (180 deg semicircle bulges out by radius R=200)
  const polyArcPts = extractPolygonPoints([100, 0, 'L', 900, 0, 'ARC', 180, 900, 400, 'L', 100, 400, 'CARC', 180, 100, 0]);
  assert.ok(polyArcPts.length >= 24, `Expected smooth tessellated arcs (>=24 pts), got ${polyArcPts.length}`);
  const maxX = Math.max(...polyArcPts.map((p) => p.x));
  const minX = Math.min(...polyArcPts.map((p) => p.x));
  assert.ok(Math.abs(maxX - 1100) < 2, `Right +180 deg ARC must bulge to x=1100, got ${maxX}`);
  assert.ok(Math.abs(minX - -100) < 2, `Left +180 deg CARC must bulge to x=-100, got ${minX}`);

  // 2. Layer 11 LINE + ARC stadium outline + smaller inner POLY cutout -> must pick larger stitched outer loop
  const stadiumEpcb2 = [
    '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"stadium_1","client":"c1"}|',
    '{"type":"META","ticket":2,"id":"META"}||{"title":"stadium_board"}|',
    // Smaller inner cutout POLY on Layer 11 (200x100 mil)
    '{"type":"POLY","ticket":3,"id":"cutout"}||{"groupId":0,"layerId":11,"width":6,"path":[400,150,"L",600,150,600,250,400,250,400,150],"polyType":"NORMAL"}|',
    // Outer stadium drawn with 2 LINEs + 2 semicircular ARCs
    '{"type":"LINE","ticket":4,"id":"l_bot"}||{"groupId":0,"layerId":11,"netName":"","startX":100,"startY":0,"endX":900,"endY":0,"width":10}|',
    '{"type":"ARC","ticket":5,"id":"a_right"}||{"groupId":0,"layerId":11,"netName":"","startX":900,"startY":0,"endX":900,"endY":400,"angle":180,"width":10,"arcType":"ARC"}|',
    '{"type":"LINE","ticket":6,"id":"l_top"}||{"groupId":0,"layerId":11,"netName":"","startX":900,"startY":400,"endX":100,"endY":400,"width":10}|',
    '{"type":"ARC","ticket":7,"id":"a_left"}||{"groupId":0,"layerId":11,"netName":"","startX":100,"startY":400,"endX":100,"endY":0,"angle":180,"width":10,"arcType":"ARC"}|',
  ].join('\n');

  const stadiumPcb = parsePcbContent(stadiumEpcb2, 'stadium_board.epcb2');
  assert.equal(stadiumPcb.outlinePolyType, 'BOARD_OUTLINE_STITCHED');
  assert.ok(stadiumPcb.outlinePoly.length >= 24, 'Stitched LINE+ARC stadium must preserve smooth arc vertices');
  assert.ok(Math.abs(stadiumPcb.outlineBBox.minX - -100) < 2, `Expected minX=-100, got ${stadiumPcb.outlineBBox.minX}`);
  assert.ok(Math.abs(stadiumPcb.outlineBBox.maxX - 1100) < 2, `Expected maxX=1100, got ${stadiumPcb.outlineBBox.maxX}`);

  // 3. Missing Layer 11 outline falls back to pad bbox AND emits explicit OUTLINE_FALLBACK_TO_PAD_BBOX warning
  const noOutlineEpcb2 = [
    '{"type":"DOCHEAD","ticket":1}||{"docType":"PCB","uuid":"no_ol","client":"c1"}|',
    '{"type":"META","ticket":2,"id":"META"}||{"title":"no_outline"}|',
    '{"type":"PAD","ticket":3,"id":"p1"}||{"groupId":0,"layerId":12,"netName":"N1","num":"1","centerX":50,"centerY":60,"defaultPad":{"padType":"ELLIPSE","width":40,"height":40},"hole":{"holeType":"NONE","width":0,"height":0},"plated":true,"padType":"NORMAL"}|',
    '{"type":"PAD","ticket":4,"id":"p2"}||{"groupId":0,"layerId":12,"netName":"N2","num":"2","centerX":350,"centerY":260,"defaultPad":{"padType":"ELLIPSE","width":40,"height":40},"hole":{"holeType":"NONE","width":0,"height":0},"plated":true,"padType":"NORMAL"}|',
  ].join('\n');
  const fallbackPcb = parsePcbContent(noOutlineEpcb2, 'no_outline.epcb2');
  assert.equal(fallbackPcb.outlinePolyType, 'FALLBACK_PAD_BBOX');
  assert.ok(
    (fallbackPcb.parseWarnings ?? []).some((w) => w.includes('OUTLINE_FALLBACK_TO_PAD_BBOX')),
    'Missing Layer 11 outline must record OUTLINE_FALLBACK_TO_PAD_BBOX in parseWarnings',
  );
  assert.ok(
    (fallbackPcb.warnings ?? []).some((w) => w.includes('OUTLINE_FALLBACK_TO_PAD_BBOX')),
    'Missing Layer 11 outline must also expose OUTLINE_FALLBACK_TO_PAD_BBOX in warnings',
  );
});

test('Legacy .zip archives (.epcb v1 or Standard Edition JSON) throw bilingual Chinese + English conversion guidance', () => {
  // Case A: EasyEDA Pro v1 .epro/.zip containing .epcb + project.json without .epcb2
  const v1Zip = zipSync({
    'project.json': strToU8(JSON.stringify({ editorVersion: '2.1.40', boards: {}, pcbs: {} })),
    'PCB/main.epcb': strToU8('["DOCTYPE","PCB","1.7"]\n["CANVAS",0,0,"mil"]\n'),
  });
  assert.throws(
    () => loadProjectFromZipBytes(v1Zip, 'legacy_v1_board.zip'),
    (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      assert.ok(
        msg.includes('检测到旧版/标准版工程格式（未含 .epcb2）'),
        `Expected Chinese legacy guidance, got: ${msg}`,
      );
      assert.ok(msg.includes('.eprj3'), `Expected .eprj3 guidance, got: ${msg}`);
      assert.ok(msg.includes('Detected legacy Standard Edition or Pro v1'), `Expected English guidance, got: ${msg}`);
      return true;
    },
  );

  // Case B: EasyEDA Standard Edition JSON (numeric docType=3) zipped without .epcb2
  const stdZip = zipSync({
    'PCB_Std.json': strToU8(
      JSON.stringify({
        head: { docType: '3', editorVersion: '6.5.40' },
        canvas: 'CA~1000~1000~#000000~yes~#FFFFFF~10~1000~1000~line~10~mil~1~45~~0.5~0~0',
        shape: ['TRACK~1~1~S$1~0 0 100 100~gge1~0'],
      }),
    ),
  });
  assert.throws(
    () => loadProjectFromZipBytes(stdZip, 'standard_edition.zip'),
    (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      assert.ok(
        msg.includes('检测到旧版/标准版工程格式（未含 .epcb2）'),
        `Expected Chinese legacy guidance for Standard JSON, got: ${msg}`,
      );
      assert.ok(msg.includes('docType=3'), `Expected detected docType detail, got: ${msg}`);
      assert.ok(msg.includes('Detected legacy Standard Edition or Pro v1'), `Expected English guidance, got: ${msg}`);
      return true;
    },
  );
});

test('Interactive SVG microscope HTML includes zoom/pan controls, click inspector badge, layer toggles, and zero CDN', () => {
  const proj = loadProject(RA6E2_DIR);
  const pcb = proj.pcbs[0];
  const plan = solveDftPlan(pcb, { profile: 'bringup', side: 'auto', pogo: 'P75' }, proj.schematicNets);
  const layout = buildCarrierLayout(pcb.outlineBBox, plan);
  const fakeGate = { ok: true, official: { ok: true, problems: [] }, semanticIssues: [], drcIssues: [], summary: { totalErrors: 0, totalWarnings: 0 } };
  const html = buildInteractiveViewerHtml({
    dutPcb: pcb,
    projectName: proj.projectName,
    plan,
    layout,
    emitted: {
      guidePlateStats: {
        cavityShape: 'TRUE_POLYGON',
        slipFitMm: 0.2,
        dogboneCornerCount: 4,
        minDogboneThroatMm: 2.55,
        cavityVerticesMil: [
          { x: 100, y: 100 },
          { x: 900, y: 100 },
          { x: 900, y: 500 },
          { x: 100, y: 500 },
        ],
      },
      mirrorResidualMaxMm: 0,
      pouredImmutabilityReceipt: {
        dutOriginalPouredSha256: pcb.pouredSha256,
        dutPostPouredSha256: pcb.pouredSha256,
        dutUntouched: true,
      },
    },
    carrierGate: fakeGate,
    guideGate: fakeGate,
  });

  // Pure offline single-file HTML (zero external scripts/stylesheets/CDNs)
  assert.ok(!/<script[^>]+src=/i.test(html), 'Microscope HTML must have zero external <script src>');
  assert.ok(!/<link[^>]+href=/i.test(html), 'Microscope HTML must have zero external <link href>');

  // Zoom/pan toolbar & logic
  assert.ok(html.includes('id="btn-zoom-in"') && html.includes('id="btn-zoom-out"') && html.includes('Reset 1:1'));
  assert.ok(html.includes('id="zoom-readout"') && html.includes("addEventListener('wheel'"));
  assert.ok(html.includes("addEventListener('pointerdown'") && html.includes('MIN_ZOOM = 0.5') && html.includes('MAX_ZOOM = 8.0'));

  // Probe/header click highlight & floating inspector badge
  assert.ok(html.includes('id="inspector-badge"') && html.includes('class="probe clickable"') && html.includes('class="header-pin clickable"'));
  assert.ok(html.includes('selectFeature(') && html.includes('data-header=') && html.includes('data-side='));

  // All layer toggles preserved cleanly
  for (const id of ['layer-carrier', 'layer-guide', 'layer-mlcc', 'layer-supports', 'layer-traces']) {
    assert.ok(html.includes(`id="${id}"`) && html.includes(`toggle('${id}'`), `Missing layer toggle for ${id}`);
  }
  assert.ok(html.includes('toggleLabels('), 'Missing Labels toggle');
});
