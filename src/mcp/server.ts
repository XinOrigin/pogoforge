#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { forgeFixture, planFixture, verifyFixture } from '../index.js';

const server = new McpServer({
  name: 'pogoforge',
  version: '1.0.0',
});

server.registerTool(
  'dft_plan',
  {
    title: 'Plan JLCEDA DFT Pogo Probes',
    description:
      'Analyze a JLCEDA Pro .eprj3/.epcb2 PCB and compute a hardware-real DFT probe plan (bringup or ict profile) with pitch, IPC-9704 MLCC strain keepouts, stub limits, spring-force balance, support posts, and infeasibility certificates.',
    inputSchema: {
      inputPath: z.string().describe('Absolute path to a .eprj3 folder, .eprj3 manifest, or .epcb2 file'),
      pcbSelector: z.string().optional().describe('Optional PCB filename when project contains multiple PCBs'),
      profile: z.enum(['bringup', 'ict']).default('bringup').describe('bringup (6-24 pin flash/debug/power jig) or ict (full-board DFT)'),
      side: z.enum(['auto', 'bottom', 'top', 'dual']).default('auto').describe('Probed DUT side'),
      pogo: z.enum(['P50', 'P75', 'P100']).default('P75').describe('Pogo pin series'),
      allowSmdPads: z.boolean().default(false).describe('Allow probing populated SMD fillets (false by default per IPC best practice)'),
      untentVias: z.boolean().default(false).describe('Allow probing solder-mask tented vias with fab-assist untent flag'),
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
    },
  },
  async (args) => {
    try {
      const result = planFixture(args);
      const compact = {
        ok: result.ok,
        projectName: result.projectName,
        pcbTitle: result.pcbTitle,
        boardSizeMm: result.boardSizeMm,
        bridgeMode: result.bridge.mode,
        plan: {
          profile: result.plan.profile,
          selectedSide: result.plan.selectedSide,
          pogoSeries: result.plan.pogoSpec.series,
          targetNetsCount: result.plan.targetNetsCount,
          probedNetsCount: result.plan.probedNetsCount,
          coveragePct: result.plan.coveragePct,
          mechanics: {
            totalSpringForceKgf: result.plan.mechanics.totalSpringForceKgf,
            centroidDriftMm: result.plan.mechanics.centroidDriftMm,
            centroidDriftPct: result.plan.mechanics.centroidDriftPct,
            minInterProbePitchMm: result.plan.mechanics.minInterProbePitchMm,
            ipcToleranceStackupMm: result.plan.mechanics.ipcToleranceStackupMm,
            alignmentStrategy: result.plan.mechanics.alignmentStrategy,
          },
          supportPostsCount: result.plan.supportPosts.length,
          probes: result.plan.probes.map((p) => ({
            ref: p.probeRef,
            net: p.netName,
            cat: p.category,
            side: p.probedSide,
            tier: p.tier,
            targetDiamMm: p.targetDiameterMm,
            tip: p.recommendedTip,
          })),
          infeasible: result.plan.infeasible.map((inf) => ({
            net: inf.netName,
            reason: inf.reason,
            detail: inf.detail,
          })),
          warnings: result.plan.warnings,
        },
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(compact) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: (err as Error).message }) }],
      };
    }
  },
);

