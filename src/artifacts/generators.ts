import fs from 'node:fs';
import path from 'node:path';
import type { ParsedPcb } from '../format/types.js';
import type { EmittedFixtureResult } from '../patch/emitter.js';
import type { CarrierLayoutPlan } from '../router/escape-router.js';
import type { DftPlanResult } from '../solver/dft-solver.js';
import {
  buildFixtureArtifactsInMemory,
  type GeneratedArtifacts,
  type GeneratedArtifactsInMemory,
} from './generators-core.js';

export {
  buildFixtureArtifactsInMemory,
  type GeneratedArtifacts,
  type GeneratedArtifactsInMemory,
} from './generators-core.js';
export { compileTopPressPlate, type PressPlateOutputs } from './press-plate.js';

export function generateFixtureArtifacts(
  dutPcb: ParsedPcb,
  projectName: string,
  plan: DftPlanResult,
  layout: CarrierLayoutPlan,
  emitted: EmittedFixtureResult,
  outputDir: string,
): GeneratedArtifacts {
  fs.mkdirSync(outputDir, { recursive: true });
  const mem = buildFixtureArtifactsInMemory(dutPcb, projectName, plan, layout, emitted);

  const bomCsvPath = path.join(outputDir, 'fixture_bom.csv');
  const probeMapCsvPath = path.join(outputDir, 'probe_map.csv');
  const hilManifestPath = path.join(outputDir, 'hil_manifest.json');
  const testScriptPath = path.join(outputDir, 'fixture_test.py');
  const pressPlateDxfPath = path.join(outputDir, 'top_press_plate.dxf');
  const pressPlateStlPath = path.join(outputDir, 'top_press_plate.stl');
  const pressPlateScadPath = path.join(outputDir, 'top_press_plate.scad');

  fs.writeFileSync(bomCsvPath, mem.bomCsv, 'utf8');
  fs.writeFileSync(probeMapCsvPath, mem.probeMapCsv, 'utf8');
  fs.writeFileSync(hilManifestPath, mem.hilManifestJson, 'utf8');
  fs.writeFileSync(testScriptPath, mem.testScriptPy, { encoding: 'utf8', mode: 0o755 });
  fs.writeFileSync(pressPlateDxfPath, mem.pressPlate.dxfContent, 'utf8');
  fs.writeFileSync(pressPlateStlPath, mem.pressPlate.stlContent, 'utf8');
  fs.writeFileSync(pressPlateScadPath, mem.pressPlate.scadContent, 'utf8');

  return {
    bomCsvPath,
    probeMapCsvPath,
    testScriptPath,
    hilManifestPath,
    pressPlateDxfPath,
    pressPlateStlPath,
    pressPlateScadPath,
    pressPlateStats: mem.pressPlate.stats,
  };
}
