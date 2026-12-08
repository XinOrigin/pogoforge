import { strFromU8, unzipSync } from 'fflate';
import {
  computePouredSha256,
  getLiveAtoms,
  parseCrdtStream,
  parseTupleId,
  sha256Hex,
} from './crdt-core.js';
import {
  bboxFromPoints,
  dist2D,
  extractPolygonPoints,
  milToMm,
  polygonSignedArea,
  remapBottomLayer,
  stitchClosedLoops,
  tessellateArcPoints,
  tessellateThreePointArc,
  transformFootprintPoint,
} from './geometry.js';
import {
  LAYER,
  type BBox,
  type ComponentInfo,
  type CrdtDocument,
  type Eprj3Manifest,
  type KeepoutRegion,
  type NetMetadata,
  type PadInfo,
  type ParsedPcb,
  type ParsedProject,
  type Point2D,
  type PourZone,
  type SchematicNetHint,
  type SolderRuleInfo,
  type StackupProvenance,
  type TrackSegment,
  type ViaInfo,
} from './types.js';

declare module './types.js' {
  interface ParsedPcb {
    /** Non-fatal parser warnings (e.g., `OUTLINE_FALLBACK_TO_PAD_BBOX`). */
    parseWarnings?: string[];
    /** Backwards-compatible alias for `parseWarnings`. */
    warnings?: string[];
  }
}

const LEGACY_FORMAT_ERROR_ZH =
  '检测到旧版/标准版工程格式（未含 .epcb2）。请在嘉立创 EDA 专业版中打开后，选择「文件 → 另存为文件夹工程 (.eprj3)」或导出含 .epcb2 的 .epro2/.zip 再拖入。';
const LEGACY_FORMAT_ERROR_EN =
  'Detected legacy Standard Edition or Pro v1 (.epro/.epcb/.json) project format without .epcb2. Open it in JLCEDA Pro / EasyEDA Pro, then choose "File -> Save As Folder Project (.eprj3)" or export a .epro2/.zip containing .epcb2.';

function buildLegacyFormatError(detail: string): Error {
  return new Error(`${LEGACY_FORMAT_ERROR_ZH} (${detail}) ${LEGACY_FORMAT_ERROR_EN}`);
}

/**
 * Inspect a single text payload to check whether it is EasyEDA Standard Edition JSON
 * or EasyEDA Pro v1 `.epcb` array-stream format rather than V3 CRDT `.epcb2`.
 */
function detectLegacyTextFormat(content: string, fileName = ''): string | null {
  const trimmed = content.trimStart();
  const lower = fileName.toLowerCase();

  // EasyEDA Pro v1 `.epcb` line-array format (e.g. `["DOCTYPE","PCB","1.7"]`)
  if (/^\[\s*"(?:DOCTYPE|HEAD|CANVAS|LAYER)"/i.test(trimmed)) {
    return `legacy Pro v1 stream in ${fileName || '<memory>'}`;
  }

  if (trimmed.startsWith('{') && !trimmed.includes('||')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      const head =
        obj.head && typeof obj.head === 'object' ? (obj.head as Record<string, unknown>) : null;
      const docTypeRaw = obj.docType ?? head?.docType;
      const isNumericDocType =
        typeof docTypeRaw === 'number' ||
        (typeof docTypeRaw === 'string' && /^\d+$/.test(docTypeRaw.trim()));
      if (isNumericDocType) {
        return `EasyEDA Standard JSON docType=${String(docTypeRaw)} in ${fileName || '<memory>'}`;
      }
      if (typeof obj.canvas === 'string' && obj.canvas.startsWith('CA~')) {
        return `EasyEDA Standard canvas payload in ${fileName || '<memory>'}`;
      }
      if (
        Array.isArray(obj.shape) &&
        obj.shape.some(
          (s) =>
            typeof s === 'string' &&
            /^(?:TRACK|PAD|VIA|HOLE|SOLIDREGION|LIB|COPPERAREA|ARC)~/.test(s),
        )
      ) {
        return `EasyEDA Standard shape array in ${fileName || '<memory>'}`;
      }
      if (
        typeof obj.editorVersion === 'string' ||
        typeof head?.editorVersion === 'string' ||
        (lower.endsWith('project.json') && (obj.boards || obj.pcbs || obj.schematics || obj.config))
      ) {
        return `EasyEDA legacy project/editor JSON in ${fileName || '<memory>'}`;
      }
    } catch {
      // Not valid JSON; check extension hint below
    }
  }

  if (
    lower.endsWith('.epcb') ||
    lower.endsWith('.epro') ||
    lower.endsWith('.esch') ||
    lower.endsWith('.eprj')
  ) {
    return `legacy extension ${fileName}`;
  }
  return null;
}

/**
 * Inspect an archive or in-memory file set lacking `.epcb2` for legacy Standard Edition JSON
 * or `.epro` v1 project markers.
 */
