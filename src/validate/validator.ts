import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLiveAtoms, parseCrdtFile, parseTupleId } from '../format/crdt.js';
import { dist2D, milToMm, pointToSegmentDist, segmentToSegmentDist } from '../format/geometry.js';
import { LAYER, type ParsedPcb, type Point2D } from '../format/types.js';

export interface ValidationIssue {
  gate: 'official-schema' | 'strict-semantic' | 'geometric-drc';
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  atomId?: string;
  lineNo?: number;
}

export interface OfficialValidateSummary {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  problems: Array<{ severity: string; code: string; message: string; line?: number }>;
}

export interface DualGateReport {
  filePath: string;
  ok: boolean;
  strictMode: boolean;
  official: OfficialValidateSummary;
  semanticIssues: ValidationIssue[];
  drcIssues: ValidationIssue[];
  summary: {
    totalErrors: number;
    totalWarnings: number;
  };
}

const VALID_PAD_LAYERS = new Set<number>([LAYER.TOP, LAYER.BOTTOM, LAYER.MULTI]);
const VALID_PAD_TYPES = new Set<string>(['NORMAL', 'TEST', 'MARKER']);
const VALID_HOLE_TYPES = new Set<string>(['NONE', 'ROUND', 'SLOT', 'RECT']);
const VALID_POLY_TYPES = new Set<string>(['NORMAL', 'BOARD_OUTLINE']);
const VALID_FILL_STYLES = new Set<string>(['SOLID', 'GRID', 'PLANE']);

/**
 * Resolve vendored MIT `easyeda-format-skill/validate-source.js` regardless of dist vs src execution.
 */
export function resolveVendorValidatorPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../vendor/easyeda-format-skill/validate-source.js'),
    path.resolve(here, '../../../vendor/easyeda-format-skill/validate-source.js'),
    path.resolve(process.cwd(), 'vendor/easyeda-format-skill/validate-source.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`Vendored validate-source.js not found. Checked: ${candidates.join(', ')}`);
}

/**
 * Run official vendored MIT `validate-source.js --json` against a `.epcb2`/`.esch2` file.
 */
