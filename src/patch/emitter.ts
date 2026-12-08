import fs from 'node:fs';
import path from 'node:path';
import type { ParsedPcb } from '../format/types.js';
import type { CarrierLayoutPlan } from '../router/escape-router.js';
import type { DftPlanResult } from '../solver/dft-solver.js';
import {
  buildFixtureProjectInMemory,
  buildOptInDutUntentPatchContent,
  type EmittedFixtureCoreResult,
  type EmittedFixtureResult,
} from './emitter-core.js';

export {
  buildFixtureProjectInMemory,
  buildOptInDutUntentPatchContent,
  type EmittedFixtureCoreResult,
  type EmittedFixtureResult,
} from './emitter-core.js';

export function writeOptInDutUntentPatch(
  dutPcb: ParsedPcb,
  plan: DftPlanResult,
  destPath: string,
): { patchedPath: string; patchedViaCount: number; postPouredSha256: string } {
  const originalContent = fs.readFileSync(dutPcb.pcbFilePath, 'utf8');
  const patched = buildOptInDutUntentPatchContent(dutPcb, plan, originalContent);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, patched.finalContent, 'utf8');
  return {
    patchedPath: destPath,
    patchedViaCount: patched.patchedViaCount,
    postPouredSha256: patched.postPouredSha256,
  };
}

export function emitFixtureProject(
  dutPcb: ParsedPcb,
  projectName: string,
  plan: DftPlanResult,
  layout: CarrierLayoutPlan,
  outputDir: string,
  options: { patchDut?: boolean } = {},
): EmittedFixtureResult {
  const originalDutContent = options.patchDut
    ? ((dutPcb as ParsedPcb & { rawContent?: string }).rawContent ??
        (fs.existsSync(dutPcb.pcbFilePath) ? fs.readFileSync(dutPcb.pcbFilePath, 'utf8') : undefined))
    : undefined;

  const core: EmittedFixtureCoreResult = buildFixtureProjectInMemory(
    dutPcb,
    projectName,
    plan,
    layout,
    { patchDut: options.patchDut, originalDutContent },
  );

  const fixtureDir = path.resolve(outputDir, core.safeName);
  const pcbDir = path.join(fixtureDir, 'pcb');
  fs.mkdirSync(pcbDir, { recursive: true });

  const manifestPath = path.join(fixtureDir, `${core.safeName}.eprj3`);
  const carrierPcbPath = path.join(pcbDir, 'carrier.epcb2');
  const guidePlatePcbPath = path.join(pcbDir, 'guide_plate.epcb2');

  fs.writeFileSync(manifestPath, core.manifestJson, 'utf8');
  fs.writeFileSync(carrierPcbPath, core.carrierContent, 'utf8');
  fs.writeFileSync(guidePlatePcbPath, core.guidePlateContent, 'utf8');

  let dutPatchedPcbPath: string | null = null;
  if (options.patchDut && core.dutPatchedContent !== null) {
    const safeDutStem = path.basename(core.safeName.replace(/-fixture$/i, '')) || 'dut';
    const rootResolved = path.resolve(outputDir);
    const dest = path.resolve(rootResolved, `${safeDutStem}-dut-patched.epcb2`);
    if (!dest.startsWith(rootResolved + path.sep) && dest !== rootResolved) {
      throw new Error(`Unsafe patched DUT output path rejected: ${dest}`);
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, core.dutPatchedContent, 'utf8');
    dutPatchedPcbPath = dest;
  }

  return {
    outputDir: fixtureDir,
    manifestPath,
    carrierPcbPath,
    guidePlatePcbPath,
    dutPatchedPcbPath,
    mirrorResidualMaxMm: core.mirrorResidualMaxMm,
    carrierStats: core.carrierStats,
    guidePlateStats: core.guidePlateStats,
    pouredImmutabilityReceipt: core.pouredImmutabilityReceipt,
  };
}