function detectLegacyProjectFormat(
  archiveName: string,
  entryNames: string[],
  sampleTexts: Array<{ name: string; content: string }>,
): string | null {
  const lowerName = archiveName.toLowerCase();
  if (lowerName.endsWith('.epro') || lowerName.endsWith('.epcb') || lowerName.endsWith('.eprj')) {
    return `archive "${archiveName}"`;
  }

  const legacyExtEntries = entryNames.filter((p) => {
    const l = p.toLowerCase();
    return (
      l.endsWith('.epcb') ||
      l.endsWith('.esch') ||
      l.endsWith('.epro') ||
      l.endsWith('.eprj') ||
      l.endsWith('.efoo') ||
      l.endsWith('.esym') ||
      l.endsWith('/project.json') ||
      l === 'project.json'
    );
  });

  for (const sample of sampleTexts) {
    const detail = detectLegacyTextFormat(sample.content, sample.name);
    if (detail) return detail;
  }

  if (legacyExtEntries.length > 0) {
    return `legacy files: ${legacyExtEntries.slice(0, 3).join(', ')}`;
  }

  return null;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v === null || v === undefined ? fallback : String(v);
}

function baseNameNoExt(filePath: string, ext: string): string {
  const leaf = filePath.split(/[\\/]/).pop() ?? filePath;
  return leaf.toLowerCase().endsWith(ext.toLowerCase()) ? leaf.slice(0, -ext.length) : leaf;
}

function parseSolderRule(pcbDoc: CrdtDocument): SolderRuleInfo {
  const defaults: SolderRuleInfo = {
    present: false,
    padTopExpanMil: 2,
    padBotExpanMil: 2,
    viaTopExpanMil: -1000,
    viaBotExpanMil: -1000,
    testPointTopExpanMil: 2,
    testPointBotExpanMil: 2,
  };

  for (const rec of getLiveAtoms(pcbDoc, 'RULE')) {
    const tuple = parseTupleId(rec.outer.id);
    if (!tuple || tuple[1] !== 'SOLDER') continue;
    const ctx = (rec.inner?.ruleContext ?? {}) as Record<string, unknown>;
    defaults.present = true;
    if (ctx.padTopExpan !== undefined) defaults.padTopExpanMil = num(ctx.padTopExpan, 2);
    if (ctx.padBotExpan !== undefined) defaults.padBotExpanMil = num(ctx.padBotExpan, 2);
    if (ctx.viaTopExpan !== undefined) defaults.viaTopExpanMil = num(ctx.viaTopExpan, -1000);
    if (ctx.viaBotExpan !== undefined) defaults.viaBotExpanMil = num(ctx.viaBotExpan, -1000);
    if (ctx.testPointTopExpan !== undefined) {
      defaults.testPointTopExpanMil = num(ctx.testPointTopExpan, 2);
    }
    if (ctx.testPointBotExpan !== undefined) {
      defaults.testPointBotExpanMil = num(ctx.testPointBotExpan, 2);
    }
    break;
  }

  return defaults;
}

function parseStackupProvenance(pcbDoc: CrdtDocument): StackupProvenance {
  const activeCopperLayers: number[] = [];
  for (const rec of getLiveAtoms(pcbDoc, 'LAYER')) {
    const tuple = parseTupleId(rec.outer.id);
    const layerId = tuple ? num(tuple[1], -1) : -1;
    const use = Boolean(rec.inner?.use);
    if (use && (layerId === 1 || layerId === 2 || (layerId >= 15 && layerId <= 46))) {
      activeCopperLayers.push(layerId);
    }
  }
  activeCopperLayers.sort((a, b) => a - b);

  const physRecords = getLiveAtoms(pcbDoc, 'LAYER_PHYS');
  const physByLayer = new Map<number, Record<string, unknown>>();
  for (const rec of physRecords) {
    const tuple = parseTupleId(rec.outer.id);
    if (tuple && rec.inner) {
      physByLayer.set(num(tuple[1], -1), rec.inner);
    }
  }

  const innerUsed = activeCopperLayers.filter((l) => l >= 15 && l <= 46);
  const hasInnerLayerPhys = innerUsed.every((l) => physByLayer.has(l));
  const notes: string[] = [];
  let assumedProfile = false;

  let totalThicknessMil = 0;
  for (const [lid, inner] of physByLayer.entries()) {
    const t = num(inner.thickness, 0);
    if (t > 0 && (lid === 1 || lid === 2 || (lid >= 15 && lid <= 46) || lid >= 300)) {
      totalThicknessMil += t;
    }
  }

  let boardThicknessMm = totalThicknessMil > 10 ? milToMm(totalThicknessMil) : 1.6;
  if (totalThicknessMil <= 10) {
    assumedProfile = true;
    notes.push('LAYER_PHYS thickness missing; assumed standard JLCPCB 1.6 mm FR4');
  }
  if (innerUsed.length > 0 && !hasInnerLayerPhys) {
    assumedProfile = true;
    notes.push(
      `Multi-layer board activates inner layers [${innerUsed.join(',')}] without matching LAYER_PHYS rows; assumed JLCPCB JLC04161H-7628 1.6 mm profile`,
    );
    boardThicknessMm = 1.6;
  }

  const profileSig = JSON.stringify({
    activeCopperLayers,
    layerPhysCount: physRecords.length,
    hasInnerLayerPhys,
    boardThicknessMm: Math.round(boardThicknessMm * 100) / 100,
    assumedProfile,
  });

  return {
    activeCopperLayers,
    layerPhysCount: physRecords.length,
    hasInnerLayerPhys,
    boardThicknessMm: Math.round(boardThicknessMm * 100) / 100,
    assumedProfile,
    assumedProfileHash: sha256Hex(profileSig).slice(0, 16),
    notes,
  };
}