export function runOfficialValidateSource(
  filePath: string,
  options: { lenient?: boolean; maxProblems?: number } = {},
): OfficialValidateSummary {
  const validatorScript = resolveVendorValidatorPath();
  const args = [validatorScript, filePath, '--json', '--max-problems', String(options.maxProblems ?? 100)];
  if (options.lenient) args.push('--lenient');

  let stdout = '';
  try {
    stdout = execFileSync(process.execPath, args, {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (err: unknown) {
    // validate-source.js exits non-zero when validation fails while still emitting valid JSON on stdout!
    const e = err as { stdout?: string | Buffer; message?: string };
    stdout = typeof e.stdout === 'string' ? e.stdout : e.stdout ? e.stdout.toString('utf8') : '';
    if (!stdout.trim()) {
      return {
        ok: false,
        errorCount: 1,
        warningCount: 0,
        infoCount: 0,
        problems: [{ severity: 'error', code: 'VALIDATOR_EXEC_FAILED', message: e.message ?? 'unknown error' }],
      };
    }
  }

  try {
    const parsed = JSON.parse(stdout) as {
      ok?: boolean;
      summary?: { error?: number; warning?: number; info?: number };
      problems?: Array<{ severity?: string; code?: string; message?: string; line?: number }>;
    };
    return {
      ok: Boolean(parsed.ok),
      errorCount: Number(parsed.summary?.error ?? 0),
      warningCount: Number(parsed.summary?.warning ?? 0),
      infoCount: Number(parsed.summary?.info ?? 0),
      problems: (parsed.problems ?? []).map((p) => ({
        severity: String(p.severity ?? 'error'),
        code: String(p.code ?? 'UNKNOWN'),
        message: String(p.message ?? ''),
        line: p.line,
      })),
    };
  } catch (err) {
    return {
      ok: false,
      errorCount: 1,
      warningCount: 0,
      infoCount: 0,
      problems: [
        {
          severity: 'error',
          code: 'VALIDATOR_JSON_PARSE_ERROR',
          message: `${(err as Error).message}: ${stdout.slice(0, 200)}`,
        },
      ],
    };
  }
}

/**
 * Strict semantic & enum gate closing the verified `validate-source.js` empty `properties:{}` blind spots:
 * - Enforces `PAD.layerId ∈ {1, 2, 12}`
 * - Enforces valid enums for `PAD.padType`, `PAD.hole.holeType`, `POLY.polyType`, `FILL.fillStyle`
 * - Enforces `POLY.path` = 1D array, `FILL.path` = 2D array
 * - Enforces numeric `groupId` (`0` for ungrouped)
 * - Verifies `COMPONENT` -> `FOOTPRINT`/`DEVICE` and `PAD_NET` referential integrity
 */
export function runStrictSemanticChecks(filePath: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const stream = parseCrdtFile(filePath);

  for (const m of stream.malformedLines) {
    issues.push({
      gate: 'strict-semantic',
      severity: 'error',
      code: 'CRDT_MALFORMED_LINE',
      message: `${m.reason} (${m.preview})`,
      lineNo: m.lineNo,
    });
  }

  const footprints = new Map<string, Set<string>>();
  const devices = new Set<string>();
  for (const doc of stream.docs) {
    if (doc.deleted) continue;
    if (doc.docType === 'FOOTPRINT') {
      const padIds = new Set<string>();
      for (const padRec of getLiveAtoms(doc, 'PAD')) {
        padIds.add(String(padRec.outer.id ?? ''));
      }
      footprints.set(doc.uuid, padIds);
    } else if (doc.docType === 'DEVICE') {
      devices.add(doc.uuid);
    }
  }

  for (const doc of stream.docs) {
    if (doc.deleted) continue;
    if (doc.docType !== 'PCB' && doc.docType !== 'FOOTPRINT') continue;

    for (const rec of getLiveAtoms(doc, 'PAD')) {
      const d = rec.inner!;
      const id = String(rec.outer.id ?? '');
      const lid = Number(d.layerId);
      if (!VALID_PAD_LAYERS.has(lid)) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'ILLEGAL_PAD_LAYER',
          message: `PAD ${id} has illegal layerId=${String(d.layerId)}; must be in {1, 2, 12}`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
      if (!VALID_PAD_TYPES.has(String(d.padType))) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'INVALID_PAD_TYPE',
          message: `PAD ${id} has invalid padType="${String(d.padType)}"`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
      const hole = d.hole as Record<string, unknown> | undefined;
      if (!hole || typeof hole !== 'object' || !VALID_HOLE_TYPES.has(String(hole.holeType))) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'INVALID_PAD_HOLE',
          message: `PAD ${id} has invalid hole payload`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
      const dp = d.defaultPad as Record<string, unknown> | undefined;
      if (!dp || typeof dp !== 'object') {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'INVALID_DEFAULT_PAD',
          message: `PAD ${id} defaultPad must be an object`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
      if (typeof d.groupId !== 'number') {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'NON_NUMERIC_GROUP_ID',
          message: `PAD ${id} groupId must be integer (got ${typeof d.groupId})`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
    }

    for (const rec of getLiveAtoms(doc, 'POLY')) {
      const d = rec.inner!;
      const id = String(rec.outer.id ?? '');
      if (!VALID_POLY_TYPES.has(String(d.polyType))) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'INVALID_POLY_TYPE',
          message: `POLY ${id} has invalid polyType="${String(d.polyType)}"`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
      if (!Array.isArray(d.path) || (d.path.length > 0 && Array.isArray(d.path[0]))) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'POLY_PATH_NOT_1D',
          message: `POLY ${id} path must be a 1D TPcbSinglePolygon array`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
    }

    for (const rec of getLiveAtoms(doc, 'FILL')) {
      const d = rec.inner!;
      const id = String(rec.outer.id ?? '');
      if (!VALID_FILL_STYLES.has(String(d.fillStyle))) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'INVALID_FILL_STYLE',
          message: `FILL ${id} has invalid fillStyle="${String(d.fillStyle)}"`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
      if (!Array.isArray(d.path) || d.path.length === 0 || !Array.isArray(d.path[0])) {
        issues.push({
          gate: 'strict-semantic',
          severity: 'error',
          code: 'FILL_PATH_NOT_2D',
          message: `FILL ${id} path must be a 2D TPcbComplexPolygon array`,
          atomId: id,
          lineNo: rec.lineNo,
        });
      }
    }

    if (doc.docType === 'PCB') {
      const compIds = new Set<string>();
      for (const c of getLiveAtoms(doc, 'COMPONENT')) {
        compIds.add(String(c.outer.id ?? ''));
      }
      for (const a of getLiveAtoms(doc, 'ATTR')) {
        const d = a.inner!;
        if (d.key === 'Footprint' && d.value && !footprints.has(String(d.value))) {
          issues.push({
            gate: 'strict-semantic',
            severity: 'error',
            code: 'DANGLING_FOOTPRINT_REF',
            message: `ATTR ${a.outer.id} references missing embedded FOOTPRINT ${String(d.value)}`,
            atomId: String(a.outer.id),
            lineNo: a.lineNo,
          });
        }
        if (d.key === 'Device' && d.value && !devices.has(String(d.value))) {
          issues.push({
            gate: 'strict-semantic',
            severity: 'error',
            code: 'DANGLING_DEVICE_REF',
            message: `ATTR ${a.outer.id} references missing embedded DEVICE ${String(d.value)}`,
            atomId: String(a.outer.id),
            lineNo: a.lineNo,
          });
        }
      }
      for (const pn of getLiveAtoms(doc, 'PAD_NET')) {
        const tuple = parseTupleId(pn.outer.id);
        if (!tuple || tuple.length < 4) {
          issues.push({
            gate: 'strict-semantic',
            severity: 'error',
            code: 'INVALID_PAD_NET_ID',
            message: `PAD_NET ${pn.outer.id} must be 4-tuple JSON array`,
            atomId: String(pn.outer.id),
            lineNo: pn.lineNo,
          });
        } else if (!compIds.has(String(tuple[1]))) {
          issues.push({
            gate: 'strict-semantic',
            severity: 'error',
            code: 'DANGLING_PAD_NET_COMP',
            message: `PAD_NET ${pn.outer.id} references unknown COMPONENT ${String(tuple[1])}`,
            atomId: String(pn.outer.id),
            lineNo: pn.lineNo,
          });
        }
      }
    }
  }

  return issues;
}

/**
 * Exact 2D geometric clearance DRC gate for generated carrier PCBs:
 * checks foreign-net `seg-seg`, `seg-pad`, `seg-via`, `via-pad`, and `pad-pad` clearances
 * accounting for PTH pads (`layerId === 12`) piercing ALL copper layers!
 */
export function runGeometricDrc(
  pcb: ParsedPcb,
  minClearanceMm = 0.12,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const minClearMil = minClearanceMm / 0.0254;
  const tolMil = 0.05; // ~1.27 um float tolerance

  // 1. Track-to-Track clearance on identical copper layers
  const byLayer = new Map<number, typeof pcb.tracks>();
  for (const t of pcb.tracks) {
    let list = byLayer.get(t.layerId);
    if (!list) {
      list = [];
      byLayer.set(t.layerId, list);
    }
    list.push(t);
  }

  for (const [layerId, segs] of byLayer.entries()) {
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i]!;
      const a1: Point2D = { x: a.x1, y: a.y1 };
      const a2: Point2D = { x: a.x2, y: a.y2 };
      for (let j = i + 1; j < segs.length; j++) {
        const b = segs[j]!;
        if (a.netName && a.netName === b.netName) continue;
        const b1: Point2D = { x: b.x1, y: b.y1 };
        const b2: Point2D = { x: b.x2, y: b.y2 };
        const req = (a.width + b.width) / 2 + minClearMil - tolMil;
        // Fast bbox reject
        if (
          Math.max(a1.x, a2.x) + req < Math.min(b1.x, b2.x) ||
          Math.min(a1.x, a2.x) - req > Math.max(b1.x, b2.x) ||
          Math.max(a1.y, a2.y) + req < Math.min(b1.y, b2.y) ||
          Math.min(a1.y, a2.y) - req > Math.max(b1.y, b2.y)
        ) {
          continue;
        }
        const d = segmentToSegmentDist(a1, a2, b1, b2);
        if (d < req) {
          issues.push({
            gate: 'geometric-drc',
            severity: 'error',
            code: 'DRC_TRACK_TRACK_CLEARANCE',
            message: `Layer ${layerId} track ${a.id} (${a.netName}) vs ${b.id} (${b.netName}): gap=${milToMm(d - (a.width + b.width) / 2).toFixed(3)} mm < ${minClearanceMm} mm`,
            atomId: a.id,
          });
        }
      }
    }
  }

  // 2. Track-to-Pad clearance (PTH / Multi pads pierce ALL copper layers!)
  for (const t of pcb.tracks) {
    const a1: Point2D = { x: t.x1, y: t.y1 };
    const a2: Point2D = { x: t.x2, y: t.y2 };
    for (const p of pcb.pads) {
      if (p.layerId !== LAYER.MULTI && p.layerId !== t.layerId) continue;
      if (t.netName && p.netName && t.netName === p.netName) continue;
      const padRadius = Math.max(p.width, p.height) / 2;
      const req = t.width / 2 + padRadius + minClearMil - tolMil;
      const d = pointToSegmentDist({ x: p.x, y: p.y }, a1, a2);
      if (d < req) {
        issues.push({
          gate: 'geometric-drc',
          severity: 'error',
          code: 'DRC_TRACK_PAD_CLEARANCE',
          message: `Layer ${t.layerId} track ${t.id} (${t.netName}) collides with pad ${p.designator}.${p.padNum} (${p.netName}): gap=${milToMm(d - t.width / 2 - padRadius).toFixed(3)} mm < ${minClearanceMm} mm`,
          atomId: t.id,
        });
      }
    }
  }

  // 3. Track-to-Via clearance (vias pierce ALL copper layers!)
  for (const t of pcb.tracks) {
    const a1: Point2D = { x: t.x1, y: t.y1 };
    const a2: Point2D = { x: t.x2, y: t.y2 };
    for (const v of pcb.vias) {
      if (t.netName && v.netName && t.netName === v.netName) continue;
      const req = t.width / 2 + v.viaDiameter / 2 + minClearMil - tolMil;
      const d = pointToSegmentDist({ x: v.x, y: v.y }, a1, a2);
      if (d < req) {
        issues.push({
          gate: 'geometric-drc',
          severity: 'error',
          code: 'DRC_TRACK_VIA_CLEARANCE',
          message: `Layer ${t.layerId} track ${t.id} (${t.netName}) collides with via ${v.id} (${v.netName}): gap=${milToMm(d - t.width / 2 - v.viaDiameter / 2).toFixed(3)} mm < ${minClearanceMm} mm`,
          atomId: t.id,
        });
      }
    }
  }

  // 4. Via-to-Pad and Via-to-Via clearance
  for (let i = 0; i < pcb.vias.length; i++) {
    const v = pcb.vias[i]!;
    const vp: Point2D = { x: v.x, y: v.y };
    for (const p of pcb.pads) {
      if (v.netName && p.netName && v.netName === p.netName) continue;
      const req = v.viaDiameter / 2 + Math.max(p.width, p.height) / 2 + minClearMil - tolMil;
      const d = dist2D(vp, { x: p.x, y: p.y });
      if (d < req) {
        issues.push({
          gate: 'geometric-drc',
          severity: 'error',
          code: 'DRC_VIA_PAD_CLEARANCE',
          message: `Via ${v.id} (${v.netName}) collides with pad ${p.designator}.${p.padNum} (${p.netName})`,
          atomId: v.id,
        });
      }
    }
    for (let j = i + 1; j < pcb.vias.length; j++) {
      const v2 = pcb.vias[j]!;
      if (v.netName && v2.netName && v.netName === v2.netName) continue;
      const req = (v.viaDiameter + v2.viaDiameter) / 2 + minClearMil - tolMil;
      if (dist2D(vp, { x: v2.x, y: v2.y }) < req) {
        issues.push({
          gate: 'geometric-drc',
          severity: 'error',
          code: 'DRC_VIA_VIA_CLEARANCE',
          message: `Via ${v.id} (${v.netName}) collides with via ${v2.id} (${v2.netName})`,
          atomId: v.id,
        });
      }
    }
  }

  // 5. Foreign-net Pad-to-Pad clearance on shared copper layers (MULTI pierces all layers)
  for (let i = 0; i < pcb.pads.length; i++) {
    const p1 = pcb.pads[i]!;
    const r1 = Math.max(p1.width, p1.height) / 2;
    for (let j = i + 1; j < pcb.pads.length; j++) {
      const p2 = pcb.pads[j]!;
      if (p1.layerId !== LAYER.MULTI && p2.layerId !== LAYER.MULTI && p1.layerId !== p2.layerId) {
        continue;
      }
      if (p1.netName && p2.netName && p1.netName === p2.netName) continue;
      const r2 = Math.max(p2.width, p2.height) / 2;
      const req = r1 + r2 + (p1.plated || p2.plated ? minClearMil : 0) - tolMil;
      const d = dist2D({ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y });
      if (d < req) {
        issues.push({
          gate: 'geometric-drc',
          severity: 'error',
          code: 'DRC_PAD_PAD_CLEARANCE',
          message: `Pad ${p1.designator}.${p1.padNum} (${p1.netName || 'NPTH'}) collides with pad ${p2.designator}.${p2.padNum} (${p2.netName || 'NPTH'}): gap=${milToMm(d - r1 - r2).toFixed(3)} mm < ${minClearanceMm} mm`,
          atomId: p1.id,
        });
      }
    }
  }

  // 6. Copper-to-Board-Edge clearance (>= 0.25 mm from outer board bbox)
  const edgeClearMil = 0.25 / 0.0254 - tolMil;
  const ob = pcb.outlineBBox;
  if (ob.maxX > ob.minX && ob.maxY > ob.minY) {
    for (const t of pcb.tracks) {
      const hw = t.width / 2;
      const pts: Point2D[] = [
        { x: t.x1, y: t.y1 },
        { x: t.x2, y: t.y2 },
      ];
      for (const pt of pts) {
        const margin = Math.min(pt.x - ob.minX, ob.maxX - pt.x, pt.y - ob.minY, ob.maxY - pt.y) - hw;
        if (margin < edgeClearMil) {
          issues.push({
            gate: 'geometric-drc',
            severity: 'error',
            code: 'DRC_BOARD_EDGE_CLEARANCE',
            message: `Track ${t.id} (${t.netName}) violates >=0.25 mm board-edge clearance (${milToMm(margin).toFixed(3)} mm)`,
            atomId: t.id,
          });
          break;
        }
      }
    }
    for (const v of pcb.vias) {
      const margin = Math.min(v.x - ob.minX, ob.maxX - v.x, v.y - ob.minY, ob.maxY - v.y) - v.viaDiameter / 2;
      if (margin < edgeClearMil) {
        issues.push({
          gate: 'geometric-drc',
          severity: 'error',
          code: 'DRC_BOARD_EDGE_CLEARANCE',
          message: `Via ${v.id} (${v.netName}) violates >=0.25 mm board-edge clearance (${milToMm(margin).toFixed(3)} mm)`,
          atomId: v.id,
        });
      }
    }
  }

  return issues;
}

/**
 * Full dual-gate validation combining official MIT `validate-source.js`, strict semantic/enum checks,
 * and optional geometric clearance DRC.
 */
export function validatePcbDualGate(
  filePath: string,
  options: {
    strict: boolean;
    parsedPcb?: ParsedPcb;
    checkDrc?: boolean;
    minClearanceMm?: number;
  },
): DualGateReport {
  const official = runOfficialValidateSource(filePath, { lenient: !options.strict });
  const semanticIssues = runStrictSemanticChecks(filePath);
  const drcIssues =
    options.checkDrc && options.parsedPcb
      ? runGeometricDrc(options.parsedPcb, options.minClearanceMm ?? 0.12)
      : [];

  const semanticErrors = semanticIssues.filter((i) => i.severity === 'error').length;
  const semanticWarnings = semanticIssues.filter((i) => i.severity === 'warning').length;
  const drcErrors = drcIssues.filter((i) => i.severity === 'error').length;

  const totalErrors = official.errorCount + semanticErrors + drcErrors;
  const totalWarnings = official.warningCount + semanticWarnings;
  const ok = options.strict
    ? official.ok && official.warningCount === 0 && semanticErrors === 0 && drcErrors === 0
    : official.ok && semanticErrors === 0 && drcErrors === 0;

  return {
    filePath,
    ok,
    strictMode: options.strict,
    official,
    semanticIssues,
    drcIssues,
    summary: {
      totalErrors,
      totalWarnings,
    },
  };
}
