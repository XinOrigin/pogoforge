import { strToU8, zipSync } from 'fflate';
import {
  buildFixtureArtifactsInMemory,
  type GeneratedArtifactsInMemory,
} from '../artifacts/generators-core.js';
import { carrierToDutWorld, dist2D, milToMm, round3 } from '../format/geometry.js';
import {
  loadProjectFromMemoryFiles,
  loadProjectFromZipBytes,
  parsePcbContent,
} from '../format/pcb-parser.js';
import type { ParsedPcb, ParsedProject } from '../format/types.js';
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
}

export interface BrowserForgeResult {
  ok: boolean;
  elapsedMs: number;
  projectName: string;
  pcbTitle: string;
  availablePcbs: string[];
  boardSizeMm: { width: number; height: number };
  dutSha256: string;
  dutPouredSha256: string;
  plan: DftPlanResult;
  layout: CarrierLayoutPlan;
  emitted: EmittedFixtureCoreResult;
  artifacts: GeneratedArtifactsInMemory;
  microscopeHtml: string;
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

/**
 * Compile a complete 3-layer electromechanical fixture package 100% locally inside the browser
 * (zero server upload, zero LLM tokens, bit-for-bit identical solver/router/emitter to Node CLI!).
 */
export function forgeFixtureInBrowser(
  source: BrowserInputSource,
  options: BrowserForgeOptions,
): BrowserForgeResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const project = loadProjectInBrowser(source, options.pcbSelector);
  const availablePcbs = project.pcbs.map((p) => p.pcbTitle);
  const pcb: ParsedPcb = project.pcbs[0]!;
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

  const ok = carrierGate.ok && guidePlateGate.ok && roundTripMaxResidualMm <= 0.002;
  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

  return {
    ok,
    elapsedMs,
    projectName: project.projectName,
    pcbTitle: pcb.pcbTitle,
    availablePcbs,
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
