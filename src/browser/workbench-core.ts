import { strToU8, zipSync } from 'fflate';
import {
  buildFixtureArtifactsInMemory,
  type GeneratedArtifactsInMemory,
} from '../artifacts/generators-core.js';
import {
  carrierToDutWorld,
  dist2D,
  mapDutToCarrier,
  milToMm,
  round3,
} from '../format/geometry.js';
import {
  loadProjectFromMemoryFiles,
  loadProjectFromZipBytes,
  parsePcbContent,
} from '../format/pcb-parser.js';
import { LAYER, type ParsedPcb, type ParsedProject } from '../format/types.js';
import {
  buildFixtureProjectInMemory,
  type EmittedFixtureCoreResult,
} from '../patch/emitter-core.js';
import { buildInteractiveViewerHtml } from '../render/svg-viewer-core.js';
import { buildCarrierLayout, type CarrierLayoutPlan } from '../router/escape-router.js';
import {
  solveDftPlan,
  type DftPlanResult,
  type DftProfile,
  type PogoSeries,
  type ProbeSideOption,
} from '../solver/dft-solver.js';
import { estimateComponentHeight } from '../solver/keepout.js';
import { validatePcbInMemory, type DualGateReport } from '../validate/validator-core.js';

export type BrowserInputSource =
  | { kind: 'epcb2'; name: string; content: string }
  | { kind: 'zip'; name: string; bytes: Uint8Array }
  | { kind: 'files'; name: string; files: Map<string, string> };

export interface BrowserForgeOptions {
  profile: DftProfile;
  side: ProbeSideOption;
  pogo: PogoSeries;
  untentVias?: boolean;
  allowSmdPads?: boolean;
  pcbSelector?: string;
  pcbName?: string;
}

export interface Scene3DPointMm {
  x: number;
  y: number;
}

export interface Scene3DKeepoutMm {
  designator: string;
  packageName: string;
  reason: 'TALL_COMPONENT' | 'MLCC_STRAIN_IPC9704';
  estimatedHeightMm: number;
  layerId: number;
  onTopFaceInFixture: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  bodyMinX: number;
  bodyMinY: number;
  bodyMaxX: number;
  bodyMaxY: number;
}

