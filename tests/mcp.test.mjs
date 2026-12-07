import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const MCP_SERVER = path.join(ROOT, 'dist/mcp/server.js');
const RA6E2_DIR = path.join(ROOT, 'fixtures/ra6e2');

test('TC5 — Live stdio MCP Server exposes annotated tools, auto-pitch verify, ICT plan, and error handling', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-mcp-'));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MCP_SERVER],
  });
  const client = new Client({ name: 'pogoforge-test-client', version: '1.0.0' });

  try {
    await client.connect(transport);
    const tools = await client.listTools();
    const names = tools.tools.map((t) => t.name).sort();
    assert.deepEqual(names, ['dft_forge', 'dft_plan', 'dft_verify']);

    // Verify tool annotations & parameter descriptions (3-layer electromechanical parity)
    const planTool = tools.tools.find((t) => t.name === 'dft_plan');
    const forgeTool = tools.tools.find((t) => t.name === 'dft_forge');
    assert.equal(planTool?.annotations?.readOnlyHint, true);
    assert.ok(forgeTool?.inputSchema?.properties?.pogo?.description, 'dft_forge.pogo must carry description');
    assert.ok(
      forgeTool?.description?.includes('3-layer') &&
        forgeTool?.description?.includes('1.2mm FR4') &&
        forgeTool?.description?.includes('.dxf/.stl/.scad'),
      'dft_forge description must document complete 3-layer electromechanical fixture',
    );

    // Verify package.json exposes pogoforge-mcp bin alongside pogoforge
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.ok(pkg.bin?.pogoforge, 'package.json must expose pogoforge bin');
    assert.ok(
      pkg.bin?.['pogoforge-mcp']?.endsWith('dist/mcp/server.js'),
      'package.json must expose pogoforge-mcp -> dist/mcp/server.js',
    );

    // Bringup plan (compact single-line JSON)
    const planCall = await client.callTool({
      name: 'dft_plan',
      arguments: { inputPath: RA6E2_DIR, profile: 'bringup', side: 'auto', pogo: 'P75' },
    });
    assert.equal(planCall.isError, undefined);
    assert.ok(!planCall.content[0].text.includes('\n  '), 'MCP payload must be compact JSON without indent bloat');
    const planPayload = JSON.parse(planCall.content[0].text);
    assert.equal(planPayload.ok, true);
    assert.ok(planPayload.plan.probedNetsCount >= 9);

    // ICT plan on RA6E2
    const ictPlanCall = await client.callTool({
      name: 'dft_plan',
      arguments: { inputPath: RA6E2_DIR, profile: 'ict', side: 'auto', pogo: 'P50', untentVias: true },
    });
    const ictPayload = JSON.parse(ictPlanCall.content[0].text);
    assert.equal(ictPayload.ok, true);
    assert.equal(ictPayload.plan.profile, 'ict');
    assert.ok(ictPayload.plan.probedNetsCount >= 12);

    // Forge bringup fixture
    const forgeCall = await client.callTool({
      name: 'dft_forge',
      arguments: { inputPath: RA6E2_DIR, outputDir: out, profile: 'bringup', side: 'auto', pogo: 'P75' },
    });
    const forgePayload = JSON.parse(forgeCall.content[0].text);
    assert.equal(forgePayload.ok, true);
    assert.equal(forgePayload.hvAdjacentToLogic, false);
    assert.ok(forgePayload.minDogboneThroatMm >= 2.2);
    assert.equal(forgePayload.roundTripMaxResidualMm, 0);
    assert.equal(forgePayload.carrierGateOk, true);
    assert.equal(forgePayload.guidePlateGateOk, true);
    assert.ok(forgePayload.pressPlateDxfPath && fs.existsSync(forgePayload.pressPlateDxfPath));
    assert.ok(forgePayload.pressPlateStlPath && fs.existsSync(forgePayload.pressPlateStlPath));
    assert.ok(forgePayload.pressPlateScadPath && fs.existsSync(forgePayload.pressPlateScadPath));
    assert.equal(forgePayload.pressPlateStats?.manifold, true);
    assert.equal(forgePayload.pressPlateStats?.openEdges, 0);
    assert.equal(forgePayload.pressPlateStats?.thicknessMm, 3);
    assert.ok(forgePayload.pressPlateStats?.stlTriangles >= 150);

    // Verify WITHOUT minPitchMm (must auto-derive 1.91mm from hil_manifest.json!)
    const verifyCall = await client.callTool({
      name: 'dft_verify',
      arguments: { fixtureDir: out, dutPath: RA6E2_DIR },
    });
    const verifyPayload = JSON.parse(verifyCall.content[0].text);
    assert.equal(verifyPayload.ok, true);
    assert.equal(verifyPayload.faultCodes.length, 0);

    // Malformed input returns isError: true cleanly without crashing server
    const errCall = await client.callTool({
      name: 'dft_plan',
      arguments: { inputPath: path.join(ROOT, 'fixtures/malformed-sample.epcb2') },
    });
    assert.equal(errCall.isError, true);
  } finally {
    await client.close();
    fs.rmSync(out, { recursive: true, force: true });
  }
});