server.registerTool(
  'dft_forge',
  {
    title: 'Forge 3-Layer Electromechanical JLCEDA Pogo Fixture',
    description:
      'Synthesize a complete 3-layer electromechanical JLCEDA Pro fixture: (1) 1:1 mirrored pogo carrier PCB (.epcb2) with embedded BOM footprints/devices, (2) 0-copper 1.2mm FR4 CNC dogbone locating cradle (.epcb2, leaving 1.6mm DUT 0.4mm proud for positive clamping), and (3) watertight 3D top hold-down press-plate (.dxf/.stl/.scad), plus procurement-split fixture BOM CSV, probe map CSV, Python HIL test harness, and zero-Chrome SVG/HTML microscope viewer, verified via disk round-trip and dual-gate DRC.',
    inputSchema: {
      inputPath: z.string().describe('Absolute path to DUT .eprj3 folder, .eprj3 manifest, or .epcb2 file'),
      outputDir: z.string().describe('Absolute output directory for generated .eprj3 fixture and artifacts'),
      pcbSelector: z.string().optional().describe('Optional PCB filename when project contains multiple PCBs'),
      profile: z.enum(['bringup', 'ict']).default('bringup').describe('bringup (flash/debug/power jig) or ict (full-board DFT)'),
      side: z.enum(['auto', 'bottom', 'top', 'dual']).default('auto').describe('Probed DUT side (auto selects side maximizing safe net coverage)'),
      pogo: z.enum(['P50', 'P75', 'P100']).default('P75').describe('Pogo pin series (P50 1.27mm, P75 1.91mm, P100 2.54mm)'),
      allowSmdPads: z.boolean().default(false).describe('Allow probing populated SMD fillets (banned by default per IPC)'),
      untentVias: z.boolean().default(false).describe('Allow fab-assist untenting of solder-mask tented vias'),
      patchDut: z.boolean().default(false).describe('Opt-in POURED-safe via-untent DUT copy'),
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
    },
  },
  async (args) => {
    try {
      const result = forgeFixture(args);
      const compact = {
        ok: result.ok,
        projectName: result.projectName,
        profile: result.plan.profile,
        selectedSide: result.plan.selectedSide,
        coverage: `${result.plan.probedNetsCount}/${result.plan.targetNetsCount} (${result.plan.coveragePct}%)`,
        carrierSizeMm: `${result.layout.carrierWidthMm}x${result.layout.carrierHeightMm}`,
        fitsJlc100x100Cap: result.layout.fitsJlc100x100Cap,
        routedNets: result.layout.routedNets.length,
        unroutedNets: result.layout.unroutedNets.length,
        hvAdjacentToLogic: result.layout.pinoutSafety.highVoltageAdjacentToLogic,
        cavityShape: result.emitted.guidePlateStats.cavityShape,
        minDogboneThroatMm: result.emitted.guidePlateStats.minDogboneThroatMm,
        roundTripMaxResidualMm: result.verification.roundTripMaxResidualMm,
        dutPouredLocked: result.verification.dutPouredLocked,
        carrierGateOk: result.verification.carrierGate.ok,
        guidePlateGateOk: result.verification.guidePlateGate.ok,
        manifestPath: result.emitted.manifestPath,
        carrierPcbPath: result.emitted.carrierPcbPath,
        guidePlatePcbPath: result.emitted.guidePlatePcbPath,
        pressPlateDxfPath: result.artifacts.pressPlateDxfPath,
        pressPlateStlPath: result.artifacts.pressPlateStlPath,
        pressPlateScadPath: result.artifacts.pressPlateScadPath,
        pressPlateStats: {
          thicknessMm: result.artifacts.pressPlateStats.thicknessMm,
          manifold: result.artifacts.pressPlateStats.watertightCheck.manifold,
          openEdges: result.artifacts.pressPlateStats.watertightCheck.openEdges,
          stlTriangles: result.artifacts.pressPlateStats.stlTriangles,
        },
        bomCsvPath: result.artifacts.bomCsvPath,
        probeMapCsvPath: result.artifacts.probeMapCsvPath,
        hilManifestPath: result.artifacts.hilManifestPath,
        testScriptPath: result.artifacts.testScriptPath,
        viewerHtmlPath: result.viewerHtmlPath,
        warnings: result.plan.warnings,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(compact) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: (err as Error).message }) }],
      };
    }
  },
);

server.registerTool(
  'dft_verify',
  {
    title: 'Verify Generated PogoForge Fixture',
    description:
      'Independently audit a generated PogoForge 2-board .eprj3 fixture directory via official MIT validate-source.js, strict semantic/enum checks, exact 2D geometric clearance DRC (Track-Track/Track-Pad/Track-Via/Via-Pad/Via-Via/Pad-Pad/Board-Edge), pairwise probe spacing (auto-derived from hil_manifest.json), and optional DUT POURED SHA-256 immutability.',
    inputSchema: {
      fixtureDir: z.string().describe('Absolute path to the forged fixture output directory or <name>-fixture folder'),
      dutPath: z.string().optional().describe('Optional path to original DUT .eprj3 to verify POURED SHA-256 immutability'),
      minPitchMm: z.number().optional().describe('Optional minimum legal probe center-to-center pitch in mm (auto-derived from hil_manifest.json if omitted)'),
    },
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
    },
  },
  async (args) => {
    try {
      const result = verifyFixture(args.fixtureDir, {
        dutPath: args.dutPath,
        minPitchMm: args.minPitchMm,
      });
      const compact = {
        ok: result.ok,
        fixtureDir: result.fixtureDir,
        manifestValid: result.manifestValid,
        manifestIssues: result.manifestIssues,
        carrierErrors: result.carrierGate.summary.totalErrors,
        carrierWarnings: result.carrierGate.summary.totalWarnings,
        guideErrors: result.guidePlateGate.summary.totalErrors,
        guideWarnings: result.guidePlateGate.summary.totalWarnings,
        roundTripResidualMm: result.roundTripResidualMm,
        dutPouredLocked: result.dutPouredLocked,
        probeSpacingViolations: result.probeSpacingViolations,
        faultCodes: result.faultCodes,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(compact) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: (err as Error).message }) }],
      };
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