export interface Scene3DComponentMm {
  designator: string;
  packageName: string;
  heightMm: number;
  onTopFaceInFixture: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Scene3DData {
  carrierSizeMm: { width: number; height: number };
  carrierThicknessMm: number;
  cradleThicknessMm: number;
  dutThicknessMm: number;
  pressPlateThicknessMm: number;
  pressPlateMaterial: string;
  pressPlateReliefWindowMm: { x: number; y: number; w: number; h: number } | null;
  layerCount: 2 | 4;
  pogoSeries: PogoSeries;
  probedSide: 'bottom' | 'top' | 'dual';
  workingHeightMm: number;
  standoffMm: number;
  springForceG: number;
  totalForceKgf: number;
  dogboneCornerCount: number;
  cavityShape: 'TRUE_POLYGON' | 'RECTANGULAR_FALLBACK';
  dutOutlineMm: Scene3DPointMm[];
  cradleCavityMm: Scene3DPointMm[];
  mountingHolesMm: Array<{ id: string; x: number; y: number; drillMm: number }>;
  supportPostsMm: Array<{ id: string; x: number; y: number; diameterMm: number; heightMm: number }>;
  probesMm: Array<{
    ref: string;
    netName: string;
    x: number;
    y: number;
    drillMm: number;
    padMm: number;
    probedSide: 'bottom' | 'top';
  }>;
  headersMm: Array<{
    ref: string;
    edge: 'TOP' | 'BOTTOM' | 'LEFT' | 'RIGHT';
    originX: number;
    originY: number;
    angleDeg: number;
    pinCount: number;
    pins: Array<{ pinNum: number; x: number; y: number; netName: string }>;
  }>;
  tracksMm: Array<{
    layerId: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    widthMm: number;
  }>;
  viasMm: Array<{ x: number; y: number; diameterMm: number; holeMm: number }>;
  keepoutsMm: Scene3DKeepoutMm[];
  componentsMm: Scene3DComponentMm[];
  stlText: string;
}

export interface BrowserForgeResult {
  ok: boolean;
  elapsedMs: number;
  projectName: string;
  pcbTitle: string;
  availablePcbs: string[];
  pcbNames: string[];
  boardSizeMm: { width: number; height: number };
  dutSha256: string;
  dutPouredSha256: string;
  plan: DftPlanResult;
  layout: CarrierLayoutPlan;
  emitted: EmittedFixtureCoreResult;
  artifacts: GeneratedArtifactsInMemory;
  microscopeHtml: string;
  scene3d: Scene3DData;
  verification: {
    ok: boolean;
    roundTripMaxResidualMm: number;
    carrierGate: DualGateReport;
    guidePlateGate: DualGateReport;
  };
}

export function loadProjectInBrowser(
  source: BrowserInputSource,
  pcbSelector?: string,
): ParsedProject {
  if (source.kind === 'zip') {
    return loadProjectFromZipBytes(source.bytes, source.name, pcbSelector);
  }
  if (source.kind === 'files') {
    return loadProjectFromMemoryFiles(source.files, source.name, pcbSelector);
  }
  const pcb = parsePcbContent(source.content, source.name);
  return {
    projectDir: '<browser>',
    manifestPath: source.name,
    projectName: pcb.pcbTitle,
    manifest: { name: pcb.pcbTitle, format: 'single-epcb2' },
    pcbs: [pcb],
    schematicNets: new Map(),
  };
}

function pcbStemName(filePath: string): string {
  const base = filePath.split('/').pop() ?? filePath;
  return base.toLowerCase().endsWith('.epcb2') ? base.slice(0, -6) : base;
}

function buildScene3DData(
  pcb: ParsedPcb,
  plan: DftPlanResult,
  layout: CarrierLayoutPlan,
  emitted: EmittedFixtureCoreResult,
  artifacts: GeneratedArtifactsInMemory,
): Scene3DData {
  const boardSide: 'bottom' | 'top' = plan.selectedSide === 'top' ? 'top' : 'bottom';
  const toCarrierMm = (pt: { x: number; y: number }): Scene3DPointMm => {
    const m = mapDutToCarrier(
      pt,
      layout.dutBBoxMil,
      boardSide,
      layout.apronOffsetXMil,
      layout.apronOffsetYMil,
    );
    return { x: round3(milToMm(m.x)), y: round3(milToMm(m.y)) };
  };

  const mapBBoxMm = (bb: { minX: number; minY: number; maxX: number; maxY: number }) => {
    const p1 = toCarrierMm({ x: bb.minX, y: bb.minY });
    const p2 = toCarrierMm({ x: bb.maxX, y: bb.maxY });
    return {
      minX: Math.min(p1.x, p2.x),
      minY: Math.min(p1.y, p2.y),
      maxX: Math.max(p1.x, p2.x),
      maxY: Math.max(p1.y, p2.y),
    };
  };

  const rawOutline = pcb.outlinePoly.length >= 3
    ? pcb.outlinePoly
    : [
        { x: pcb.outlineBBox.minX, y: pcb.outlineBBox.minY },
        { x: pcb.outlineBBox.maxX, y: pcb.outlineBBox.minY },
        { x: pcb.outlineBBox.maxX, y: pcb.outlineBBox.maxY },
        { x: pcb.outlineBBox.minX, y: pcb.outlineBBox.maxY },
      ];
  const mappedOutline: Scene3DPointMm[] = rawOutline.map(toCarrierMm);
  const dutOutlineMm: Scene3DPointMm[] = [];
  for (const pt of mappedOutline) {
    const prev = dutOutlineMm[dutOutlineMm.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.01) {
      dutOutlineMm.push(pt);
    }
  }
  if (
    dutOutlineMm.length > 3 &&
    Math.hypot(
      dutOutlineMm[0]!.x - dutOutlineMm[dutOutlineMm.length - 1]!.x,
      dutOutlineMm[0]!.y - dutOutlineMm[dutOutlineMm.length - 1]!.y,
    ) <= 0.01
  ) {
    dutOutlineMm.pop();
  }
  const cradleCavityMm: Scene3DPointMm[] = emitted.guidePlateStats.cavityVerticesMil.map((pt) => ({
    x: round3(milToMm(pt.x)),
    y: round3(milToMm(pt.y)),
  }));

  const postById = new Map(plan.supportPosts.map((sp) => [sp.id, sp]));
  const compById = new Map(pcb.components.map((c) => [c.id, c]));

  const isOnTopInFixture = (layerId: number): boolean =>
    boardSide === 'top' ? layerId === LAYER.BOTTOM : layerId !== LAYER.BOTTOM;

  const keepoutsMm: Scene3DKeepoutMm[] = plan.keepoutModel.keepouts.slice(0, 120).map((k) => {
    const kb = mapBBoxMm(k.keepoutBBoxMil);
    const comp = compById.get(k.compId);
    const bb = comp ? mapBBoxMm(comp.bbox) : kb;
    return {
      designator: k.designator,
      packageName: k.packageName,
      reason: k.reason,
      estimatedHeightMm: round3(k.estimatedHeightMm),
      layerId: k.layerId,
      onTopFaceInFixture: isOnTopInFixture(k.layerId),
      minX: kb.minX,
      minY: kb.minY,
      maxX: kb.maxX,
      maxY: kb.maxY,
      bodyMinX: bb.minX,
      bodyMinY: bb.minY,
      bodyMaxX: bb.maxX,
      bodyMaxY: bb.maxY,
    };
  });

  const componentsMm: Scene3DComponentMm[] = pcb.components
    .map((c) => {
      const bb = mapBBoxMm(c.bbox);
      const w = bb.maxX - bb.minX;
      const h = bb.maxY - bb.minY;
      const est = estimateComponentHeight(c);
      return {
        designator: c.designator,
        packageName: c.packageName || c.footprintTitle,
        heightMm: round3(est.heightMm),
        onTopFaceInFixture: isOnTopInFixture(c.layerId),
        minX: bb.minX,
        minY: bb.minY,
        maxX: bb.maxX,
        maxY: bb.maxY,
        area: w * h,
      };
    })
    .filter((c) => c.maxX - c.minX >= 0.6 && c.maxY - c.minY >= 0.6)
    .sort((a, b) => b.area * Math.max(1, b.heightMm) - a.area * Math.max(1, a.heightMm))
    .slice(0, 64)
    .map(({ area: _area, ...rest }) => rest);

  return {
    carrierSizeMm: {
      width: round3(layout.carrierWidthMm),
      height: round3(layout.carrierHeightMm),
    },
    carrierThicknessMm: 1.6,
    cradleThicknessMm: 1.2,
    dutThicknessMm: round3(pcb.stackup.boardThicknessMm || 1.6),
    pressPlateThicknessMm: artifacts.pressPlate.stats.thicknessMm,
    pressPlateMaterial: artifacts.pressPlate.stats.material,
    pressPlateReliefWindowMm: artifacts.pressPlate.stats.reliefWindowMm,
    layerCount: layout.layerCount,
    pogoSeries: plan.pogoSpec.series,
    probedSide: plan.selectedSide,
    workingHeightMm: plan.pogoSpec.workingHeightMm,
    standoffMm: plan.pogoSpec.standoffMm,
    springForceG: plan.pogoSpec.springForceG,
    totalForceKgf: plan.mechanics.totalSpringForceKgf,
    dogboneCornerCount: emitted.guidePlateStats.dogboneCornerCount,
    cavityShape: emitted.guidePlateStats.cavityShape,
    dutOutlineMm,
    cradleCavityMm,
    mountingHolesMm: layout.mountingHoles.map((mh) => ({
      id: mh.id,
      x: round3(milToMm(mh.x)),
      y: round3(milToMm(mh.y)),
      drillMm: round3(milToMm(mh.drillMil)),
    })),
    supportPostsMm: layout.supportPostHoles.map((sp) => ({
      id: sp.id,
      x: round3(milToMm(sp.x)),
      y: round3(milToMm(sp.y)),
      diameterMm: round3(postById.get(sp.id)?.diameterMm ?? 5.0),
      heightMm: plan.pogoSpec.supportPostHeightMm,
    })),
    probesMm: layout.probes.map((p) => ({
      ref: p.probeRef,
      netName: p.netName,
      x: round3(milToMm(p.x)),
      y: round3(milToMm(p.y)),
      drillMm: round3(milToMm(p.drillMil)),
      padMm: round3(milToMm(p.padDiameterMil)),
      probedSide: p.probedSide,
    })),
    headersMm: layout.headers.map((h) => ({
      ref: h.headerRef,
      edge: h.edge,
      originX: round3(milToMm(h.originX)),
      originY: round3(milToMm(h.originY)),
      angleDeg: h.angleDeg,
      pinCount: h.pinCount,
      pins: h.pins.map((pin) => ({
        pinNum: pin.pinNum,
        x: round3(milToMm(pin.x)),
        y: round3(milToMm(pin.y)),
        netName: pin.netName,
      })),
    })),
    tracksMm: layout.tracks.slice(0, 800).map((t) => ({
      layerId: t.layerId,
      x1: round3(milToMm(t.x1)),
      y1: round3(milToMm(t.y1)),
      x2: round3(milToMm(t.x2)),
      y2: round3(milToMm(t.y2)),
      widthMm: round3(milToMm(t.widthMil)),
    })),
    viasMm: layout.vias.slice(0, 400).map((v) => ({
      x: round3(milToMm(v.x)),
      y: round3(milToMm(v.y)),
      diameterMm: round3(milToMm(v.viaDiameterMil)),
      holeMm: round3(milToMm(v.holeDiameterMil)),
    })),
    keepoutsMm,
    componentsMm,
    stlText: artifacts.pressPlate.stlContent,
  };
}

/**
 * Compile a complete 3-layer electromechanical fixture package 100% locally inside the browser
 * (zero server upload, zero LLM tokens, bit-for-bit identical solver/router/emitter to Node CLI!).
 */
export function forgeFixtureInBrowser(
  source: BrowserInputSource,
  options: BrowserForgeOptions,
): BrowserForgeResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Load all PCBs so multi-board .eprj3/.zip archives always report the full pcbNames list
  const project = loadProjectInBrowser(source);
  const availablePcbs = project.pcbs.map((p) => p.pcbTitle);
  const pcbNames = [...availablePcbs];

