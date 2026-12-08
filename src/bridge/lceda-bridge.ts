import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LcedaBridgeStatus {
  mode: 'desktop-cli' | 'offline';
  executable: string | null;
  edition: 'lceda-pro' | 'easyeda-pro' | null;
  version: string | null;
  connected: boolean;
  reason: string;
}

export interface LcedaFormatValidateResult {
  ran: boolean;
  ok: boolean;
  raw?: unknown;
  reason?: string;
}

export interface LcedaHeadlessDrcResult {
  ran: boolean;
  ok: boolean;
  boardsCount?: number;
  violationCount?: number;
  reason?: string;
  raw?: unknown;
}

const CANDIDATE_BINARIES = [
  process.env.LCEDA_PRO_CLI,
  process.env.EASYEDA_PRO_CLI,
  'lceda-pro',
  'easyeda-pro',
  '/Applications/LCEDA-Pro.app/Contents/MacOS/lceda-pro',
  '/Applications/EasyEDA-Pro.app/Contents/MacOS/easyeda-pro',
  '/opt/lceda-pro/lceda-pro',
].filter((v): v is string => Boolean(v));

function parseCliJson<T>(raw: string): T {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (idx < 0 || end < idx) {
    throw new Error(`No JSON payload found in CLI output: ${trimmed.slice(0, 120)}`);
  }
  return JSON.parse(trimmed.slice(idx, end + 1)) as T;
}

/**
 * Probe for an optional JLCEDA Pro / EasyEDA Pro desktop CLI (`v4.1.70+`).
 * Always degrades cleanly to `mode: "offline"` when absent or bridge disconnected
 * so CI and clean laptops run 100% deterministically without a GUI install.
 */
