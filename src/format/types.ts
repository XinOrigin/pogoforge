/**
 * Core data models for JLCEDA Pro / EasyEDA Pro `.eprj3` folder projects
 * and pipe-delimited V3 CRDT `.epcb2` / `.esch2` streams.
 *
 * Verified against:
 * - easyeda/easyeda-format-skill (MIT)
 * - easyeda/easyeda-viewer (Apache-2.0)
 * - Live fixtures: RA6E2-eprj3 (2L), CyberTrack-A4 (4L)
 */

export const MIL_TO_MM = 0.0254;
export const MM_TO_MIL = 1 / MIL_TO_MM;

/** Canonical EasyEDA Pro PCB layer codes (verified via e-layer-code.md & validate-source.js). */
export const LAYER = {
  TOP: 1,
  BOTTOM: 2,
  TOP_SILK: 3,
  BOTTOM_SILK: 4,
  TOP_SOLDER_MASK: 5,
  BOTTOM_SOLDER_MASK: 6,
  TOP_PASTE: 7,
  BOTTOM_PASTE: 8,
  TOP_ASSEMBLY: 9,
  BOTTOM_ASSEMBLY: 10,
  OUTLINE: 11,
  MULTI: 12,
  DOCUMENT: 13,
  MECHANICAL: 14,
  INNER1: 15,
  INNER2: 16,
  INNER3: 17,
  INNER4: 18,
  HOLE: 47,
  SUBSTRATE1: 361,
} as const;

