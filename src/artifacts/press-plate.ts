import { milToMm, round3 } from '../format/geometry.js';
import type { CarrierLayoutPlan } from '../router/escape-router.js';
import type { DftPlanResult } from '../solver/dft-solver.js';

export interface PressPlateOutputs {
  dxfContent: string;
  scadContent: string;
  stlContent: string;
  stats: {
    widthMm: number;
    heightMm: number;
    thicknessMm: number;
    material: string;
    mountingHoleDiameterMm: number;
    reliefWindowMm: { x: number; y: number; w: number; h: number } | null;
    stlTriangles: number;
    stlVolumeMm3: number;
    watertightCheck: { openEdges: number; manifold: boolean };
  };
}

interface MountingHoleMm {
  id: string;
  x: number;
  y: number;
  r: number;
}

interface ReliefWindowMm {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Vec2 {
  x: number;
  y: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Tri3D {
  v0: Vec3;
  v1: Vec3;
  v2: Vec3;
  normal: Vec3;
}

interface GridCell2D {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  hole: MountingHoleMm | null;
  bottomXs: number[];
  topXs: number[];
  leftYs: number[];
  rightYs: number[];
}

interface WatertightCheckResult {
  openEdges: number;
  nonManifoldEdges: number;
  manifold: boolean;
  volumeMm3: number;
}

const MOUNTING_HOLE_DIAMETER_MM = 3.4;
const MOUNTING_HOLE_RADIUS_MM = MOUNTING_HOLE_DIAMETER_MM / 2;
const HOLE_CIRCLE_SEGMENTS = 24;
const RELIEF_INSET_MM = 3.5;
const MIN_RELIEF_DIM_MM = 12.0;
const MIN_HOLE_TO_RELIEF_CLEARANCE_MM = 3.0;
const MIN_RELIEF_EDGE_MARGIN_MM = 3.0;
const HOLE_CELL_PAD_MM = 0.05;
const COORD_EPS = 1e-4;

function round6(n: number): number {
  const r = Math.round(n * 1e6) / 1e6;
  return Object.is(r, -0) || Math.abs(r) < 1e-12 ? 0 : r;
}

function fmt4(n: number): string {
  const clean = Math.abs(n) < 1e-12 ? 0 : n;
  return clean.toFixed(4);
}

function fmt6(n: number): string {
  const clean = Math.abs(n) < 1e-12 ? 0 : n;
  return clean.toFixed(6);
}

function sanitizeIdentifier(name: string): string {
  const cleaned = name
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : 'fixture';
}

function sanitizeComment(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim();
}

function pointToRectDist(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
  const dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0;
  return Math.hypot(dx, dy);
}

function computeReliefWindow(
  widthMm: number,
  heightMm: number,
  layout: CarrierLayoutPlan,
  mountingHoles: MountingHoleMm[],
): ReliefWindowMm | null {
  const dutWidthMm = milToMm(layout.dutBBoxMil.maxX - layout.dutBBoxMil.minX);
  const dutHeightMm = milToMm(layout.dutBBoxMil.maxY - layout.dutBBoxMil.minY);
  const dutX0Mm = milToMm(layout.apronOffsetXMil);
  const dutY0Mm = milToMm(layout.apronOffsetYMil);

  const winX0 = round3(dutX0Mm + RELIEF_INSET_MM);
  const winY0 = round3(dutY0Mm + RELIEF_INSET_MM);
  const winX1 = round3(dutX0Mm + dutWidthMm - RELIEF_INSET_MM);
  const winY1 = round3(dutY0Mm + dutHeightMm - RELIEF_INSET_MM);
  const winW = round3(winX1 - winX0);
  const winH = round3(winY1 - winY0);

  if (winW < MIN_RELIEF_DIM_MM || winH < MIN_RELIEF_DIM_MM) {
    return null;
  }

  if (
    winX0 < MIN_RELIEF_EDGE_MARGIN_MM ||
    winY0 < MIN_RELIEF_EDGE_MARGIN_MM ||
    winX1 > widthMm - MIN_RELIEF_EDGE_MARGIN_MM ||
    winY1 > heightMm - MIN_RELIEF_EDGE_MARGIN_MM
  ) {
    return null;
  }

  for (const mh of mountingHoles) {
    const edgeClearance =
      pointToRectDist(mh.x, mh.y, winX0, winY0, winX1, winY1) - mh.r;
    if (edgeClearance < MIN_HOLE_TO_RELIEF_CLEARANCE_MM - 1e-6) {
      return null;
    }
  }

  return { x: winX0, y: winY0, w: winW, h: winH };
}

function sortUniqueCoords(coords: number[], eps = COORD_EPS): number[] {
  const sorted = [...coords].sort((a, b) => a - b);
  const out: number[] = [];
  for (const c of sorted) {
    const prev = out[out.length - 1];
    if (prev === undefined || Math.abs(c - prev) > eps) {
      out.push(round6(c));
    }
  }
  return out;
}

function coordSlicesHoleAxis(
  coord: number,
  holes: MountingHoleMm[],
  axis: 'x' | 'y',
): boolean {
  for (const h of holes) {
    const c = axis === 'x' ? h.x : h.y;
    if (coord > c - h.r - HOLE_CELL_PAD_MM && coord < c + h.r + HOLE_CELL_PAD_MM) {
      return true;
    }
  }
  return false;
}

function findSafeSeparator(
  lowCenter: number,
  highCenter: number,
  minBound: number,
  maxBound: number,
  holes: MountingHoleMm[],
  axis: 'x' | 'y',
): number | null {
  const blocked: Array<[number, number]> = holes
    .map((h): [number, number] => {
      const c = axis === 'x' ? h.x : h.y;
      return [c - h.r - HOLE_CELL_PAD_MM, c + h.r + HOLE_CELL_PAD_MM];
    })
    .sort((a, b) => a[0] - b[0]);

  const merged: Array<[number, number]> = [];
  for (const seg of blocked) {
    const last = merged[merged.length - 1];
    if (last && seg[0] <= last[1]) {
      last[1] = Math.max(last[1], seg[1]);
    } else {
      merged.push([seg[0], seg[1]]);
    }
  }

  let cursor = minBound;
  let bestMid: number | null = null;
  let bestGapWidth = 0;

  for (const [b0, b1] of merged) {
    if (b0 > cursor) {
      const g0 = Math.max(cursor, lowCenter);
      const g1 = Math.min(b0, highCenter);
      if (g1 > g0 + COORD_EPS) {
        const w = g1 - g0;
        if (w > bestGapWidth) {
          bestGapWidth = w;
          bestMid = round6((g0 + g1) / 2);
        }
      }
    }
    if (b1 > cursor) cursor = b1;
  }

  if (maxBound > cursor) {
    const g0 = Math.max(cursor, lowCenter);
    const g1 = Math.min(maxBound, highCenter);
    if (g1 > g0 + COORD_EPS) {
      const w = g1 - g0;
      if (w > bestGapWidth) {
        bestMid = round6((g0 + g1) / 2);
      }
    }
  }

  return bestMid;
}

function holeStrictlyInsideBox(
  h: MountingHoleMm,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  return (
    h.x - h.r > x0 + COORD_EPS &&
    h.x + h.r < x1 - COORD_EPS &&
    h.y - h.r > y0 + COORD_EPS &&
    h.y + h.r < y1 - COORD_EPS
  );
}

function boxIsReliefWindow(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  win: ReliefWindowMm | null,
): boolean {
  if (!win) return false;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return (
    cx > win.x + COORD_EPS &&
    cx < win.x + win.w - COORD_EPS &&
    cy > win.y + COORD_EPS &&
    cy < win.y + win.h - COORD_EPS
  );
}

function tryBuildTensorGridCells(
  widthMm: number,
  heightMm: number,
  holes: MountingHoleMm[],
  win: ReliefWindowMm | null,
): GridCell2D[] | null {
  const xRaw: number[] = [0, widthMm];
  const yRaw: number[] = [0, heightMm];
  if (win) {
    xRaw.push(win.x, round6(win.x + win.w));
    yRaw.push(win.y, round6(win.y + win.h));
  }

  for (const x of xRaw) {
    if (coordSlicesHoleAxis(x, holes, 'x')) return null;
  }
  for (const y of yRaw) {
    if (coordSlicesHoleAxis(y, holes, 'y')) return null;
  }

  let xSplits = sortUniqueCoords(xRaw);
  let ySplits = sortUniqueCoords(yRaw);

  // Separate every pair of holes by an existing or newly inserted safe X or Y split line
  for (let i = 0; i < holes.length; i++) {
    const a = holes[i]!;
    for (let j = i + 1; j < holes.length; j++) {
      const b = holes[j]!;
      const xMin = Math.min(a.x, b.x);
      const xMax = Math.max(a.x, b.x);
      const yMin = Math.min(a.y, b.y);
      const yMax = Math.max(a.y, b.y);

      const separatedX = xSplits.some((x) => x > xMin && x < xMax);
      const separatedY = ySplits.some((y) => y > yMin && y < yMax);
      if (separatedX || separatedY) continue;

      const xSep = findSafeSeparator(xMin, xMax, 0, widthMm, holes, 'x');
      if (xSep !== null) {
        xSplits = sortUniqueCoords([...xSplits, xSep]);
        continue;
      }
      const ySep = findSafeSeparator(yMin, yMax, 0, heightMm, holes, 'y');
      if (ySep !== null) {
        ySplits = sortUniqueCoords([...ySplits, ySep]);
        continue;
      }
      return null;
    }
  }

  const cells: GridCell2D[] = [];
  let assignedHoles = 0;

  for (let iy = 0; iy < ySplits.length - 1; iy++) {
    const y0 = ySplits[iy]!;
    const y1 = ySplits[iy + 1]!;
    for (let ix = 0; ix < xSplits.length - 1; ix++) {
      const x0 = xSplits[ix]!;
      const x1 = xSplits[ix + 1]!;
      if (boxIsReliefWindow(x0, y0, x1, y1, win)) {
        // Ensure no hole falls inside the relief window
        for (const h of holes) {
          if (h.x > x0 && h.x < x1 && h.y > y0 && h.y < y1) {
            return null;
          }
        }
        continue;
      }

      const cellHoles = holes.filter(
        (h) => h.x >= x0 && h.x <= x1 && h.y >= y0 && h.y <= y1,
      );
      if (cellHoles.length > 1) return null;
      const hole = cellHoles[0] ?? null;
      if (hole) {
        if (!holeStrictlyInsideBox(hole, x0, y0, x1, y1)) return null;
        assignedHoles++;
      }

      cells.push({
        x0,
        y0,
        x1,
        y1,
        hole,
        bottomXs: [x0, x1],
        topXs: [x0, x1],
        leftYs: [y0, y1],
        rightYs: [y0, y1],
      });
    }
  }

  return assignedHoles === holes.length ? cells : null;
}

function tryBuildHorizontalStripCells(
  widthMm: number,
  heightMm: number,
  holes: MountingHoleMm[],
  win: ReliefWindowMm | null,
): GridCell2D[] | null {
  const yRaw: number[] = [0, heightMm];
  if (win) {
    yRaw.push(win.y, round6(win.y + win.h));
  }
  for (const y of yRaw) {
    if (coordSlicesHoleAxis(y, holes, 'y')) return null;
  }

  let ySplits = sortUniqueCoords(yRaw);

  // Separate any holes that overlap in X using safe Y splits
  for (let i = 0; i < holes.length; i++) {
    const a = holes[i]!;
    for (let j = i + 1; j < holes.length; j++) {
      const b = holes[j]!;
      const xOverlap =
        Math.abs(a.x - b.x) < a.r + b.r + HOLE_CELL_PAD_MM * 2;
      if (!xOverlap) continue;
      const yMin = Math.min(a.y, b.y);
      const yMax = Math.max(a.y, b.y);
      if (ySplits.some((y) => y > yMin && y < yMax)) continue;
      const ySep = findSafeSeparator(yMin, yMax, 0, heightMm, holes, 'y');
      if (ySep === null) return null;
      ySplits = sortUniqueCoords([...ySplits, ySep]);
    }
  }

  const stripCount = ySplits.length - 1;
  const stripXSplits: number[][] = [];
  const stripHoles: MountingHoleMm[][] = [];
  const stripHasWin: boolean[] = [];

  for (let iy = 0; iy < stripCount; iy++) {
    const y0 = ySplits[iy]!;
    const y1 = ySplits[iy + 1]!;
    const localHoles = holes.filter((h) => h.y > y0 && h.y < y1);
    const hasWin =
      win !== null &&
      (y0 + y1) / 2 > win.y + COORD_EPS &&
      (y0 + y1) / 2 < win.y + win.h - COORD_EPS;

    const xRaw: number[] = [0, widthMm];
    if (hasWin && win) {
      xRaw.push(win.x, round6(win.x + win.w));
    }
    for (const x of xRaw) {
      if (coordSlicesHoleAxis(x, localHoles, 'x')) return null;
    }

    let xs = sortUniqueCoords(xRaw);
    for (let i = 0; i < localHoles.length; i++) {
      const a = localHoles[i]!;
      for (let j = i + 1; j < localHoles.length; j++) {
        const b = localHoles[j]!;
        const xMin = Math.min(a.x, b.x);
        const xMax = Math.max(a.x, b.x);
        if (xs.some((x) => x > xMin && x < xMax)) continue;
        const xSep = findSafeSeparator(xMin, xMax, 0, widthMm, localHoles, 'x');
        if (xSep === null) return null;
        xs = sortUniqueCoords([...xs, xSep]);
      }
    }

    stripXSplits.push(xs);
    stripHoles.push(localHoles);
    stripHasWin.push(hasWin);
  }

  // Seam vertex X coordinates shared between adjacent horizontal strips
  const seamXs: number[][] = [];
  for (let s = 0; s <= stripCount; s++) {
    const combined: number[] = [];
    const below = s > 0 ? stripXSplits[s - 1] : undefined;
    const above = s < stripCount ? stripXSplits[s] : undefined;
    if (below) combined.push(...below);
    if (above) combined.push(...above);
    seamXs.push(sortUniqueCoords(combined));
  }

  const cells: GridCell2D[] = [];
  let assignedHoles = 0;

  for (let iy = 0; iy < stripCount; iy++) {
    const y0 = ySplits[iy]!;
    const y1 = ySplits[iy + 1]!;
    const xs = stripXSplits[iy]!;
    const localHoles = stripHoles[iy]!;
    const bottomSeam = seamXs[iy]!;
    const topSeam = seamXs[iy + 1]!;

    for (let ix = 0; ix < xs.length - 1; ix++) {
      const x0 = xs[ix]!;
      const x1 = xs[ix + 1]!;
      if (stripHasWin[iy] && boxIsReliefWindow(x0, y0, x1, y1, win)) {
        continue;
      }

      const cellHoles = localHoles.filter((h) => h.x >= x0 && h.x <= x1);
      if (cellHoles.length > 1) return null;
      const hole = cellHoles[0] ?? null;
      if (hole) {
        if (!holeStrictlyInsideBox(hole, x0, y0, x1, y1)) return null;
        assignedHoles++;
      }

      const bottomXs = sortUniqueCoords([
        x0,
        x1,
        ...bottomSeam.filter((x) => x > x0 + COORD_EPS && x < x1 - COORD_EPS),
      ]);
      const topXs = sortUniqueCoords([
        x0,
        x1,
        ...topSeam.filter((x) => x > x0 + COORD_EPS && x < x1 - COORD_EPS),
      ]);

      cells.push({
        x0,
        y0,
        x1,
        y1,
        hole,
        bottomXs,
        topXs,
        leftYs: [y0, y1],
        rightYs: [y0, y1],
      });
    }
  }

  return assignedHoles === holes.length ? cells : null;
}

function tryBuildVerticalStripCells(
  widthMm: number,
  heightMm: number,
  holes: MountingHoleMm[],
  win: ReliefWindowMm | null,
): GridCell2D[] | null {
  // Transpose into horizontal strips and swap X/Y back
  const transposedHoles: MountingHoleMm[] = holes.map((h) => ({
    id: h.id,
    x: h.y,
    y: h.x,
    r: h.r,
  }));
  const transposedWin: ReliefWindowMm | null = win
    ? { x: win.y, y: win.x, w: win.h, h: win.w }
    : null;
  const transposedCells = tryBuildHorizontalStripCells(
    heightMm,
    widthMm,
    transposedHoles,
    transposedWin,
  );
  if (!transposedCells) return null;

  return transposedCells.map((c) => ({
    x0: c.y0,
    y0: c.x0,
    x1: c.y1,
    y1: c.x1,
    hole: c.hole
      ? { id: c.hole.id, x: c.hole.y, y: c.hole.x, r: c.hole.r }
      : null,
    bottomXs: c.leftYs,
    topXs: c.rightYs,
    leftYs: c.bottomXs,
    rightYs: c.topXs,
  }));
}

function buildPlate2DMesh(
  widthMm: number,
  heightMm: number,
  holes: MountingHoleMm[],
  win: ReliefWindowMm | null,
): { verts2d: Vec2[]; tris2d: Array<[number, number, number]> } {
  const cells =
    tryBuildTensorGridCells(widthMm, heightMm, holes, win) ??
    tryBuildHorizontalStripCells(widthMm, heightMm, holes, win) ??
    tryBuildVerticalStripCells(widthMm, heightMm, holes, win);

  if (!cells || cells.length === 0) {
    throw new Error(
      `Failed to decompose top press-plate (${widthMm}x${heightMm}mm) into manifold cells`,
    );
  }

  const verts2d: Vec2[] = [];
  const vertMap = new Map<string, number>();

  const addVert = (x: number, y: number): number => {
    const rx = round6(x);
    const ry = round6(y);
    const key = `${fmt6(rx)},${fmt6(ry)}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;
    const idx = verts2d.length;
    verts2d.push({ x: rx, y: ry });
    vertMap.set(key, idx);
    return idx;
  };

  const tris2d: Array<[number, number, number]> = [];

  const pushCcwTri = (a: number, b: number, c: number): void => {
    const pa = verts2d[a]!;
    const pb = verts2d[b]!;
    const pc = verts2d[c]!;
    const area2 =
      (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
    if (area2 <= 1e-10) {
      throw new Error(
        `Degenerate or inverted 2D triangle detected (2*area=${area2})`,
      );
    }
    tris2d.push([a, b, c]);
  };

  for (const cell of cells) {
    const { x0, y0, x1, y1, hole, bottomXs, topXs, leftYs, rightYs } = cell;

    // Build edge vertex chains in CCW perimeter order:
    // bottom: left -> right (increasing x, y = y0)
    const bottomEdge = bottomXs.map((x) => addVert(x, y0));
    // right: bottom -> top (increasing y, x = x1)
    const rightEdge = rightYs.map((y) => addVert(x1, y));
    // top: right -> left (decreasing x, y = y1)
    const topEdge = [...topXs].reverse().map((x) => addVert(x, y1));
    // left: top -> bottom (decreasing y, x = x0)
    const leftEdge = [...leftYs].reverse().map((y) => addVert(x0, y));

    if (!hole) {
      const hasSteiner =
        bottomEdge.length > 2 ||
        rightEdge.length > 2 ||
        topEdge.length > 2 ||
        leftEdge.length > 2;

      if (!hasSteiner) {
        const bl = bottomEdge[0]!;
        const br = bottomEdge[1]!;
        const tr = rightEdge[1]!;
        const tl = topEdge[1]!;
        pushCcwTri(bl, br, tr);
        pushCcwTri(bl, tr, tl);
      } else {
        // Fan from cell centroid to every CCW perimeter segment (zero T-junctions)
        const center = addVert((x0 + x1) / 2, (y0 + y1) / 2);
        const loop = [
          ...bottomEdge.slice(0, -1),
          ...rightEdge.slice(0, -1),
          ...topEdge.slice(0, -1),
          ...leftEdge.slice(0, -1),
        ];
        for (let i = 0; i < loop.length; i++) {
          const u = loop[i]!;
          const v = loop[(i + 1) % loop.length]!;
          pushCcwTri(center, u, v);
        }
      }
      continue;
    }

    // Cell with interior circular hole: exact 24-gon radial quadrant fan + 4 edge bridges
    // Guaranteed strictly positive area for every triangle and zero T-junctions on outer edges.
    const circleIdx: number[] = [];
    for (let k = 0; k < HOLE_CIRCLE_SEGMENTS; k++) {
      const theta = (k * 2 * Math.PI) / HOLE_CIRCLE_SEGMENTS;
      const cx = hole.x + hole.r * Math.cos(theta);
      const cy = hole.y + hole.r * Math.sin(theta);
      circleIdx.push(addVert(cx, cy));
    }

    const q = HOLE_CIRCLE_SEGMENTS / 4; // 6 segments per quadrant
    const bl = bottomEdge[0]!;
    const br = bottomEdge[bottomEdge.length - 1]!;
    const tr = rightEdge[rightEdge.length - 1]!;
    const tl = topEdge[topEdge.length - 1]!;

    // Q1 (+X to +Y): fan to TR
    for (let k = 0; k < q; k++) {
      pushCcwTri(tr, circleIdx[k + 1]!, circleIdx[k]!);
    }
    // Q2 (+Y to -X): fan to TL
    for (let k = q; k < 2 * q; k++) {
      pushCcwTri(tl, circleIdx[k + 1]!, circleIdx[k]!);
    }
    // Q3 (-X to -Y): fan to BL
    for (let k = 2 * q; k < 3 * q; k++) {
      pushCcwTri(bl, circleIdx[k + 1]!, circleIdx[k]!);
    }
    // Q4 (-Y to +X): fan to BR
    for (let k = 3 * q; k < HOLE_CIRCLE_SEGMENTS; k++) {
      pushCcwTri(br, circleIdx[(k + 1) % HOLE_CIRCLE_SEGMENTS]!, circleIdx[k]!);
    }

    // Right edge bridge (BR -> TR) connected to C[0] (+X)
    const cRight = circleIdx[0]!;
    for (let i = 0; i < rightEdge.length - 1; i++) {
      pushCcwTri(rightEdge[i]!, rightEdge[i + 1]!, cRight);
    }
    // Top edge bridge (TR -> TL) connected to C[6] (+Y)
    const cTop = circleIdx[q]!;
    for (let i = 0; i < topEdge.length - 1; i++) {
      pushCcwTri(topEdge[i]!, topEdge[i + 1]!, cTop);
    }
    // Left edge bridge (TL -> BL) connected to C[12] (-X)
    const cLeft = circleIdx[2 * q]!;
    for (let i = 0; i < leftEdge.length - 1; i++) {
      pushCcwTri(leftEdge[i]!, leftEdge[i + 1]!, cLeft);
    }
    // Bottom edge bridge (BL -> BR) connected to C[18] (-Y)
    const cBottom = circleIdx[3 * q]!;
    for (let i = 0; i < bottomEdge.length - 1; i++) {
      pushCcwTri(bottomEdge[i]!, bottomEdge[i + 1]!, cBottom);
    }
  }

  return { verts2d, tris2d };
}

function makeTri3D(v0: Vec3, v1: Vec3, v2: Vec3): Tri3D {
  const ax = v1.x - v0.x;
  const ay = v1.y - v0.y;
  const az = v1.z - v0.z;
  const bx = v2.x - v0.x;
  const by = v2.y - v0.y;
  const bz = v2.z - v0.z;

  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-12) {
    throw new Error('Degenerate zero-area 3D triangle during extrusion');
  }
  return {
    v0,
    v1,
    v2,
    normal: {
      x: round6(nx / len),
      y: round6(ny / len),
      z: round6(nz / len),
    },
  };
}

function extrude2DMeshTo3D(
  verts2d: Vec2[],
  tris2d: Array<[number, number, number]>,
  thicknessMm: number,
): Tri3D[] {
  const zTop = round6(thicknessMm);
  const bottomVerts: Vec3[] = verts2d.map((p) => ({ x: p.x, y: p.y, z: 0 }));
  const topVerts: Vec3[] = verts2d.map((p) => ({ x: p.x, y: p.y, z: zTop }));

  // Track directed half-edges of the 2D mesh to auto-detect ALL boundary loops
  // (outer plate perimeter + inner relief window + all circular mounting hole barrels)
  const edge2DCount = new Map<string, number>();
  const edge2DList: Array<[number, number]> = [];

  const recordEdge2D = (u: number, v: number): void => {
    const key = `${u}:${v}`;
    const prev = edge2DCount.get(key) ?? 0;
    if (prev > 0) {
      throw new Error(`Non-manifold duplicate 2D directed edge ${key}`);
    }
    edge2DCount.set(key, 1);
    edge2DList.push([u, v]);
  };

  const tris3d: Tri3D[] = [];

  for (const [a, b, c] of tris2d) {
    recordEdge2D(a, b);
    recordEdge2D(b, c);
    recordEdge2D(c, a);

    // Top face (z = thicknessMm, outward normal +Z, CCW)
    tris3d.push(makeTri3D(topVerts[a]!, topVerts[b]!, topVerts[c]!));
    // Bottom face (z = 0, outward normal -Z, CW)
    tris3d.push(makeTri3D(bottomVerts[a]!, bottomVerts[c]!, bottomVerts[b]!));
  }

  // Stitch vertical wall quads along every unmatched 2D boundary half-edge (u -> v)
  for (const [u, v] of edge2DList) {
    if (edge2DCount.has(`${v}:${u}`)) continue;
    const bu = bottomVerts[u]!;
    const bv = bottomVerts[v]!;
    const tu = topVerts[u]!;
    const tv = topVerts[v]!;
    // Outward-facing quad: (bu, bv, tv) + (bu, tv, tu)
    tris3d.push(makeTri3D(bu, bv, tv));
    tris3d.push(makeTri3D(bu, tv, tu));
  }

  return tris3d;
}

function verifyWatertightMesh(tris3d: Tri3D[]): WatertightCheckResult {
  const halfEdgeCounts = new Map<string, number>();
  const vKey = (v: Vec3): string => `${fmt6(v.x)},${fmt6(v.y)},${fmt6(v.z)}`;

  let signedVolume6 = 0;

  for (const tri of tris3d) {
    const { v0, v1, v2 } = tri;
    const k0 = vKey(v0);
    const k1 = vKey(v1);
    const k2 = vKey(v2);

    const edges: Array<[string, string]> = [
      [k0, k1],
      [k1, k2],
      [k2, k0],
    ];
    for (const [a, b] of edges) {
      const ek = `${a}->${b}`;
      halfEdgeCounts.set(ek, (halfEdgeCounts.get(ek) ?? 0) + 1);
    }

    // Signed volume contribution: dot(v0, cross(v1, v2))
    const cx = v1.y * v2.z - v1.z * v2.y;
    const cy = v1.z * v2.x - v1.x * v2.z;
    const cz = v1.x * v2.y - v1.y * v2.x;
    signedVolume6 += v0.x * cx + v0.y * cy + v0.z * cz;
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;

  for (const [ek, count] of halfEdgeCounts.entries()) {
    if (count !== 1) {
      nonManifoldEdges++;
    }
    const sepIdx = ek.indexOf('->');
    const a = ek.slice(0, sepIdx);
    const b = ek.slice(sepIdx + 2);
    const revCount = halfEdgeCounts.get(`${b}->${a}`) ?? 0;
    if (revCount !== 1) {
      openEdges++;
    }
  }

  const volumeMm3 = signedVolume6 / 6;
  const manifold =
    tris3d.length >= 4 &&
    openEdges === 0 &&
    nonManifoldEdges === 0 &&
    volumeMm3 > 0;

  return {
    openEdges,
    nonManifoldEdges,
    manifold,
    volumeMm3,
  };
}

function serializeAsciiStl(solidName: string, tris3d: Tri3D[]): string {
  const lines: string[] = [`solid ${solidName}`];
  for (const t of tris3d) {
    lines.push(
      `  facet normal ${fmt6(t.normal.x)} ${fmt6(t.normal.y)} ${fmt6(t.normal.z)}`,
    );
    lines.push('    outer loop');
    lines.push(`      vertex ${fmt6(t.v0.x)} ${fmt6(t.v0.y)} ${fmt6(t.v0.z)}`);
    lines.push(`      vertex ${fmt6(t.v1.x)} ${fmt6(t.v1.y)} ${fmt6(t.v1.z)}`);
    lines.push(`      vertex ${fmt6(t.v2.x)} ${fmt6(t.v2.y)} ${fmt6(t.v2.z)}`);
    lines.push('    endloop');
    lines.push('  endfacet');
  }
  lines.push(`endsolid ${solidName}`);
  return lines.join('\n') + '\n';
}

function serializeR12Dxf(
  widthMm: number,
  heightMm: number,
  mountingHoles: MountingHoleMm[],
  reliefWindow: ReliefWindowMm | null,
): string {
  const lines: string[] = [];
  const pushPair = (code: number, value: string | number): void => {
    lines.push(String(code), String(value));
  };

  const pushLayer = (name: string, color: number): void => {
    pushPair(0, 'LAYER');
    pushPair(2, name);
    pushPair(70, 0);
    pushPair(62, color);
    pushPair(6, 'CONTINUOUS');
  };

  const pushLine = (
    layer: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): void => {
    pushPair(0, 'LINE');
    pushPair(8, layer);
    pushPair(10, fmt4(x1));
    pushPair(20, fmt4(y1));
    pushPair(30, '0.0000');
    pushPair(11, fmt4(x2));
    pushPair(21, fmt4(y2));
    pushPair(31, '0.0000');
  };

  const pushRect = (
    layer: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void => {
    const x1 = x + w;
    const y1 = y + h;
    pushLine(layer, x, y, x1, y);
    pushLine(layer, x1, y, x1, y1);
    pushLine(layer, x1, y1, x, y1);
    pushLine(layer, x, y1, x, y);
  };

  const pushCircle = (layer: string, cx: number, cy: number, r: number): void => {
    pushPair(0, 'CIRCLE');
    pushPair(8, layer);
    pushPair(10, fmt4(cx));
    pushPair(20, fmt4(cy));
    pushPair(30, '0.0000');
    pushPair(40, fmt4(r));
  };

  // HEADER (R12 AC1009, mm units)
  pushPair(0, 'SECTION');
  pushPair(2, 'HEADER');
  pushPair(9, '$ACADVER');
  pushPair(1, 'AC1009');
  pushPair(9, '$LUNITS');
  pushPair(70, 2);
  pushPair(9, '$MEASUREMENT');
  pushPair(70, 1);
  pushPair(9, '$EXTMIN');
  pushPair(10, '0.0000');
  pushPair(20, '0.0000');
  pushPair(30, '0.0000');
  pushPair(9, '$EXTMAX');
  pushPair(10, fmt4(widthMm));
  pushPair(20, fmt4(heightMm));
  pushPair(30, '0.0000');
  pushPair(0, 'ENDSEC');

  // TABLES (LTYPE + LAYER)
  pushPair(0, 'SECTION');
  pushPair(2, 'TABLES');

  pushPair(0, 'TABLE');
  pushPair(2, 'LTYPE');
  pushPair(70, 1);
  pushPair(0, 'LTYPE');
  pushPair(2, 'CONTINUOUS');
  pushPair(70, 0);
  pushPair(3, 'Solid line');
  pushPair(72, 65);
  pushPair(73, 0);
  pushPair(40, '0.0');
  pushPair(0, 'ENDTAB');

  pushPair(0, 'TABLE');
  pushPair(2, 'LAYER');
  pushPair(70, 4);
  pushLayer('0', 7);
  pushLayer('OUTLINE', 7);
  pushLayer('RELIEF_WINDOW', 3);
  pushLayer('MOUNTING_HOLES', 1);
  pushPair(0, 'ENDTAB');

  pushPair(0, 'ENDSEC');

  // ENTITIES
  pushPair(0, 'SECTION');
  pushPair(2, 'ENTITIES');

  pushRect('OUTLINE', 0, 0, widthMm, heightMm);

  if (reliefWindow) {
    pushRect(
      'RELIEF_WINDOW',
      reliefWindow.x,
      reliefWindow.y,
      reliefWindow.w,
      reliefWindow.h,
    );
  }

  for (const mh of mountingHoles) {
    pushCircle('MOUNTING_HOLES', mh.x, mh.y, mh.r);
  }

  pushPair(0, 'ENDSEC');
  pushPair(0, 'EOF');

  return lines.join('\n') + '\n';
}

function serializeOpenScad(
  projectName: string,
  widthMm: number,
  heightMm: number,
  thicknessMm: number,
  material: string,
  totalSpringForceKgf: number,
  mountingHoles: MountingHoleMm[],
  reliefWindow: ReliefWindowMm | null,
): string {
  const safeProject = sanitizeComment(projectName);
  const holesLiteral = mountingHoles
    .map((mh, idx) => {
      const comma = idx < mountingHoles.length - 1 ? ',' : '';
      return `  [${fmt4(mh.x)}, ${fmt4(mh.y)}]${comma} // ${sanitizeComment(mh.id)}`;
    })
    .join('\n');

