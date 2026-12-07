import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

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

/**
 * Probe for an optional JLCEDA Pro / EasyEDA Pro desktop CLI (`v4.1.70+`).
 * Always degrades cleanly to `mode: "offline"` when absent or bridge disconnected
 * so CI and clean laptops run 100% deterministically without a GUI install.
 */
export function probeLcedaBridge(timeoutMs = 2500): LcedaBridgeStatus {
  for (const bin of CANDIDATE_BINARIES) {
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
        const parsed = JSON.parse(docOut) as { ok?: boolean; value?: { connected?: boolean } };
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
    const parsed = JSON.parse(out) as { ok?: boolean; value?: { ok?: boolean } };
    const valid = Boolean(parsed.ok && parsed.value?.ok);
    return { ran: true, ok: valid, raw: parsed };
  } catch (err) {
    return { ran: true, ok: false, reason: (err as Error).message };
  }
}

/**
 * Optionally launch `lceda-pro open --headless <eprj3>` + `invoke` `eda.pcb_Drc.checkDetailed()`
 * on every board inside a forged `.eprj3` fixture project, then close the headless session.
 * Gracefully degrades to `{ ran: false, ok: true }` when `lceda-pro` is not installed locally.
 */
export function runOptionalDesktopHeadlessDrc(
  eprj3Path: string,
  bridge?: LcedaBridgeStatus,
): LcedaHeadlessDrcResult {
  const status = bridge ?? probeLcedaBridge();
  if (status.mode !== 'desktop-cli' || !status.executable) {
    return { ran: false, ok: true, reason: status.reason };
  }
  let sessionId: string | null = null;
  try {
    const openOut = execFileSync(status.executable, ['open', '--headless', eprj3Path], {
      encoding: 'utf8',
      timeout: 30000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const opened = JSON.parse(openOut) as { ok?: boolean; value?: { sessionId?: string } };
    sessionId = opened.value?.sessionId ?? null;
    if (!opened.ok || !sessionId) {
      return { ran: true, ok: false, reason: 'Failed to open headless lceda-pro session', raw: opened };
    }
    const invokeScript = `
      const boards = await eda.dmt_Board.getAllBoardsInfo();
      const pcbs = await eda.dmt_Pcb.getAllPcbsInfo();
      let totalViolations = 0;
      const details = [];
      for (const pcb of pcbs) {
        const openedUuid = await eda.dmt_EditorControl.openDocument(pcb.uuid);
        const drc = await eda.pcb_Drc.checkDetailed(true, false, false);
        const list = Array.isArray(drc) ? drc : (Array.isArray(drc?.list) ? drc.list : []);
        totalViolations += list.length;
        details.push({ name: pcb.name, opened: Boolean(openedUuid), violations: list.length });
      }
      return { boardsCount: boards.length, totalViolations, details };
    `;
    const invOut = execFileSync(
      status.executable,
      ['invoke', '--session', sessionId, '--code', invokeScript],
      { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const parsed = JSON.parse(invOut) as {
      ok?: boolean;
      value?: { boardsCount?: number; totalViolations?: number; details?: unknown[] };
    };
    const vCount = parsed.value?.totalViolations ?? 0;
    return {
      ran: true,
      ok: Boolean(parsed.ok && vCount === 0),
      boardsCount: parsed.value?.boardsCount ?? 0,
      violationCount: vCount,
      raw: parsed.value,
    };
  } catch (err) {
    return { ran: true, ok: false, reason: (err as Error).message };
  } finally {
    if (sessionId && status.executable) {
      try {
        execFileSync(status.executable, ['session', 'close', '--session', sessionId], {
          timeout: 8000,
          stdio: 'ignore',
        });
      } catch {
        // Ignore cleanup failures
      }
    }
  }
}
