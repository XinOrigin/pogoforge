import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  dist2D,
  loadProject,
  mapDutToCarrier,
  milToMm,
  carrierToDutWorld,
  parseCrdtStream,
  parsePcbFile,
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
