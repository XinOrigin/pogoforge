import fs from 'node:fs';
import path from 'node:path';
import {
  loadProjectFromZipBytes,
  parsePcbContent,
  parseSchematicHintsFromContents,
} from './pcb-parser.js';
import type { Eprj3Manifest, ParsedPcb, ParsedProject, SchematicNetHint } from './types.js';

export {
  loadProjectFromMemoryFiles,
  loadProjectFromZipBytes,
  parsePcbContent,
  parseSchematicHintsFromContents,
} from './pcb-parser.js';

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

/**
 * Parse a single `.epcb2` file on disk into a rich, geometrically exact `ParsedPcb` structure.
 */
export function parsePcbFile(pcbFilePath: string, titleOverride?: string): ParsedPcb {
  const content = fs.readFileSync(pcbFilePath, 'utf8');
  return parsePcbContent(content, pcbFilePath, titleOverride);
}

/**
 * Extract lightweight schematic net hints (net labels, power flags, pin names) from `.esch2` files on disk.
 */
export function parseSchematicHints(eschFiles: string[]): Map<string, SchematicNetHint> {
  const contents: string[] = [];
  for (const file of eschFiles) {
    try {
      contents.push(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
  }
  return parseSchematicHintsFromContents(contents);
}

/**
 * Load an entire `.eprj3` project folder, manifest, `.epcb2` file, or `.zip`/`.epro2` archive containing `.epcb2`.
 */
export function loadProject(inputPath: string, pcbSelector?: string): ParsedProject {
  const abs = path.resolve(inputPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Input path does not exist: ${abs}`);
  }

  const stat = fs.statSync(abs);
  const lowerAbs = abs.toLowerCase();
  if (stat.isFile() && (lowerAbs.endsWith('.zip') || lowerAbs.endsWith('.epro2') || lowerAbs.endsWith('.epro'))) {
    const rawBuf = fs.readFileSync(abs);
    const proj = loadProjectFromZipBytes(new Uint8Array(rawBuf), path.basename(abs), pcbSelector);
    proj.projectDir = path.dirname(abs);
    proj.manifestPath = abs;
    return proj;
  }

  if (stat.isFile() && lowerAbs.endsWith('.epcb2')) {
    const pcb = parsePcbFile(abs);
    return {
      projectDir: path.dirname(abs),
      manifestPath: abs,
      projectName: pcb.pcbTitle,
      manifest: { name: pcb.pcbTitle, format: 'single-epcb2' },
      pcbs: [pcb],
      schematicNets: new Map(),
    };
  }

  const projectDir = stat.isDirectory() ? abs : path.dirname(abs);
  const allFiles = walkFiles(projectDir);
  const manifestPath =
    stat.isFile() && lowerAbs.endsWith('.eprj3')
      ? abs
      : allFiles.find((f) => f.toLowerCase().endsWith('.eprj3'));

  let manifest: Eprj3Manifest = { name: path.basename(projectDir), format: 'folder' };
  if (manifestPath) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Eprj3Manifest;
    } catch (err) {
      throw new Error(`Invalid .eprj3 manifest JSON at ${manifestPath}: ${(err as Error).message}`);
    }
  }

  const epcbFiles = allFiles.filter((f) => f.toLowerCase().endsWith('.epcb2')).sort();
  if (epcbFiles.length === 0) {
    throw new Error(`No .epcb2 PCB files found under ${projectDir}`);
  }

  const profilePcbTitles = new Map<string, string>();
  for (const p of Object.values(manifest.profile?.pcbs ?? {})) {
    if (p.uuid && p.title) profilePcbTitles.set(p.uuid, p.title);
  }

  const pcbs: ParsedPcb[] = [];
  for (const f of epcbFiles) {
    const base = path.basename(f, '.epcb2');
    if (pcbSelector && base.toLowerCase() !== pcbSelector.toLowerCase() && f !== pcbSelector) {
      continue;
    }
    const parsed = parsePcbFile(f);
    const titleFromManifest = profilePcbTitles.get(parsed.pcbUuid);
    if (titleFromManifest) parsed.pcbTitle = titleFromManifest;
    pcbs.push(parsed);
  }

  if (pcbs.length === 0) {
    throw new Error(
      `No matching .epcb2 found for selector "${pcbSelector}" (available: ${epcbFiles.map((f) => path.basename(f)).join(', ')})`,
    );
  }

  pcbs.sort((a, b) => b.tracks.length + b.vias.length - (a.tracks.length + a.vias.length));

  const eschFiles = allFiles.filter((f) => f.toLowerCase().endsWith('.esch2')).sort();
  const schematicNets = parseSchematicHints(eschFiles);

  return {
    projectDir,
    manifestPath: manifestPath ?? path.join(projectDir, `${manifest.name}.eprj3`),
    projectName: manifest.name || path.basename(projectDir),
    manifest,
    pcbs,
    schematicNets,
  };
}