function parsePadShapeDimensions(inner: Record<string, unknown>): {
  width: number;
  height: number;
  holeDiameter: number;
  holeType: string;
  holeWidth: number;
  holeHeight: number;
  shapeType: string;
} {
  const dp = (inner.defaultPad ?? {}) as Record<string, unknown>;
  const hole = (inner.hole ?? {}) as Record<string, unknown>;
  let width = num(dp.width, 0);
  let height = num(dp.height, 0);
  const shapeType = str(dp.padType, 'ELLIPSE');

  if ((width <= 0 || height <= 0) && Array.isArray(dp.path)) {
    const pts = extractPolygonPoints(dp.path, 1);
    const b = bboxFromPoints(pts);
    width = Math.max(width, b.maxX - b.minX);
    height = Math.max(height, b.maxY - b.minY);
  }
  if (width <= 0) width = 20;
  if (height <= 0) height = width;

  const holeType = str(hole.holeType, 'NONE');
  let holeWidth = 0;
  let holeHeight = 0;
  let holeDiameter = 0;
  if (holeType !== 'NONE' && holeType !== '') {
    holeWidth = num(hole.width, 0);
    holeHeight = num(hole.height, 0);
    holeDiameter = Math.max(holeWidth, holeHeight);
  }

  return { width, height, holeDiameter, holeType, holeWidth, holeHeight, shapeType };
}

/**
 * Pure in-memory parser for `.epcb2` UTF-8 content (works identically in Node.js and browsers).
 */
