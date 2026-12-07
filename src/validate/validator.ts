import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCrdtFile } from '../format/crdt.js';
import type { ParsedPcb } from '../format/types.js';
import {
  runGeometricDrc,
  runStrictSemanticChecksOnStream,
  type DualGateReport,
  type OfficialValidateSummary,
  type ValidationIssue,
} from './validator-core.js';

export {
  runGeometricDrc,
  runStrictSemanticChecksOnStream,
  validatePcbInMemory,
  type DualGateReport,
  type OfficialValidateSummary,
  type ValidationIssue,
} from './validator-core.js';

/**
 * Resolve vendored MIT `easyeda-format-skill/validate-source.js` regardless of dist vs src execution.
 */
export function resolveVendorValidatorPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../../vendor/easyeda-format-skill/validate-source.js'),
    path.resolve(here, '../../../vendor/easyeda-format-skill/validate-source.js'),
    path.resolve(process.cwd(), 'vendor/easyeda-format-skill/validate-source.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(`Vendored validate-source.js not found. Checked: ${candidates.join(', ')}`);
}

/**
 * Run official vendored MIT `validate-source.js --json` against a `.epcb2`/`.esch2` file.
 */
export function runOfficialValidateSource(
  filePath: string,
  options: { lenient?: boolean; maxProblems?: number } = {},
): OfficialValidateSummary {
  const validatorScript = resolveVendorValidatorPath();
  const args = [validatorScript, filePath, '--json', '--max-problems', String(options.maxProblems ?? 100)];
  if (options.lenient) args.push('--lenient');

  let stdout = '';
  try {
    stdout = execFileSync(process.execPath, args, {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const e = err as { stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
    stdout = typeof e.stdout === 'string' ? e.stdout : e.stdout ? e.stdout.toString('utf8') : '';
    if (!stdout.trim()) {
      return {
        ok: false,
        errorCount: 1,
        warningCount: 0,
        infoCount: 0,
        problems: [
          {
            severity: 'error',
            code: 'VALIDATOR_EXEC_ERROR',
            message: e.message ?? 'validate-source.js failed without JSON stdout',
          },
        ],
      };
    }
  }

  try {
    const parsed = JSON.parse(stdout) as {
      ok?: boolean;
      summary?: { errors?: number; warnings?: number; info?: number };
      problems?: Array<{ severity: string; code: string; message: string; line?: number }>;
    };
    const errorCount = parsed.summary?.errors ?? 0;
    const warningCount = parsed.summary?.warnings ?? 0;
    const infoCount = parsed.summary?.info ?? 0;
    return {
      ok: Boolean(parsed.ok) && errorCount === 0,
      errorCount,
      warningCount,
      infoCount,
      problems: parsed.problems ?? [],
    };
  } catch (err) {
    return {
      ok: false,
      errorCount: 1,
      warningCount: 0,
      infoCount: 0,
      problems: [
        {
          severity: 'error',
          code: 'VALIDATOR_JSON_PARSE_ERROR',
          message: `Failed to parse validate-source.js JSON: ${(err as Error).message}`,
        },
      ],
    };
  }
}

export function runStrictSemanticChecks(filePath: string): ValidationIssue[] {
  return runStrictSemanticChecksOnStream(parseCrdtFile(filePath));
}

/**
 * Full dual-gate validation combining official MIT `validate-source.js`, strict semantic/enum checks,
 * and optional geometric clearance DRC.
 */
export function validatePcbDualGate(
  filePath: string,
  options: {
    strict: boolean;
    parsedPcb?: ParsedPcb;
    checkDrc?: boolean;
    minClearanceMm?: number;
  },
): DualGateReport {
  const official = runOfficialValidateSource(filePath, { lenient: !options.strict });
  const semanticIssues = runStrictSemanticChecks(filePath);
  const drcIssues =
    options.checkDrc && options.parsedPcb
      ? runGeometricDrc(options.parsedPcb, options.minClearanceMm ?? 0.12)
      : [];

  const semanticErrors = semanticIssues.filter((i) => i.severity === 'error').length;
  const semanticWarnings = semanticIssues.filter((i) => i.severity === 'warning').length;
  const drcErrors = drcIssues.filter((i) => i.severity === 'error').length;

  const totalErrors = official.errorCount + semanticErrors + drcErrors;
  const totalWarnings = official.warningCount + semanticWarnings;
  const ok = options.strict
    ? official.ok && official.warningCount === 0 && semanticErrors === 0 && drcErrors === 0
    : official.ok && semanticErrors === 0 && drcErrors === 0;

  return {
    filePath,
    ok,
    strictMode: options.strict,
    official,
    semanticIssues,
    drcIssues,
    summary: {
      totalErrors,
      totalWarnings,
    },
  };
}
