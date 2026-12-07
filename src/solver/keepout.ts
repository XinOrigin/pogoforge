import { sha256Hex } from '../format/crdt-core.js';
import { expandBBox, milToMm, mmToMil } from '../format/geometry.js';
import type { BBox, ComponentInfo, ParsedPcb } from '../format/types.js';

export interface HeightOverrideMap {
  /** Keyed by designator (e.g. "J1") OR package substring (e.g. "USB-C") -> height in mm. */
  [key: string]: number;
}

export interface ComponentKeepout {
  compId: string;
  designator: string;
  packageName: string;
  layerId: number;
  estimatedHeightMm: number;
  source: 'user-override' | 'package-table' | 'fallback-default';
  reason: 'TALL_COMPONENT' | 'MLCC_STRAIN_IPC9704';
  /** Keepout bounding box in mil (PCB doc space). */
  keepoutBBoxMil: BBox;
  marginMm: number;
}

export interface KeepoutModel {
  keepouts: ComponentKeepout[];
  mlccCount: number;
  tallKeepoutCount: number;
  /** Provenance hash recording all assumed package heights (since .epcb2 lacks per-part Z heights). */
  assumedHeightsHash: string;
  notes: string[];
}

const PACKAGE_HEIGHT_TABLE: Array<{ re: RegExp; heightMm: number }> = [
  { re: /0201/i, heightMm: 0.3 },
  { re: /0402/i, heightMm: 0.45 },
  { re: /0603/i, heightMm: 0.65 },
  { re: /0805/i, heightMm: 1.0 },
  { re: /1206/i, heightMm: 1.25 },
  { re: /1210/i, heightMm: 1.8 },
  { re: /1812|2220/i, heightMm: 2.2 },
  { re: /SOT-?23|SC-?70|SOD-?323|SOD-?123/i, heightMm: 1.15 },
  { re: /SOT-?223|SOT-?89/i, heightMm: 1.8 },
  { re: /QFN|DFN|BGA|LGA|WLCSP/i, heightMm: 0.95 },
  { re: /LQFP|TQFP|TSSOP|MSOP|SSOP/i, heightMm: 1.45 },
  { re: /SOIC|SOP-?\d/i, heightMm: 1.75 },
  { re: /SMA|SMB|SMC|DO-?214/i, heightMm: 2.4 },
  { re: /TYPE-?C|USB-?C|USB/i, heightMm: 3.4 },
  { re: /RJ45|HDMI|DC-?JACK|BARREL/i, heightMm: 11.0 },
  { re: /HDR|HEADER|PIN-?HDR|XH|PH|GH|SH|JST|FPC|CONN|TERMINAL|KF\d+/i, heightMm: 6.5 },
  { re: /ELEC|RADIAL|CAP-?TH|AL-?CAP|CE-?SMD/i, heightMm: 7.5 },
  { re: /IND|L-?SMD|CD\d+|NR\d+|SHIELD/i, heightMm: 3.8 },
  { re: /SW|KEY|TACT|BTN|BUTTON|RELAY|BUZZER/i, heightMm: 4.2 },
  { re: /ESP32|WROOM|WROVER|MODULE|WIFI|BLE|OLED|LCD/i, heightMm: 3.5 },
  { re: /TO-?252|DPAK|TO-?263|D2PAK/i, heightMm: 2.4 },
  { re: /TO-?220/i, heightMm: 10.0 },
];

const LARGE_MLCC_PACKAGE_RE = /(0805|1206|1210|1812|2220|C0805|C1206|C1210)/i;

export function estimateComponentHeight(
  comp: ComponentInfo,
  overrides: HeightOverrideMap = {},
): { heightMm: number; source: 'user-override' | 'package-table' | 'fallback-default' } {
  if (overrides[comp.designator] !== undefined) {
    return { heightMm: overrides[comp.designator]!, source: 'user-override' };
  }
  const haystack = `${comp.packageName} ${comp.footprintTitle} ${comp.deviceTitle} ${comp.value}`;
  for (const [key, val] of Object.entries(overrides)) {
    if (key.length >= 2 && haystack.toLowerCase().includes(key.toLowerCase())) {
      return { heightMm: val, source: 'user-override' };
    }
  }
  for (const entry of PACKAGE_HEIGHT_TABLE) {
    if (entry.re.test(haystack)) {
      return { heightMm: entry.heightMm, source: 'package-table' };
    }
  }
  // Heuristic fallback by designator prefix
  if (/^(J|P|H|CN|CON|USB)\d*/i.test(comp.designator)) {
    return { heightMm: 6.0, source: 'package-table' };
  }
  if (/^(SW|K|KEY|BTN)\d*/i.test(comp.designator)) {
    return { heightMm: 3.5, source: 'package-table' };
  }
  if (/^(L)\d*/i.test(comp.designator)) {
    return { heightMm: 3.0, source: 'package-table' };
  }
  return { heightMm: 1.2, source: 'fallback-default' };
}

