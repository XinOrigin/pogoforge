import {
  dist2D,
  milToMm,
  mmToMil,
  pointInBBox,
  pointInPolygon,
  pointToPolygonEdgeDist,
  pointToSegmentDist,
  round3,
} from '../format/geometry.js';
import {
  LAYER,
  type BBox,
  type PadInfo,
  type ParsedPcb,
  type Point2D,
  type SchematicNetHint,
  type ViaInfo,
} from '../format/types.js';
import { buildKeepoutModel, type HeightOverrideMap, type KeepoutModel } from './keepout.js';
import {
  classifyNets,
  type BringupCategory,
  type ClassifiedNet,
  type HighSpeedOverrideMap,
} from './net-classifier.js';

export type DftProfile = 'bringup' | 'ict';
export type ProbeSideOption = 'auto' | 'bottom' | 'top' | 'dual';
export type PogoSeries = 'P50' | 'P75' | 'P100';

export interface PogoSpec {
  series: PogoSeries;
  pogoPart: string;
  pogoCrownPart: string;
  receptaclePart: string;
  receptacleSku: string;
  pogoSku: string;
  pogoCrownSku: string;
  minPitchMm: number;
  drillMm: number;
  /** Trimmed carrier pad diameter (A5 verified: P75 1.85 mm allows 2 tracks/layer between 2.54 mm headers). */
  padDiameterMm: number;
  guideHoleMm: number;
  springForceG: number;
  workingHeightMm: number;
  standoffMm: number;
  supportPostHeightMm: number;
  standoffPart: string;
  maxComponentClearanceMm: number;
}

export const POGO_SPECS: Record<PogoSeries, PogoSpec> = {
  P50: {
    series: 'P50',
    pogoPart: 'P50-B1',
    pogoCrownPart: 'P50-H2',
    receptaclePart: 'R50-1W',
    receptacleSku: 'MPN:R50-1W',
    pogoSku: 'MPN:P50-B1',
    pogoCrownSku: 'MPN:P50-H2',
    minPitchMm: 1.27,
    drillMm: 0.86,
    padDiameterMm: 1.12,
    guideHoleMm: 1.05,
    springForceG: 75,
    workingHeightMm: 13.5,
    standoffMm: 12.0,
    supportPostHeightMm: 13.5,
    standoffPart: 'M3x12 Brass Hex Standoff',
    maxComponentClearanceMm: 2.5,
  },
  P75: {
    series: 'P75',
    pogoPart: 'P75-E2',
    pogoCrownPart: 'P75-H2',
    receptaclePart: 'R75-3W',
    receptacleSku: 'MPN:R75-3W',
    pogoSku: 'MPN:P75-E2',
    pogoCrownSku: 'MPN:P75-H2',
    minPitchMm: 1.91,
    drillMm: 1.3,
    padDiameterMm: 1.72,
    guideHoleMm: 1.45,
    springForceG: 100,
    workingHeightMm: 15.5,
    standoffMm: 14.0,
    supportPostHeightMm: 15.5,
    standoffPart: 'M3x14 Brass Hex Standoff',
    maxComponentClearanceMm: 3.2,
  },
  P100: {
    series: 'P100',
    pogoPart: 'P100-E2',
    pogoCrownPart: 'P100-H2',
    receptaclePart: 'R100-4W',
    receptacleSku: 'MPN:R100-4W',
    pogoSku: 'MPN:P100-E2',
    pogoCrownSku: 'MPN:P100-H2',
    minPitchMm: 2.54,
    drillMm: 1.7,
    padDiameterMm: 2.25,
    guideHoleMm: 1.85,
    springForceG: 180,
    workingHeightMm: 24.5,
    standoffMm: 22.0,
    supportPostHeightMm: 24.5,
    standoffPart: 'M3x22 Brass Hex Standoff',
    maxComponentClearanceMm: 4.3,
  },
};

export type ProbeTier =
  | 'T1_DEDICATED_TEST_PAD'
  | 'T2_THT_OR_UNPOPULATED'
  | 'T3_UNTENTED_VIA'
  | 'T4_POPULATED_SMD_OVERRIDE';

export interface ProbeCandidate {
  candidateId: string;
  netName: string;
  sourceKind: 'pad' | 'via';
  sourceId: string;
  designator: string;
  padNum: string;
  tier: ProbeTier;
  tierScore: number;
  probedSide: 'bottom' | 'top';
  x: number; // mil
  y: number; // mil
  targetDiameterMm: number;
  holeDiameterMm: number;
  recommendedTip: string;
  estimatedStubMm: number;
  requiresUntentPatch: boolean;
  warnings: string[];
}

export interface SelectedProbe extends ProbeCandidate {
  probeIndex: number; // 1-based
  probeRef: string; // TP1, TP2...
  category: BringupCategory | null;
  springForceG: number;
  toleranceBudgetPass: boolean;
}

export type InfeasibilityReason =
  | 'NO_EXPOSED_FEATURE_ON_SIDE'
  | 'UNSAFE_SMD_FILLET_BLOCKED'
  | 'UNSAFE_SLOT_OR_THIN_ANNULAR'
  | 'TENTED_VIA_BLOCKED'
  | 'PITCH_CONFLICT'
  | 'MLCC_STRAIN_KEEPOUT'
  | 'TALL_COMPONENT_KEEPOUT'
  | 'EDGE_MARGIN_VIOLATION'
  | 'STUB_BUDGET_EXCEEDED';

