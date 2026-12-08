#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  forgeFixture,
  loadProject,
  planFixture,
  verifyFixture,
  type DftProfile,
  type PogoSeries,
  type ProbeSideOption,
} from '../index.js';
import { runOptionalDesktopHeadlessDrc } from '../bridge/lceda-bridge.js';

function printHelp(): void {
  console.log(`PogoForge (探针工坊) — JLCEDA Pro (.eprj3) DFT & 1:1 Pogo-Pin Fixture Compiler

Usage:
  node dist/cli/index.js info   <dut.eprj3|dir|file.epcb2> [--pcb <name>] [--json]
  node dist/cli/index.js plan   <dut.eprj3|dir|file.epcb2> [options]
  node dist/cli/index.js forge  <dut.eprj3|dir|file.epcb2> --out <dir> [options]
  node dist/cli/index.js verify <fixture-dir> [--dut <dut.eprj3>] [--min-pitch <mm>] [--eda-drc] [--json]

Options:
  --profile <bringup|ict>       Probe profile (default: bringup)
  --side <auto|bottom|top|dual> Probed board side (default: auto)
  --pogo <P50|P75|P100>         Pogo pin series (default: P75)
  --pcb <name>                  Select specific .epcb2 when project has multiple PCBs
  --out <dir>                   Output directory for forged 2-board .eprj3 + BOM + SVG + scripts
  --max-probes <N>              Cap maximum selected probes (positive integer)
  --min-pitch <mm>              Override minimum probe pitch check in verify (auto-read from hil_manifest.json)
  --dut <path>                  Original DUT .eprj3 path for POURED SHA-256 lock check in verify
  --allow-smd-pads              Opt-in override allowing populated SMD fillet probing (banned by default)
  --untent-vias                 Opt-in fab-assist mode allowing solder-mask tented vias
  --patch-dut                   Emit POURED-safe opt-in via-untent DUT copy alongside carrier
  --heights <file.json>         JSON map of component Z-height overrides (mm)
  --highspeed <file.json>       JSON map of high-speed net stub limits (mm)
  --eda-drc                     Also run official lceda-pro headless native DRC if installed locally
  --json                        Emit machine-readable JSON output

Examples:
  node dist/cli/index.js plan  fixtures/ra6e2 --profile bringup --pogo P75
  node dist/cli/index.js forge fixtures/ra6e2 --profile bringup --pogo P75 --out out/ra6e2-jig
  node dist/cli/index.js forge fixtures/cybertrack-a4 --profile ict --pogo P50 --untent-vias --patch-dut --out out/cybertrack-ict
  node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2

Exit Codes:
  0  Success / verification passed
  2  Verification, DRC, or fixture constraint gate failed
  3  Fatal input / CLI argument / malformed .eprj3/.epcb2 error
`);
}

const VALUE_FLAGS = new Set([
  'pcb',
  'profile',
  'side',
  'pogo',
  'out',
  'max-probes',
  'min-pitch',
  'dut',
  'heights',
  'highspeed',
]);

const BOOL_FLAGS = new Set([
  'json',
  'allow-smd-pads',
  'untent-vias',
  'patch-dut',
  'eda-drc',
  'help',
]);

const ALLOWED_FLAGS_BY_CMD: Record<string, Set<string>> = {
  info: new Set(['pcb', 'json']),
  plan: new Set([
    'pcb',
    'profile',
    'side',
    'pogo',
    'max-probes',
    'allow-smd-pads',
    'untent-vias',
    'heights',
    'highspeed',
    'json',
  ]),
  forge: new Set([
    'pcb',
    'out',
    'profile',
    'side',
    'pogo',
    'max-probes',
    'allow-smd-pads',
    'untent-vias',
    'patch-dut',
    'heights',
    'highspeed',
    'json',
  ]),
  verify: new Set(['dut', 'min-pitch', 'eda-drc', 'json']),
};

const CommonSolveFlagsSchema = z.object({
  profile: z.enum(['bringup', 'ict']).default('bringup'),
  side: z.enum(['auto', 'bottom', 'top', 'dual']).default('auto'),
  pogo: z
    .string()
    .default('P75')
    .transform((s) => s.toUpperCase())
    .pipe(z.enum(['P50', 'P75', 'P100'])),
  'max-probes': z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : Number(v)))
    .refine((v) => v === undefined || (Number.isInteger(v) && v > 0), {
      message: '--max-probes must be a positive integer',
    }),
  pcb: z.string().min(1).optional(),
  out: z.string().min(1).optional(),
  heights: z.string().min(1).optional(),
  highspeed: z.string().min(1).optional(),
  'allow-smd-pads': z.boolean().optional(),
  'untent-vias': z.boolean().optional(),
  'patch-dut': z.boolean().optional(),
  json: z.boolean().optional(),
});