export function parsePcbContent(
  content: string,
  pcbFilePath = '<memory>.epcb2',
  titleOverride?: string,
): ParsedPcb {
  const stream = parseCrdtStream(content, pcbFilePath);
  const pcbDoc = stream.docs.find((d) => d.docType === 'PCB' && !d.deleted);
  if (!pcbDoc) {
    const legacyDetail = detectLegacyTextFormat(content, pcbFilePath);
    if (legacyDetail) {
      throw buildLegacyFormatError(legacyDetail);
    }
    throw new Error(`No live PCB DOCHEAD segment found in ${pcbFilePath}`);
  }

  const footprints = new Map<string, CrdtDocument>();
  const devices = new Map<string, CrdtDocument>();
  for (const d of stream.docs) {
    if (d.deleted) continue;
    if (d.docType === 'FOOTPRINT') footprints.set(d.uuid, d);
    if (d.docType === 'DEVICE') devices.set(d.uuid, d);
  }

  let maxTicket = pcbDoc.headTicket;
  for (const rec of pcbDoc.atoms.values()) {
    const t = num(rec.outer.ticket, 0);
    if (t > maxTicket) maxTicket = t;
  }

  const metaRec = getLiveAtoms(pcbDoc, 'META')[0];
  const pcbTitle = titleOverride ?? str(metaRec?.inner?.title, baseNameNoExt(pcbFilePath, '.epcb2'));

  const nets = new Map<string, NetMetadata>();
  for (const rec of getLiveAtoms(pcbDoc, 'NET')) {
    const tuple = parseTupleId(rec.outer.id);
    const netName = tuple ? str(tuple[1]) : str(rec.outer.id);
    if (!netName) continue;
    nets.set(netName, {
      name: netName,
      netType: rec.inner?.netType ? str(rec.inner.netType) : null,
      differentialName: rec.inner?.differentialName ? str(rec.inner.differentialName) : null,
      isPositiveNet: Boolean(rec.inner?.isPositiveNet),
      equalLengthGroupName: rec.inner?.equalLengthGroupName
        ? str(rec.inner.equalLengthGroupName)
        : null,
    });
  }

  const attrsByParent = new Map<string, Map<string, string>>();
  for (const rec of getLiveAtoms(pcbDoc, 'ATTR')) {
    const pid = str(rec.inner?.parentId);
    const key = str(rec.inner?.key);
    const val = str(rec.inner?.value);
    if (!pid || !key) continue;
    let map = attrsByParent.get(pid);
    if (!map) {
      map = new Map<string, string>();
      attrsByParent.set(pid, map);
    }
    map.set(key, val);
  }

  const padNetByCompPadId = new Map<string, string>();
  const padNetByCompPadNum = new Map<string, string>();
  for (const rec of getLiveAtoms(pcbDoc, 'PAD_NET')) {
    const tuple = parseTupleId(rec.outer.id);
    if (!tuple || tuple.length < 4) continue;
    const compId = str(tuple[1]);
    const padNum = str(tuple[2]);
    const fpPadId = str(tuple[3]);
    const padNet = str(rec.inner?.padNet);
    if (padNet) {
      padNetByCompPadId.set(`${compId}\u0000${fpPadId}`, padNet);
      padNetByCompPadNum.set(`${compId}\u0000${padNum}`, padNet);
    }
  }

  const solderRule = parseSolderRule(pcbDoc);
  const stackup = parseStackupProvenance(pcbDoc);

  const tracks: TrackSegment[] = [];
  for (const rec of getLiveAtoms(pcbDoc, 'LINE')) {
    const d = rec.inner!;
    const layerId = num(d.layerId, LAYER.TOP);
    if (layerId === LAYER.OUTLINE) continue;
    tracks.push({
      id: str(rec.outer.id),
      layerId,
      netName: str(d.netName),
      x1: num(d.startX),
      y1: num(d.startY),
      x2: num(d.endX),
      y2: num(d.endY),
      width: num(d.width, 6),
      locked: Boolean(d.locked),
    });
  }

  const vias: ViaInfo[] = [];
  for (const rec of getLiveAtoms(pcbDoc, 'VIA')) {
    const d = rec.inner!;
    const rawTop =
      d.topSolderExpansion === null || d.topSolderExpansion === undefined
        ? null
        : num(d.topSolderExpansion);
    const rawBot =
      d.bottomSolderExpansion === null || d.bottomSolderExpansion === undefined
        ? null
        : num(d.bottomSolderExpansion);
    vias.push({
      id: str(rec.outer.id),
      netName: str(d.netName),
      x: num(d.centerX),
      y: num(d.centerY),
      holeDiameter: num(d.holeDiameter, 12),
      viaDiameter: num(d.viaDiameter, 24),
      viaType: str(d.viaType, 'NORMAL'),
      topSolderExpansion: rawTop,
      bottomSolderExpansion: rawBot,
      effectiveTopExpansion: rawTop ?? solderRule.viaTopExpanMil,
      effectiveBottomExpansion: rawBot ?? solderRule.viaBotExpanMil,
      locked: Boolean(d.locked),
      groupId: num(d.groupId, 0),
    });
  }

  const components: ComponentInfo[] = [];
  const pads: PadInfo[] = [];
  const npthHoles: PadInfo[] = [];

  for (const rec of getLiveAtoms(pcbDoc, 'COMPONENT')) {
    const compId = str(rec.outer.id);
    const d = rec.inner!;
    const compAttrs = (d.attrs ?? {}) as Record<string, unknown>;
    const childAttrs = attrsByParent.get(compId) ?? new Map<string, string>();

    const deviceUuid = (childAttrs.get('Device') ?? str(compAttrs['Device'], '')) || null;
    const devDoc = deviceUuid ? devices.get(deviceUuid) : undefined;
    const devMeta = devDoc ? getLiveAtoms(devDoc, 'META')[0]?.inner : undefined;
    const devAttrs = (devMeta?.attributes ?? {}) as Record<string, unknown>;

    const fpUuid = (childAttrs.get('Footprint') ?? str(devAttrs['Footprint'], '')) || null;
    const fpDoc = fpUuid ? footprints.get(fpUuid) : undefined;
    const fpMeta = fpDoc ? getLiveAtoms(fpDoc, 'META')[0]?.inner : undefined;
    const fpCanvas = fpDoc ? getLiveAtoms(fpDoc, 'CANVAS')[0]?.inner : undefined;
    const fpOriginX = num(fpCanvas?.originX, 0);
    const fpOriginY = num(fpCanvas?.originY, 0);

    const designator = childAttrs.get('Designator') ?? str(compAttrs['Designator'], compId);
    const footprintTitle = str(fpMeta?.title, str(devAttrs['Supplier Footprint'], ''));
    const deviceTitle = str(devMeta?.title, '');
    const packageName =
      footprintTitle || str(devAttrs['Supplier Footprint'], '') || str(childAttrs.get('Name'), '');
    const value =
      childAttrs.get('Value') ??
      childAttrs.get('Name') ??
      str(devAttrs['Value'], deviceTitle);
    const supplierPart =
      str(compAttrs['Supplier Part'], '') || str(devAttrs['Supplier Part'], '');
    const manufacturerPart =
      str(compAttrs['Manufacturer Part'], '') || str(devAttrs['Manufacturer Part'], '');
    const bomFlag = str(
      compAttrs['Add into BOM'] ?? childAttrs.get('Add into BOM') ?? devAttrs['Add into BOM'],
      'yes',
    ).toLowerCase();
    const addIntoBom = bomFlag !== 'no' && bomFlag !== 'false' && bomFlag !== '0';

    const cx = num(d.x, 0);
    const cy = num(d.y, 0);
    const angle = num(d.angle, 0);
    const compLayerId = num(d.layerId, LAYER.TOP);

    const compWorldPts: Point2D[] = [];
    const compPadIds: string[] = [];

    if (fpDoc) {
      for (const fpPadRec of getLiveAtoms(fpDoc, 'PAD')) {
        const pd = fpPadRec.inner!;
        const fpPadId = str(fpPadRec.outer.id);
        const padNum = str(pd.num);
        const localX = num(pd.centerX, 0);
        const localY = num(pd.centerY, 0);
        const worldPt = transformFootprintPoint(
          localX,
          localY,
          cx,
          cy,
          angle,
          compLayerId,
          fpOriginX,
          fpOriginY,
        );
        const rawPadLayer = num(pd.layerId, LAYER.TOP);
        const { width, height, holeDiameter, holeType, holeWidth, holeHeight, shapeType } =
          parsePadShapeDimensions(pd);
        const plated = pd.plated !== false;
        const isThroughHole = rawPadLayer === LAYER.MULTI || holeDiameter > 0;
        const worldLayer = isThroughHole
          ? LAYER.MULTI
          : compLayerId === LAYER.BOTTOM
            ? remapBottomLayer(rawPadLayer)
            : rawPadLayer;

        const netName =
          padNetByCompPadId.get(`${compId}\u0000${fpPadId}`) ??
          padNetByCompPadNum.get(`${compId}\u0000${padNum}`) ??
          str(pd.netName);

        const padGlobalId = `${compId}:${fpPadId}`;
        const padInfo: PadInfo = {
          id: padGlobalId,
          compId,
          designator,
          footprintUuid: fpUuid,
          footprintTitle,
          padNum,
          netName,
          x: worldPt.x,
          y: worldPt.y,
          width,
          height,
          holeDiameter,
          holeType,
          holeWidth,
          holeHeight,
          plated,
          layerId: worldLayer,
          padType: str(pd.padType, 'NORMAL'),
          shapeType,
          topSolderExpansion:
            pd.topSolderExpansion === null || pd.topSolderExpansion === undefined
              ? null
              : num(pd.topSolderExpansion),
          bottomSolderExpansion:
            pd.bottomSolderExpansion === null || pd.bottomSolderExpansion === undefined
              ? null
              : num(pd.bottomSolderExpansion),
          isPopulatedComponent: addIntoBom,
          packageName,
          supplierPart,
        };

        pads.push(padInfo);
        compPadIds.push(padGlobalId);
        if (!plated && holeDiameter >= 35) {
          npthHoles.push(padInfo);
        }

        const halfW = Math.max(width, height) / 2;
        compWorldPts.push(
          { x: worldPt.x - halfW, y: worldPt.y - halfW },
          { x: worldPt.x + halfW, y: worldPt.y + halfW },
        );
      }

      for (const fpLine of getLiveAtoms(fpDoc, 'LINE')) {
        const ld = fpLine.inner!;
        compWorldPts.push(
          transformFootprintPoint(
            num(ld.startX),
            num(ld.startY),
            cx,
            cy,
            angle,
            compLayerId,
            fpOriginX,
            fpOriginY,
          ),
          transformFootprintPoint(
            num(ld.endX),
            num(ld.endY),
            cx,
            cy,
            angle,
            compLayerId,
            fpOriginX,
            fpOriginY,
          ),
        );
      }
    }

    const bbox: BBox =
      compWorldPts.length > 0
        ? bboxFromPoints(compWorldPts)
        : { minX: cx - 25, minY: cy - 25, maxX: cx + 25, maxY: cy + 25 };

    components.push({
      id: compId,
      designator,
      deviceUuid,
      deviceTitle,
      footprintUuid: fpUuid,
      footprintTitle,
      packageName,
      value,
      supplierPart,
      manufacturerPart,
      addIntoBom,
      x: cx,
      y: cy,
      angle,
      layerId: compLayerId,
      bbox,
      padIds: compPadIds,
    });
  }

  for (const rec of getLiveAtoms(pcbDoc, 'PAD')) {
    const pd = rec.inner!;
    const { width, height, holeDiameter, holeType, holeWidth, holeHeight, shapeType } =
      parsePadShapeDimensions(pd);
    const plated = pd.plated !== false;
    const padInfo: PadInfo = {
      id: str(rec.outer.id),
      compId: null,
      designator: str(pd.num, str(rec.outer.id)),
      footprintUuid: null,
      footprintTitle: 'STANDALONE_PAD',
      padNum: str(pd.num, '1'),
      netName: str(pd.netName),
      x: num(pd.centerX),
      y: num(pd.centerY),
      width,
      height,
      holeDiameter,
      holeType,
      holeWidth,
      holeHeight,
      plated,
      layerId: num(pd.layerId, LAYER.MULTI),
      padType: str(pd.padType, 'NORMAL'),
      shapeType,
      topSolderExpansion:
        pd.topSolderExpansion === null || pd.topSolderExpansion === undefined
          ? null
          : num(pd.topSolderExpansion),
      bottomSolderExpansion:
        pd.bottomSolderExpansion === null || pd.bottomSolderExpansion === undefined
          ? null
          : num(pd.bottomSolderExpansion),
      isPopulatedComponent: false,
      packageName: 'STANDALONE',
      supplierPart: '',
    };
    pads.push(padInfo);
    if (!plated && holeDiameter >= 35) {
      npthHoles.push(padInfo);
    }
  }

  const parseWarnings: string[] = [];
  const OUTLINE_STITCH_TOL_MIL = 3.0; // <= 3.0 mil (~0.076 mm) endpoint stitch tolerance

  interface OutlineCandidate {
    poly: Point2D[];
    polyType: string;
    area: number;
    fromRectPrimitive: boolean;
  }

  const closedOutlineCandidates: OutlineCandidate[] = [];
  const implicitPolyCandidates: OutlineCandidate[] = [];
  const openOutlineSegments: Point2D[][] = [];

  for (const rec of getLiveAtoms(pcbDoc, 'POLY')) {
    const d = rec.inner!;
    if (num(d.layerId) !== LAYER.OUTLINE) continue;
    const rawPath = d.path;
    const isRectPrim = Array.isArray(rawPath) && rawPath[0] === 'R';
    const isCirclePrim = Array.isArray(rawPath) && rawPath[0] === 'CIRCLE';
    const pts = extractPolygonPoints(rawPath, 1);
    if (pts.length < 2) continue;

    const polyType = str(d.polyType, 'NORMAL');
    const isExplicitlyClosed =
      isRectPrim ||
      isCirclePrim ||
      (pts.length >= 3 && dist2D(pts[0]!, pts[pts.length - 1]!) <= OUTLINE_STITCH_TOL_MIL);

    if (isExplicitlyClosed && pts.length >= 3) {
      const area = Math.abs(polygonSignedArea(pts));
      if (area > 1.0) {
        closedOutlineCandidates.push({
          poly: pts,
          polyType,
          area,
          fromRectPrimitive: isRectPrim,
        });
      }
    } else {
      openOutlineSegments.push(pts);
      if (pts.length >= 3) {
        const area = Math.abs(polygonSignedArea(pts));
        if (area > 1.0) {
          implicitPolyCandidates.push({
            poly: pts,
            polyType,
            area,
            fromRectPrimitive: false,
          });
        }
      }
    }
  }

  // Also extract Layer 11 LINE primitives (common on real OSHWHUB / DXF-imported boards)
  for (const rec of getLiveAtoms(pcbDoc, 'LINE')) {
    const d = rec.inner!;
    if (num(d.layerId) !== LAYER.OUTLINE) continue;
    const p1: Point2D = { x: num(d.startX), y: num(d.startY) };
    const p2: Point2D = { x: num(d.endX), y: num(d.endY) };
    if (dist2D(p1, p2) > 1e-6) {
      openOutlineSegments.push([p1, p2]);
    }
  }

  // Also extract Layer 11 ARC primitives (TPcbArc: startX/startY/endX/endY/angle, or 3-point/center fallback)
  for (const rec of getLiveAtoms(pcbDoc, 'ARC')) {
    const d = rec.inner!;
    if (num(d.layerId) !== LAYER.OUTLINE) continue;
    const start: Point2D = { x: num(d.startX), y: num(d.startY) };
    const end: Point2D = { x: num(d.endX), y: num(d.endY) };
    const hasAngle = d.angle !== undefined && d.angle !== null && Number.isFinite(Number(d.angle));
    const hasRefer =
      d.referX !== undefined &&
      d.referY !== undefined &&
      Number.isFinite(Number(d.referX)) &&
      Number.isFinite(Number(d.referY));

    if (
      d.centerX !== undefined &&
      d.centerY !== undefined &&
      (dist2D(start, end) <= 1e-4 || (hasAngle && Math.abs(Number(d.angle)) >= 359.9))
    ) {
      const cx = num(d.centerX);
      const cy = num(d.centerY);
      const r =
        d.radius !== undefined && Number(d.radius) > 0
          ? Math.abs(num(d.radius))
          : dist2D({ x: cx, y: cy }, start);
      if (r > 1e-3) {
        const circlePts: Point2D[] = [];
        for (let i = 0; i < 32; i++) {
          const a = (i * 2 * Math.PI) / 32;
          circlePts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
        }
        closedOutlineCandidates.push({
          poly: circlePts,
          polyType: 'BOARD_OUTLINE_STITCHED',
          area: Math.abs(polygonSignedArea(circlePts)),
          fromRectPrimitive: false,
        });
      }
      continue;
    }

    if (dist2D(start, end) <= 1e-6) continue;
    if (hasAngle) {
      const arcPts = tessellateArcPoints(start, end, Number(d.angle));
      openOutlineSegments.push([start, ...arcPts]);
    } else if (hasRefer) {
      const refer: Point2D = { x: num(d.referX), y: num(d.referY) };
      const arcPts = tessellateThreePointArc(start, refer, end);
      openOutlineSegments.push([start, ...arcPts]);
    } else {
      openOutlineSegments.push([start, end]);
    }
  }

  if (openOutlineSegments.length > 0) {
    const stitchedLoops = stitchClosedLoops(openOutlineSegments, OUTLINE_STITCH_TOL_MIL);
    for (const loop of stitchedLoops) {
      const area = Math.abs(polygonSignedArea(loop));
      if (area > 1.0) {
        closedOutlineCandidates.push({
          poly: loop,
          polyType: 'BOARD_OUTLINE_STITCHED',
          area,
          fromRectPrimitive: false,
        });
      }
    }
  }

  let outlinePoly: Point2D[] = [];
  let outlinePolyType = 'NONE';
  let outlineFromRectPrimitive = false;

  const rankedOutlineCandidates =
    closedOutlineCandidates.length > 0 ? closedOutlineCandidates : implicitPolyCandidates;
  if (rankedOutlineCandidates.length > 0) {
    rankedOutlineCandidates.sort((a, b) => b.area - a.area);
    const best = rankedOutlineCandidates[0]!;
    outlinePoly = best.poly;
    outlinePolyType = best.polyType;
    outlineFromRectPrimitive = best.fromRectPrimitive;
  }

  if (outlineFromRectPrimitive && outlinePoly.length === 4 && pads.length > 0) {
    const countInside = (poly: Point2D[]): number => {
      const bb = bboxFromPoints(poly);
      let cnt = 0;
      for (const p of pads) {
        if (p.x >= bb.minX - 50 && p.x <= bb.maxX + 50 && p.y >= bb.minY - 50 && p.y <= bb.maxY + 50) {
          cnt += 1;
        }
      }
      return cnt;
    };
    const b = bboxFromPoints(outlinePoly);
    const baseCount = countInside(outlinePoly);
    if (baseCount < pads.length * 0.3) {
      const h = b.maxY - b.minY;
      const up = outlinePoly.map((pt) => ({ x: pt.x, y: pt.y + h }));
      const down = outlinePoly.map((pt) => ({ x: pt.x, y: pt.y - h }));
      const upCount = countInside(up);
      const downCount = countInside(down);
      if (upCount >= downCount && upCount > baseCount) {
        outlinePoly = up;
      } else if (downCount > baseCount) {
        outlinePoly = down;
      }
    }
  }

  let outlineBBox = bboxFromPoints(outlinePoly);
  if (outlinePoly.length < 3) {
    const fallbackPts: Point2D[] = [
      ...pads.map((p) => ({ x: p.x, y: p.y })),
      ...vias.map((v) => ({ x: v.x, y: v.y })),
      ...components.map((c) => ({ x: c.x, y: c.y })),
    ];
    outlineBBox = bboxFromPoints(fallbackPts);
    outlinePoly = [
      { x: outlineBBox.minX, y: outlineBBox.minY },
      { x: outlineBBox.maxX, y: outlineBBox.minY },
      { x: outlineBBox.maxX, y: outlineBBox.maxY },
      { x: outlineBBox.minX, y: outlineBBox.maxY },
    ];
    outlinePolyType = 'FALLBACK_PAD_BBOX';
    parseWarnings.push(
      'OUTLINE_FALLBACK_TO_PAD_BBOX: No closed Layer 11 (BOARD_OUTLINE) POLY/LINE/ARC loop found; fell back to pad/component bounding box.',
    );
  }

  const pourIds = new Set<string>();
  const pours: PourZone[] = [];
  for (const rec of getLiveAtoms(pcbDoc, 'POUR')) {
    const d = rec.inner!;
    const pid = str(rec.outer.id);
    pourIds.add(pid);
    const poly = extractPolygonPoints(d.path, 1);
    pours.push({
      id: pid,
      layerId: num(d.layerId, LAYER.TOP),
      netName: str(d.netName),
      name: str(d.name, pid),
      bbox: bboxFromPoints(poly),
      polygon: poly,
    });
  }

  const pouredInfo = computePouredSha256(pcbDoc);
  let orphanPouredCount = 0;
  for (const rec of getLiveAtoms(pcbDoc, 'POURED')) {
    const tuple = parseTupleId(rec.outer.id);
    const refPourId = tuple ? str(tuple[1]) : '';
    if (refPourId && !pourIds.has(refPourId)) {
      orphanPouredCount += 1;
    }
  }

  const regions: KeepoutRegion[] = [];
  for (const rec of getLiveAtoms(pcbDoc, 'REGION')) {
    const d = rec.inner!;
    const poly = extractPolygonPoints(d.path, 1);
    regions.push({
      id: str(rec.outer.id),
      layerId: num(d.layerId, LAYER.TOP),
      regionType: str(d.regionType, 'PROHIBIT'),
      prohibitType: Array.isArray(d.prohibitType) ? d.prohibitType.map(String) : [],
      bbox: bboxFromPoints(poly),
      polygon: poly,
    });
  }

  for (const p of pads) {
    if (p.netName && !nets.has(p.netName)) {
      nets.set(p.netName, {
        name: p.netName,
        netType: null,
        differentialName: null,
        isPositiveNet: false,
        equalLengthGroupName: null,
      });
    }
  }

  return {
    pcbFilePath,
    pcbTitle,
    pcbUuid: pcbDoc.uuid,
    sha256: stream.sha256,
    pouredSha256: pouredInfo.sha256,
    pouredCount: pouredInfo.count,
    orphanPouredCount,
    malformedLines: stream.malformedLines,
    outlinePoly,
    outlineBBox,
    outlinePolyType,
    components,
    pads,
    npthHoles,
    vias,
    tracks,
    pours,
    regions,
    nets,
    solderRule,
    stackup,
    maxTicket,
    parseWarnings,
    warnings: parseWarnings,
    rawContent: content,
    stream,
  } as ParsedPcb;
}