export interface InfeasibilityCertificate {
  netName: string;
  category: BringupCategory | null;
  reason: InfeasibilityReason;
  detail: string;
  candidateCountSeen: number;
}

export interface SupportPost {
  id: string;
  x: number; // mil (DUT world coords)
  y: number; // mil
  diameterMm: number;
  reason: string;
}

export interface DftSolveOptions {
  profile: DftProfile;
  side: ProbeSideOption;
  pogo: PogoSeries;
  maxProbes?: number;
  allowSmdPads?: boolean;
  untentVias?: boolean;
  edgeMarginMm?: number;
  mlccKeepoutMm?: number;
  heightOverrides?: HeightOverrideMap;
  highSpeedOverrides?: HighSpeedOverrideMap;
}

export interface DftPlanResult {
  profile: DftProfile;
  requestedSide: ProbeSideOption;
  selectedSide: 'bottom' | 'top' | 'dual';
  pogoSpec: PogoSpec;
  targetNetsCount: number;
  probedNetsCount: number;
  coveragePct: number;
  probes: SelectedProbe[];
  infeasible: InfeasibilityCertificate[];
  supportPosts: SupportPost[];
  mechanics: {
    totalSpringForceG: number;
    totalSpringForceKgf: number;
    boardCenterMil: Point2D;
    forceCentroidMil: Point2D;
    centroidDriftMm: number;
    centroidDriftPct: number;
    minInterProbePitchMm: number | null;
    ipcToleranceStackupMm: number;
    toleranceBudgetWarnings: number;
    dutNpthCount: number;
    alignmentStrategy: 'NPTH_TOOLING_PINS_PLUS_FR4_PLATE' | 'FR4_PERIMETER_CRADLE_PLATE';
  };
  keepoutModel: KeepoutModel;
  warnings: string[];
}

function padAccessibleOnSide(pad: PadInfo, side: 'bottom' | 'top'): boolean {
  if (!pad.plated) return false;
  if (pad.layerId === LAYER.MULTI) return true;
  return side === 'bottom' ? pad.layerId === LAYER.BOTTOM : pad.layerId === LAYER.TOP;
}

function estimateStubMmForFeature(
  pcb: ParsedPcb,
  netName: string,
  pt: Point2D,
  netTracks?: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number }>,
): number {
  // True point-to-line-segment projection distance from feature to nearest same-net track segment
  // (0 mm if sitting anywhere along a routed trace body, eliminating false mid-trace stub penalties).
  const tracks = netTracks ?? pcb.tracks.filter((t) => t.netName === netName);
  let minDistMil = Infinity;
  for (const t of tracks) {
    const d = pointToSegmentDist(pt, { x: t.x1, y: t.y1 }, { x: t.x2, y: t.y2 });
    if (d < minDistMil) minDistMil = d;
    if (minDistMil < 2) return 0;
  }
  return minDistMil === Infinity ? 0 : round3(milToMm(minDistMil));
}

function pointToBBoxDist(pt: Point2D, box: BBox): number {
  const dx = pt.x < box.minX ? box.minX - pt.x : pt.x > box.maxX ? pt.x - box.maxX : 0;
  const dy = pt.y < box.minY ? box.minY - pt.y : pt.y > box.maxY ? pt.y - box.maxY : 0;
  return Math.hypot(dx, dy);
}

