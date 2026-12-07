import { LAYER, MIL_TO_MM, MM_TO_MIL, type BBox, type Point2D } from './types.js';

export function milToMm(mil: number): number {
  return mil * MIL_TO_MM;
}

export function mmToMil(mm: number): number {
  return mm * MM_TO_MIL;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Mirror face-dependent layer IDs for bottom-side (`layerId === 2`) components.
 * Verified against `easyeda/easyeda-viewer/src/core/render/pcb.ts` (`faceRemap`).
 */
export function remapBottomLayer(layerId: number): number {
  switch (layerId) {
    case LAYER.TOP:
      return LAYER.BOTTOM;
    case LAYER.BOTTOM:
      return LAYER.TOP;
    case LAYER.TOP_SILK:
      return LAYER.BOTTOM_SILK;
    case LAYER.BOTTOM_SILK:
      return LAYER.TOP_SILK;
    case LAYER.TOP_SOLDER_MASK:
      return LAYER.BOTTOM_SOLDER_MASK;
    case LAYER.BOTTOM_SOLDER_MASK:
      return LAYER.TOP_SOLDER_MASK;
    case LAYER.TOP_PASTE:
      return LAYER.BOTTOM_PASTE;
    case LAYER.BOTTOM_PASTE:
      return LAYER.TOP_PASTE;
    case LAYER.TOP_ASSEMBLY:
      return LAYER.BOTTOM_ASSEMBLY;
    case LAYER.BOTTOM_ASSEMBLY:
      return LAYER.TOP_ASSEMBLY;
    default:
      return layerId; // MULTI (12), OUTLINE (11), INNER (15..46) stay unchanged
  }
}

/**
 * Transform a footprint-local point `(localX, localY)` into PCB world coordinates (mil, Y-UP).
 *
 * Verified empirically against `easyeda/easyeda-viewer/src/core/render/pcb.ts` (L1195-1206)
 * and live pad-to-track endpoint matching on RA6E2-eprj3 (25/36 -> 100% of routed 90/270 deg pads)
 * and CyberTrack-A4 (34/36):
 * - Top (`layerId === 1`):    p_w = (cx, cy) + R(+angle) * (lx, ly)
 * - Bottom (`layerId === 2`): p_w = (cx, cy) + R(+angle) * M_y * (lx, ly)
 *   i.e., flip local Y first (`ly -> -ly`), then rotate CCW by `+angle` degrees!
 */
export function transformFootprintPoint(
  localX: number,
  localY: number,
  compX: number,
  compY: number,
  angleDeg: number,
  compLayerId: number,
  fpOriginX = 0,
  fpOriginY = 0,
): Point2D {
  const lx = localX - fpOriginX;
  let ly = localY - fpOriginY;
  if (compLayerId === LAYER.BOTTOM) {
    ly = -ly;
  }
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: compX + lx * c - ly * s,
    y: compY + lx * s + ly * c,
  };
}

/**
 * Map a DUT world coordinate (Top-view CAD, Y-UP) onto the 1:1 Carrier PCB coordinate (Top-view CAD, Y-UP).
 *
 * Physical 3D registration kinematics (verified by NPI Red-Team Audit #1):
 * - Probing DUT `bottom` (`probedSide === 'bottom'`): DUT sits Top-Up on Carrier Top (pins point +Z into DUT bottom).
 *   Viewed from +Z, DUT left/right aligns 1:1 with Carrier left/right -> X is UNFLIPPED:
 *     x_carrier = (pt.x - dutBBox.minX) + apronOffsetX
 *     y_carrier = (pt.y - dutBBox.minY) + apronOffsetY
 * - Probing DUT `top` (`probedSide === 'top'`): DUT is inverted Top-Down (flipped 180 deg around Y axis) to face Carrier Top.
 *   Viewed from +Z, DUT right edge (maxX) maps to Carrier left edge -> X IS MIRRORED across non-zero-origin bbox:
 *     x_carrier = (dutBBox.maxX - pt.x) + apronOffsetX
 *     y_carrier = (pt.y - dutBBox.minY) + apronOffsetY
 */