export function parseSchematicHintsFromContents(eschContents: string[]): Map<string, SchematicNetHint> {
  const hints = new Map<string, SchematicNetHint>();
  for (const content of eschContents) {
    let stream;
    try {
      stream = parseCrdtStream(content, '<memory>.esch2');
    } catch {
      continue;
    }
    for (const doc of stream.docs) {
      if (doc.deleted || doc.docType !== 'SCH_PAGE') continue;
      for (const rec of getLiveAtoms(doc, 'ATTR')) {
        const key = str(rec.inner?.key);
        const val = str(rec.inner?.value).trim();
        if (!val) continue;
        if (key === 'Net' || key === 'Name') {
          if (!hints.has(val)) {
            hints.set(val, { netName: val, connectedDesignators: [], connectedPinNames: [] });
          }
        }
      }
    }
  }
  return hints;
}

/**
 * Load a JLCEDA Pro `.eprj3` project directly from an in-memory map of `{ relativePath -> utf8Content }`.
 * Works identically in Node.js (`.zip` / `.epro2`) and browser drag-and-drop!
 */
export function loadProjectFromMemoryFiles(
  files: Map<string, string>,
  fallbackName = 'board',
  pcbSelector?: string,
): ParsedProject {
  const entries = [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const manifestEntry = entries.find(([k]) => k.toLowerCase().endsWith('.eprj3'));
  let manifest: Eprj3Manifest = { name: fallbackName, format: 'memory' };
  if (manifestEntry) {
    try {
      manifest = JSON.parse(manifestEntry[1]) as Eprj3Manifest;
    } catch (err) {
      throw new Error(`Invalid .eprj3 manifest JSON (${manifestEntry[0]}): ${(err as Error).message}`);
    }
  }

  const epcbEntries = entries.filter(([k]) => k.toLowerCase().endsWith('.epcb2'));
  if (epcbEntries.length === 0) {
    const sampleTexts = entries
      .filter(([k]) => {
        const l = k.toLowerCase();
        return l.endsWith('.json') || l.endsWith('.epcb') || l.endsWith('.eprj') || l.endsWith('.epro');
      })
      .slice(0, 8)
      .map(([name, content]) => ({ name, content }));
    const legacyDetail = detectLegacyProjectFormat(
      fallbackName,
      entries.map(([k]) => k),
      sampleTexts,
    );
    if (legacyDetail) {
      throw buildLegacyFormatError(legacyDetail);
    }
    throw new Error(`No .epcb2 PCB files found in "${fallbackName}"`);
  }

  const profilePcbTitles = new Map<string, string>();
  for (const p of Object.values(manifest.profile?.pcbs ?? {})) {
    if (p.uuid && p.title) profilePcbTitles.set(p.uuid, p.title);
  }

  const pcbs: ParsedPcb[] = [];
  for (const [f, content] of epcbEntries) {
    const base = baseNameNoExt(f, '.epcb2');
    if (pcbSelector && base.toLowerCase() !== pcbSelector.toLowerCase() && f !== pcbSelector) {
      continue;
    }
    const parsed = parsePcbContent(content, f);
    const titleFromManifest = profilePcbTitles.get(parsed.pcbUuid);
    if (titleFromManifest) parsed.pcbTitle = titleFromManifest;
    pcbs.push(parsed);
  }

  if (pcbs.length === 0) {
    throw new Error(
      `No matching .epcb2 found for selector "${pcbSelector}" (available: ${epcbEntries.map(([k]) => k).join(', ')})`,
    );
  }

  pcbs.sort((a, b) => b.tracks.length + b.vias.length - (a.tracks.length + a.vias.length));

  const eschContents = entries
    .filter(([k]) => k.toLowerCase().endsWith('.esch2'))
    .map(([, c]) => c);
  const schematicNets = parseSchematicHintsFromContents(eschContents);

  return {
    projectDir: '<memory>',
    manifestPath: manifestEntry ? manifestEntry[0] : `${manifest.name || fallbackName}.eprj3`,
    projectName: manifest.name || fallbackName,
    manifest,
    pcbs,
    schematicNets,
  };
}

function sanitizeZipRelPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter((seg) => seg.length > 0 && seg !== '.');
  if (parts.length === 0 || parts.some((seg) => seg === '..')) return null;
  return parts.join('/');
}