  const requestedSelector = (options.pcbName ?? options.pcbSelector)?.trim();
  let pcb: ParsedPcb | undefined;
  if (requestedSelector) {
    const selLower = requestedSelector.toLowerCase();
    pcb =
      project.pcbs.find((p) => p.pcbTitle === requestedSelector || p.pcbFilePath === requestedSelector) ??
      project.pcbs.find(
        (p) =>
          p.pcbTitle.toLowerCase() === selLower ||
          pcbStemName(p.pcbFilePath).toLowerCase() === selLower,
      );
    if (!pcb) {
      throw new Error(
        `No matching PCB found for "${requestedSelector}" (available: ${pcbNames.join(', ')})`,
      );
    }
  } else {
    pcb = project.pcbs[0]!;
  }

  if (pcb.malformedLines.length > 0 && pcb.components.length === 0 && pcb.pads.length === 0) {
    throw new Error(
      `Malformed .epcb2 stream (${pcb.malformedLines.length} malformed line(s), 0 live primitives): ${pcb.malformedLines[0]?.reason}`,
    );
  }

  const plan = solveDftPlan(
    pcb,
    {
      profile: options.profile,
      side: options.side,
      pogo: options.pogo,
      untentVias: Boolean(options.untentVias),
      allowSmdPads: Boolean(options.allowSmdPads),
    },
    project.schematicNets,
  );
  const layout = buildCarrierLayout(pcb.outlineBBox, plan);
  const emitted = buildFixtureProjectInMemory(pcb, project.projectName, plan, layout, {
    patchDut: false,
  });

