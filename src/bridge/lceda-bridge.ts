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