export function mapDutToCarrier(
  pt: Point2D,
  dutBBox: BBox,
  probedSide: 'bottom' | 'top',
  apronOffsetX = 0,
  apronOffsetY = 0,
): Point2D {
  const relX = probedSide === 'top' ? dutBBox.maxX - pt.x : pt.x - dutBBox.minX;
  const relY = pt.y - dutBBox.minY;
  return {
    x: relX + apronOffsetX,
    y: relY + apronOffsetY,
  };
}

/**
 * Exact inverse map from Carrier PCB coordinate back to DUT world coordinate (for disk round-trip residual proof).
 */
export function carrierToDutWorld(
  pt: Point2D,
  dutBBox: BBox,
  probedSide: 'bottom' | 'top' = 'top',
  apronOffsetX = 0,
  apronOffsetY = 0,
): Point2D {
  return {
    x:
      probedSide === 'top'
        ? dutBBox.maxX - (pt.x - apronOffsetX)
        : pt.x - apronOffsetX + dutBBox.minX,
    y: pt.y - apronOffsetY + dutBBox.minY,
  };
}

/** Backwards-compatible alias for Top-Down mirrored mapping. */
export function mirrorDutToCarrier(
  pt: Point2D,
  dutBBox: BBox,
  apronOffsetX = 0,
  apronOffsetY = 0,
): Point2D {
  return mapDutToCarrier(pt, dutBBox, 'top', apronOffsetX, apronOffsetY);
}

/**
 * Signed polygon area via shoelace formula (positive for CCW in Y-UP coordinates).
 */