  // In-memory round-trip verification: re-parse emitted CRDT streams fresh!
  const reParsedCarrier = parsePcbContent(emitted.carrierContent, 'pcb/carrier.epcb2');
  const reParsedGuide = parsePcbContent(emitted.guidePlateContent, 'pcb/guide_plate.epcb2');

  const diskProbePads = new Map(
    reParsedCarrier.pads.filter((p) => /^TP\d+$/.test(p.designator)).map((p) => [p.designator, p]),
  );
  let roundTripMaxResidualMm = 0;
  for (const cp of layout.probes) {
    const dp = diskProbePads.get(cp.probeRef);
    if (!dp) {
      roundTripMaxResidualMm = 999;
      break;
    }
    const inv = carrierToDutWorld(
      { x: dp.x, y: dp.y },
      layout.dutBBoxMil,
      cp.probedSide,
      layout.apronOffsetXMil,
      layout.apronOffsetYMil,
    );
    const errMm = milToMm(dist2D(inv, { x: cp.dutX, y: cp.dutY }));
    if (errMm > roundTripMaxResidualMm) roundTripMaxResidualMm = errMm;
  }
  roundTripMaxResidualMm = round3(roundTripMaxResidualMm);

  const carrierGate = validatePcbInMemory(emitted.carrierContent, 'pcb/carrier.epcb2', {
    strict: true,
    parsedPcb: reParsedCarrier,
    checkDrc: true,
    minClearanceMm: Math.min(0.12, layout.clearanceMm - 0.01),
  });
  const guidePlateGate = validatePcbInMemory(emitted.guidePlateContent, 'pcb/guide_plate.epcb2', {
    strict: true,
    parsedPcb: reParsedGuide,
    checkDrc: false,
  });