  const lines: string[] = [
    `// Top Hold-Down Press-Plate: ${safeProject}`,
    `// Dimensions: ${fmt4(widthMm)} x ${fmt4(heightMm)} x ${fmt4(thicknessMm)} mm`,
    `// Recommended Material: ${material}`,
    `// Spring Ejection Load: ${round3(totalSpringForceKgf)} kgf`,
    '// Z-Stackup Clamping Margin: 1.2 mm FR4 locating cradle leaves standard 1.6 mm DUT standing 0.4 mm proud for positive clamping (prevents equal-thickness bottom-out under +/-10% PCB tolerance)',
    '// Units: millimeters (1:1 match with carrier.epcb2, 1.2mm FR4 guide_plate.epcb2, DXF, and STL)',
    '',
    `plate_width = ${fmt4(widthMm)};`,
    `plate_height = ${fmt4(heightMm)};`,
    `plate_thickness = ${fmt4(thicknessMm)};`,
    'cradle_thickness = 1.2000; // 1.2 mm FR4 cradle clearance so 1.6 mm DUT stands 0.4 mm proud for positive clamping',
    `mounting_hole_d = ${fmt4(MOUNTING_HOLE_DIAMETER_MM)};`,
    `hole_segments = ${HOLE_CIRCLE_SEGMENTS};`,
    '',
    '// Corner mounting through-holes [x, y] in mm (M3 slip-fit)',
    'mounting_holes = [',
    ...(holesLiteral.length > 0 ? [holesLiteral] : []),
    '];',
    '',
    '// Interior DUT component-relief window [x, y, w, h] in mm',
    `has_relief_window = ${reliefWindow ? 'true' : 'false'};`,
    `relief_x = ${fmt4(reliefWindow ? reliefWindow.x : 0)};`,
    `relief_y = ${fmt4(reliefWindow ? reliefWindow.y : 0)};`,
    `relief_w = ${fmt4(reliefWindow ? reliefWindow.w : 0)};`,
    `relief_h = ${fmt4(reliefWindow ? reliefWindow.h : 0)};`,
    '',
    'module top_press_plate_2d() {',
    '  difference() {',
    '    square([plate_width, plate_height], center = false);',
    '    if (has_relief_window) {',
    '      translate([relief_x, relief_y])',
    '        square([relief_w, relief_h], center = false);',
    '    }',
    '    for (h = mounting_holes) {',
    '      translate([h[0], h[1]])',
    '        circle(d = mounting_hole_d, $fn = hole_segments);',
    '    }',
    '  }',
    '}',
    '',
    'linear_extrude(height = plate_thickness)',
    '  top_press_plate_2d();',
    '',
  ];

