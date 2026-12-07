#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  forgeFixture,
  loadProject,
  planFixture,
  verifyFixture,
  type DftProfile,
  type PogoSeries,
  type ProbeSideOption,
} from '../index.js';

function printHelp(): void {
  console.log(`PogoForge 2.0 (探针工坊) — JLCEDA Pro (.eprj3) DFT & 1:1 Pogo-Pin Fixture Compiler

Usage:
  pogoforge info   <dut.eprj3|dir|file.epcb2> [--pcb <name>] [--json]
  pogoforge plan   <dut.eprj3|dir|file.epcb2> [options]
  pogoforge forge  <dut.eprj3|dir|file.epcb2> --out <dir> [options]
  pogoforge verify <fixture-dir> [--dut <dut.eprj3>] [--min-pitch <mm>] [--json]

Options:
  --profile <bringup|ict>       Probe profile (default: bringup)
  --side <auto|bottom|top|dual> Probed board side (default: auto)
  --pogo <P50|P75|P100>         Pogo pin series (default: P75)
  --pcb <name>                  Select specific .epcb2 when project has multiple PCBs
  --out <dir>                   Output directory for forged 2-board .eprj3 + BOM + SVG + scripts
  --max-probes <N>              Cap maximum selected probes
  --allow-smd-pads              Opt-in override allowing populated SMD fillet probing (banned by default)
  --untent-vias                 Opt-in fab-assist mode allowing solder-mask tented vias
  --patch-dut                   Emit POURED-safe opt-in via-untent DUT copy alongside carrier
  --heights <file.json>         JSON map of component Z-height overrides (mm)
  --highspeed <file.json>       JSON map of high-speed net stub limits (mm)
  --json                        Emit machine-readable JSON output

Exit Codes:
  0  Success / verification passed
  2  Verification, DRC, or fixture constraint gate failed
  3  Fatal input / malformed .eprj3/.epcb2 parse error
`);
}

interface ParsedArgs {
  cmd: string;
  target: string;
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const rest = argv.slice(2);
  const cmd = rest[0] ?? '--help';
  const flags: Record<string, string | boolean> = {};
  let target = '';
  for (let i = 1; i < rest.length; i++) {
    const tok = rest[i]!;
    if (tok.startsWith('--')) {
      const key = tok.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else if (!target) {
      target = tok;
    }
  }
  return { cmd, target, flags };
}

function loadJsonFile<T>(filePath: string | boolean | undefined): T | undefined {
  if (typeof filePath !== 'string') return undefined;
  return JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8')) as T;
}

function main(): number {
  const { cmd, target, flags } = parseArgs(process.argv);
  const asJson = Boolean(flags.json);

  if (cmd === '--help' || cmd === '-h' || cmd === 'help' || !target) {
    printHelp();
    return cmd === '--help' || cmd === '-h' || cmd === 'help' ? 0 : 3;
  }

  try {
    if (cmd === 'info') {
      const proj = loadProject(target, typeof flags.pcb === 'string' ? flags.pcb : undefined);
      const summary = {
        ok: true,
        projectName: proj.projectName,
        manifestPath: proj.manifestPath,
        pcbs: proj.pcbs.map((p) => ({
          title: p.pcbTitle,
          file: p.pcbFilePath,
          sha256: p.sha256,
          pouredSha256: p.pouredSha256,
          components: p.components.length,
          pads: p.pads.length,
          npthHoles: p.npthHoles.length,
          vias: p.vias.length,
          tracks: p.tracks.length,
          nets: p.nets.size,
          activeCopperLayers: p.stackup.activeCopperLayers,
          assumedStackup: p.stackup.assumedProfile,
          malformedLines: p.malformedLines.length,
        })),
      };
      console.log(JSON.stringify(summary, null, 2));
      return 0;
    }

    const profile = (typeof flags.profile === 'string' ? flags.profile : 'bringup') as DftProfile;
    const side = (typeof flags.side === 'string' ? flags.side : 'auto') as ProbeSideOption;
    const pogo = (typeof flags.pogo === 'string' ? flags.pogo.toUpperCase() : 'P75') as PogoSeries;

    if (cmd === 'plan') {
      const res = planFixture({
        inputPath: target,
        pcbSelector: typeof flags.pcb === 'string' ? flags.pcb : undefined,
        profile,
        side,
        pogo,
        maxProbes: typeof flags['max-probes'] === 'string' ? Number(flags['max-probes']) : undefined,
        allowSmdPads: Boolean(flags['allow-smd-pads']),
        untentVias: Boolean(flags['untent-vias']),
        heightOverrides: loadJsonFile(flags.heights),
        highSpeedOverrides: loadJsonFile(flags.highspeed),
      });
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`[PogoForge 2.0 PLAN] ${res.projectName} (${res.pcbTitle}) | ${res.boardSizeMm.width}x${res.boardSizeMm.height} mm`);
        console.log(`  Profile: ${res.plan.profile} | Side: ${res.plan.selectedSide} (req: ${res.plan.requestedSide}) | Pogo: ${res.plan.pogoSpec.series}`);
        console.log(`  Coverage: ${res.plan.probedNetsCount}/${res.plan.targetNetsCount} nets (${res.plan.coveragePct}%) | Infeasible: ${res.plan.infeasible.length}`);
        console.log(`  Force: ${res.plan.mechanics.totalSpringForceKgf} kgf | Centroid Drift: ${res.plan.mechanics.centroidDriftMm} mm (${res.plan.mechanics.centroidDriftPct}%) | Support Posts: ${res.plan.supportPosts.length}`);
        console.log(`  Bridge: ${res.bridge.mode} (${res.bridge.reason})`);
        for (const w of res.plan.warnings) console.log(`  [WARN] ${w}`);
      }
      return 0;
    }

