import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateFixtureArtifacts, type GeneratedArtifacts } from './artifacts/generators.js';
import {
  probeLcedaBridge,
  runOptionalDesktopFormatValidate,
  type LcedaBridgeStatus,
} from './bridge/lceda-bridge.js';
import { carrierToDutWorld, dist2D, milToMm, round3 } from './format/geometry.js';
import { loadProject, parsePcbFile } from './format/project.js';
import type { ParsedPcb, ParsedProject } from './format/types.js';
import { emitFixtureProject, type EmittedFixtureResult } from './patch/emitter.js';
import { renderInteractiveViewer } from './render/svg-viewer.js';
import { buildCarrierLayout, type CarrierLayoutPlan } from './router/escape-router.js';
import {
  POGO_SPECS,
  solveDftPlan,
  type DftPlanResult,
  type DftProfile,
  type DftSolveOptions,
  type PogoSeries,
  type ProbeSideOption,
} from './solver/dft-solver.js';
import type { HeightOverrideMap } from './solver/keepout.js';
import type { HighSpeedOverrideMap } from './solver/net-classifier.js';
import { validatePcbDualGate, type DualGateReport } from './validate/validator.js';

export * from './format/types.js';
export * from './format/crdt.js';
export * from './format/geometry.js';
export * from './format/project.js';
export * from './solver/net-classifier.js';
export * from './solver/keepout.js';
export * from './solver/dft-solver.js';
export * from './router/escape-router.js';
export * from './patch/emitter.js';
export * from './artifacts/generators.js';
export * from './render/svg-viewer.js';
export * from './validate/validator.js';
export * from './bridge/lceda-bridge.js';

export interface PlanRequest {
  inputPath: string;
  pcbSelector?: string;
  profile?: DftProfile;
  side?: ProbeSideOption;
  pogo?: PogoSeries;
  maxProbes?: number;
  allowSmdPads?: boolean;
  untentVias?: boolean;
  heightOverrides?: HeightOverrideMap;
  highSpeedOverrides?: HighSpeedOverrideMap;
}

export interface ForgeRequest extends PlanRequest {
  outputDir: string;
  patchDut?: boolean;
}

export interface PlanResponse {
  ok: boolean;
  projectName: string;
  pcbTitle: string;
  pcbFilePath: string;
  dutSha256: string;
  dutPouredSha256: string;
  dutMalformedLineCount: number;
  boardSizeMm: { width: number; height: number };
  bridge: LcedaBridgeStatus;
  plan: DftPlanResult;
}

export interface ForgeResponse extends PlanResponse {
  layout: CarrierLayoutPlan;
  emitted: EmittedFixtureResult;
  artifacts: GeneratedArtifacts;
  viewerHtmlPath: string;
  verification: {
    ok: boolean;
    carrierGate: DualGateReport;
    guidePlateGate: DualGateReport;
    roundTripMaxResidualMm: number;
    dutPouredLocked: boolean;
    dutPatchDeltaZero: boolean | null;
    dutPatchReport: {
      originalErrors: number;
      patchedErrors: number;
      originalWarnings: number;
      patchedWarnings: number;
      deltaErrors: number;
      deltaWarnings: number;
      untentedViasOpened: number;
    } | null;
    desktopCliCarrierOk: boolean | null;
  };
}

export interface VerifyFixtureResponse {
  ok: boolean;
  fixtureDir: string;
  manifestValid: boolean;
  manifestIssues: string[];
  carrierGate: DualGateReport;
  guidePlateGate: DualGateReport;
  roundTripResidualMm: number | null;
  dutPouredLocked: boolean | null;
  probeSpacingViolations: Array<{ probeA: string; probeB: string; distMm: number; minPitchMm: number }>;
  faultCodes: string[];
}

function loadAndCheckDut(inputPath: string, pcbSelector?: string): { project: ParsedProject; pcb: ParsedPcb } {
  const project = loadProject(inputPath, pcbSelector);
  const pcb = project.pcbs[0]!;
  if (pcb.malformedLines.length > 0 && pcb.components.length === 0 && pcb.pads.length === 0) {
    throw new Error(
      `Malformed .epcb2 stream (${pcb.malformedLines.length} malformed line(s), 0 live primitives): ${pcb.malformedLines[0]?.reason}`,
    );
  }
  return { project, pcb };
}