const VerifyFlagsSchema = z.object({
  dut: z.string().min(1).optional(),
  'min-pitch': z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : Number(v)))
    .refine((v) => v === undefined || (Number.isFinite(v) && v > 0 && v <= 20), {
      message: '--min-pitch must be a positive number (mm, <= 20)',
    }),
  'eda-drc': z.boolean().optional(),
  json: z.boolean().optional(),
});

interface ParsedArgs {
  cmd: string;
  target: string;
  flags: Record<string, string | boolean>;
  asJson: boolean;
}

class CliValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliValidationError';
  }
}

function parseArgs(argv: string[]): ParsedArgs {
  const rest = argv.slice(2);
  const asJson = rest.includes('--json');
  const cmd = rest[0] ?? '--help';
  const flags: Record<string, string | boolean> = {};
  let target = '';
  for (let i = 1; i < rest.length; i++) {
    const tok = rest[i]!;
    if (tok === '-h' || tok === '--help') {
      flags.help = true;
      continue;
    }
    if (tok.startsWith('--')) {
      const rawFlag = tok.slice(2);
      const eqIdx = rawFlag.indexOf('=');
      const key = eqIdx >= 0 ? rawFlag.slice(0, eqIdx) : rawFlag;
      const inlineVal = eqIdx >= 0 ? rawFlag.slice(eqIdx + 1) : undefined;
      if (VALUE_FLAGS.has(key)) {
        if (inlineVal !== undefined) {
          if (inlineVal === '') {
            throw new CliValidationError(`Flag --${key} requires a non-empty value`);
          }
          flags[key] = inlineVal;
        } else {
          const next = rest[i + 1];
          if (!next || next.startsWith('--')) {
            throw new CliValidationError(`Flag --${key} requires a value`);
          }
          flags[key] = next;
          i += 1;
        }
      } else if (BOOL_FLAGS.has(key)) {
        if (inlineVal !== undefined) {
          throw new CliValidationError(`Boolean flag --${key} does not accept a value`);
        }
        flags[key] = true;
      } else {
        throw new CliValidationError(`Unknown flag: --${key}`);
      }
    } else if (!target) {
      target = tok;
    } else {
      throw new CliValidationError(`Unexpected extra positional argument: ${tok}`);
    }
  }
  return { cmd, target, flags, asJson };
}

function assertAllowedFlags(cmd: string, flags: Record<string, string | boolean>): void {
  const allowed = ALLOWED_FLAGS_BY_CMD[cmd];
  if (!allowed) return;
  for (const k of Object.keys(flags)) {
    if (!allowed.has(k)) {
      throw new CliValidationError(`Flag --${k} is not valid for command "${cmd}"`);
    }
  }
}

const HeightOverrideMapSchema = z.record(z.string().min(1), z.number().finite().min(0).max(200));
const HighSpeedOverrideMapSchema = z.record(
  z.string().min(1),
  z.object({
    maxStubMm: z.number().finite().positive().max(100),
    reason: z.string().optional(),
  }),
);

function loadValidatedJsonFile<T>(filePath: string | undefined, schema: z.ZodType<T>, flagName: string): T | undefined {
  if (!filePath) return undefined;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
  } catch (err) {
    throw new CliValidationError(`Invalid JSON for --${flagName} (${filePath}): ${(err as Error).message}`);
  }
  const checked = schema.safeParse(parsedJson);
  if (!checked.success) {
    const msg = checked.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ');
    throw new CliValidationError(`Invalid schema for --${flagName}: ${msg}`);
  }
  return checked.data;
}