/**
 * Unzip a `.zip` or `.epro2` archive containing `.eprj3` / `.epcb2` / `.esch2` directly in memory.
 */
export function loadProjectFromZipBytes(
  zipBytes: Uint8Array,
  archiveName = 'project.zip',
  pcbSelector?: string,
): ParsedProject {
  const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(zipBytes, {
      filter: (file) => file.originalSize <= MAX_ENTRY_BYTES,
    });
  } catch (err) {
    throw new Error(`Failed to unzip archive "${archiveName}": ${(err as Error).message}`);
  }
  const files = new Map<string, string>();
  const allEntryNames: string[] = [];
  const legacySamples: Array<{ name: string; content: string }> = [];

  for (const [rawRelPath, data] of Object.entries(unzipped)) {
    const lowerRaw = rawRelPath.toLowerCase();
    if (lowerRaw.startsWith('__macosx/') || rawRelPath.endsWith('/')) continue;
    const relPath = sanitizeZipRelPath(rawRelPath);
    if (!relPath) continue;
    const lower = relPath.toLowerCase();
    allEntryNames.push(relPath);
    if (lower.endsWith('.epcb2') || lower.endsWith('.eprj3') || lower.endsWith('.esch2')) {
      files.set(relPath, strFromU8(data));
    } else if (
      legacySamples.length < 8 &&
      data.byteLength > 0 &&
      data.byteLength <= 4 * 1024 * 1024 &&
      (lower.endsWith('.json') ||
        lower.endsWith('.epcb') ||
        lower.endsWith('.eprj') ||
        lower.endsWith('.epro') ||
        lower.endsWith('.esch'))
    ) {
      try {
        legacySamples.push({ name: relPath, content: strFromU8(data) });
      } catch {
        // Ignore non-UTF8 payloads
      }
    }
  }

  const hasEpcb2 = [...files.keys()].some((k) => k.toLowerCase().endsWith('.epcb2'));
  if (!hasEpcb2) {
    const legacyDetail = detectLegacyProjectFormat(archiveName, allEntryNames, legacySamples);
    if (legacyDetail) {
      throw buildLegacyFormatError(legacyDetail);
    }
  }

  const fallbackName = baseNameNoExt(
    baseNameNoExt(baseNameNoExt(archiveName, '.zip'), '.epro2'),
    '.epro',
  );
  return loadProjectFromMemoryFiles(files, fallbackName, pcbSelector);
}