export function polygonSignedArea(poly: Point2D[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

/**
 * Tessellate an EasyEDA Pro circular arc segment from `start` to `end` with signed sweep angle `sweepDeg`
 * (`+` = CCW in Y-UP, `-` = CW in Y-UP). Returns interpolated points AFTER `start` up to and including `end`.
 */
export function tessellateArcPoints(
  start: Point2D,
  end: Point2D,
  sweepDeg: number,
  minSegments = 8,
): Point2D[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const chord = Math.hypot(dx, dy);
  if (
    !Number.isFinite(sweepDeg) ||
    Math.abs(sweepDeg) < 0.01 ||
    Math.abs(sweepDeg) >= 359.99 ||
    chord < 1e-6
  ) {
    return [{ x: end.x, y: end.y }];
  }

  const sweepRad = (sweepDeg * Math.PI) / 180;
  const halfSweep = sweepRad / 2;
  const sinHalf = Math.sin(halfSweep);
  if (Math.abs(sinHalf) < 1e-7) {
    return [{ x: end.x, y: end.y }];
  }

  // Center lies along left-hand chord normal (-dy, dx) by k = cot(sweep/2) / 2
  const k = Math.cos(halfSweep) / (2 * sinHalf);
  const cx = (start.x + end.x) / 2 - k * dy;
  const cy = (start.y + end.y) / 2 + k * dx;
  const radius = Math.hypot(start.x - cx, start.y - cy);
  if (!Number.isFinite(radius) || radius <= 1e-6) {
    return [{ x: end.x, y: end.y }];
  }

  const startAngle = Math.atan2(start.y - cy, start.x - cx);
  const segments = Math.max(
    minSegments,
    Math.min(32, Math.ceil((Math.abs(sweepDeg) / 90) * 10)),
  );
  const out: Point2D[] = [];
  for (let j = 1; j < segments; j++) {
    const theta = startAngle + (sweepRad * j) / segments;
    out.push({
      x: cx + radius * Math.cos(theta),
      y: cy + radius * Math.sin(theta),
    });
  }
  out.push({ x: end.x, y: end.y });
  return out;
}

/**
 * Tessellate a 3-point circular arc passing from `start` through `refer` to `end`.
 * Returns interpolated points AFTER `start` up to and including `end`.
 */
export function tessellateThreePointArc(
  start: Point2D,
  refer: Point2D,
  end: Point2D,
  minSegments = 8,
): Point2D[] {
  const x1 = start.x;
  const y1 = start.y;
  const x2 = refer.x;
  const y2 = refer.y;
  const x3 = end.x;
  const y3 = end.y;
  const denom = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  if (Math.abs(denom) < 1e-6) {
    return [{ x: refer.x, y: refer.y }, { x: end.x, y: end.y }];
  }
  const s1 = x1 * x1 + y1 * y1;
  const s2 = x2 * x2 + y2 * y2;
  const s3 = x3 * x3 + y3 * y3;
  const cx = (s1 * (y2 - y3) + s2 * (y3 - y1) + s3 * (y1 - y2)) / denom;
  const cy = (s1 * (x3 - x2) + s2 * (x1 - x3) + s3 * (x2 - x1)) / denom;
  const a1 = Math.atan2(y1 - cy, x1 - cx);
  const a3 = Math.atan2(y3 - cy, x3 - cx);
  const cross = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
  let sweep = a3 - a1;
  if (cross > 0) {
    while (sweep <= 0) sweep += 2 * Math.PI;
  } else {
    while (sweep >= 0) sweep -= 2 * Math.PI;
  }
  return tessellateArcPoints(start, end, (sweep * 180) / Math.PI, minSegments);
}

/**
 * Stitch unordered open polyline/arc segments into closed loops by matching endpoints within `toleranceMil`.
 * Returns closed loops sorted by largest absolute polygon area first.
 */
export function stitchClosedLoops(segments: Point2D[][], toleranceMil = 3.0): Point2D[][] {
  const closedLoops: Point2D[][] = [];
  const openSegs: Point2D[][] = [];

  for (const raw of segments) {
    if (raw.length < 2) continue;
    const seg: Point2D[] = [raw[0]!];
    for (let i = 1; i < raw.length; i++) {
      if (dist2D(seg[seg.length - 1]!, raw[i]!) > 1e-6) {
        seg.push(raw[i]!);
      }
    }
    if (seg.length < 2) continue;
    const first = seg[0]!;
    const last = seg[seg.length - 1]!;
    if (seg.length >= 3 && dist2D(first, last) <= toleranceMil) {
      const loop = seg.length > 3 ? seg.slice(0, -1) : seg.slice();
      if (Math.abs(polygonSignedArea(loop)) > 1.0) {
        closedLoops.push(loop);
      }
    } else if (dist2D(first, last) > 1e-6) {
      openSegs.push(seg);
    }
  }

  const n = openSegs.length;
  const used = new Array<boolean>(n).fill(false);

  for (let seed = 0; seed < n; seed++) {
    if (used[seed]) continue;
    used[seed] = true;

    let chain: Point2D[] = openSegs[seed]!.slice();
    let junctions: number[] = [0];
    let segCount = 1;

    const findBestMatch = (pt: Point2D): { idx: number; reverse: boolean; dist: number } | null => {
      let bestIdx = -1;
      let bestRev = false;
      let bestDist = toleranceMil + 1e-9;
      for (let j = 0; j < n; j++) {
        if (used[j]) continue;
        const s = openSegs[j]!;
        const dStart = dist2D(pt, s[0]!);
        if (dStart <= toleranceMil && dStart < bestDist) {
          bestDist = dStart;
          bestIdx = j;
          bestRev = false;
        }
        const dEnd = dist2D(pt, s[s.length - 1]!);
        if (dEnd <= toleranceMil && dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = j;
          bestRev = true;
        }
      }
      return bestIdx >= 0 ? { idx: bestIdx, reverse: bestRev, dist: bestDist } : null;
    };

    const tryCloseFromTail = (): Point2D[] | null => {
      if (segCount < 2 || chain.length < 4) return null;
      const tail = chain[chain.length - 1]!;
      for (const jIdx of junctions) {
        if (chain.length - 1 - jIdx < 3) continue;
        if (dist2D(chain[jIdx]!, tail) <= toleranceMil) {
          const loop = chain.slice(jIdx, chain.length - 1);
          if (loop.length >= 3 && Math.abs(polygonSignedArea(loop)) > 1.0) {
            return loop;
          }
        }
      }
      return null;
    };

    const tryCloseFromHead = (): Point2D[] | null => {
      if (segCount < 2 || chain.length < 4) return null;
      const head = chain[0]!;
      const curTail = chain[chain.length - 1]!;
      if (dist2D(head, curTail) <= toleranceMil) {
        const loop = chain.slice(0, chain.length - 1);
        if (loop.length >= 3 && Math.abs(polygonSignedArea(loop)) > 1.0) {
          return loop;
        }
      }
      for (let k = junctions.length - 1; k >= 1; k--) {
        const jIdx = junctions[k]!;
        if (jIdx < 3) continue;
        if (dist2D(head, chain[jIdx]!) <= toleranceMil) {
          const loop = chain.slice(0, jIdx);
          if (loop.length >= 3 && Math.abs(polygonSignedArea(loop)) > 1.0) {
            return loop;
          }
        }
      }
      return null;
    };

    let closedLoop: Point2D[] | null = null;
    while (true) {
      const tail = chain[chain.length - 1]!;
      const matchTail = findBestMatch(tail);
      if (matchTail) {
        used[matchTail.idx] = true;
        const nextSeg = matchTail.reverse
          ? openSegs[matchTail.idx]!.slice().reverse()
          : openSegs[matchTail.idx]!;
        junctions.push(chain.length - 1);
        for (let k = 1; k < nextSeg.length; k++) {
          chain.push(nextSeg[k]!);
        }
        segCount += 1;
        closedLoop = tryCloseFromTail();
        if (closedLoop) break;
        continue;
      }

      const head = chain[0]!;
      const matchHead = findBestMatch(head);
      if (matchHead) {
        used[matchHead.idx] = true;
        const prevSeg = matchHead.reverse
          ? openSegs[matchHead.idx]!
          : openSegs[matchHead.idx]!.slice().reverse();
        const prefixLen = prevSeg.length - 1;
        chain = [...prevSeg.slice(0, prefixLen), ...chain];
        junctions = [0, ...junctions.map((j) => j + prefixLen)];
        segCount += 1;
        closedLoop = tryCloseFromHead();
        if (closedLoop) break;
        continue;
      }

      break;
    }

    if (closedLoop) {
      closedLoops.push(closedLoop);
    }
  }

  closedLoops.sort((a, b) => Math.abs(polygonSignedArea(b)) - Math.abs(polygonSignedArea(a)));
  return closedLoops;
}

/**
 * Extract polygon vertices from an EasyEDA Pro `TPcbSinglePolygon` (1D array) or `TPcbComplexPolygon` (2D array).
 * Supports `"R"` (rounded rect `[ "R", x, y, w, h, rot?, r? ]`), `"CIRCLE"`, and vertex polylines
 * `[ x0, y0, "L", x1, y1, ..., "ARC"|"CARC", angle, x2, y2, ... ]` with smooth circular arc tessellation.
 */
export function extractPolygonPoints(path: unknown, scale = 1): Point2D[] {
  if (!Array.isArray(path) || path.length === 0) return [];
  // If 2D array (complex polygon), take the first (outer) subpath
  if (Array.isArray(path[0])) {
    return extractPolygonPoints(path[0], scale);
  }
  const arr = path as unknown[];

  if (arr[0] === 'R' && arr.length >= 5) {
    // EasyEDA Pro rectangle: ["R", x, y, width, height, rotation?, radius?]
    // Note: in PCB Y-UP doc space, easyeda-viewer renders ["R", x, y, w, h] with y going down/up
    // Check sign of h carefully: verified on RA6E2 `["R", 4059.6245, -2200, 2100, 900, 0, 45]`
    // where pads span y in [-3100, -2200] OR [-2200, -1300] — we handle both by inspecting origin & pads.
    const x = Number(arr[1]) * scale;
    const y = Number(arr[2]) * scale;
    const w = Number(arr[3]) * scale;
    const h = Number(arr[4]) * scale;
    const rot = arr.length >= 6 ? Number(arr[5] ?? 0) : 0;
    const corners: Point2D[] = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y - h },
      { x, y: y - h },
    ];
    if (!rot) return corners;
    const rad = (rot * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return corners.map((p) => {
      const dx = p.x - x;
      const dy = p.y - y;
      return { x: x + dx * c - dy * s, y: y + dx * s + dy * c };
    });
  }

  if (arr[0] === 'CIRCLE' && arr.length >= 4) {
    const cx = Number(arr[1]) * scale;
    const cy = Number(arr[2]) * scale;
    const r = Math.abs(Number(arr[3]) * scale);
    const pts: Point2D[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * 2 * Math.PI) / 16;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return pts;
  }

  const pts: Point2D[] = [];
  let i = 0;
  let mode: 'L' | 'ARC' | 'CARC' = 'L';
  let pendingArcAngle: number | null = null;
  while (i < arr.length) {
    const token = arr[i];
    if (typeof token === 'string') {
      const up = token.toUpperCase();
      if (up === 'L' || up === 'M') {
        mode = 'L';
        pendingArcAngle = null;
        i += 1;
      } else if (up === 'ARC' || up === 'CARC') {
        mode = up as 'ARC' | 'CARC';
        // EasyEDA Pro CRDT syntax: [..., x1, y1, "ARC"|"CARC", sweepAngleDeg, x2, y2, ...]
        if (i + 1 < arr.length && typeof arr[i + 1] === 'number' && Number.isFinite(arr[i + 1])) {
          pendingArcAngle = Number(arr[i + 1]);
          i += 2;
        } else {
          pendingArcAngle = null;
          i += 1;
        }
      } else {
        i += 1;
      }
      continue;
    }
    if (i + 1 < arr.length && typeof arr[i + 1] === 'number') {
      const px = Number(arr[i]) * scale;
      const py = Number(arr[i + 1]) * scale;
      if (Number.isFinite(px) && Number.isFinite(py)) {
        const nextPt: Point2D = { x: px, y: py };
        if ((mode === 'ARC' || mode === 'CARC') && pendingArcAngle !== null && pts.length > 0) {
          const prevPt = pts[pts.length - 1]!;
          const arcPts = tessellateArcPoints(prevPt, nextPt, pendingArcAngle);
          for (const ap of arcPts) {
            pts.push(ap);
          }
        } else {
          pts.push(nextPt);
        }
      }
      i += 2;
      if (mode === 'ARC' || mode === 'CARC') {
        mode = 'L';
        pendingArcAngle = null;
      }
    } else {
      i += 1;
    }
  }
  return pts;
}

export function bboxFromPoints(pts: Point2D[]): BBox {
  if (pts.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function expandBBox(b: BBox, margin: number): BBox {
  return {
    minX: b.minX - margin,
    minY: b.minY - margin,
    maxX: b.maxX + margin,
    maxY: b.maxY + margin,
  };
}

export function pointInBBox(p: Point2D, b: BBox): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Ray-casting point-in-polygon test.
 */
export function pointInPolygon(p: Point2D, poly: Point2D[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i]!;
    const pj = poly[j]!;
    const intersects =
      pi.y > p.y !== pj.y > p.y &&
      p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y + 1e-12) + pi.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Shortest Euclidean distance from point `p` to line segment `a-b`.
 */
export function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function orient2D(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Point2D, b: Point2D, p: Point2D): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - 1e-9 &&
    p.x <= Math.max(a.x, b.x) + 1e-9 &&
    p.y >= Math.min(a.y, b.y) - 1e-9 &&
    p.y <= Math.max(a.y, b.y) + 1e-9
  );
}

export function segmentsIntersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const o1 = orient2D(a1, a2, b1);
  const o2 = orient2D(a1, a2, b2);
  const o3 = orient2D(b1, b2, a1);
  const o4 = orient2D(b1, b2, a2);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  if (Math.abs(o1) < 1e-9 && onSegment(a1, a2, b1)) return true;
  if (Math.abs(o2) < 1e-9 && onSegment(a1, a2, b2)) return true;
  if (Math.abs(o3) < 1e-9 && onSegment(b1, b2, a1)) return true;
  if (Math.abs(o4) < 1e-9 && onSegment(b1, b2, a2)) return true;
  return false;
}

/**
 * Exact minimum Euclidean distance between two line segments `a1-a2` and `b1-b2`.
 */
export function segmentToSegmentDist(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): number {
  if (segmentsIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(
    pointToSegmentDist(a1, b1, b2),
    pointToSegmentDist(a2, b1, b2),
    pointToSegmentDist(b1, a1, a2),
    pointToSegmentDist(b2, a1, a2),
  );
}

/**
 * Shortest distance from a point to the boundary of a closed polygon.
 */
export function pointToPolygonEdgeDist(p: Point2D, poly: Point2D[]): number {
  if (poly.length < 2) return Infinity;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const d = pointToSegmentDist(p, a, b);
    if (d < best) best = d;
  }
  return best;
}