    if (cmd === 'forge') {
      const outDir =
        typeof flags.out === 'string'
          ? flags.out
          : path.resolve(process.cwd(), 'out', `${path.basename(target, path.extname(target))}-${profile}`);
      const res = forgeFixture({
        inputPath: target,
        pcbSelector: typeof flags.pcb === 'string' ? flags.pcb : undefined,
        outputDir: outDir,
        profile,
        side,
        pogo,
        maxProbes: typeof flags['max-probes'] === 'string' ? Number(flags['max-probes']) : undefined,
        allowSmdPads: Boolean(flags['allow-smd-pads']),
        untentVias: Boolean(flags['untent-vias']),
        patchDut: Boolean(flags['patch-dut']),
        heightOverrides: loadJsonFile(flags.heights),
        highSpeedOverrides: loadJsonFile(flags.highspeed),
      });
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`[PogoForge 2.0 FORGE] ${res.ok ? 'PASS' : 'FAIL'} — ${res.projectName} (${res.plan.profile}/${res.plan.pogoSpec.series})`);
        console.log(`  2-Board .eprj3: ${res.emitted.manifestPath}`);
        console.log(`  Carrier PCB (${res.layout.layerCount}L): ${res.layout.carrierWidthMm}x${res.layout.carrierHeightMm} mm | JLCPCB <=100x100: ${res.layout.fitsJlc100x100Cap}`);
        console.log(`  FR4 Locating Plate: cavity ${res.emitted.guidePlateStats.cavityWidthMm}x${res.emitted.guidePlateStats.cavityHeightMm} mm (+${res.emitted.guidePlateStats.slipFitMm}mm slip, D${res.emitted.guidePlateStats.dogboneDiameterMm}mm dogbones)`);
        console.log(`  Probes: ${res.plan.probedNetsCount}/${res.plan.targetNetsCount} (${res.plan.coveragePct}%) | Routed: ${res.layout.routedNets.length} | Unrouted: ${res.layout.unroutedNets.length}`);
        console.log(`  Disk Round-Trip CAD Residual: ${res.verification.roundTripMaxResidualMm.toFixed(3)} mm | DUT POURED Locked: ${res.verification.dutPouredLocked}`);
        console.log(`  Dual-Gate Validate: carrier=${res.verification.carrierGate.ok} (err=${res.verification.carrierGate.summary.totalErrors}), guide=${res.verification.guidePlateGate.ok} (err=${res.verification.guidePlateGate.summary.totalErrors})`);
        console.log(`  BOM: ${res.artifacts.bomCsvPath}`);
        console.log(`  HIL Script: ${res.artifacts.testScriptPath}`);
        console.log(`  Microscope HTML: ${res.viewerHtmlPath}`);
      }
      return res.ok ? 0 : 2;
    }

    if (cmd === 'verify') {
      const res = verifyFixture(target, {
        dutPath: typeof flags.dut === 'string' ? flags.dut : undefined,
        minPitchMm: typeof flags['min-pitch'] === 'string' ? Number(flags['min-pitch']) : undefined,
      });
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`[PogoForge 2.0 VERIFY] ${res.ok ? 'PASS' : 'FAIL'} — ${res.fixtureDir}`);
        console.log(`  Manifest: ${res.manifestValid} | Carrier Gate: ${res.carrierGate.ok} (err=${res.carrierGate.summary.totalErrors}) | Guide Gate: ${res.guidePlateGate.ok} (err=${res.guidePlateGate.summary.totalErrors})`);
        console.log(`  Pitch Violations: ${res.probeSpacingViolations.length} | Fault Codes: ${res.faultCodes.join(', ') || 'NONE'}`);
      }
      return res.ok ? 0 : 2;
    }

    console.error(JSON.stringify({ ok: false, code: 'UNKNOWN_COMMAND', message: `Unknown command: ${cmd}` }));
    return 3;
  } catch (err) {
    const payload = {
      ok: false,
      code: 'FATAL_INPUT_ERROR',
      message: (err as Error).message,
    };
    console.error(JSON.stringify(payload, null, 2));
    return 3;
  }
}

process.exitCode = main();