  return lines.join('\n');
}

/**
 * Compile a 1:1 electromechanical Top Hold-Down Press-Plate from a routed Carrier layout
 * and DFT mechanical plan into laser/CNC R12 ASCII DXF, parametric OpenSCAD, and a
 * verified watertight manifold ASCII STL mesh. Paired with a 1.2 mm FR4 locating cradle so a
 * standard 1.6 mm DUT stands 0.4 mm proud for positive clamping. Pure TypeScript with zero Node/DOM dependencies.
 */
export function compileTopPressPlate(
  projectName: string,
  layout: CarrierLayoutPlan,
  plan: DftPlanResult,
): PressPlateOutputs {
  const widthMm = round3(layout.carrierWidthMm);
  const heightMm = round3(layout.carrierHeightMm);

  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) {
    throw new Error(
      `Invalid carrier dimensions for top press-plate: ${widthMm} x ${heightMm} mm`,
    );
  }

  const isHighForce = plan.mechanics.totalSpringForceKgf > 3.0;
  const thicknessMm = isHighForce ? 4.0 : 3.0;
  const material = isHighForce ? '4.0mm FR4/Aluminum' : '3.0mm Cast Acrylic/FR4';

  const mountingHoles: MountingHoleMm[] = layout.mountingHoles.map((mh) => {
    const x = round3(milToMm(mh.x));
    const y = round3(milToMm(mh.y));
    if (
      x - MOUNTING_HOLE_RADIUS_MM <= HOLE_CELL_PAD_MM ||
      x + MOUNTING_HOLE_RADIUS_MM >= widthMm - HOLE_CELL_PAD_MM ||
      y - MOUNTING_HOLE_RADIUS_MM <= HOLE_CELL_PAD_MM ||
      y + MOUNTING_HOLE_RADIUS_MM >= heightMm - HOLE_CELL_PAD_MM
    ) {
      throw new Error(
        `Mounting hole ${mh.id} (${x}, ${y} mm, D=${MOUNTING_HOLE_DIAMETER_MM} mm) violates plate bounds (${widthMm} x ${heightMm} mm)`,
      );
    }
    return {
      id: mh.id,
      x,
      y,
      r: MOUNTING_HOLE_RADIUS_MM,
    };
  });