export function planFixture(req: PlanRequest): PlanResponse {
  const { project, pcb } = loadAndCheckDut(req.inputPath, req.pcbSelector);
  const bridge = probeLcedaBridge(1500);
  const solveOpts: DftSolveOptions = {
    profile: req.profile ?? 'bringup',
    side: req.side ?? 'auto',
    pogo: req.pogo ?? 'P75',
    maxProbes: req.maxProbes,
    allowSmdPads: req.allowSmdPads ?? false,
    untentVias: req.untentVias ?? false,
    heightOverrides: req.heightOverrides,
    highSpeedOverrides: req.highSpeedOverrides,
  };
  const plan = solveDftPlan(pcb, solveOpts, project.schematicNets);
  return {
    ok: true,
    projectName: project.projectName,
    pcbTitle: pcb.pcbTitle,
    pcbFilePath: pcb.pcbFilePath,
    dutSha256: pcb.sha256,
    dutPouredSha256: pcb.pouredSha256,
    dutMalformedLineCount: pcb.malformedLines.length,
    boardSizeMm: {
      width: round3(milToMm(pcb.outlineBBox.maxX - pcb.outlineBBox.minX)),
      height: round3(milToMm(pcb.outlineBBox.maxY - pcb.outlineBBox.minY)),
    },
    bridge,
    plan,
  };
}

