import { milToMm, round3 } from '../format/geometry.js';
import type { ParsedPcb } from '../format/types.js';
import { selectGuidePlateThicknessMm, type EmittedFixtureCoreResult } from '../patch/emitter-core.js';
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
  let s = String(v);
  // Strict positive allowlist against spreadsheet formula injection:
  // allow bare numeric literals (+5, -1.2) and simple voltage rail names (+5V, +3V3, -5V);
  // neutralize all other strings starting with =, +, -, @, \t, or \r (e.g. +cmd|..., +1+cmd|..., =SUM()).
  if (
    typeof v === 'string' &&
    /^[=+\-@\t\r]/.test(s) &&
    !/^[+-]?\d+(\.\d+)?$/.test(s) &&
    !/^[+-]\d+(\.\d+)?[Vv]\d*$/.test(s)
  ) {
    s = `'${s}`;
  }
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function sanitizePyDocLine(v: string): string {
  return (
    String(v)
      .replace(/[^A-Za-z0-9_.\-\u4e00-\u9fa5 ]+/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'board'
  );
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

  // 1. Fixture BOM CSV (coherent Z-stackup: 1.2mm FR4 locating cradle seats flush with DUT underside at
  //    Z=workingHeightMm, leaving a standard 1.6mm DUT standing 0.4mm proud above the cradle so the top
  //    press-plate ALWAYS clamps the DUT firmly onto the pogo pins even under +/-10% PCB thickness tolerance!
  //    Fractional working heights (e.g. 13.5 / 15.5 / 24.5 mm) are specified as off-the-shelf standard integer
  //    M3 brass M-F standoffs + M3x0.5mm DIN 988 shim washers.)
  const CRADLE_THICKNESS_MM = selectGuidePlateThicknessMm(dutPcb.stackup?.boardThicknessMm);
  const dutThicknessRaw =
    typeof dutPcb.stackup?.boardThicknessMm === 'number' &&
    Number.isFinite(dutPcb.stackup.boardThicknessMm) &&
    dutPcb.stackup.boardThicknessMm > 0
      ? dutPcb.stackup.boardThicknessMm
      : 1.6;
  const dutNominalMm = Math.abs(dutThicknessRaw - 1.6) <= 0.03 ? 1.6 : round3(dutThicknessRaw);
  const dutProudMm =
    Math.abs(dutThicknessRaw - 1.6) <= 0.03 ? 0.4 : round3(Math.max(0, dutThicknessRaw - CRADLE_THICKNESS_MM));
  const dutDesc = dutNominalMm === 1.6 ? 'standard 1.6mm DUT' : `${dutNominalMm}mm DUT`;
  const cradleLabel = CRADLE_THICKNESS_MM.toFixed(1);
  const standoffTargetMm = spec.supportPostHeightMm; // Exact target Z working height (e.g. 13.5 / 15.5 / 24.5 mm)
  const standoffIntMm = Math.floor(standoffTargetMm);
  const standoffShimMm = round3(standoffTargetMm - standoffIntMm);
  const hasShim = standoffShimMm >= 0.05;
  const studLenMm = Math.ceil(CRADLE_THICKNESS_MM + pressPlate.stats.thicknessMm + 6.4); // cradle + 3–4mm press-plate + M3 nut engagement (~11–12 mm)
  const crownProbes = plan.probes.filter((p) => p.recommendedTip === spec.pogoCrownPart);
  const spearProbes = plan.probes.filter((p) => p.recommendedTip !== spec.pogoCrownPart);

  const carrierCostTierNote =
    layout.layerCount <= 2 && layout.fitsJlc100x100Cap
      ? '2L <=100x100mm ¥5/Free-Coupon Tier'
      : layout.layerCount === 4 && layout.fitsJlc100x100Cap
        ? '4L <=100x100mm Economy Tier'
        : 'Standard Paid Tier';
  const cradleCostTierNote = layout.fitsJlc100x100Cap
    ? '2L <=100x100mm ¥5/Free-Coupon Tier'
    : 'Standard Paid Tier';

  const bomRows: Array<Array<string | number>> = [
    ['Item', 'Procurement_Channel', 'Category', 'Part', 'MPN_or_Spec', 'Quantity', 'Designators', 'Notes'],
    [
      1,
      'JLCPCB_PCB_FAB',
      'PCB',
      `Carrier PCB (${layout.layerCount}L FR4 1.6mm, ${layout.carrierWidthMm}x${layout.carrierHeightMm}mm)`,
      `JLCPCB-PCB-${layout.layerCount}L-1.6MM`,
      1,
      'PCB1',
      `${carrierCostTierNote} (${layout.layerCount}L FR4 1.6mm pogo carrier)`,
    ],
    [
      2,
      'JLCPCB_PCB_FAB',
      'PCB',
      `FR4 Locating Cradle (${emitted.guidePlateStats.cavityShape}, 0-Cu ${cradleLabel}mm FR4, ${layout.carrierWidthMm}x${layout.carrierHeightMm}mm)`,
      `JLCPCB-PCB-0CU-${cradleLabel}MM`,
      1,
      'PCB2',
      `0-copper ${cradleLabel}mm FR4 locating cradle (add note "mechanical jig, no copper" in JLCPCB order); leaves ${dutDesc} standing ${dutProudMm}mm proud for positive clamping; ${cradleCostTierNote}; +0.20mm CNC slip fit, ${emitted.guidePlateStats.dogboneCornerCount}x Ø2.0mm dogbones (min throat ${emitted.guidePlateStats.minDogboneThroatMm}mm), cavity ${emitted.guidePlateStats.cavityWidthMm}x${emitted.guidePlateStats.cavityHeightMm}mm`,
    ],
    [
      3,
      'THT_HAND_SOLDER',
      'Pogo Receptacle',
      `${spec.receptaclePart} Spring Probe Receptacle`,
      spec.receptacleSku,
      layout.probes.length,
      layout.probes.map((p) => p.probeRef).join(' '),
      `Hand-soldered into PCB1 (Drill ${spec.drillMm}mm / Pad ${spec.padDiameterMm}mm)`,
    ],
  ];

  let itemNo = 4;
  if (crownProbes.length > 0) {
    bomRows.push([
      itemNo++,
      'THT_HAND_SOLDER',
      'Spring Pogo Pin (Crown)',
      `${spec.pogoCrownPart} Crown/Serrated Tip Probe`,
      spec.pogoCrownSku,
      crownProbes.length,
      crownProbes.map((p) => p.probeRef).join(' '),
      `Slips into soldered ${spec.receptaclePart} receptacles; crown tip seats on THT annular rings without plunging into unpopulated barrels (${spec.springForceG}g/pin)`,
    ]);
  }
  if (spearProbes.length > 0) {
    bomRows.push([
      itemNo++,
      'THT_HAND_SOLDER',
      'Spring Pogo Pin (Conical)',
      `${spec.pogoPart} Conical/Spear Tip Probe`,
      spec.pogoSku,
      spearProbes.length,
      spearProbes.map((p) => p.probeRef).join(' '),
      `Slips into soldered ${spec.receptaclePart} receptacles; flat/via probe tip, min pitch ${spec.minPitchMm}mm (${spec.springForceG}g/pin)`,
    ]);
  }

  for (const h of layout.headers) {
    bomRows.push([
      itemNo++,
      'THT_HAND_SOLDER',
      'Breakout Header',
      `2.54mm 1x${h.pinCount}P Male Pin Header`,
      `MPN:PZ254V-11-${String(h.pinCount).padStart(2, '0')}P`,
      1,
      h.headerRef,
      `${h.edge} edge breakout; 2.54mm Pitch Male Pin Header, e.g. LCSC C124375/C492401 family, hand-solder or THT (or cut from 1x40P breakaway strip)`,
    ]);
  }

  bomRows.push([
    itemNo++,
    'MECH_FASTENER',
    'Mechanical Standoff',
    hasShim
      ? `M3x${standoffIntMm}mm + ${studLenMm}mm Brass Hex Standoff (M-F) + M3x${standoffShimMm}mm Washer (${standoffTargetMm}mm effective)`
      : `M3x${standoffIntMm}mm + ${studLenMm}mm Brass Hex Standoff (M-F)`,
    hasShim
      ? `M3x${standoffIntMm}mm-MF${studLenMm} + ${standoffShimMm}mm shim`
      : `M3x${standoffIntMm}mm-MF${studLenMm}-BRASS`,
    4,
    'MH1 MH2 MH3 MH4',
    hasShim
      ? `Female bottom bolts to carrier PCB (Z=0); standard off-the-shelf M3x${standoffIntMm}mm brass standoff + 1x M3x${standoffShimMm}mm shim washer hits exact ${standoffTargetMm}mm Z-stackup (aligns ${cradleLabel}mm FR4 cradle flush with DUT underside at Z=${spec.workingHeightMm}mm so ${dutNominalMm}mm DUT stands ${dutProudMm}mm proud for positive clamping); ${studLenMm}mm M3 male stud passes through ${cradleLabel}mm cradle + ${pressPlate.stats.thicknessMm}mm press-plate`
      : `Female bottom bolts to carrier PCB (Z=0); ${standoffIntMm}mm body aligns ${cradleLabel}mm FR4 locating cradle flush with DUT underside at Z=${spec.workingHeightMm}mm (${dutNominalMm}mm DUT stands ${dutProudMm}mm proud for positive clamping); ${studLenMm}mm M3 male stud passes through ${cradleLabel}mm cradle + ${pressPlate.stats.thicknessMm}mm press-plate`,
  ]);
  if (hasShim) {
    bomRows.push([
      itemNo++,
      'MECH_FASTENER',
      'Mechanical Shim',
      `M3x${standoffShimMm}mm Stainless/Nylon Flat Shim Washer`,
      `DIN988-M3x${standoffShimMm}mm-SHIM`,
      4 + plan.supportPosts.length,
      plan.supportPosts.length > 0
        ? `MH1..MH4 + ${plan.supportPosts.map((s) => s.id).join(' ')}`
        : 'MH1 MH2 MH3 MH4',
      `Off-the-shelf ${standoffShimMm}mm shim washer stacked onto standard M3x${standoffIntMm}mm standoffs${plan.supportPosts.length > 0 ? ' and interior support posts' : ''} to achieve exact ${standoffTargetMm}mm working height`,
    ]);
  }
  bomRows.push([
    itemNo++,
    'MECH_FASTENER',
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
      'MECH_FASTENER',
      'Anti-Bow Support',
      hasShim
        ? `M3x${standoffIntMm}mm Nylon/Delrin Insulated Support Post (F-End) + M3x${standoffShimMm}mm Washer (${standoffTargetMm}mm effective)`
        : `M3x${standoffIntMm}mm Nylon/Delrin Insulated Support Post (F-End)`,
      hasShim ? `M3x${standoffIntMm}mm-NYLON + ${standoffShimMm}mm shim` : `M3x${standoffIntMm}mm-NYLON`,
      plan.supportPosts.length,
      plan.supportPosts.map((s) => s.id).join(' '),
      `Mounts to carrier PCB underside via M3x6mm screws${hasShim ? ` (+ 1x M3x${standoffShimMm}mm shim washer)` : ''} and rises through open ${cradleLabel}mm cradle cavity to back DUT underside (${spec.workingHeightMm}mm working height); IPC-9704 anti-deflection backing`,
    ]);
  }
  if (layout.probes.length > 0) {
    const reqClampKgf = round3(Math.max(1.5, plan.mechanics.totalSpringForceKgf * 2));
    const isHighForce = plan.mechanics.totalSpringForceKgf > 3.0;
    bomRows.push([
      itemNo++,
      'MECH_CNC_3D_PRINT',
      'Top Press-Plate',
      `Top Hold-Down Press-Plate (${pressPlate.stats.thicknessMm}mm ${pressPlate.stats.material}, ${pressPlate.stats.widthMm}x${pressPlate.stats.heightMm}mm)`,
      'CAD:top_press_plate.dxf/.stl/.scad',
      1,
      'PLATE1',
      `Laser-cut / CNC / 3D-print from included top_press_plate.dxf/.stl/.scad (watertight manifold, drilled Ø${pressPlate.stats.mountingHoleDiameterMm}mm to MH1..MH4); positively clamps ${dutNominalMm}mm DUT standing ${dutProudMm}mm proud of ${cradleLabel}mm FR4 cradle, counters ${plan.mechanics.totalSpringForceKgf} kgf spring ejection force (>=2x safety margin: ${reqClampKgf} kgf)`,
    ]);
    bomRows.push([
      itemNo++,
      'MECH_FASTENER',
      'Hold-Down Clamp',
      isHighForce ? 'M3 Stainless Wing-Nuts (DIN 315)' : 'M3 Nylon Knurled Thumb-Nuts',
      isHighForce ? 'DIN315-M3-WINGNUT-SS' : 'GENERIC-M3-THUMBNUT-NYLON',
      4,
      'MH1..MH4 (Top Studs)',
      `Threads directly onto the 4x protruding ${studLenMm}mm M3 male studs of MH1..MH4 above PLATE1 — zero hole conflict, secures >=${reqClampKgf} kgf clamping load`,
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

  // Derive concrete, ready-to-run flashing commands matching detected debug interface & MCU target
  const hasSwd = debugPins.some((d) => /SWDIO|SWCLK/i.test(d.net));
  const hasUart = debugPins.some((d) => d.category === 'UART_DEBUG');
  const mcuCorpus = [
    projectName,
    dutPcb.pcbTitle,
    ...dutPcb.components.map((c) => `${c.deviceTitle} ${c.value} ${c.manufacturerPart}`),
  ].join(' ');
  const isRenesasRa = /\b(?:RA[246][A-Z0-9]*|R7FA[0-9A-Z]+)\b/i.test(mcuCorpus);
  const isEsp =
    /\bESP(?:32|8266)[A-Z0-9_-]*\b/i.test(mcuCorpus) ||
    debugPins.some((d) => /\bIO0\b|\bEN\b/i.test(d.net));

  let openOcdTargetCfg = 'target/<YOUR_MCU>.cfg';
  let openOcdTargetNote =
    'Replace target/<YOUR_MCU>.cfg with your MCU OpenOCD target script (e.g. target/stm32f4x.cfg, target/rp2040.cfg, target/renesas_ra.cfg) before flashing';
  if (/\bSTM32F4[0-9A-Z]*/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/stm32f4x.cfg';
    openOcdTargetNote = 'Auto-detected STM32F4 MCU target via CMSIS-DAP SWD; verify firmware.elf path before flashing';
  } else if (/\bSTM32F1[0-9A-Z]*/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/stm32f1x.cfg';
    openOcdTargetNote = 'Auto-detected STM32F1 MCU target via CMSIS-DAP SWD; verify firmware.elf path before flashing';
  } else if (/\bSTM32G0[0-9A-Z]*/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/stm32g0x.cfg';
    openOcdTargetNote = 'Auto-detected STM32G0 MCU target via CMSIS-DAP SWD; verify firmware.elf path before flashing';
  } else if (/\bSTM32G4[0-9A-Z]*/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/stm32g4x.cfg';
    openOcdTargetNote = 'Auto-detected STM32G4 MCU target via CMSIS-DAP SWD; verify firmware.elf path before flashing';
  } else if (/\bSTM32H7[0-9A-Z]*/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/stm32h7x.cfg';
    openOcdTargetNote = 'Auto-detected STM32H7 MCU target via CMSIS-DAP SWD; verify firmware.elf path before flashing';
  } else if (/\bRP2040\b/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/rp2040.cfg';
    openOcdTargetNote = 'Auto-detected RP2040 MCU target via CMSIS-DAP/Picoprobe SWD';
  } else if (/\bRP2350\b/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/rp2350.cfg';
    openOcdTargetNote = 'Auto-detected RP2350 MCU target via CMSIS-DAP/Picoprobe SWD';
  } else if (/\bNRF52[0-9A-Z]*/i.test(mcuCorpus)) {
    openOcdTargetCfg = 'target/nrf52.cfg';
    openOcdTargetNote = 'Auto-detected nRF52 MCU target via CMSIS-DAP SWD';
  } else if (isRenesasRa) {
    openOcdTargetCfg = 'target/renesas_ra.cfg';
    openOcdTargetNote =
      'Auto-detected Renesas RA MCU target (requires OpenOCD >=0.12 with target/renesas_ra.cfg, or use pyOCD pack above)';
  }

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
      command: `openocd -f interface/cmsis-dap.cfg -c "transport select swd" -f ${openOcdTargetCfg} -c "adapter speed 1000" -c "init; targets; program firmware.elf verify reset exit"`,
      notes: openOcdTargetNote,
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
    guidePlateThicknessMm: CRADLE_THICKNESS_MM,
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
  const safePyProject = sanitizePyDocLine(projectName);
  const safePyPcbTitle = sanitizePyDocLine(dutPcb.pcbTitle);
  const testScript = `#!/usr/bin/env python3
"""
PogoForge Automated Bring-Up & ICT Continuity/Voltage/Flash Verification Harness
Project: ${safePyProject} (${plan.profile} / ${spec.series})
Generated deterministically from ${safePyPcbTitle} (SHA-256: ${dutPcb.sha256.slice(0, 12)})

Usage:
  python3 fixture_test.py --dry-run                             # Validate manifest, print wiring & flash commands
  python3 fixture_test.py --flash-cmd                           # Print ready-to-run OpenOCD / pyOCD / esptool commands
  python3 fixture_test.py --probe-csv <file>                    # Powered gate: ohms, voltage windows & debug continuity
  python3 fixture_test.py --probe-csv <file> --unpowered        # Unpowered pre-power-on gate (ohms + continuity + |V|<=0.25V)
  python3 fixture_test.py --probe-csv <file> --run-flash        # Run powered gate and flash DUT on PASS via subprocess.run
"""
import argparse
import csv
import json
import math
import pathlib
import shlex
import subprocess
import sys
from typing import Optional

MANIFEST_PATH = pathlib.Path(__file__).with_name("hil_manifest.json")

def print_wiring_and_flash(manifest: dict) -> None:
    safety = manifest.get("pinoutSafety", {})
    print("[PogoForge HIL] Breakout Header Pinout & Safety:")
    print(f"  HV-adjacent-to-logic: {safety.get('highVoltageAdjacentToLogic', False)} | GND Guard: {safety.get('gndGuardPresent', False)}")
    if safety.get("swdContiguousBlock"):
        print("  SWD/Reset Block:", " | ".join(safety["swdContiguousBlock"]))
    for g in manifest.get("groundReferences", []):
        print(f"  GND Ref: {g['probe']} {g['net']} -> {g['headerPin']}")
    for r in manifest.get("powerRails", []):
        vtxt = (
            f" [{r['expectedMinVolts']}..{r['expectedMaxVolts']}V]"
            if r.get("expectedMinVolts") is not None
            else ""
        )
        print(f"  Power  : {r['probe']} {r['net']} -> {r['headerPin']}{vtxt}")
    cmds = manifest.get("recommendedFlashCommands", [])
    if cmds:
        print("[PogoForge HIL] Recommended Flash Commands (run ONLY after Stage 1 passes):")
        for c in cmds:
            print(f"  [{c['tool']}] {c['command']}")
            print(f"           # {c['notes']}")

def run_flash_command(manifest: dict, preferred_tool: Optional[str] = None) -> int:
    cmds = manifest.get("recommendedFlashCommands", [])
    if not cmds:
        print("[PogoForge HIL] FAIL: No recommendedFlashCommands defined in hil_manifest.json")
        return 2
    selected = None
    if preferred_tool:
        for c in cmds:
            if str(c.get("tool", "")).lower() == preferred_tool.lower():
                selected = c
                break
        if selected is None:
            avail = ", ".join(str(c.get("tool", "")) for c in cmds)
            print(f"[PogoForge HIL] FAIL: Requested --flash-tool '{preferred_tool}' not found (available: {avail})")
            return 2
    else:
        selected = cmds[0]
    cmd_str = str(selected.get("command", "")).strip()
    if not cmd_str or "<YOUR_MCU>" in cmd_str:
        print(f"[PogoForge HIL] FAIL: Refusing to execute placeholder flash command; set target/<mcu>.cfg first: {cmd_str}")
        return 2
    argv = shlex.split(cmd_str)
    print(f"[PogoForge HIL] Executing [{selected.get('tool', 'flash')}]: {cmd_str}")
    try:
        proc = subprocess.run(argv, check=False)
    except FileNotFoundError as exc:
        print(f"[PogoForge HIL] FAIL: Flash binary '{argv[0]}' not found on PATH: {exc}")
        return 2
    if proc.returncode != 0:
        print(f"[PogoForge HIL] FAIL: Flash command exited with code {proc.returncode}")
        return proc.returncode
    print(f"[PogoForge HIL] PASS: Flash command [{selected.get('tool', 'flash')}] succeeded (exit 0).")
    return 0

def main() -> int:
    parser = argparse.ArgumentParser(description="PogoForge Bring-Up / ICT Test Runner")
    parser.add_argument("--dry-run", action="store_true", help="Print test plan, wiring & flash commands (no subprocess execution)")
    parser.add_argument("--flash-cmd", action="store_true", help="Print wiring & OpenOCD/pyOCD/esptool commands")
    parser.add_argument("--probe-csv", type=str, help="CSV keyed by probe_ref (preferred: TP1,TP2,...) and/or net, with ohms_to_gnd,volts,continuity_ohms")
    parser.add_argument("--unpowered", action="store_true", help="Run pre-power-on short/continuity check (expects |V| <= 0.25V)")
    parser.add_argument("--run-flash", action="store_true", help="Execute recommended flash command via subprocess.run after powered --probe-csv gate passes (or with --force-flash)")
    parser.add_argument("--flash-tool", type=str, default=None, help="Select specific flash tool from hil_manifest.json (e.g. pyocd, openocd, esptool) for --run-flash")
    parser.add_argument("--force-flash", action="store_true", help="Bench override: allow --run-flash without prior --probe-csv electrical gate")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    print(f"[PogoForge HIL] Project={manifest['projectName']} Profile={manifest['profile']} Side={manifest['selectedSide']}")
    print(f"[PogoForge HIL] CAD Mirror Residual={manifest['mirrorResidualMaxMm']} mm | Pogo={manifest['pogoSeries']}")

    if args.flash_cmd and not args.run_flash:
        print_wiring_and_flash(manifest)
        return 0

    steps = []
    # Stage 1: Power-Rail Short-to-GND & Powered Voltage Window Check (keyed per probe_ref)
    for rail in manifest["powerRails"]:
        vspec = (
            f" & V in [{rail['expectedMinVolts']}, {rail['expectedMaxVolts']}]V when powered"
            if rail.get("expectedMinVolts") is not None
            else ""
        )
        steps.append({
            "probe_ref": rail["probe"],
            "stage": "POWER_RAIL_CHECK",
            "target": f"{rail['probe']} {rail['net']} ({rail['headerPin']})",
            "criterion": f"R_to_GND >= {rail['expectedMinOhmsToGnd']} Ohm{vspec}",
        })
    # Stage 2: Ground Reference Contact Check (keyed per probe_ref)
    for gnd in manifest["groundReferences"]:
        steps.append({
            "probe_ref": gnd["probe"],
            "stage": "GND_CONTACT",
            "target": f"{gnd['probe']} {gnd['net']} ({gnd['headerPin']})",
            "criterion": "R_to_GND <= 2.0 Ohm & |V| <= 0.15 V",
        })
    # Stage 3: Debug / Flash Interface Continuity & Isolation Check (keyed per probe_ref)
    for dbg in manifest["debugInterface"]:
        steps.append({
            "probe_ref": dbg["probe"],
            "stage": "DEBUG_CONTINUITY",
            "target": f"{dbg['probe']} {dbg['category']}:{dbg['net']} ({dbg['headerPin']})",
            "criterion": "Probe continuity <= 2.0 Ohm & R_to_GND >= 50 Ohm",
        })

    if args.dry_run:
        print(f"[PogoForge HIL] Planned verification steps: {len(steps)}")
        for i, st in enumerate(steps, 1):
            print(f"  {i:02d}. [{st['stage']}] {st['target']} -> {st['criterion']}")
        print_wiring_and_flash(manifest)
        if args.run_flash:
            print("[PogoForge HIL] DRY-RUN: --run-flash suppressed (no subprocess executed).")
        return 0

    if not args.probe_csv:
        if args.run_flash:
            if not args.force_flash:
                print("[PogoForge HIL] FAIL: Refusing --run-flash without prior powered --probe-csv gate pass (pass --probe-csv <file> or explicit --force-flash).")
                return 2
            return run_flash_command(manifest, args.flash_tool)
        print(f"[PogoForge HIL] Planned verification steps: {len(steps)}")
        for i, st in enumerate(steps, 1):
            print(f"  {i:02d}. [{st['stage']}] {st['target']} -> {st['criterion']}")
        print_wiring_and_flash(manifest)
        return 0

    failures = []
    measured_by_probe = {}
    measured_by_net = {}
    parsed_rows = 0
    with open(args.probe_csv, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        cols = set(reader.fieldnames or [])
        has_probe_col = bool({"probe_ref", "probe"} & cols)
        has_net_col = bool({"net", "net_name"} & cols)
        missing_cols = sorted({"ohms_to_gnd", "volts"} - cols)
        if missing_cols or (not has_probe_col and not has_net_col):
            need = list(missing_cols)
            if not has_probe_col and not has_net_col:
                need.append("probe_ref|net")
            print(f"[PogoForge HIL] FAIL: CSV missing required columns {need}")
            return 2
        for row_idx, row in enumerate(reader, 2):
            probe_ref = (row.get("probe_ref") or row.get("probe") or "").strip()
            net = (row.get("net") or row.get("net_name") or "").strip()
            if not probe_ref and not net:
                continue
            label = probe_ref or net
            try:
                ohms = float(row["ohms_to_gnd"])
                volts = float(row["volts"])
                cont_raw = (row.get("continuity_ohms") or "").strip()
                cont = float(cont_raw) if cont_raw else None
            except (ValueError, TypeError) as exc:
                failures.append(f"PARSE_ERROR: row={row_idx} target={label}: {exc}")
                continue
            if not math.isfinite(ohms) or not math.isfinite(volts) or (cont is not None and not math.isfinite(cont)):
                failures.append(f"NON_FINITE_VALUE: row={row_idx} target={label} (NaN/Inf measurements are rejected)")
                continue
            if ohms < 0 or (cont is not None and cont < 0):
                failures.append(f"NEGATIVE_RESISTANCE: row={row_idx} target={label} ohms={ohms} cont={cont}")
                continue
            rec = {"probe_ref": probe_ref, "net": net, "ohms": ohms, "volts": volts, "cont": cont, "row": row_idx}
            parsed_rows += 1
            if probe_ref:
                if probe_ref in measured_by_probe:
                    failures.append(f"DUPLICATE_PROBE_REF: {probe_ref} appears multiple times in probe CSV (row {row_idx})")
                else:
                    measured_by_probe[probe_ref] = rec
            if net:
                measured_by_net.setdefault(net, []).append(rec)

    if parsed_rows == 0 and not failures:
        print("[PogoForge HIL] FAIL: EMPTY_PROBE_CSV (0 measured rows)")
        return 2

    manifest_net_counts = {}
    for grp in ("powerRails", "groundReferences", "debugInterface"):
        for it in manifest.get(grp, []):
            manifest_net_counts[it["net"]] = manifest_net_counts.get(it["net"], 0) + 1

    net_cursor = {}
    evaluated_by_probe = {}

    def resolve_records(item: dict) -> list:
        probe_ref = item["probe"]
        net = item["net"]
        if probe_ref in measured_by_probe:
            rec = measured_by_probe[probe_ref]
            if rec["net"] and rec["net"] != net:
                failures.append(f"PROBE_NET_MISMATCH: {probe_ref} expected net={net}, CSV has net={rec['net']}")
                return []
            evaluated_by_probe[probe_ref] = rec
            return [rec]
        # Backwards-compatible fallback: CSV rows keyed by net/net_name without probe_ref
        net_rows = [r for r in measured_by_net.get(net, []) if not r["probe_ref"]]
        if not net_rows:
            return []
        idx = net_cursor.get(net, 0)
        net_cursor[net] = idx + 1
        if idx + 1 == manifest_net_counts.get(net, 1) and len(net_rows) > idx + 1:
            evaluated_by_probe[probe_ref] = net_rows[idx]
            return net_rows[idx:]
        rec = net_rows[idx] if idx < len(net_rows) else net_rows[-1]
        evaluated_by_probe[probe_ref] = rec
        return [rec]

    # Validate every required power rail (keyed by probe_ref; short-to-GND AND strict powered voltage window)
    for rail in manifest["powerRails"]:
        probe_ref = rail["probe"]
        net = rail["net"]
        recs = resolve_records(rail)
        if not recs:
            failures.append(f"MISSING_POWER_RAIL: {probe_ref}/{net} ({rail['headerPin']}) absent from probe CSV")
            continue
        vmin = rail.get("expectedMinVolts")
        vmax = rail.get("expectedMaxVolts")
        for m in recs:
            if m["ohms"] < rail["expectedMinOhmsToGnd"]:
                failures.append(f"SHORT_RAIL: {probe_ref}/{net} R_to_GND={m['ohms']} Ohm < {rail['expectedMinOhmsToGnd']} Ohm")
            if args.unpowered:
                if abs(m["volts"]) > 0.25:
                    failures.append(f"UNEXPECTED_VOLTAGE_UNPOWERED: {probe_ref}/{net} V={m['volts']}V (expected |V| <= 0.25V)")
            elif vmin is not None and vmax is not None:
                if m["volts"] < vmin or m["volts"] > vmax:
                    failures.append(f"VOLTAGE_OUT_OF_RANGE: {probe_ref}/{net} V={m['volts']}V outside [{vmin}, {vmax}]V (dead or out-of-spec rail)")

    # Validate ground reference probes (keyed by probe_ref so duplicate GND probes never overwrite each other)
    for gnd in manifest["groundReferences"]:
        probe_ref = gnd["probe"]
        net = gnd["net"]
        recs = resolve_records(gnd)
        if not recs:
            failures.append(f"MISSING_GND_PROBE: {probe_ref}/{net} ({gnd['headerPin']}) absent from probe CSV")
            continue
        for m in recs:
            if m["ohms"] > 2.0:
                failures.append(f"OPEN_GND_PROBE: {probe_ref}/{net} R_to_GND={m['ohms']} Ohm > 2.0 Ohm")
            if abs(m["volts"]) > 0.15:
                failures.append(f"GND_OFFSET_FAULT: {probe_ref}/{net} V={m['volts']}V (expected |V| <= 0.15V)")

    # Validate debug / flash interface probes (keyed by probe_ref; continuity_ohms is REQUIRED — blank fails!)
    for dbg in manifest["debugInterface"]:
        probe_ref = dbg["probe"]
        net = dbg["net"]
        recs = resolve_records(dbg)
        if not recs:
            failures.append(f"MISSING_DEBUG_PIN: {probe_ref}/{net} ({dbg['headerPin']}) absent from probe CSV")
            continue
        for m in recs:
            if m["ohms"] < 50.0:
                failures.append(f"DEBUG_SHORT_TO_GND: {probe_ref}/{net} R_to_GND={m['ohms']} Ohm < 50 Ohm")
            if m["cont"] is None:
                failures.append(f"MISSING_DEBUG_CONTINUITY: {probe_ref}/{net} ({dbg['headerPin']}) continuity_ohms column is required")
            elif m["cont"] > 2.0:
                failures.append(f"DEBUG_OPEN_CONTACT: {probe_ref}/{net} continuity={m['cont']} Ohm > 2.0 Ohm")

    if failures:
        print("[PogoForge HIL] FAIL:")
        for f in failures:
            print(f"  - {f}")
        return 2
    print(f"[PogoForge HIL] PASS: {len(evaluated_by_probe)} probe(s) passed power-rail, voltage, GND, and debug continuity gates.")
    if args.run_flash:
        if args.unpowered:
            print("[PogoForge HIL] FAIL: Refusing --run-flash in --unpowered mode (power DUT and run powered --probe-csv gate first).")
            return 2
        return run_flash_command(manifest, args.flash_tool)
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