export function probeLcedaBridge(timeoutMs = 15000): LcedaBridgeStatus {
  const candidates = [
    process.env.LCEDA_PRO_CLI,
    process.env.EASYEDA_PRO_CLI,
    ...CANDIDATE_BINARIES,
  ].filter((v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx);
  for (const bin of candidates) {
    if (bin.startsWith('/') && !fs.existsSync(bin)) continue;
    try {
      const helpOut = execFileSync(bin, ['--help'], {
        encoding: 'utf8',
        timeout: timeoutMs,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const firstLine = helpOut.split(/\r?\n/)[0]?.trim() ?? '';
      const edition = bin.includes('easyeda') ? 'easyeda-pro' : 'lceda-pro';
      let connected = false;
      try {
        const docOut = execFileSync(bin, ['doctor'], {
          encoding: 'utf8',
          timeout: timeoutMs,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const parsed = parseCliJson<{ ok?: boolean; value?: { connected?: boolean } }>(docOut);
        connected = Boolean(parsed.ok && parsed.value?.connected);
      } catch {
        connected = false;
      }
      return {
        mode: 'desktop-cli',
        executable: bin,
        edition,
        version: firstLine || 'detected',
        connected,
        reason: connected
          ? 'JLCEDA Pro desktop CLI detected with live bridge'
          : 'JLCEDA Pro CLI executable detected (offline CLI subcommands available, GUI bridge inactive)',
      };
    } catch {
      continue;
    }
  }
  return {
    mode: 'offline',
    executable: null,
    edition: null,
    version: null,
    connected: false,
    reason: 'lceda-pro/easyeda-pro not installed; running 100% deterministic offline engine',
  };
}

/**
 * Optionally invoke `lceda-pro format validate --file <path>` when the desktop CLI is present.
 * Note: `format validate` works without a running GUI bridge!
 */
export function runOptionalDesktopFormatValidate(
  filePath: string,
  bridge?: LcedaBridgeStatus,
): LcedaFormatValidateResult {
  const status = bridge ?? probeLcedaBridge();
  if (status.mode !== 'desktop-cli' || !status.executable) {
    return { ran: false, ok: true, reason: status.reason };
  }
  try {
    const out = execFileSync(status.executable, ['format', 'validate', '--file', filePath], {
      encoding: 'utf8',
      timeout: 15000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const parsed = parseCliJson<{ ok?: boolean; value?: { ok?: boolean } }>(out);
    const valid = Boolean(parsed.ok && parsed.value?.ok);
    return { ran: true, ok: valid, raw: parsed };
  } catch (err) {
    return { ran: true, ok: false, reason: (err as Error).message };
  }
}

export function runOptionalDesktopHeadlessDrc(
  eprj3Path: string,
  bridge?: LcedaBridgeStatus,
): LcedaHeadlessDrcResult {
  const status = bridge ?? probeLcedaBridge();
  if (status.mode !== 'desktop-cli' || !status.executable) {
    return { ran: false, ok: true, reason: status.reason };
  }
  let sessionId: string | null = null;
  const tmpScriptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-drc-'));
  try {
    const openOut = execFileSync(status.executable, ['open', '--path', eprj3Path, '--headless'], {
      encoding: 'utf8',
      timeout: 60000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const opened = parseCliJson<{ ok?: boolean; value?: { sessionId?: string } }>(openOut);
    sessionId = opened.value?.sessionId ?? null;
    if (!opened.ok || !sessionId) {
      return { ran: true, ok: false, reason: 'Failed to open headless lceda-pro session', raw: opened };
    }
    const invokeScript = `
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      let boards = [];
      let pcbs = [];
      for (let t = 0; t < 20; t++) {
        boards = (await eda.dmt_Board.getAllBoardsInfo()) || [];
        pcbs = (await eda.dmt_Pcb.getAllPcbsInfo()) || [];
        if (pcbs.length > 0) break;
        await sleep(300);
      }
      let totalViolations = 0;
      let allPassed = pcbs.length > 0;
      const details = [];
      for (const pcb of pcbs) {
        const openedUuid = await eda.dmt_EditorControl.openDocument(pcb.uuid);
        if (!openedUuid) {
          allPassed = false;
          details.push({ name: pcb.name, opened: false, passed: false, violations: 0, error: 'openDocument failed' });
          continue;
        }
        if (typeof eda.dmt_EditorControl.waitForDocumentReady === 'function') {
          const ready = await eda.dmt_EditorControl.waitForDocumentReady(pcb.uuid);
          if (ready === false) {
            allPassed = false;
            details.push({ name: pcb.name, opened: true, passed: false, violations: 0, error: 'waitForDocumentReady returned false' });
            continue;
          }
        }
        await sleep(1200);
        let drc = await eda.pcb_Drc.checkDetailed({ strict: false });
        for (let retry = 0; retry < 3; retry++) {
          const st = drc && typeof drc === 'object' ? drc.state : undefined;
          if (st === 'checking' || st === 'notChecked' || drc == null || drc === false) {
            await sleep(800);
            drc = await eda.pcb_Drc.checkDetailed({ strict: false });
          } else {
            break;
          }
        }
        const list = Array.isArray(drc)
          ? drc
          : (Array.isArray(drc?.violations)
              ? drc.violations
              : (Array.isArray(drc?.errors)
                  ? drc.errors
                  : (Array.isArray(drc?.list)
                      ? drc.list
                      : (Array.isArray(drc?.failedItems) ? drc.failedItems : []))));
        const totalCount = typeof drc?.totalCount === 'number' ? drc.totalCount : list.length;
        const failedItemsCount = typeof drc?.failedItems === 'number'
          ? drc.failedItems
          : (Array.isArray(drc?.failedItems) ? drc.failedItems.length : 0);
        const state = drc && typeof drc === 'object' ? drc.state : undefined;
        const effectiveViolations = Math.max(list.length, totalCount);
        const passed = typeof drc === 'boolean'
          ? drc
          : (typeof drc?.passed === 'boolean'
              ? drc.passed
              : (typeof drc?.ok === 'boolean'
                  ? drc.ok
                  : (state === 'failed' || state === 'incomplete' || state === 'notChecked' || state === 'checking'
                      ? false
                      : effectiveViolations === 0 && failedItemsCount === 0)));
        if (!passed || effectiveViolations > 0) allPassed = false;
        totalViolations += effectiveViolations;
        const detail = { name: pcb.name, opened: true, passed, violations: effectiveViolations };
        if (state !== undefined) detail.state = state;
        if (typeof drc?.totalCount === 'number') detail.totalCount = drc.totalCount;
        if (typeof drc?.failedItems === 'number') detail.failedItems = drc.failedItems;
        if (!passed || effectiveViolations > 0) {
          detail.drcType = typeof drc;
          detail.drcKeys = drc && typeof drc === 'object' ? Object.keys(drc) : [];
          detail.rawPreview = typeof drc === 'object' && drc !== null
            ? JSON.stringify(drc).slice(0, 600)
            : String(drc);
        }
        details.push(detail);
      }
      return { boardsCount: boards.length, totalViolations, allPassed, details };
    `;
    const tmpScriptPath = path.join(tmpScriptDir, 'drc-invoke.js');
    fs.writeFileSync(tmpScriptPath, invokeScript, 'utf8');
    const invOut = execFileSync(
      status.executable,
      ['invoke', '--session', sessionId, '--code-file', tmpScriptPath],
      { encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const parsed = parseCliJson<{
      ok?: boolean;
      value?: { boardsCount?: number; totalViolations?: number; allPassed?: boolean; details?: unknown[] };
    }>(invOut);
    const vCount = parsed.value?.totalViolations ?? 0;
    const allPassed = parsed.value?.allPassed ?? vCount === 0;
    return {
      ran: true,
      ok: Boolean(parsed.ok && allPassed && vCount === 0),
      boardsCount: parsed.value?.boardsCount ?? 0,
      violationCount: vCount,
      raw: parsed.value,
    };
  } catch (err) {
    return { ran: true, ok: false, reason: (err as Error).message };
  } finally {
    if (sessionId && status.executable) {
      try {
        execFileSync(status.executable, ['session', 'close', '--session', sessionId, '--destroy'], {
          timeout: 8000,
          stdio: 'ignore',
        });
      } catch {
        // Ignore cleanup failures
      }
    }
    try {
      fs.rmSync(tmpScriptDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failures
    }
  }
}