export interface Point2D {
  x: number; // mil in PCB doc space (Y-UP)
  y: number; // mil in PCB doc space (Y-UP)
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CrdtEnvelope {
  type: string;
  ticket?: number;
  id?: string;
}

export interface CrdtRecord {
  lineNo: number;
  outer: CrdtEnvelope;
  inner: Record<string, unknown> | null; // null => tombstone (`||`)
  rawLine: string;
}

export interface DocHeadPayload {
  docType: string;
  uuid: string;
  client?: string;
  updateTime?: number;
  version?: string;
  editVersion?: string;
  user?: Record<string, unknown>;
}

export interface CrdtDocument {
  docType: string;
  uuid: string;
  client: string;
  head: DocHeadPayload;
  headTicket: number;
  deleted: boolean;
  /** Map keyed by `${type}\u0000${id}` storing converged live record (highest ticket; tie-break max client). */
  atoms: Map<string, CrdtRecord>;
  /** Raw record count before CRDT convergence. */
  rawRecordCount: number;
}

export interface CrdtStream {
  filePath: string;
  sha256: string;
  docs: CrdtDocument[];
  malformedLines: Array<{ lineNo: number; reason: string; preview: string }>;
}

export interface Eprj3ProfileBoard {
  uuid: string;
  title: string;
  zIndex?: number;
}

export interface Eprj3ProfileSchematic {
  uuid: string;
  name: string;
  board?: string;
  version?: string;
  updateTime?: number;
}

export interface Eprj3ProfileSheet {
  uuid: string;
  title: string;
  schematic_uuid: string;
  zIndex?: number;
}

export interface Eprj3ProfilePcb {
  uuid: string;
  title: string;
  board?: string;
  version?: string;
  updateTime?: number;
}

export interface Eprj3Manifest {
  name: string;
  format?: string;
  profile?: {
    boards?: Record<string, Eprj3ProfileBoard>;
    schematics?: Record<string, Eprj3ProfileSchematic>;
    sheets?: Record<string, Eprj3ProfileSheet>;
    pcbs?: Record<string, Eprj3ProfilePcb>;
    panels?: Record<string, Record<string, unknown>>;
  };
  [key: string]: unknown;
}

export interface PadInfo {
  id: string;
  compId: string | null; // null => standalone PCB pad
  designator: string;
  footprintUuid: string | null;
  footprintTitle: string;
  padNum: string;
  netName: string;
  /** World coordinates in PCB doc space (mil, Y-UP). */
  x: number;
  y: number;
  /** Pad geometry in mil. */
  width: number;
  height: number;
  holeDiameter: number; // 0 for SMD
  holeType: string; // "NONE" | "ROUND" | "SLOT"
  holeWidth: number;
  holeHeight: number;
  plated: boolean;
  /** World layerId: 1=Top, 2=Bottom, 12=Multi(THT/NPTH). */
  layerId: number;
  padType: string; // "NORMAL" | "TEST" | "MARKER"
  shapeType: string; // "ELLIPSE" | "RECT" | "POLYGON" | "OVAL"
  topSolderExpansion: number | null;
  bottomSolderExpansion: number | null;
  isPopulatedComponent: boolean;
  packageName: string;
  supplierPart: string;
}

export interface ViaInfo {
  id: string;
  netName: string;
  x: number;
  y: number;
  holeDiameter: number; // mil
  viaDiameter: number; // mil
  viaType: string;
  topSolderExpansion: number | null;
  bottomSolderExpansion: number | null;
  /** Effective solder expansion after inheriting RULE("SOLDER"). */
  effectiveTopExpansion: number;
  effectiveBottomExpansion: number;
  locked: boolean;
  groupId: number;
}

export interface TrackSegment {
  id: string;
  layerId: number;
  netName: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number; // mil
  locked: boolean;
}

export interface ComponentInfo {
  id: string;
  designator: string;
  deviceUuid: string | null;
  deviceTitle: string;
  footprintUuid: string | null;
  footprintTitle: string;
  packageName: string;
  value: string;
  supplierPart: string;
  manufacturerPart: string;
  addIntoBom: boolean;
  /** World placement in PCB doc space (mil, Y-UP). */
  x: number;
  y: number;
  angle: number; // degrees CCW
  layerId: number; // 1=Top, 2=Bottom
  bbox: BBox; // world bbox in mil
  padIds: string[];
}

export interface PourZone {
  id: string;
  layerId: number;
  netName: string;
  name: string;
  bbox: BBox;
  polygon: Point2D[];
}

export interface KeepoutRegion {
  id: string;
  layerId: number;
  regionType: string;
  prohibitType: string[];
  bbox: BBox;
  polygon: Point2D[];
}

export interface NetMetadata {
  name: string;
  netType: string | null;
  differentialName: string | null;
  isPositiveNet: boolean;
  equalLengthGroupName: string | null;
}

export interface StackupProvenance {
  activeCopperLayers: number[];
  layerPhysCount: number;
  hasInnerLayerPhys: boolean;
  boardThicknessMm: number;
  assumedProfile: boolean;
  assumedProfileHash: string;
  notes: string[];
}

export interface SolderRuleInfo {
  present: boolean;
  padTopExpanMil: number;
  padBotExpanMil: number;
  viaTopExpanMil: number;
  viaBotExpanMil: number;
  testPointTopExpanMil: number;
  testPointBotExpanMil: number;
}

export interface ParsedPcb {
  pcbFilePath: string;
  pcbTitle: string;
  pcbUuid: string;
  sha256: string;
  /** SHA-256 of canonical live POURED atoms for immutability proof. */
  pouredSha256: string;
  pouredCount: number;
  orphanPouredCount: number;
  malformedLines: Array<{ lineNo: number; reason: string; preview: string }>;
  outlinePoly: Point2D[];
  outlineBBox: BBox;
  outlinePolyType: string;
  components: ComponentInfo[];
  pads: PadInfo[];
  npthHoles: PadInfo[];
  vias: ViaInfo[];
  tracks: TrackSegment[];
  pours: PourZone[];
  regions: KeepoutRegion[];
  nets: Map<string, NetMetadata>;
  solderRule: SolderRuleInfo;
  stackup: StackupProvenance;
  maxTicket: number;
  /** Raw parsed stream retained for round-trip & optional opt-in patching. */
  stream: CrdtStream;
}

export interface SchematicNetHint {
  netName: string;
  connectedDesignators: string[];
  connectedPinNames: string[];
}

export interface ParsedProject {
  projectDir: string;
  manifestPath: string;
  projectName: string;
  manifest: Eprj3Manifest;
  pcbs: ParsedPcb[];
  schematicNets: Map<string, SchematicNetHint>;
}