function collectCandidatesForSide(
  pcb: ParsedPcb,
  targetNets: ClassifiedNet[],
  side: 'bottom' | 'top',
  opts: DftSolveOptions,
  keepoutModel: KeepoutModel,
  spec: PogoSpec,
): {
  byNet: Map<string, ProbeCandidate[]>;
  blockedReasons: Map<string, { reason: InfeasibilityReason; detail: string; seen: number }>;
} {
  const byNet = new Map<string, ProbeCandidate[]>();
  const blockedReasons = new Map<string, { reason: InfeasibilityReason; detail: string; seen: number }>();
  const targetMap = new Map<string, ClassifiedNet>(targetNets.map((n) => [n.netName, n]));

  const edgeMarginMil = mmToMil(opts.edgeMarginMm ?? 1.2);
  const sideLayer = side === 'bottom' ? LAYER.BOTTOM : LAYER.TOP;

  // Group pads and vias by net
  const padsByNet = new Map<string, PadInfo[]>();
  for (const p of pcb.pads) {
    if (!p.netName || !targetMap.has(p.netName)) continue;
    let arr = padsByNet.get(p.netName);
    if (!arr) {
      arr = [];
      padsByNet.set(p.netName, arr);
    }
    arr.push(p);
  }

  const viasByNet = new Map<string, ViaInfo[]>();
  for (const v of pcb.vias) {
    if (!v.netName || !targetMap.has(v.netName)) continue;
    let arr = viasByNet.get(v.netName);
    if (!arr) {
      arr = [];
      viasByNet.set(v.netName, arr);
    }
    arr.push(v);
  }

  const tracksByNet = new Map<string, ParsedPcb['tracks']>();
  for (const t of pcb.tracks) {
    if (!t.netName || !targetMap.has(t.netName)) continue;
    let arr = tracksByNet.get(t.netName);
    if (!arr) {
      arr = [];
      tracksByNet.set(t.netName, arr);
    }
    arr.push(t);
  }

  for (const net of targetNets) {
    const netPads = padsByNet.get(net.netName) ?? [];
    const netVias = viasByNet.get(net.netName) ?? [];
    const netTracks = tracksByNet.get(net.netName) ?? [];
    const valid: ProbeCandidate[] = [];
    let blockedReason: InfeasibilityReason = 'NO_EXPOSED_FEATURE_ON_SIDE';
    let blockedDetail = `No plated pad or unmasked via reachable on ${side} side`;
    let seen = 0;

    // Inspect pads
    for (const pad of netPads) {
      if (!padAccessibleOnSide(pad, side)) continue;
      seen += 1;

      const isDedicatedTest = pad.padType === 'TEST';
      const isThtOrUnpop = pad.layerId === LAYER.MULTI || !pad.isPopulatedComponent;

      let tier: ProbeTier;
      let tierScore: number;
      const warnings: string[] = [];

      if (isDedicatedTest) {
        tier = 'T1_DEDICATED_TEST_PAD';
        tierScore = 100;
      } else if (isThtOrUnpop) {
        tier = 'T2_THT_OR_UNPOPULATED';
        tierScore = 85;
      } else {
        // Populated SMD pad — banned by default per IPC / NPI best practice!
        if (!opts.allowSmdPads) {
          if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
            blockedReason = 'UNSAFE_SMD_FILLET_BLOCKED';
            blockedDetail = `Only populated SMD pads (${pad.designator}.${pad.padNum}) exist on ${side}; blocked by default to avoid MLCC cracking / lifted-lead false pass (pass --allow-smd-pads to override)`;
          }
          continue;
        }
        tier = 'T4_POPULATED_SMD_OVERRIDE';
        tierScore = 40;
        warnings.push('UNSAFE_SMD_FILLET_OVERRIDE: probing populated SMD pad enabled via --allow-smd-pads');
      }

      // Reject slotted mechanical shield holes (e.g. USB-C shell slots) and THT pads with < 0.15 mm annular ring per side
      // (prevents pogo crown tip from plunging into open slot or seating on negative/non-existent annular ring!)
      const isSlottedHole =
        pad.holeType.toUpperCase() === 'SLOT' ||
        (pad.holeWidth > 0 && pad.holeHeight > 0 && Math.abs(pad.holeWidth - pad.holeHeight) > 1.0);
      const minPadDimMil = Math.min(pad.width, pad.height);
      const hasThinOrNegativeAnnular =
        pad.holeDiameter > 0 && minPadDimMil - pad.holeDiameter < mmToMil(0.3);
      if (isSlottedHole || hasThinOrNegativeAnnular) {
        if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
          blockedReason = 'UNSAFE_SLOT_OR_THIN_ANNULAR';
          blockedDetail = `Pad ${pad.designator}.${pad.padNum} rejected: ${
            isSlottedHole
              ? `slotted mechanical hole (${pad.holeType} ${milToMm(pad.holeWidth).toFixed(2)}x${milToMm(pad.holeHeight).toFixed(2)} mm)`
              : `insufficient annular ring (pad min ${milToMm(minPadDimMil).toFixed(2)} mm vs hole Ø${milToMm(pad.holeDiameter).toFixed(2)} mm; requires >=0.15 mm per side)`
          }`;
        }
        continue;
      }

      const pt: Point2D = { x: pad.x, y: pad.y };

      // Edge margin check (relaxed for THT headers sitting near board edges, enforced strictly for SMD/via)
      const edgeDistMil = pointToPolygonEdgeDist(pt, pcb.outlinePoly);
      const effectiveEdgeMil = isThtOrUnpop ? mmToMil(0.6) : edgeMarginMil;
      if (pcb.outlinePoly.length >= 3 && edgeDistMil < effectiveEdgeMil && !isDedicatedTest) {
        if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
          blockedReason = 'EDGE_MARGIN_VIOLATION';
          blockedDetail = `Pad ${pad.designator}.${pad.padNum} is ${milToMm(edgeDistMil).toFixed(2)} mm from board outline (< ${milToMm(effectiveEdgeMil).toFixed(2)} mm)`;
        }
        continue;
      }

      // Check keepouts (skip self-component keepout when probing that component's own THT header!)
      let hitKeepout: { reason: InfeasibilityReason; detail: string } | null = null;
      for (const ko of keepoutModel.keepouts) {
        if (ko.compId === pad.compId && (isThtOrUnpop || isDedicatedTest)) continue;
        if (pointInBBox(pt, ko.keepoutBBoxMil)) {
          hitKeepout = {
            reason:
              ko.reason === 'MLCC_STRAIN_IPC9704'
                ? 'MLCC_STRAIN_KEEPOUT'
                : 'TALL_COMPONENT_KEEPOUT',
            detail: `Pad ${pad.designator}.${pad.padNum} falls inside ${ko.reason} (${ko.designator} ${ko.packageName}, margin ${ko.marginMm} mm)`,
          };
          break;
        }
      }
      if (hitKeepout) {
        if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
          blockedReason = hitKeepout.reason;
          blockedDetail = hitKeepout.detail;
        }
        continue;
      }

      const stubMm = estimateStubMmForFeature(pcb, net.netName, pt, netTracks);
      if (net.isHighSpeed && stubMm > net.maxStubMm) {
        if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
          blockedReason = 'STUB_BUDGET_EXCEEDED';
          blockedDetail = `High-speed net (${net.highSpeedReason}) stub ${stubMm.toFixed(2)} mm > ${net.maxStubMm} mm`;
        }
        continue;
      }

      const targetDiamMm = round3(milToMm(Math.min(pad.width, pad.height)));
      const holeDiamMm = round3(milToMm(pad.holeDiameter));
      const isThroughHole = pad.holeDiameter > 0;
      if (isThroughHole) {
        warnings.push(
          `THT_CROWN_TIP: pad has Ø${holeDiamMm.toFixed(2)} mm barrel; use crown/serrated tip (${spec.pogoCrownPart}) so pin seats on annular ring instead of plunging into unpopulated hole`,
        );
      }
      valid.push({
        candidateId: `pad:${pad.id}:${side}`,
        netName: net.netName,
        sourceKind: 'pad',
        sourceId: pad.id,
        designator: pad.designator,
        padNum: pad.padNum,
        tier,
        tierScore,
        probedSide: side,
        x: pad.x,
        y: pad.y,
        targetDiameterMm: targetDiamMm,
        holeDiameterMm: holeDiamMm,
        recommendedTip: isThroughHole ? spec.pogoCrownPart : spec.pogoPart,
        estimatedStubMm: stubMm,
        requiresUntentPatch: false,
        warnings,
      });
    }

    // Inspect vias (only if already unmasked OR explicitly opted-in via `--untent-vias`)
    for (const via of netVias) {
      seen += 1;
      const effExp = sideLayer === LAYER.BOTTOM ? via.effectiveBottomExpansion : via.effectiveTopExpansion;
      const isAlreadyUnmasked = effExp >= 0;
      if (!isAlreadyUnmasked && !opts.untentVias) {
        if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
          blockedReason = 'TENTED_VIA_BLOCKED';
          blockedDetail = `Via ${via.id} is solder-mask tented on ${side} (effective expansion ${effExp} mil); raw-via probing blocked by default (pass --untent-vias for fab-assist untenting)`;
        }
        continue;
      }

      const pt: Point2D = { x: via.x, y: via.y };
      const edgeDistMil = pointToPolygonEdgeDist(pt, pcb.outlinePoly);
      if (pcb.outlinePoly.length >= 3 && edgeDistMil < edgeMarginMil) continue;

      let hitKeepout = false;
      for (const ko of keepoutModel.keepouts) {
        if (pointInBBox(pt, ko.keepoutBBoxMil)) {
          hitKeepout = true;
          if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
            blockedReason =
              ko.reason === 'MLCC_STRAIN_IPC9704'
                ? 'MLCC_STRAIN_KEEPOUT'
                : 'TALL_COMPONENT_KEEPOUT';
            blockedDetail = `Via ${via.id} inside ${ko.reason} (${ko.designator})`;
          }
          break;
        }
      }
      if (hitKeepout) continue;

      const stubMm = estimateStubMmForFeature(pcb, net.netName, pt, netTracks);
      if (net.isHighSpeed && stubMm > net.maxStubMm) {
        if (blockedReason === 'NO_EXPOSED_FEATURE_ON_SIDE') {
          blockedReason = 'STUB_BUDGET_EXCEEDED';
          blockedDetail = `High-speed net (${net.highSpeedReason}) via ${via.id} stub ${stubMm.toFixed(2)} mm > ${net.maxStubMm} mm`;
        }
        continue;
      }

      valid.push({
        candidateId: `via:${via.id}:${side}`,
        netName: net.netName,
        sourceKind: 'via',
        sourceId: via.id,
        designator: `VIA_${via.id}`,
        padNum: '1',
        tier: 'T3_UNTENTED_VIA',
        tierScore: isAlreadyUnmasked ? 65 : 60,
        probedSide: side,
        x: via.x,
        y: via.y,
        targetDiameterMm: round3(milToMm(via.viaDiameter)),
        holeDiameterMm: round3(milToMm(via.holeDiameter)),
        recommendedTip: spec.pogoPart,
        estimatedStubMm: stubMm,
        requiresUntentPatch: !isAlreadyUnmasked,
        warnings: isAlreadyUnmasked
          ? []
          : ['FAB_ASSIST_UNTENT: requires bottom/top solder-mask opening patch before PCB fab'],
      });
    }

    if (valid.length > 0) {
      // Deterministic sort: highest tier score, largest target diameter, lowest stub, deterministic id
      valid.sort(
        (a, b) =>
          b.tierScore - a.tierScore ||
          b.targetDiameterMm - a.targetDiameterMm ||
          a.estimatedStubMm - b.estimatedStubMm ||
          a.candidateId.localeCompare(b.candidateId),
      );
      byNet.set(net.netName, valid);
    } else {
      blockedReasons.set(net.netName, { reason: blockedReason, detail: blockedDetail, seen });
    }
  }

  return { byNet, blockedReasons };
}

