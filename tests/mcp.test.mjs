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

test('TC5 — Live stdio MCP Server exposes dft_plan, dft_forge, dft_verify and completes full closed loop', async () => {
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

    const planCall = await client.callTool({
      name: 'dft_plan',
      arguments: { inputPath: RA6E2_DIR, profile: 'bringup', side: 'auto', pogo: 'P75' },
    });
    const planPayload = JSON.parse(planCall.content[0].text);
    assert.equal(planPayload.ok, true);
    assert.ok(planPayload.plan.probedNetsCount >= 9);

    const forgeCall = await client.callTool({
      name: 'dft_forge',
      arguments: { inputPath: RA6E2_DIR, outputDir: out, profile: 'bringup', side: 'auto', pogo: 'P75' },
    });
    const forgePayload = JSON.parse(forgeCall.content[0].text);
    assert.equal(forgePayload.ok, true);
    assert.equal(forgePayload.roundTripMaxResidualMm, 0);
    assert.equal(forgePayload.carrierGateOk, true);
    assert.equal(forgePayload.guidePlateGateOk, true);

    const verifyCall = await client.callTool({
      name: 'dft_verify',
      arguments: { fixtureDir: out, dutPath: RA6E2_DIR, minPitchMm: 1.91 },
    });
    const verifyPayload = JSON.parse(verifyCall.content[0].text);
    assert.equal(verifyPayload.ok, true);
    assert.equal(verifyPayload.faultCodes.length, 0);
  } finally {
    await client.close();
    fs.rmSync(out, { recursive: true, force: true });
  }
});