export function forgeFixture(req: ForgeRequest): ForgeResponse {
  const { project, pcb } = loadAndCheckDut(req.inputPath, req.pcbSelector);
  const bridge = probeLcedaBridge(1500);
  const solveOpts: DftSolveOptions = {
    profile: req.profile ?? 'bringup',
    side: req.side ?? 'auto',
    pogo: req.pogo ?? 'P75',
    maxProbes: req.maxProbes,
    allowSmdPads: req.allowSmdPads ?? false,
    untentVias: req.untentVias ?? false,
    heightOverrides: req.heightOverrides,
    highSpeedOverrides: req.highSpeedOverrides,
  };
  const plan = solveDftPlan(pcb, solveOpts, project.schematicNets);
  const layout = buildCarrierLayout(pcb.outlineBBox, plan);
  const outRoot = path.resolve(req.outputDir);
  const emitted = emitFixtureProject(pcb, project.projectName, plan, layout, outRoot, {
    patchDut: req.patchDut ?? false,
  });

  // Disk Round-Trip Verification: re-parse emitted `.epcb2` files fresh from disk!
  const reParsedCarrier = parsePcbFile(emitted.carrierPcbPath);
  const reParsedGuide = parsePcbFile(emitted.guidePlatePcbPath);

  // Measure round-trip CAD mirror residual directly from re-parsed disk carrier pads!
  const diskProbePads = new Map(
    reParsedCarrier.pads.filter((p) => /^TP\d+$/.test(p.designator)).map((p) => [p.designator, p]),
  );
  let roundTripMaxResidualMm = 0;
  for (const cp of layout.probes) {
    const diskPad = diskProbePads.get(cp.probeRef);
    if (!diskPad) {
      roundTripMaxResidualMm = 999;
      break;
    }
    const inv = carrierToDutWorld(
      { x: diskPad.x, y: diskPad.y },
      layout.dutBBoxMil,
      cp.probedSide,
      layout.apronOffsetXMil,
      layout.apronOffsetYMil,
    );
    const errMm = milToMm(dist2D(inv, { x: cp.dutX, y: cp.dutY }));
    if (errMm > roundTripMaxResidualMm) roundTripMaxResidualMm = errMm;
  }
  roundTripMaxResidualMm = round3(roundTripMaxResidualMm);

  const carrierGate = validatePcbDualGate(emitted.carrierPcbPath, {
    strict: true,
    parsedPcb: reParsedCarrier,
    checkDrc: true,
    minClearanceMm: Math.min(0.12, layout.clearanceMm - 0.01),
  });
  const guidePlateGate = validatePcbDualGate(emitted.guidePlatePcbPath, {
    strict: true,
    parsedPcb: reParsedGuide,
    checkDrc: false,
  });

  const desktopVal = runOptionalDesktopFormatValidate(emitted.carrierPcbPath, bridge);

  const artifacts = generateFixtureArtifacts(pcb, project.projectName, plan, layout, emitted, outRoot);
  const viewerHtmlPath = renderInteractiveViewer({
    dutPcb: pcb,
    projectName: project.projectName,
    plan,
    layout,
    emitted,
    carrierGate,
    guideGate: guidePlateGate,
    outputHtmlPath: path.join(outRoot, 'microscope.html'),
  });

  let dutPouredLocked = emitted.pouredImmutabilityReceipt.dutUntouched;
  let dutPatchDeltaZero: boolean | null = null;
  let dutPatchReport: ForgeResponse['verification']['dutPatchReport'] = null;
  if (emitted.dutPatchedPcbPath !== null) {
    const patchedPcb = parsePcbFile(emitted.dutPatchedPcbPath);
    dutPouredLocked = patchedPcb.pouredSha256 === pcb.pouredSha256;
    emitted.pouredImmutabilityReceipt.dutPostPouredSha256 = patchedPcb.pouredSha256;
    emitted.pouredImmutabilityReceipt.dutUntouched = dutPouredLocked;

    const rawDutContent = (pcb as ParsedPcb & { rawContent?: string }).rawContent;
    let origDutGate: DualGateReport;
    if (rawDutContent !== undefined) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-orig-dut-'));
      try {
        const tmpOrigPath = path.join(tmpDir, 'orig.epcb2');
        fs.writeFileSync(tmpOrigPath, rawDutContent, 'utf8');
        origDutGate = validatePcbDualGate(tmpOrigPath, {
          strict: true,
          parsedPcb: pcb,
          checkDrc: false,
        });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    } else {
      origDutGate = validatePcbDualGate(pcb.pcbFilePath, {
        strict: true,
        parsedPcb: pcb,
        checkDrc: false,
      });
    }
    const patchedDutGate = validatePcbDualGate(emitted.dutPatchedPcbPath, {
      strict: true,
      parsedPcb: patchedPcb,
      checkDrc: false,
    });
    const deltaErrors = patchedDutGate.summary.totalErrors - origDutGate.summary.totalErrors;
    const deltaWarnings = patchedDutGate.summary.totalWarnings - origDutGate.summary.totalWarnings;
    const untentedViasOpened = plan.probes.filter((p) => p.sourceKind === 'via' && p.requiresUntentPatch).length;
    dutPatchDeltaZero = deltaErrors === 0 && deltaWarnings === 0 && dutPouredLocked;
    dutPatchReport = {
      originalErrors: origDutGate.summary.totalErrors,
      patchedErrors: patchedDutGate.summary.totalErrors,
      originalWarnings: origDutGate.summary.totalWarnings,
      patchedWarnings: patchedDutGate.summary.totalWarnings,
      deltaErrors,
      deltaWarnings,
      untentedViasOpened,
    };
  }
  const verifyOk =
    carrierGate.ok &&
    guidePlateGate.ok &&
    roundTripMaxResidualMm <= 0.002 &&
    dutPouredLocked &&
    dutPatchDeltaZero !== false &&
    (desktopVal.ran ? desktopVal.ok : true);

  return {
    ok: verifyOk,
    projectName: project.projectName,
    pcbTitle: pcb.pcbTitle,
    pcbFilePath: pcb.pcbFilePath,
    dutSha256: pcb.sha256,
    dutPouredSha256: pcb.pouredSha256,
    dutMalformedLineCount: pcb.malformedLines.length,
    boardSizeMm: {
      width: round3(milToMm(pcb.outlineBBox.maxX - pcb.outlineBBox.minX)),
      height: round3(milToMm(pcb.outlineBBox.maxY - pcb.outlineBBox.minY)),
    },
    bridge,
    plan,
    layout,
    emitted,
    artifacts,
    viewerHtmlPath,
    verification: {
      ok: verifyOk,
      carrierGate,
      guidePlateGate,
      roundTripMaxResidualMm,
      dutPouredLocked,
      dutPatchDeltaZero,
      dutPatchReport,
      desktopCliCarrierOk: desktopVal.ran ? desktopVal.ok : null,
    },
  };
}