/**
 * Spatial-hash greedy + 2-opt optimizer selecting max-priority, pitch-legal, force-balanced probes.
 */
function selectProbesGreedy2Opt(
  targetNets: ClassifiedNet[],
  candidatesByNet: Map<string, ProbeCandidate[]>,
  blockedByNet: Map<string, { reason: InfeasibilityReason; detail: string; seen: number }>,
  spec: PogoSpec,
  boardCenterMil: Point2D,
  ipcStackupMm: number,
  maxProbes?: number,
): {
  selected: SelectedProbe[];
  infeasible: InfeasibilityCertificate[];
} {
  const minPitchMil = mmToMil(spec.minPitchMm);
  const chosen: Array<{ net: ClassifiedNet; cand: ProbeCandidate }> = [];
  const infeasible: InfeasibilityCertificate[] = [];

  // Order nets deterministically: highest priority first, fewest candidates first (MRV heuristic!), then name
  const ordered = [...targetNets].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const ca = candidatesByNet.get(a.netName)?.length ?? 0;
    const cb = candidatesByNet.get(b.netName)?.length ?? 0;
    if (ca !== cb) return ca - cb;
    return a.netName.localeCompare(b.netName);
  });

  const fitsPitch = (
    cand: ProbeCandidate,
    skipIdx = -1,
  ): boolean => {
    for (let i = 0; i < chosen.length; i++) {
      if (i === skipIdx) continue;
      const other = chosen[i]!.cand;
      if (other.probedSide !== cand.probedSide) continue;
      if (dist2D(cand, other) < minPitchMil - 0.05) return false;
    }
    return true;
  };

  for (const net of ordered) {
    if (maxProbes !== undefined && chosen.length >= maxProbes) break;
    const cands = candidatesByNet.get(net.netName);
    if (!cands || cands.length === 0) {
      const blk = blockedByNet.get(net.netName);
      infeasible.push({
        netName: net.netName,
        category: net.bringupCategory,
        reason: blk?.reason ?? 'NO_EXPOSED_FEATURE_ON_SIDE',
        detail: blk?.detail ?? 'No legal probe target available',
        candidateCountSeen: blk?.seen ?? 0,
      });
      continue;
    }

    // Pick best pitch-legal candidate (preferring higher tier, then pulling force centroid toward board center)
    let bestCand: ProbeCandidate | null = null;
    let bestScore = -Infinity;
    const curSumX = chosen.reduce((s, c) => s + c.cand.x, 0);
    const curSumY = chosen.reduce((s, c) => s + c.cand.y, 0);

    for (const c of cands) {
      if (!fitsPitch(c)) continue;
      const newCx = (curSumX + c.x) / (chosen.length + 1);
      const newCy = (curSumY + c.y) / (chosen.length + 1);
      const driftMm = milToMm(dist2D({ x: newCx, y: newCy }, boardCenterMil));
      const score = c.tierScore * 10 + Math.min(c.targetDiameterMm, 2.5) * 4 - driftMm * 0.4;
      if (score > bestScore) {
        bestScore = score;
        bestCand = c;
      }
    }

    if (bestCand) {
      chosen.push({ net, cand: bestCand });
    } else {
      infeasible.push({
        netName: net.netName,
        category: net.bringupCategory,
        reason: 'PITCH_CONFLICT',
        detail: `All ${cands.length} legal candidate(s) violate ${spec.series} min pitch (${spec.minPitchMm} mm) against higher-priority probes`,
        candidateCountSeen: cands.length,
      });
    }
  }

  // Deterministic 2-opt refinement pass (bounded 3 iterations): swap multi-candidate nets to reduce force centroid drift
  for (let iter = 0; iter < 3 && chosen.length >= 2; iter++) {
    let improved = false;
    for (let i = 0; i < chosen.length; i++) {
      const item = chosen[i]!;
      const cands = candidatesByNet.get(item.net.netName);
      if (!cands || cands.length <= 1) continue;

      const baseSumX = chosen.reduce((s, c, idx) => (idx === i ? s : s + c.cand.x), 0);
      const baseSumY = chosen.reduce((s, c, idx) => (idx === i ? s : s + c.cand.y), 0);
      const curDrift = dist2D(
        { x: (baseSumX + item.cand.x) / chosen.length, y: (baseSumY + item.cand.y) / chosen.length },
        boardCenterMil,
      );

      for (const alt of cands) {
        if (alt.candidateId === item.cand.candidateId) continue;
        if (alt.tierScore < item.cand.tierScore) continue; // never downgrade probe tier
        if (!fitsPitch(alt, i)) continue;
        const altDrift = dist2D(
          { x: (baseSumX + alt.x) / chosen.length, y: (baseSumY + alt.y) / chosen.length },
          boardCenterMil,
        );
        if (altDrift + 1.0 < curDrift) {
          chosen[i] = { net: item.net, cand: alt };
          improved = true;
          break;
        }
      }
    }
    if (!improved) break;
  }

  // Sort probes deterministically by (probedSide, Y desc, X asc) for clean probe numbering
  chosen.sort(
    (a, b) =>
      a.cand.probedSide.localeCompare(b.cand.probedSide) ||
      b.cand.y - a.cand.y ||
      a.cand.x - b.cand.x,
  );

  const selected: SelectedProbe[] = chosen.map((item, idx) => ({
    ...item.cand,
    probeIndex: idx + 1,
    probeRef: `TP${idx + 1}`,
    category: item.net.bringupCategory,
    springForceG: spec.springForceG,
    toleranceBudgetPass: item.cand.targetDiameterMm >= ipcStackupMm * 2 + 0.15,
  }));

  return { selected, infeasible };
}