  const reliefWindowMm = computeReliefWindow(
    widthMm,
    heightMm,
    layout,
    mountingHoles,
  );

  // Build watertight 3D manifold mesh
  const { verts2d, tris2d } = buildPlate2DMesh(
    widthMm,
    heightMm,
    mountingHoles,
    reliefWindowMm,
  );
  const tris3d = extrude2DMeshTo3D(verts2d, tris2d, thicknessMm);
  const check = verifyWatertightMesh(tris3d);

  if (check.openEdges !== 0 || !check.manifold || check.volumeMm3 <= 0) {
    throw new Error(
      `Top press-plate STL failed watertight manifold check (openEdges=${check.openEdges}, nonManifoldEdges=${check.nonManifoldEdges}, volumeMm3=${check.volumeMm3})`,
    );
  }

  const solidName = `top_press_plate_${sanitizeIdentifier(projectName)}`;
  const stlContent = serializeAsciiStl(solidName, tris3d);
  const dxfContent = serializeR12Dxf(
    widthMm,
    heightMm,
    mountingHoles,
    reliefWindowMm,
  );
  const scadContent = serializeOpenScad(
    projectName,
    widthMm,
    heightMm,
    thicknessMm,
    material,
    plan.mechanics.totalSpringForceKgf,
    mountingHoles,
    reliefWindowMm,
  );

  return {
    dxfContent,
    scadContent,
    stlContent,
    stats: {
      widthMm,
      heightMm,
      thicknessMm,
      material,
      mountingHoleDiameterMm: MOUNTING_HOLE_DIAMETER_MM,
      reliefWindowMm,
      stlTriangles: tris3d.length,
      stlVolumeMm3: round3(check.volumeMm3),
      watertightCheck: {
        openEdges: check.openEdges,
        manifold: check.manifold,
      },
    },
  };
}
