#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { forgeFixture, planFixture, verifyFixture } from '../index.js';

const server = new McpServer({
  name: 'pogoforge',
  version: '1.0.0',
});

server.tool(
  'dft_plan',
  'Analyze a JLCEDA Pro .eprj3/.epcb2 PCB and compute a hardware-real DFT probe plan (bringup or ict profile) with pitch, IPC-9704 MLCC strain keepouts, stub limits, spring-force balance, support posts, and infeasibility certificates.',
  {
    inputPath: z.string().describe('Absolute path to a .eprj3 folder, .eprj3 manifest, or .epcb2 file'),
    pcbSelector: z.string().optional().describe('Optional PCB filename when project contains multiple PCBs'),
    profile: z.enum(['bringup', 'ict']).default('bringup').describe('bringup (6-24 pin flash/debug/power jig) or ict (full-board DFT)'),
    side: z.enum(['auto', 'bottom', 'top', 'dual']).default('auto').describe('Probed DUT side'),
    pogo: z.enum(['P50', 'P75', 'P100']).default('P75').describe('Pogo pin series'),
    allowSmdPads: z.boolean().default(false).describe('Allow probing populated SMD fillets (false by default per IPC best practice)'),
    untentVias: z.boolean().default(false).describe('Allow probing solder-mask tented vias with fab-assist untent flag'),
  },
  async (args) => {
    try {
      const result = planFixture(args);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: (err as Error).message }) }],
      };
    }
  },
);

server.tool(
  'dft_forge',
  'Synthesize a complete 2-board JLCEDA Pro .eprj3 fixture project (1:1 mirrored pogo carrier PCB with embedded BOM footprints/devices + 0-copper 1.6mm FR4 dogbone locating plate), fixture BOM CSV, Python HIL test harness, and zero-Chrome SVG/HTML microscope viewer, verified via disk round-trip and dual-gate DRC.',
  {
    inputPath: z.string().describe('Absolute path to DUT .eprj3 folder, .eprj3 manifest, or .epcb2 file'),
    outputDir: z.string().describe('Absolute output directory for generated .eprj3 fixture and artifacts'),
    pcbSelector: z.string().optional(),
    profile: z.enum(['bringup', 'ict']).default('bringup'),
    side: z.enum(['auto', 'bottom', 'top', 'dual']).default('auto'),
    pogo: z.enum(['P50', 'P75', 'P100']).default('P75'),
    allowSmdPads: z.boolean().default(false),
    untentVias: z.boolean().default(false),
    patchDut: z.boolean().default(false).describe('Opt-in POURED-safe via-untent DUT copy'),
  },
  async (args) => {
    try {
      const result = forgeFixture(args);
      // Compact summary payload keeping context tight while exposing all output paths & proofs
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
        roundTripMaxResidualMm: result.verification.roundTripMaxResidualMm,
        dutPouredLocked: result.verification.dutPouredLocked,
        carrierGateOk: result.verification.carrierGate.ok,
        guidePlateGateOk: result.verification.guidePlateGate.ok,
        manifestPath: result.emitted.manifestPath,
        carrierPcbPath: result.emitted.carrierPcbPath,
        guidePlatePcbPath: result.emitted.guidePlatePcbPath,
        bomCsvPath: result.artifacts.bomCsvPath,
        probeMapCsvPath: result.artifacts.probeMapCsvPath,
        testScriptPath: result.artifacts.testScriptPath,
        viewerHtmlPath: result.viewerHtmlPath,
        warnings: result.plan.warnings,
      };
      return {
        content: [{ type: 'text', text: JSON.stringify(compact, null, 2) }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: (err as Error).message }) }],
      };
    }
  },
);

server.tool(
  'dft_verify',
  'Independently audit a generated PogoForge 2-board .eprj3 fixture directory via official MIT validate-source.js, strict semantic/enum checks, exact 2D geometric clearance DRC, pairwise probe spacing, and optional DUT POURED SHA-256 immutability.',
  {
    fixtureDir: z.string().describe('Absolute path to the forged fixture output directory or <name>-fixture folder'),
    dutPath: z.string().optional().describe('Optional path to original DUT .eprj3 to verify POURED SHA-256 immutability'),
    minPitchMm: z.number().optional().describe('Minimum legal probe center-to-center pitch in mm (default 1.27)'),
  },
  async (args) => {
    try {
      const result = verifyFixture(args.fixtureDir, {
        dutPath: args.dutPath,
        minPitchMm: args.minPitchMm,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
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