  const artifacts = buildFixtureArtifactsInMemory(pcb, project.projectName, plan, layout, emitted);
  const microscopeHtml = buildInteractiveViewerHtml({
    dutPcb: pcb,
    projectName: project.projectName,
    plan,
    layout,
    emitted,
    carrierGate,
    guideGate: guidePlateGate,
  });
  const scene3d = buildScene3DData(pcb, plan, layout, emitted, artifacts);

  const ok = carrierGate.ok && guidePlateGate.ok && roundTripMaxResidualMm <= 0.002;
  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

  return {
    ok,
    elapsedMs,
    projectName: project.projectName,
    pcbTitle: pcb.pcbTitle,
    availablePcbs,
    pcbNames,
    boardSizeMm: {
      width: round3(milToMm(pcb.outlineBBox.maxX - pcb.outlineBBox.minX)),
      height: round3(milToMm(pcb.outlineBBox.maxY - pcb.outlineBBox.minY)),
    },
    dutSha256: pcb.sha256,
    dutPouredSha256: pcb.pouredSha256,
    plan,
    layout,
    emitted,
    artifacts,
    microscopeHtml,
    scene3d,
    verification: {
      ok,
      roundTripMaxResidualMm,
      carrierGate,
      guidePlateGate,
    },
  };
}

/**
 * Pack the complete 3-layer fixture package (2-board `.eprj3`, press-plate DXF/STL/SCAD,
 * BOM, Probe Map, Python HIL script, HIL manifest, and standalone microscope HTML) into a ZIP Uint8Array.
 */
export function buildFixtureZipBytes(res: BrowserForgeResult): Uint8Array {
  const root = res.emitted.safeName;
  const files: Record<string, Uint8Array> = {
    [`${root}/${root}.eprj3`]: strToU8(res.emitted.manifestJson),
    [`${root}/pcb/carrier.epcb2`]: strToU8(res.emitted.carrierContent),
    [`${root}/pcb/guide_plate.epcb2`]: strToU8(res.emitted.guidePlateContent),
    'top_press_plate.dxf': strToU8(res.artifacts.pressPlate.dxfContent),
    'top_press_plate.stl': strToU8(res.artifacts.pressPlate.stlContent),
    'top_press_plate.scad': strToU8(res.artifacts.pressPlate.scadContent),
    'fixture_bom.csv': strToU8(res.artifacts.bomCsv),
    'probe_map.csv': strToU8(res.artifacts.probeMapCsv),
    'hil_manifest.json': strToU8(res.artifacts.hilManifestJson),
    'fixture_test.py': strToU8(res.artifacts.testScriptPy),
    'microscope.html': strToU8(res.microscopeHtml),
  };
  return zipSync(files, { level: 6 });
}