function main(): number {
  const rawAsJson = process.argv.includes('--json');
  try {
    const { cmd, target, flags, asJson } = parseArgs(process.argv);

    if (cmd === '--help' || cmd === '-h' || cmd === 'help' || flags.help) {
      printHelp();
      return 0;
    }

    if (!ALLOWED_FLAGS_BY_CMD[cmd]) {
      throw new CliValidationError(`Unknown command: ${cmd}`);
    }
    if (!target) {
      throw new CliValidationError(`Command "${cmd}" requires a target path (run --help for usage)`);
    }
    assertAllowedFlags(cmd, flags);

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
      if (asJson) {
        console.log(JSON.stringify(summary, null, 2));
      } else {
        console.log(`[PogoForge INFO] ${summary.projectName} (${summary.pcbs.length} PCB document(s))`);
        for (const p of summary.pcbs) {
          console.log(
            `  - ${p.title}: ${p.components} comps | ${p.pads} pads | ${p.vias} vias | ${p.tracks} tracks | ${p.nets} nets | ${p.activeCopperLayers}L | NPTH=${p.npthHoles} | POURED=${p.pouredSha256.slice(0, 12)}`,
          );
        }
      }
      return 0;
    }

    if (cmd === 'plan' || cmd === 'forge') {
      const parsed = CommonSolveFlagsSchema.safeParse(flags);
      if (!parsed.success) {
        const msg = parsed.error.issues
          .map((iss) => `${iss.path.join('.') || 'args'}: ${iss.message}`)
          .join('; ');
        throw new CliValidationError(msg);
      }
      const v = parsed.data;
      const profile: DftProfile = v.profile;
      const side: ProbeSideOption = v.side;
      const pogo: PogoSeries = v.pogo;

      if (cmd === 'plan') {
        const res = planFixture({
          inputPath: target,
          pcbSelector: v.pcb,
          profile,
          side,
          pogo,
          maxProbes: v['max-probes'],
          allowSmdPads: Boolean(v['allow-smd-pads']),
          untentVias: Boolean(v['untent-vias']),
          heightOverrides: loadValidatedJsonFile(v.heights, HeightOverrideMapSchema, 'heights'),
          highSpeedOverrides: loadValidatedJsonFile(v.highspeed, HighSpeedOverrideMapSchema, 'highspeed'),
        });
        if (asJson) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`[PogoForge PLAN] ${res.projectName} (${res.pcbTitle}) | ${res.boardSizeMm.width}x${res.boardSizeMm.height} mm`);
          console.log(`  Profile: ${res.plan.profile} | Side: ${res.plan.selectedSide} (req: ${res.plan.requestedSide}) | Pogo: ${res.plan.pogoSpec.series}`);
          console.log(`  Coverage: ${res.plan.probedNetsCount}/${res.plan.targetNetsCount} nets (${res.plan.coveragePct}%) | Infeasible: ${res.plan.infeasible.length}`);
          console.log(`  Force: ${res.plan.mechanics.totalSpringForceKgf} kgf | Centroid Drift: ${res.plan.mechanics.centroidDriftMm} mm (${res.plan.mechanics.centroidDriftPct}%) | Support Posts: ${res.plan.supportPosts.length}`);
          console.log(`  Bridge: ${res.bridge.mode} (${res.bridge.reason})`);
          for (const w of res.plan.warnings) console.log(`  [WARN] ${w}`);
        }
        return 0;
      }

      const outDir =
        v.out ?? path.resolve(process.cwd(), 'out', `${path.basename(target, path.extname(target))}-${profile}`);
      const res = forgeFixture({
        inputPath: target,
        pcbSelector: v.pcb,
        outputDir: outDir,
        profile,
        side,
        pogo,
        maxProbes: v['max-probes'],
        allowSmdPads: Boolean(v['allow-smd-pads']),
        untentVias: Boolean(v['untent-vias']),
        patchDut: Boolean(v['patch-dut']),
        heightOverrides: loadValidatedJsonFile(v.heights, HeightOverrideMapSchema, 'heights'),
        highSpeedOverrides: loadValidatedJsonFile(v.highspeed, HighSpeedOverrideMapSchema, 'highspeed'),
      });
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`[PogoForge FORGE] ${res.ok ? 'PASS' : 'FAIL'} — ${res.projectName} (${res.plan.profile}/${res.plan.pogoSpec.series})`);
        console.log(`  2-Board .eprj3: ${res.emitted.manifestPath}`);
        console.log(`  Carrier PCB (${res.layout.layerCount}L): ${res.layout.carrierWidthMm}x${res.layout.carrierHeightMm} mm | JLCPCB <=100x100: ${res.layout.fitsJlc100x100Cap}`);
        console.log(`  FR4 Locating Cradle (${res.emitted.guidePlateStats.cavityShape}): cavity ${res.emitted.guidePlateStats.cavityWidthMm}x${res.emitted.guidePlateStats.cavityHeightMm} mm (+${res.emitted.guidePlateStats.slipFitMm}mm slip, ${res.emitted.guidePlateStats.dogboneCornerCount}x Ø${res.emitted.guidePlateStats.dogboneDiameterMm}mm dogbones, min throat ${res.emitted.guidePlateStats.minDogboneThroatMm}mm)`);
        console.log(`  Probes: ${res.plan.probedNetsCount}/${res.plan.targetNetsCount} (${res.plan.coveragePct}%) | Routed: ${res.layout.routedNets.length} | Unrouted: ${res.layout.unroutedNets.length} | HV-Logic-Safe: ${!res.layout.pinoutSafety.highVoltageAdjacentToLogic}`);
        console.log(`  Disk Round-Trip CAD Residual: ${res.verification.roundTripMaxResidualMm.toFixed(3)} mm | DUT POURED Locked: ${res.verification.dutPouredLocked}`);
        console.log(`  Dual-Gate Validate: carrier=${res.verification.carrierGate.ok} (err=${res.verification.carrierGate.summary.totalErrors}), guide=${res.verification.guidePlateGate.ok} (err=${res.verification.guidePlateGate.summary.totalErrors})`);
        console.log(`  BOM: ${res.artifacts.bomCsvPath}`);
        console.log(`  Top Press-Plate CAD: ${res.artifacts.pressPlateDxfPath} | ${res.artifacts.pressPlateStlPath} (${res.artifacts.pressPlateStats.thicknessMm}mm, ${res.artifacts.pressPlateStats.stlTriangles} tris, manifold=${res.artifacts.pressPlateStats.watertightCheck.manifold})`);
        console.log(`  HIL Script: ${res.artifacts.testScriptPath}`);
        console.log(`  Microscope HTML: ${res.viewerHtmlPath}`);
      }
      return res.ok ? 0 : 2;
    }

    if (cmd === 'verify') {
      const parsed = VerifyFlagsSchema.safeParse(flags);
      if (!parsed.success) {
        const msg = parsed.error.issues
          .map((iss) => `${iss.path.join('.') || 'args'}: ${iss.message}`)
          .join('; ');
        throw new CliValidationError(msg);
      }
      const res = verifyFixture(target, {
        dutPath: parsed.data.dut,
        minPitchMm: parsed.data['min-pitch'],
      });
      let desktopDrc: ReturnType<typeof runOptionalDesktopHeadlessDrc> | undefined;
      if (parsed.data['eda-drc']) {
        const fixtureDir = path.resolve(res.fixtureDir);
        const directManifest = fs.existsSync(fixtureDir)
          ? fs
              .readdirSync(fixtureDir)
              .filter((f) => f.endsWith('.eprj3'))
              .map((f) => path.join(fixtureDir, f))[0]
          : undefined;
        const manifestFile =
          directManifest ??
          fs
            .readdirSync(path.resolve(target), { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .flatMap((d) => {
              const sub = path.join(path.resolve(target), d.name);
              return fs
                .readdirSync(sub)
                .filter((f) => f.endsWith('.eprj3'))
                .map((f) => path.join(sub, f));
            })[0];
        if (manifestFile) {
          desktopDrc = runOptionalDesktopHeadlessDrc(manifestFile);
        }
      }
      const overallOk = res.ok && (!desktopDrc || desktopDrc.ok);
      if (asJson) {
        console.log(JSON.stringify(desktopDrc ? { ...res, ok: overallOk, desktopDrc } : res, null, 2));
      } else {
        console.log(`[PogoForge VERIFY] ${overallOk ? 'PASS' : 'FAIL'} — ${res.fixtureDir}`);
        console.log(`  Manifest: ${res.manifestValid} | Carrier Gate: ${res.carrierGate.ok} (err=${res.carrierGate.summary.totalErrors}) | Guide Gate: ${res.guidePlateGate.ok} (err=${res.guidePlateGate.summary.totalErrors})`);
        console.log(`  Pitch Violations: ${res.probeSpacingViolations.length} | Fault Codes: ${res.faultCodes.join(', ') || 'NONE'}`);
        if (desktopDrc) {
          console.log(`  Desktop Native DRC (--eda-drc): ran=${desktopDrc.ran} | ok=${desktopDrc.ok}${desktopDrc.ran ? ` | boards=${desktopDrc.boardsCount} | violations=${desktopDrc.violationCount}` : ` | ${desktopDrc.reason}`}`);
        }
      }
      return overallOk ? 0 : 2;
    }

    throw new CliValidationError(`Unknown command: ${cmd}`);
  } catch (err) {
    const code = err instanceof CliValidationError ? 'CLI_VALIDATION_ERROR' : 'FATAL_INPUT_ERROR';
    const message = (err as Error).message;
    if (rawAsJson) {
      console.error(JSON.stringify({ ok: false, code, message }, null, 2));
    } else {
      console.error(`[PogoForge ERROR] ${code}: ${message}`);
    }
    return 3;
  }
}

process.exitCode = main();