/**
 * Place insulated Delrin/FR4 support posts inside component-free DUT regions when spring force
 * or unsupported span risks >500 microstrain IPC-9704 board deflection.
 */
function placeSupportPosts(
  pcb: ParsedPcb,
  probes: SelectedProbe[],
  keepoutModel: KeepoutModel,
  totalForceKgf: number,
  spec: PogoSpec,
  selectedSide: 'bottom' | 'top' | 'dual' = 'bottom',
): SupportPost[] {
  if (probes.length === 0) return [];
  const b = pcb.outlineBBox;
  const widthMm = milToMm(b.maxX - b.minX);
  const heightMm = milToMm(b.maxY - b.minY);
  const needsSupport = totalForceKgf >= 0.8 || Math.max(widthMm, heightMm) >= 45;
  if (!needsSupport) return [];

  const maxPosts = Math.min(4, Math.max(1, Math.ceil(totalForceKgf / 1.8)));
  const stepMil = mmToMil(1.5); // Deterministic 1.5 mm fine grid catches real clear pockets on dense ICT boards!
  // Underside M3 pan-head mounting screw has Ø5.5 mm head (r = 2.75 mm): enforce >=0.40 mm clearance to pogo pad!
  const minScrewToProbeMm = 2.75 + spec.padDiameterMm / 2 + 0.4;

  const passes: Array<{
    minProbeClearMil: number;
    minCompClearMil: number;
    edgeMarginMil: number;
    minPostSpacingMil: number;
    diameterMm: number;
  }> = [
    {
      minProbeClearMil: mmToMil(Math.max(4.0, minScrewToProbeMm)),
      minCompClearMil: mmToMil(2.5),
      edgeMarginMil: mmToMil(3.5),
      minPostSpacingMil: mmToMil(15.0),
      diameterMm: 3.0,
    },
    // Dense-board fallback (only triggers when Pass 1 finds 0 spots on high-force >= 2.0 kgf boards):
    // still strictly respects Ø5.5 mm underside M3 screw head + pogo pad + 0.40 mm clearance!
    {
      minProbeClearMil: mmToMil(minScrewToProbeMm),
      minCompClearMil: mmToMil(1.6),
      edgeMarginMil: mmToMil(3.0),
      minPostSpacingMil: mmToMil(12.0),
      diameterMm: 2.5,
    },
  ];

  // In dual-side mode, carrier orientation is bottom-up, so top probes project to x_carrier = b.maxX - p.x
  // (equivalent to b.minX + b.maxX - p.x in bottom-side DUT world coordinates).
  const probeClearancePts: Point2D[] = probes.map((p) =>
    selectedSide === 'dual' && p.probedSide === 'top'
      ? { x: b.minX + b.maxX - p.x, y: p.y }
      : { x: p.x, y: p.y },
  );

  const posts: SupportPost[] = [];
  for (let passIdx = 0; passIdx < passes.length; passIdx++) {
    if (passIdx > 0 && (posts.length > 0 || totalForceKgf < 2.0)) break;
    const cfg = passes[passIdx]!;
    const gridCandidates: Array<{ pt: Point2D; score: number }> = [];

    for (let y = b.minY + cfg.edgeMarginMil; y <= b.maxY - cfg.edgeMarginMil; y += stepMil) {
      for (let x = b.minX + cfg.edgeMarginMil; x <= b.maxX - cfg.edgeMarginMil; x += stepMil) {
        const pt: Point2D = { x: round3(x), y: round3(y) };
        if (pcb.outlinePoly.length >= 3 && !pointInPolygon(pt, pcb.outlinePoly)) continue;
        if (pointToPolygonEdgeDist(pt, pcb.outlinePoly) < cfg.edgeMarginMil) continue;
        if (probeClearancePts.some((p) => dist2D(pt, p) < cfg.minProbeClearMil)) continue;
        if (keepoutModel.keepouts.some((k) => pointInBBox(pt, k.keepoutBBoxMil))) continue;

        let minCompDist = Infinity;
        for (const comp of pcb.components) {
          // Measure distance to full component body bbox (not just bbox center!) so post never collides with ICs/connectors
          const d = pointToBBoxDist(pt, comp.bbox);
          if (d < minCompDist) minCompDist = d;
        }
        if (minCompDist < cfg.minCompClearMil) continue;

        // Prefer spots with strong component margin near probe cluster to counteract deflection
        const nearestProbe = Math.min(...probeClearancePts.map((p) => dist2D(pt, p)));
        gridCandidates.push({ pt, score: minCompDist - nearestProbe * 0.25 });
      }
    }

    gridCandidates.sort(
      (a, b) => b.score - a.score || a.pt.x - b.pt.x || a.pt.y - b.pt.y,
    );

    for (const cand of gridCandidates) {
      if (posts.length >= maxPosts) break;
      if (posts.some((p) => dist2D(cand.pt, p) < cfg.minPostSpacingMil)) continue;
      posts.push({
        id: `SP${posts.length + 1}`,
        x: cand.pt.x,
        y: cand.pt.y,
        diameterMm: cfg.diameterMm,
        reason: `IPC-9704 anti-bow support post (total force ${totalForceKgf.toFixed(2)} kgf)`,
      });
    }
  }

  return posts;
}

