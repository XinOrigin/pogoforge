import { milToMm, round3 } from '../format/geometry.js';
import type { ParsedPcb } from '../format/types.js';
import type { EmittedFixtureCoreResult } from '../patch/emitter-core.js';
import type { CarrierLayoutPlan } from '../router/escape-router.js';
import type { DftPlanResult } from '../solver/dft-solver.js';
import { compileTopPressPlate, type PressPlateOutputs } from './press-plate.js';

export interface GeneratedArtifacts {
  bomCsvPath: string;
  probeMapCsvPath: string;
  testScriptPath: string;
  hilManifestPath: string;
  pressPlateDxfPath: string;
  pressPlateStlPath: string;
  pressPlateScadPath: string;
  pressPlateStats: PressPlateOutputs['stats'];
}

export interface GeneratedArtifactsInMemory {
  bomCsv: string;
  probeMapCsv: string;
  testScriptPy: string;
  hilManifestJson: string;
  pressPlate: PressPlateOutputs;
}

function csvEscape(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Pure in-memory generator for BOM CSV, Probe Map CSV, HIL Manifest JSON, Python HIL script,
 * and electromechanical Top Hold-Down Press-Plate (`top_press_plate.dxf/.stl/.scad`).
 */
export function buildFixtureArtifactsInMemory(
  dutPcb: ParsedPcb,
  projectName: string,
  plan: DftPlanResult,
  layout: CarrierLayoutPlan,
  emitted: Pick<EmittedFixtureCoreResult, 'guidePlateStats' | 'mirrorResidualMaxMm'>,
): GeneratedArtifactsInMemory {
  const spec = plan.pogoSpec;
  const pressPlate = compileTopPressPlate(projectName, layout, plan);

  // 1. Fixture BOM CSV (coherent Z-stackup: both corner M-F standoffs & interior support posts match
  //    spec.workingHeightMm so 1.6mm FR4 locating cradle wraps the 1.6mm DUT flush at Z=[workingHeight, workingHeight+1.6]!)
  const standoffLenMm = spec.supportPostHeightMm; // Matches DUT underside & cradle underside 1:1 (e.g. 13.5 / 15.5 / 24.5 mm)
  const studLenMm = Math.ceil(1.6 + pressPlate.stats.thicknessMm + 6.4); // 1.6mm cradle + 3–4mm press-plate + M3 nut engagement (~12 mm)
  const crownProbes = plan.probes.filter((p) => p.recommendedTip === spec.pogoCrownPart);
  const spearProbes = plan.probes.filter((p) => p.recommendedTip !== spec.pogoCrownPart);

  const bomRows: Array<Array<string | number>> = [
    ['Item', 'Category', 'Part', 'MPN_or_Spec', 'Quantity', 'Designators', 'Notes'],
    [
      1,
      'PCB',
      `Carrier PCB (${layout.layerCount}L FR4 1.6mm, ${layout.carrierWidthMm}x${layout.carrierHeightMm}mm)`,
      'JLCPCB-PCB',
      1,
      'PCB1',
      layout.fitsJlc100x100Cap ? 'Fits <=100x100mm JLCPCB ¥5 tier' : 'Exceeds 100x100mm ¥5 tier',
    ],
    [
      2,
      'PCB',
      `FR4 Locating Cradle (${emitted.guidePlateStats.cavityShape}, 0-Cu 1.6mm, ${layout.carrierWidthMm}x${layout.carrierHeightMm}mm)`,
      'JLCPCB-PCB',
      1,
      'PCB2',
      `+0.20mm CNC slip fit, ${emitted.guidePlateStats.dogboneCornerCount}x Ø2.0mm dogbones (min throat ${emitted.guidePlateStats.minDogboneThroatMm}mm), cavity ${emitted.guidePlateStats.cavityWidthMm}x${emitted.guidePlateStats.cavityHeightMm}mm`,
    ],
    [
      3,
      'Pogo Receptacle',
      `${spec.receptaclePart} Spring Probe Receptacle`,
      spec.receptacleSku,
      layout.probes.length,
      layout.probes.map((p) => p.probeRef).join(' '),
      `Soldered into PCB1 (Drill ${spec.drillMm}mm / Pad ${spec.padDiameterMm}mm)`,
    ],
  ];

  let itemNo = 4;
  if (crownProbes.length > 0) {
    bomRows.push([
      itemNo++,
      'Spring Pogo Pin (Crown)',
      `${spec.pogoCrownPart} Crown/Serrated Tip Probe`,
      spec.pogoCrownSku,
      crownProbes.length,
      crownProbes.map((p) => p.probeRef).join(' '),
      `Crown tip seats on THT annular rings without plunging into unpopulated barrels (${spec.springForceG}g/pin)`,
    ]);
  }
  if (spearProbes.length > 0) {
    bomRows.push([
      itemNo++,
      'Spring Pogo Pin (Conical)',
      `${spec.pogoPart} Conical/Spear Tip Probe`,
      spec.pogoSku,
      spearProbes.length,
      spearProbes.map((p) => p.probeRef).join(' '),
      `Flat/via probe tip, min pitch ${spec.minPitchMm}mm (${spec.springForceG}g/pin)`,
    ]);
  }

  for (const h of layout.headers) {
    bomRows.push([
      itemNo++,
      'Breakout Header',
      `2.54mm 1x${h.pinCount}P Male Pin Header`,
      `MPN:PZ254V-11-${String(h.pinCount).padStart(2, '0')}P`,
      1,
      h.headerRef,
      `${h.edge} edge breakout (or cut from 1x40P breakaway strip)`,
    ]);
  }

  bomRows.push([
    itemNo++,
    'Mechanical Standoff',
    `M3x${standoffLenMm}mm + ${studLenMm}mm Male-Female Brass Hex Standoff (M-F)`,
    `GENERIC-M3x${standoffLenMm}-MF${studLenMm}-BRASS`,
    4,
    'MH1 MH2 MH3 MH4',
    `Female bottom bolts to carrier PCB (Z=0); ${standoffLenMm}mm body (e.g. M3x${Math.floor(standoffLenMm)}mm + 0.5mm washer) aligns 1.6mm FR4 locating cradle flush with DUT underside at Z=${spec.workingHeightMm}mm; ${studLenMm}mm M3 male stud passes through cradle + top press-plate in carrier apron`,
  ]);
  bomRows.push([
    itemNo++,
    'Mechanical Screw',
    'M3x6mm Pan-Head Machine Screw',
    'GENERIC-M3x6-SCREW',
    4 + plan.supportPosts.length,
    plan.supportPosts.length > 0 ? `MH1..MH4 + ${plan.supportPosts.map((s) => s.id).join(' ')} (Carrier Underside)` : 'MH1..MH4 (Carrier Underside)',
    'Secures corner M-F standoffs (and interior anti-bow support posts, if any) from the underside of carrier PCB',
  ]);
  if (plan.supportPosts.length > 0) {
    bomRows.push([
      itemNo++,
      'Anti-Bow Support',
      `M3x${spec.supportPostHeightMm}mm Nylon/Delrin Insulated Support Post (F-End)`,
      `GENERIC-M3x${spec.supportPostHeightMm}-NYLON`,
      plan.supportPosts.length,
      plan.supportPosts.map((s) => s.id).join(' '),
      `Mounts to carrier PCB underside via M3x6mm screws and rises through open cradle cavity to back DUT underside (${spec.workingHeightMm}mm working height); IPC-9704 anti-deflection backing`,
    ]);
  }
  if (layout.probes.length > 0) {
    const reqClampKgf = round3(Math.max(1.5, plan.mechanics.totalSpringForceKgf * 2));
    const isHighForce = plan.mechanics.totalSpringForceKgf > 3.0;
    bomRows.push([
      itemNo++,
      'Hold-Down Clamp',
      isHighForce
        ? `M3 Stainless Wing-Nuts + 4.0mm FR4/Aluminum Top Press-Plate (drilled to MH1..MH4, >=${reqClampKgf}kgf)`
        : 'M3 Nylon Knurled Thumb-Nuts + 3.0mm Acrylic/FR4 Top Press-Bar (drilled to MH1..MH4)',
      isHighForce ? 'GENERIC-M3-WINGNUT-PRESSPLATE' : 'GENERIC-M3-THUMBNUT-PRESSBAR',
      4,
      'MH1..MH4 (Top Studs)',
      `Threads directly onto the 4x protruding M3 male studs of MH1..MH4 M-F standoffs (CAD included: top_press_plate.dxf/.stl/.scad, ${pressPlate.stats.thicknessMm}mm ${pressPlate.stats.material}) — zero hole conflict, counters ${plan.mechanics.totalSpringForceKgf} kgf spring ejection force (>=2x safety margin: ${reqClampKgf} kgf)`,
    ]);
  }

  const bomCsv = bomRows.map((r) => r.map(csvEscape).join(',')).join('\n') + '\n';

  // 2. Probe Map CSV
  const headerByProbe = new Map<string, string>();
  for (const h of layout.headers) {
    for (const pin of h.pins) {
      headerByProbe.set(pin.probeRef, `${h.headerRef}.${pin.pinNum}`);
    }
  }
  const probeByRef = new Map(plan.probes.map((p) => [p.probeRef, p]));
  const unroutedSet = new Set(layout.unroutedNets.map((u) => u.probeRef));

  const mapRows: Array<Array<string | number>> = [
    [
      'ProbeRef',
      'NetName',
      'Category',
      'HeaderPin',
      'Routed',
      'ProbedSide',
      'Tier',
      'DUT_Designator',
      'DUT_X_mm',
      'DUT_Y_mm',
      'Carrier_X_mm',
      'Carrier_Y_mm',
      'TargetDiam_mm',
      'HoleDiam_mm',
      'RecommendedTip',
      'TolerancePass',
    ],
  ];

  for (const cp of layout.probes) {
    const sp = probeByRef.get(cp.probeRef);
    mapRows.push([
      cp.probeRef,
      cp.netName,
      sp?.category ?? 'SIGNAL',
      headerByProbe.get(cp.probeRef) ?? 'UNASSIGNED',
      unroutedSet.has(cp.probeRef) ? 'UNROUTED' : 'ROUTED',
      cp.probedSide,
      sp?.tier ?? '',
      sp ? `${sp.designator}.${sp.padNum}` : '',
      round3(milToMm(cp.dutX)),
      round3(milToMm(cp.dutY)),
      round3(milToMm(cp.x)),
      round3(milToMm(cp.y)),
      sp?.targetDiameterMm ?? 0,
      sp?.holeDiameterMm ?? 0,
      sp?.recommendedTip ?? spec.pogoPart,
      sp?.toleranceBudgetPass ? 'PASS' : 'WARN',
    ]);
  }

  const probeMapCsv = mapRows.map((r) => r.map(csvEscape).join(',')).join('\n') + '\n';

  // 3. Machine-readable HIL Manifest JSON
  const inferNominalVoltageWindow = (netName: string): { minV: number; maxV: number } | null => {
    const u = netName.toUpperCase();
    if (/(?<![0-9.])(1V8|1\.8V)(?![0-9])/.test(u)) return { minV: 1.65, maxV: 1.95 };
    if (/(?<![0-9.])(3V3|3\.3V|VDD_3V3)(?![0-9])/.test(u)) return { minV: 3.0, maxV: 3.6 };
    if (/(?<![0-9.])(\+?5V|VBUS|USB_VBUS|USB5V)(?![0-9])/.test(u)) return { minV: 4.5, maxV: 5.5 };
    if (/(?<![0-9.])(12V)(?![0-9])/.test(u)) return { minV: 10.8, maxV: 13.2 };
    if (/(?<![0-9.])(24V)(?![0-9])/.test(u)) return { minV: 21.6, maxV: 26.4 };
    return null;
  };

  const powerRails = plan.probes
    .filter((p) => p.category === 'POWER')
    .map((p) => {
      const vwin = inferNominalVoltageWindow(p.netName);
      return {
        net: p.netName,
        probe: p.probeRef,
        headerPin: headerByProbe.get(p.probeRef) ?? null,
        expectedMinOhmsToGnd: 20,
        expectedMinVolts: vwin?.minV ?? null,
        expectedMaxVolts: vwin?.maxV ?? null,
      };
    });
  const gndProbes = plan.probes
    .filter((p) => p.category === 'GROUND')
    .map((p) => ({ net: p.netName, probe: p.probeRef, headerPin: headerByProbe.get(p.probeRef) ?? null }));
  const debugPins = plan.probes
    .filter((p) => p.category === 'SWD_JTAG' || p.category === 'RESET_BOOT' || p.category === 'UART_DEBUG')
    .map((p) => ({
      category: p.category,
      net: p.netName,
      probe: p.probeRef,
      headerPin: headerByProbe.get(p.probeRef) ?? null,
    }));

  // Derive concrete, ready-to-run flashing commands matching detected debug interface
  const hasSwd = debugPins.some((d) => /SWDIO|SWCLK/i.test(d.net));
  const hasUart = debugPins.some((d) => d.category === 'UART_DEBUG');
  const isRenesasRa = /RA[46]E|R7FA/i.test(projectName);
  const isEsp = /ESP32|ESP8266/i.test(projectName) || debugPins.some((d) => /\bIO0\b|\bEN\b/i.test(d.net));
  const recommendedFlashCommands: Array<{ tool: string; command: string; notes: string }> = [];
  if (hasSwd) {
    if (isRenesasRa) {
      recommendedFlashCommands.push({
        tool: 'pyocd',
        command: 'pyocd flash -t r7fa6e2bb firmware.hex',
        notes: 'Connect CMSIS-DAP/DAPLink SWDIO/SWCLK/NRST/GND to the contiguous SWD block on J1',
      });
    }
    recommendedFlashCommands.push({
      tool: 'openocd',
      command:
        'openocd -f interface/cmsis-dap.cfg -c "transport select swd" -c "adapter speed 1000" -c "init; targets; program firmware.elf verify reset exit"',
      notes: 'Generic ARM Cortex-M SWD flash/verify via CMSIS-DAP or ST-Link',
    });
  }
  if (isEsp || (hasUart && !hasSwd)) {
    recommendedFlashCommands.push({
      tool: 'esptool',
      command: 'esptool.py --port /dev/ttyUSB0 --baud 460800 write_flash 0x0 firmware.bin',
      notes: 'Connect USB-UART TX/RX/GND (and BOOT/IO0 if present) to J1 UART pins',
    });
  }

  const hilManifest = {
    schema: 'pogoforge.hil.v2',
    projectName,
    dutPcbTitle: dutPcb.pcbTitle,
    dutSha256: dutPcb.sha256,
    dutPouredSha256: dutPcb.pouredSha256,
    profile: plan.profile,
    selectedSide: plan.selectedSide,
    pogoSeries: spec.series,
    pogoMinPitchMm: spec.minPitchMm,
    mirrorResidualMaxMm: emitted.mirrorResidualMaxMm,
    ipcToleranceStackupMm: plan.mechanics.ipcToleranceStackupMm,
    pinoutSafety: layout.pinoutSafety,
    powerRails,
    groundReferences: gndProbes,
    debugInterface: debugPins,
    recommendedFlashCommands,
    routedNetsCount: layout.routedNets.length,
    unroutedNetsCount: layout.unroutedNets.length,
    pressPlate: pressPlate.stats,
  };

  const hilManifestJson = JSON.stringify(hilManifest, null, 2) + '\n';

  // 4. Executable Python Bring-Up & ICT Continuity/Voltage/Flash Verification Harness
  const testScript = `#!/usr/bin/env python3
"""
PogoForge Automated Bring-Up & ICT Continuity/Voltage/Flash Verification Harness
Project: ${projectName} (${plan.profile} / ${spec.series})
Generated deterministically from ${dutPcb.pcbTitle} (SHA-256: ${dutPcb.sha256.slice(0, 12)})

Usage:
  python3 fixture_test.py --dry-run                          # Validate manifest, print wiring & flash commands
  python3 fixture_test.py --flash-cmd                        # Print ready-to-run OpenOCD / pyOCD / esptool commands
  python3 fixture_test.py --probe-csv <file>                 # Powered gate: ohms, voltage windows & debug continuity
  python3 fixture_test.py --probe-csv <file> --unpowered     # Unpowered pre-power-on gate (ohms + continuity + |V|<=0.25V)
"""
import argparse
import csv
import json
import math
import pathlib
import sys

MANIFEST_PATH = pathlib.Path(__file__).with_name("hil_manifest.json")

def print_wiring_and_flash(manifest: dict) -> None:
    safety = manifest.get("pinoutSafety", {})
    print("[PogoForge HIL] Breakout Header Pinout & Safety:")
    print(f"  HV-adjacent-to-logic: {safety.get('highVoltageAdjacentToLogic', False)} | GND Guard: {safety.get('gndGuardPresent', False)}")
    if safety.get("swdContiguousBlock"):
        print("  SWD/Reset Block:", " | ".join(safety["swdContiguousBlock"]))
    for g in manifest.get("groundReferences", []):
        print(f"  GND Ref: {g['net']} -> {g['headerPin']} ({g['probe']})")
    for r in manifest.get("powerRails", []):
        vtxt = (
            f" [{r['expectedMinVolts']}..{r['expectedMaxVolts']}V]"
            if r.get("expectedMinVolts") is not None
            else ""
        )
        print(f"  Power  : {r['net']} -> {r['headerPin']} ({r['probe']}){vtxt}")
    cmds = manifest.get("recommendedFlashCommands", [])
    if cmds:
        print("[PogoForge HIL] Recommended Flash Commands (run ONLY after Stage 1 passes):")
        for c in cmds:
            print(f"  [{c['tool']}] {c['command']}")
            print(f"           # {c['notes']}")

def main() -> int:
    parser = argparse.ArgumentParser(description="PogoForge Bring-Up / ICT Test Runner")
    parser.add_argument("--dry-run", action="store_true", help="Print test plan, wiring & flash commands")
    parser.add_argument("--flash-cmd", action="store_true", help="Print wiring & OpenOCD/pyOCD/esptool commands")
    parser.add_argument("--probe-csv", type=str, help="CSV with columns: net,ohms_to_gnd,volts,continuity_ohms")
    parser.add_argument("--unpowered", action="store_true", help="Run pre-power-on short/continuity check (expects |V| <= 0.25V)")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    print(f"[PogoForge HIL] Project={manifest['projectName']} Profile={manifest['profile']} Side={manifest['selectedSide']}")
    print(f"[PogoForge HIL] CAD Mirror Residual={manifest['mirrorResidualMaxMm']} mm | Pogo={manifest['pogoSeries']}")

    if args.flash_cmd:
        print_wiring_and_flash(manifest)
        return 0

    steps = []
    # Stage 1: Power-Rail Short-to-GND & Powered Voltage Window Check
    for rail in manifest["powerRails"]:
        vspec = (
            f" & V in [{rail['expectedMinVolts']}, {rail['expectedMaxVolts']}]V when powered"
            if rail.get("expectedMinVolts") is not None
            else ""
        )
        steps.append({
            "stage": "POWER_RAIL_CHECK",
            "target": f"{rail['net']} ({rail['headerPin']})",
            "criterion": f"R_to_GND >= {rail['expectedMinOhmsToGnd']} Ohm{vspec}",
        })
    # Stage 2: Ground Reference Contact Check
    for gnd in manifest["groundReferences"]:
        steps.append({
            "stage": "GND_CONTACT",
            "target": f"{gnd['net']} ({gnd['headerPin']})",
            "criterion": "R_to_GND <= 2.0 Ohm & |V| <= 0.15 V",
        })
    # Stage 3: Debug / Flash Interface Continuity & Isolation Check
    for dbg in manifest["debugInterface"]:
        steps.append({
            "stage": "DEBUG_CONTINUITY",
            "target": f"{dbg['category']}:{dbg['net']} ({dbg['headerPin']})",
            "criterion": "Probe continuity <= 2.0 Ohm & R_to_GND >= 50 Ohm",
        })

    if args.dry_run or not args.probe_csv:
        print(f"[PogoForge HIL] Planned verification steps: {len(steps)}")
        for i, st in enumerate(steps, 1):
            print(f"  {i:02d}. [{st['stage']}] {st['target']} -> {st['criterion']}")
        print_wiring_and_flash(manifest)
        return 0

    failures = []
    measured = {}
    with open(args.probe_csv, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        cols = set(reader.fieldnames or [])
        required = {"net", "ohms_to_gnd", "volts"}
        if not required.issubset(cols):
            print(f"[PogoForge HIL] FAIL: CSV missing required columns {sorted(required - cols)}")
            return 2
        for row in reader:
            net = (row.get("net") or "").strip()
            if not net:
                continue
            try:
                ohms = float(row["ohms_to_gnd"])
                volts = float(row["volts"])
                cont_raw = (row.get("continuity_ohms") or "").strip()
                cont = float(cont_raw) if cont_raw else None
            except (ValueError, TypeError) as exc:
                failures.append(f"PARSE_ERROR: net={net}: {exc}")
                continue
            if not math.isfinite(ohms) or not math.isfinite(volts) or (cont is not None and not math.isfinite(cont)):
                failures.append(f"NON_FINITE_VALUE: net={net} (NaN/Inf measurements are rejected)")
                continue
            if ohms < 0 or (cont is not None and cont < 0):
                failures.append(f"NEGATIVE_RESISTANCE: net={net} ohms={ohms} cont={cont}")
                continue
            measured[net] = {"ohms": ohms, "volts": volts, "cont": cont}

    if not measured:
        print("[PogoForge HIL] FAIL: EMPTY_PROBE_CSV (0 measured rows)")
        return 2

    # Validate every required power rail (short-to-GND AND strict powered voltage window)
    for rail in manifest["powerRails"]:
        net = rail["net"]
        if net not in measured:
            failures.append(f"MISSING_POWER_RAIL: {net} ({rail['headerPin']}) absent from probe CSV")
            continue
        m = measured[net]
        if m["ohms"] < rail["expectedMinOhmsToGnd"]:
            failures.append(f"SHORT_RAIL: {net} R_to_GND={m['ohms']} Ohm < {rail['expectedMinOhmsToGnd']} Ohm")
        vmin = rail.get("expectedMinVolts")
        vmax = rail.get("expectedMaxVolts")
        if args.unpowered:
            if abs(m["volts"]) > 0.25:
                failures.append(f"UNEXPECTED_VOLTAGE_UNPOWERED: {net} V={m['volts']}V (expected |V| <= 0.25V)")
        elif vmin is not None and vmax is not None:
            if m["volts"] < vmin or m["volts"] > vmax:
                failures.append(f"VOLTAGE_OUT_OF_RANGE: {net} V={m['volts']}V outside [{vmin}, {vmax}]V (dead or out-of-spec rail)")

    # Validate ground reference probes
    for gnd in manifest["groundReferences"]:
        net = gnd["net"]
        if net not in measured:
            failures.append(f"MISSING_GND_PROBE: {net} ({gnd['headerPin']}) absent from probe CSV")
            continue
        m = measured[net]
        if m["ohms"] > 2.0:
            failures.append(f"OPEN_GND_PROBE: {net} R_to_GND={m['ohms']} Ohm > 2.0 Ohm")
        if abs(m["volts"]) > 0.15:
            failures.append(f"GND_OFFSET_FAULT: {net} V={m['volts']}V (expected |V| <= 0.15V)")

    # Validate debug / flash interface probes (continuity_ohms is REQUIRED — blank fails!)
    for dbg in manifest["debugInterface"]:
        net = dbg["net"]
        if net not in measured:
            failures.append(f"MISSING_DEBUG_PIN: {net} ({dbg['headerPin']}) absent from probe CSV")
            continue
        m = measured[net]
        if m["ohms"] < 50.0:
            failures.append(f"DEBUG_SHORT_TO_GND: {net} R_to_GND={m['ohms']} Ohm < 50 Ohm")
        if m["cont"] is None:
            failures.append(f"MISSING_DEBUG_CONTINUITY: {net} ({dbg['headerPin']}) continuity_ohms column is required")
        elif m["cont"] > 2.0:
            failures.append(f"DEBUG_OPEN_CONTACT: {net} continuity={m['cont']} Ohm > 2.0 Ohm")

    if failures:
        print("[PogoForge HIL] FAIL:")
        for f in failures:
            print(f"  - {f}")
        return 2
    print(f"[PogoForge HIL] PASS: {len(measured)} measured net(s) passed power-rail, voltage, GND, and debug continuity gates.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
`;

  return {
    bomCsv,
    probeMapCsv,
    testScriptPy: testScript,
    hilManifestJson,
    pressPlate,
  };
}