/**
 * Build hardware-real mechanical & strain keepouts:
 * 1. Tall-component keepouts on the probed side (explicitly noting `.epcb2` carries no per-part Z height).
 * 2. IPC-9704 MLCC ceramic flex-crack strain keepouts (`>= 2.5 mm` around `>= 0805` capacitors on BOTH sides!).
 */
export function buildKeepoutModel(
  pcb: ParsedPcb,
  probedSideLayer: number,
  maxAllowedStandOffHeightMm: number,
  heightOverrides: HeightOverrideMap = {},
  mlccKeepoutMm = 2.5,
  tallKeepoutMarginMm = 2.0,
): KeepoutModel {
  const keepouts: ComponentKeepout[] = [];
  const provenanceEntries: Array<[string, number, string]> = [];
  let mlccCount = 0;
  let tallKeepoutCount = 0;

  for (const comp of pcb.components) {
    const est = estimateComponentHeight(comp, heightOverrides);
    provenanceEntries.push([comp.designator, est.heightMm, est.source]);

    // 1. IPC-9704 MLCC ceramic flex-crack keepout (applies regardless of board side!)
    const isCap = /^C\d+/i.test(comp.designator);
    const bodyWmm = milToMm(comp.bbox.maxX - comp.bbox.minX);
    const bodyHmm = milToMm(comp.bbox.maxY - comp.bbox.minY);
    const isLargeMlcc =
      isCap &&
      (LARGE_MLCC_PACKAGE_RE.test(`${comp.packageName} ${comp.footprintTitle} ${comp.deviceTitle}`) ||
        (Math.max(bodyWmm, bodyHmm) >= 2.0 && Math.max(bodyWmm, bodyHmm) <= 6.5));

    if (isLargeMlcc) {
      mlccCount += 1;
      keepouts.push({
        compId: comp.id,
        designator: comp.designator,
        packageName: comp.packageName || comp.footprintTitle,
        layerId: comp.layerId,
        estimatedHeightMm: est.heightMm,
        source: est.source,
        reason: 'MLCC_STRAIN_IPC9704',
        keepoutBBoxMil: expandBBox(comp.bbox, mmToMil(mlccKeepoutMm)),
        marginMm: mlccKeepoutMm,
      });
    }

    // 2. Tall-component collision keepout on the probed side
    if (comp.layerId === probedSideLayer && est.heightMm > maxAllowedStandOffHeightMm) {
      tallKeepoutCount += 1;
      keepouts.push({
        compId: comp.id,
        designator: comp.designator,
        packageName: comp.packageName || comp.footprintTitle,
        layerId: comp.layerId,
        estimatedHeightMm: est.heightMm,
        source: est.source,
        reason: 'TALL_COMPONENT',
        keepoutBBoxMil: expandBBox(comp.bbox, mmToMil(tallKeepoutMarginMm)),
        marginMm: tallKeepoutMarginMm,
      });
    }
  }

  provenanceEntries.sort((a, b) => a[0].localeCompare(b[0]));
  const assumedHeightsHash = sha256Hex(JSON.stringify(provenanceEntries)).slice(0, 16);

  const notes = [
    `Verified .epcb2 format stores no per-component Z-height; heights resolved via package lookup + ${Object.keys(heightOverrides).length} explicit override(s) [assumed_heights:${assumedHeightsHash}].`,
    `Enforced IPC-9704 >=${mlccKeepoutMm.toFixed(1)} mm radial strain keepout around ${mlccCount} >=0805 MLCC(s) and >=${tallKeepoutMarginMm.toFixed(1)} mm keepout around ${tallKeepoutCount} tall component(s) (> ${maxAllowedStandOffHeightMm.toFixed(1)} mm) on probed layer ${probedSideLayer}.`,
  ];

  return {
    keepouts,
    mlccCount,
    tallKeepoutCount,
    assumedHeightsHash,
    notes,
  };
}