/**
 * Solve the complete hardware-real DFT probe plan for a parsed PCB.
 */
export function solveDftPlan(
  pcb: ParsedPcb,
  options: DftSolveOptions,
  schematicHints?: Map<string, SchematicNetHint>,
): DftPlanResult {
  const spec = POGO_SPECS[options.pogo];
  const classified = classifyNets(pcb, schematicHints, options.highSpeedOverrides);

  let targetNets: ClassifiedNet[];
  if (options.profile === 'bringup') {
    targetNets = [...classified.values()].filter((n) => n.isBringup);
    // Fallback if a synthetic board has no standard bringup names: probe all nets up to 24
    if (targetNets.length === 0) {
      targetNets = [...classified.values()].slice(0, 24);
    }
  } else {
    targetNets = [...classified.values()];
  }

  const b: BBox = pcb.outlineBBox;
  const boardCenterMil: Point2D = {
    x: (b.minX + b.maxX) / 2,
    y: (b.minY + b.maxY) / 2,
  };
  const boardDiagMm = Math.max(1, milToMm(Math.hypot(b.maxX - b.minX, b.maxY - b.minY)));

  const ipcStackupMm = pcb.npthHoles.length >= 2 ? 0.25 : 0.35;

  const buildForSide = (side: 'bottom' | 'top') => {
    const ko = buildKeepoutModel(
      pcb,
      side === 'bottom' ? LAYER.BOTTOM : LAYER.TOP,
      spec.maxComponentClearanceMm,
      options.heightOverrides,
      options.mlccKeepoutMm ?? 2.5,
    );
    const { byNet, blockedReasons } = collectCandidatesForSide(pcb, targetNets, side, options, ko, spec);
    const res = selectProbesGreedy2Opt(
      targetNets,
      byNet,
      blockedReasons,
      spec,
      boardCenterMil,
      ipcStackupMm,
      options.maxProbes,
    );
    return { side, ko, ...res };
  };

  let selectedSide: 'bottom' | 'top' | 'dual';
  let probes: SelectedProbe[];
  let infeasible: InfeasibilityCertificate[];
  let keepoutModel: KeepoutModel;
  const warnings: string[] = [];

  if (options.side === 'bottom') {
    const r = buildForSide('bottom');
    selectedSide = 'bottom';
    probes = r.selected;
    infeasible = r.infeasible;
    keepoutModel = r.ko;
  } else if (options.side === 'top') {
    const r = buildForSide('top');
    selectedSide = 'top';
    probes = r.selected;
    infeasible = r.infeasible;
    keepoutModel = r.ko;
  } else if (options.side === 'dual') {
    // Clamshell dual-side: prefer bottom first, then cover remaining nets from top
    const bot = buildForSide('bottom');
    const covered = new Set(bot.selected.map((p) => p.netName));
    const remaining = targetNets.filter((n) => !covered.has(n.netName));
    const koTop = buildKeepoutModel(
      pcb,
      LAYER.TOP,
      spec.maxComponentClearanceMm,
      options.heightOverrides,
      options.mlccKeepoutMm ?? 2.5,
    );
    const topCands = collectCandidatesForSide(pcb, remaining, 'top', options, koTop, spec);
    // Guard single-carrier dual projection: filter out top candidates whose mirrored carrier XY would collide
    // with already-selected bottom probes (< spec.minPitchMm), preventing Pad-Pad shorts on single-carrier emission!
    const minPitchMilDual = mmToMil(spec.minPitchMm);
    const botCarrierPts = bot.selected.map((p) => ({ x: p.x - b.minX, y: p.y - b.minY }));
    const filteredTopByNet = new Map<string, ProbeCandidate[]>();
    const filteredTopBlocked = new Map(topCands.blockedReasons);
    for (const [netName, cands] of topCands.byNet.entries()) {
      const safe = cands.filter((c) => {
        const mapped = { x: b.maxX - c.x, y: c.y - b.minY };
        return !botCarrierPts.some((bp) => dist2D(mapped, bp) < minPitchMilDual);
      });
      if (safe.length > 0) {
        filteredTopByNet.set(netName, safe);
      } else {
        filteredTopBlocked.set(netName, {
          reason: 'PITCH_CONFLICT',
          detail: `Top-side candidate(s) on ${netName} overlap bottom-side probes in projected single-carrier space (< ${spec.minPitchMm} mm)`,
          seen: cands.length,
        });
      }
    }
    const topRes = selectProbesGreedy2Opt(
      remaining,
      filteredTopByNet,
      filteredTopBlocked,
      spec,
      boardCenterMil,
      ipcStackupMm,
      options.maxProbes ? Math.max(0, options.maxProbes - bot.selected.length) : undefined,
    );
    selectedSide = 'dual';
    if (topRes.selected.length > 0) {
      warnings.push(
        `DUAL_SIDE_CLAMSHELL_NOTE: ${topRes.selected.length} top-side net(s) require a separate top clamshell probe plate for physical dual-side actuation; single-carrier projection enforces >=${spec.minPitchMm} mm cross-side pitch clearance`,
      );
    }
    probes = [...bot.selected, ...topRes.selected].map((p, idx) => ({
      ...p,
      probeIndex: idx + 1,
      probeRef: `TP${idx + 1}`,
    }));
    infeasible = topRes.infeasible;
    keepoutModel = {
      ...bot.ko,
      keepouts: [...bot.ko.keepouts, ...koTop.keepouts],
      tallKeepoutCount: bot.ko.tallKeepoutCount + koTop.tallKeepoutCount,
      notes: [...bot.ko.notes, ...koTop.notes],
    };
  } else {
    // `--side auto`: evaluate bottom vs top; prefer bottom when it matches or beats top (standard fixture ergonomics),
    // otherwise automatically switch to top when top unlocks more profile nets (e.g. CyberTrack-A4 top-only SWD!).
    const bot = buildForSide('bottom');
    const top = buildForSide('top');
    if (bot.selected.length >= top.selected.length && bot.selected.length > 0) {
      selectedSide = 'bottom';
      probes = bot.selected;
      infeasible = bot.infeasible;
      keepoutModel = bot.ko;
    } else if (top.selected.length > bot.selected.length) {
      selectedSide = 'top';
      probes = top.selected;
      infeasible = top.infeasible;
      keepoutModel = top.ko;
      warnings.push(
        `AUTO_SIDE_SWITCH: selected TOP probing (${top.selected.length}/${targetNets.length} nets) because BOTTOM only exposed ${bot.selected.length}/${targetNets.length} safe nets`,
      );
    } else {
      selectedSide = 'bottom';
      probes = bot.selected;
      infeasible = bot.infeasible;
      keepoutModel = bot.ko;
    }
  }

  const totalSpringForceG = probes.reduce((s, p) => s + p.springForceG, 0);
  const totalSpringForceKgf = round3(totalSpringForceG / 1000);
  const forceCentroidMil: Point2D =
    probes.length > 0
      ? {
          x: probes.reduce((s, p) => s + p.x * p.springForceG, 0) / totalSpringForceG,
          y: probes.reduce((s, p) => s + p.y * p.springForceG, 0) / totalSpringForceG,
        }
      : { ...boardCenterMil };
  const centroidDriftMm = round3(milToMm(dist2D(forceCentroidMil, boardCenterMil)));
  const centroidDriftPct = round3((centroidDriftMm / boardDiagMm) * 100);

  let minInterProbePitchMm: number | null = null;
  for (let i = 0; i < probes.length; i++) {
    for (let j = i + 1; j < probes.length; j++) {
      if (probes[i]!.probedSide !== probes[j]!.probedSide) continue;
      const d = milToMm(dist2D(probes[i]!, probes[j]!));
      if (minInterProbePitchMm === null || d < minInterProbePitchMm) {
        minInterProbePitchMm = round3(d);
      }
    }
  }

  const toleranceBudgetWarnings = probes.filter((p) => !p.toleranceBudgetPass).length;
  if (toleranceBudgetWarnings > 0) {
    warnings.push(
      `IPC_TOLERANCE_BUDGET: ${toleranceBudgetWarnings} probe target(s) have pad diameter < ${(ipcStackupMm * 2 + 0.15).toFixed(2)} mm relative to +/-${ipcStackupMm} mm mechanical fixture stackup`,
    );
  }
  if (pcb.npthHoles.length < 2) {
    warnings.push(
      `DUT_LOW_NPTH: DUT has ${pcb.npthHoles.length} NPTH tooling hole(s) (<2); generated 1.2 mm FR4 perimeter-cradle locating plate (leaves 1.6 mm DUT 0.4 mm proud for positive clamping) with +0.20 mm slip fit & Ø2.0 mm CNC dogbone corner reliefs for mechanical registration`,
    );
  }
  if (pcb.stackup.assumedProfile) {
    warnings.push(...pcb.stackup.notes);
  }
  const parseWarnings = (pcb as ParsedPcb & { parseWarnings?: string[] }).parseWarnings;
  if (Array.isArray(parseWarnings) && parseWarnings.length > 0) {
    for (const pw of parseWarnings) {
      if (!warnings.includes(pw)) warnings.push(pw);
    }
  }

  const supportPosts = placeSupportPosts(pcb, probes, keepoutModel, totalSpringForceKgf, spec, selectedSide);
  const coveragePct =
    targetNets.length > 0 ? round3((probes.length / targetNets.length) * 100) : 0;

  return {
    profile: options.profile,
    requestedSide: options.side,
    selectedSide,
    pogoSpec: spec,
    targetNetsCount: targetNets.length,
    probedNetsCount: probes.length,
    coveragePct,
    probes,
    infeasible,
    supportPosts,
    mechanics: {
      totalSpringForceG,
      totalSpringForceKgf,
      boardCenterMil,
      forceCentroidMil,
      centroidDriftMm,
      centroidDriftPct,
      minInterProbePitchMm,
      ipcToleranceStackupMm: ipcStackupMm,
      toleranceBudgetWarnings,
      dutNpthCount: pcb.npthHoles.length,
      alignmentStrategy:
        pcb.npthHoles.length >= 2
          ? 'NPTH_TOOLING_PINS_PLUS_FR4_PLATE'
          : 'FR4_PERIMETER_CRADLE_PLATE',
    },
    keepoutModel,
    warnings,
  };
}