/**
 * Independently verify an emitted fixture directory (and optionally cross-check against DUT + min pitch).
 */
export function verifyFixture(
  fixtureDirOrParent: string,
  options: { dutPath?: string; minPitchMm?: number } = {},
): VerifyFixtureResponse {
  const abs = path.resolve(fixtureDirOrParent);
  let fixtureDir = abs;
  if (!fs.existsSync(path.join(abs, 'pcb/carrier.epcb2'))) {
    // Allow passing the parent output dir containing `<name>-fixture/` (sorted deterministically)
    const entries = fs
      .readdirSync(abs, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    const sub = entries.find(
      (d) => d.isDirectory() && fs.existsSync(path.join(abs, d.name, 'pcb/carrier.epcb2')),
    );
    if (sub) {
      fixtureDir = path.join(abs, sub.name);
    }
  }

  const carrierPath = path.join(fixtureDir, 'pcb/carrier.epcb2');
  const guidePath = path.join(fixtureDir, 'pcb/guide_plate.epcb2');
  if (!fs.existsSync(carrierPath) || !fs.existsSync(guidePath)) {
    throw new Error(`Fixture PCB files missing under ${fixtureDir} (expected pcb/carrier.epcb2 & pcb/guide_plate.epcb2)`);
  }

  const manifestFile = fs
    .readdirSync(fixtureDir)
    .sort((a, b) => a.localeCompare(b))
    .find((f) => f.endsWith('.eprj3'));
  const manifestIssues: string[] = [];
  if (!manifestFile) {
    manifestIssues.push('MISSING_EPRJ3_MANIFEST');
  } else {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(fixtureDir, manifestFile), 'utf8')) as {
        format?: string;
        profile?: { boards?: Record<string, unknown>; pcbs?: Record<string, { uuid?: string }> };
      };
      if (m.format !== 'folder') manifestIssues.push('MANIFEST_FORMAT_NOT_FOLDER');
      if (Object.keys(m.profile?.boards ?? {}).length < 2) manifestIssues.push('MANIFEST_MISSING_2_BOARDS');
      if (Object.keys(m.profile?.pcbs ?? {}).length < 2) manifestIssues.push('MANIFEST_MISSING_2_PCBS');
    } catch (err) {
      manifestIssues.push(`MANIFEST_JSON_ERROR: ${(err as Error).message}`);
    }
  }

  interface HilManifestSummary {
    dutPouredSha256?: string;
    pogoSeries?: PogoSeries;
    pogoMinPitchMm?: number;
  }
  const hilPath = path.join(path.dirname(fixtureDir), 'hil_manifest.json');
  const probeMapPath = path.join(path.dirname(fixtureDir), 'probe_map.csv');
  let hilData: HilManifestSummary | null = null;
  if (fs.existsSync(hilPath)) {
    try {
      hilData = JSON.parse(fs.readFileSync(hilPath, 'utf8')) as HilManifestSummary;
    } catch {
      manifestIssues.push('INVALID_HIL_MANIFEST_JSON');
    }
  }

  const carrierPcb = parsePcbFile(carrierPath);
  const guidePcb = parsePcbFile(guidePath);
  const carrierGate = validatePcbDualGate(carrierPath, {
    strict: true,
    parsedPcb: carrierPcb,
    checkDrc: true,
    minClearanceMm: 0.12,
  });
  const guidePlateGate = validatePcbDualGate(guidePath, {
    strict: true,
    parsedPcb: guidePcb,
    checkDrc: false,
  });

  // Auto-derive minPitchMm from hil_manifest.json when caller does not specify --min-pitch
  const derivedPitch =
    hilData?.pogoMinPitchMm ??
    (hilData?.pogoSeries && POGO_SPECS[hilData.pogoSeries]
      ? POGO_SPECS[hilData.pogoSeries].minPitchMm
      : 1.27);
  const minPitchMm = options.minPitchMm ?? derivedPitch;
  const probePads = carrierPcb.pads.filter((p) => /^TP\d+$/.test(p.designator));
  const probeSpacingViolations: Array<{ probeA: string; probeB: string; distMm: number; minPitchMm: number }> = [];
  for (let i = 0; i < probePads.length; i++) {
    for (let j = i + 1; j < probePads.length; j++) {
      const a = probePads[i]!;
      const b = probePads[j]!;
      const dMm = round3(milToMm(dist2D(a, b)));
      if (dMm < minPitchMm - 0.01) {
        probeSpacingViolations.push({ probeA: a.designator, probeB: b.designator, distMm: dMm, minPitchMm });
      }
    }
  }

  let dutPouredLocked: boolean | null = null;
  let roundTripResidualMm: number | null = null;

  // Independently measure actual carrier-disk XY residual against probe_map.csv by column header name
  if (fs.existsSync(probeMapPath)) {
    const rawLines = fs.readFileSync(probeMapPath, 'utf8').trim().split(/\r?\n/);
    const header = (rawLines[0] ?? '').split(',');
    const refIdx = header.indexOf('ProbeRef');
    const cxIdx = header.indexOf('Carrier_X_mm');
    const cyIdx = header.indexOf('Carrier_Y_mm');
    const csvLines = rawLines.slice(1);
    const carrierPadByRef = new Map(probePads.map((p) => [p.designator, p]));
    let maxErrMm = 0;
    let checked = 0;
    if (refIdx >= 0 && cxIdx >= 0 && cyIdx >= 0) {
      for (const line of csvLines) {
        if (!line.trim()) continue;
        const cols = line.split(',');
        const ref = cols[refIdx];
        const expectedCxMm = Number(cols[cxIdx]);
        const expectedCyMm = Number(cols[cyIdx]);
        if (!ref || !Number.isFinite(expectedCxMm) || !Number.isFinite(expectedCyMm)) continue;
        const diskPad = carrierPadByRef.get(ref);
        if (!diskPad) {
          maxErrMm = 999;
          checked += 1;
          break;
        }
        const err = Math.hypot(milToMm(diskPad.x) - expectedCxMm, milToMm(diskPad.y) - expectedCyMm);
        if (err > maxErrMm) maxErrMm = err;
        checked += 1;
      }
    }
    if (checked > 0) roundTripResidualMm = round3(maxErrMm);
  }

  if (options.dutPath) {
    const { pcb: dutPcb } = loadAndCheckDut(options.dutPath);
    if (hilData?.dutPouredSha256) {
      dutPouredLocked = hilData.dutPouredSha256 === dutPcb.pouredSha256;
    } else {
      dutPouredLocked = false;
      manifestIssues.push('MISSING_HIL_MANIFEST_FOR_POURED_PROOF');
    }
  }

  const faultCodes: string[] = [
    ...manifestIssues,
    ...carrierGate.official.problems.filter((p) => p.severity === 'error').map((p) => p.code),
    ...carrierGate.semanticIssues.filter((i) => i.severity === 'error').map((i) => i.code),
    ...carrierGate.drcIssues.filter((i) => i.severity === 'error').map((i) => i.code),
    ...guidePlateGate.official.problems.filter((p) => p.severity === 'error').map((p) => p.code),
    ...guidePlateGate.semanticIssues.filter((i) => i.severity === 'error').map((i) => i.code),
    ...(probeSpacingViolations.length > 0 ? ['PROBE_PITCH_VIOLATION'] : []),
    ...(roundTripResidualMm !== null && roundTripResidualMm > 0.002 ? ['REGISTRATION_RESIDUAL_EXCEEDED'] : []),
    ...(dutPouredLocked === false ? ['DUT_POURED_SHA256_MISMATCH'] : []),
  ];

  const ok =
    manifestIssues.length === 0 &&
    carrierGate.ok &&
    guidePlateGate.ok &&
    probeSpacingViolations.length === 0 &&
    (roundTripResidualMm === null || roundTripResidualMm <= 0.002) &&
    dutPouredLocked !== false;

  return {
    ok,
    fixtureDir,
    manifestValid: manifestIssues.length === 0,
    manifestIssues,
    carrierGate,
    guidePlateGate,
    roundTripResidualMm,
    dutPouredLocked,
    probeSpacingViolations,
    faultCodes: [...new Set(faultCodes)],
  };
}
