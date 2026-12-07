import crypto from 'node:crypto';
import fs from 'node:fs';
import type { CrdtDocument, CrdtEnvelope, CrdtRecord, CrdtStream, DocHeadPayload } from './types.js';

/**
 * Compute deterministic SHA-256 hex digest of UTF-8 text or Buffer.
 */
export function sha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Parse a JLCEDA Pro / EasyEDA Pro pipe-delimited V3 CRDT file (`.epcb2` / `.esch2` / `.ecfg`).
 *
 * Verified framing rules (`easyeda-format-skill` & `easyeda-viewer/src/core/parse/records.ts`):
 * - Each non-empty LF line is `{outerJson}||{innerJson}|` (trailing `|` optional on last line).
 * - Multi-document streams segment sequentially on `outer.type === "DOCHEAD"`; outer JSON has NO `doc` key.
 * - Per `(segment, type, id)`, highest numeric `ticket` wins; tie-break by lexicographically larger `client`.
 * - Empty inner payload (`||` or `||""`) tombstones the atom (deletes it from live state).
 * - `DELETE_DOC` with `{ isDelete: true }` marks the whole document segment deleted.
 */
export function parseCrdtStream(content: string, filePath = '<memory>'): CrdtStream {
  const sha256 = sha256Hex(content);
  const lines = content.split(/\r?\n/);
  const docs: CrdtDocument[] = [];
  const docByKey = new Map<string, CrdtDocument>();
  const malformedLines: Array<{ lineNo: number; reason: string; preview: string }> = [];

  let currentDoc: CrdtDocument | null = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    if (raw === undefined) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const lineNo = idx + 1;
    const sep = trimmed.indexOf('||');
    if (sep === -1) {
      malformedLines.push({
        lineNo,
        reason: 'MISSING_DOUBLE_PIPE_DELIMITER',
        preview: trimmed.slice(0, 120),
      });
      continue;
    }

    const outerStr = trimmed.slice(0, sep);
    let innerStr = trimmed.slice(sep + 2);
    if (innerStr.endsWith('|')) {
      innerStr = innerStr.slice(0, -1);
    }

    let outer: CrdtEnvelope;
    try {
      const parsed = JSON.parse(outerStr);
      if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
        throw new Error('Outer envelope missing string type');
      }
      outer = parsed as CrdtEnvelope;
    } catch (err) {
      malformedLines.push({
        lineNo,
        reason: `INVALID_OUTER_JSON: ${(err as Error).message}`,
        preview: trimmed.slice(0, 120),
      });
      continue;
    }

    let inner: Record<string, unknown> | null = null;
    if (innerStr === '' || innerStr === '""') {
      inner = null; // tombstone delete
    } else {
      try {
        const parsedInner = JSON.parse(innerStr);
        if (parsedInner === '' || parsedInner === null) {
          inner = null;
        } else if (typeof parsedInner === 'object' && !Array.isArray(parsedInner)) {
          inner = parsedInner as Record<string, unknown>;
        } else {
          malformedLines.push({
            lineNo,
            reason: 'INNER_JSON_NOT_OBJECT',
            preview: trimmed.slice(0, 120),
          });
          continue;
        }
      } catch (err) {
        malformedLines.push({
          lineNo,
          reason: `INVALID_INNER_JSON: ${(err as Error).message}`,
          preview: trimmed.slice(0, 120),
        });
        continue;
      }
    }

    if (outer.type === 'DOCHEAD') {
      if (!inner || typeof inner.docType !== 'string' || typeof inner.uuid !== 'string') {
        malformedLines.push({
          lineNo,
          reason: 'INVALID_DOCHEAD_PAYLOAD',
          preview: trimmed.slice(0, 120),
        });
        currentDoc = null;
        continue;
      }
      const head = inner as unknown as DocHeadPayload;
      const client = typeof head.client === 'string' ? head.client : '';
      const segKey = `${head.docType}\u0000${head.uuid}`;
      let doc = docByKey.get(segKey);
      if (!doc) {
        doc = {
          docType: head.docType,
          uuid: head.uuid,
          client,
          head,
          headTicket: Number(outer.ticket ?? 0),
          deleted: false,
          atoms: new Map<string, CrdtRecord>(),
          rawRecordCount: 0,
        };
        docByKey.set(segKey, doc);
        docs.push(doc);
      } else {
        doc.head = head;
        doc.client = client || doc.client;
        doc.headTicket = Math.max(doc.headTicket, Number(outer.ticket ?? 0));
      }
      currentDoc = doc;
      continue;
    }

    if (!currentDoc) {
      malformedLines.push({
        lineNo,
        reason: 'RECORD_BEFORE_DOCHEAD',
        preview: trimmed.slice(0, 120),
      });
      continue;
    }

    currentDoc.rawRecordCount += 1;

    if (outer.type === 'DELETE_DOC') {
      if (inner && inner.isDelete === true) {
        currentDoc.deleted = true;
      }
      continue;
    }

    const atomId = outer.id ?? outer.type;
    const atomKey = `${outer.type}\u0000${atomId}`;
    const nextRec: CrdtRecord = { lineNo, outer, inner, rawLine: trimmed };
    const existing = currentDoc.atoms.get(atomKey);

    if (!existing) {
      currentDoc.atoms.set(atomKey, nextRec);
    } else {
      const nextTicket = Number(outer.ticket ?? 0);
      const prevTicket = Number(existing.outer.ticket ?? 0);
      if (nextTicket > prevTicket || (nextTicket === prevTicket && lineNo > existing.lineNo)) {
        currentDoc.atoms.set(atomKey, nextRec);
      }
    }
  }

  return { filePath, sha256, docs, malformedLines };
}

export function parseCrdtFile(filePath: string): CrdtStream {
  const content = fs.readFileSync(filePath, 'utf8');
  return parseCrdtStream(content, filePath);
}

/**
 * Return all live (non-tombstoned) atoms of a given type inside a CRDT document.
 */
export function getLiveAtoms(doc: CrdtDocument, type: string): CrdtRecord[] {
  const out: CrdtRecord[] = [];
  const prefix = `${type}\u0000`;
  for (const [k, rec] of doc.atoms.entries()) {
    if (k.startsWith(prefix) && rec.inner !== null) {
      out.push(rec);
    }
  }
  return out;
}

/**
 * Compute deterministic SHA-256 over all live POURED atoms in a PCB document,
 * proving zero unintended mutation of copper-pour geometry.
 */
export function computePouredSha256(pcbDoc: CrdtDocument): { sha256: string; count: number } {
  const poured = getLiveAtoms(pcbDoc, 'POURED').sort((a, b) =>
    String(a.outer.id ?? '').localeCompare(String(b.outer.id ?? '')),
  );
  const canonical = poured.map((r) => `${r.outer.id ?? ''}||${JSON.stringify(r.inner)}`).join('\n');
  return { sha256: sha256Hex(canonical), count: poured.length };
}

/**
 * Format a single pipe-delimited V3 CRDT record line.
 */
export function formatCrdtLine(
  outer: CrdtEnvelope,
  inner: Record<string, unknown> | null,
  trailingPipe = true,
): string {
  const outerJson = JSON.stringify(outer);
  const innerJson = inner === null ? '' : JSON.stringify(inner);
  return `${outerJson}||${innerJson}${trailingPipe ? '|' : ''}`;
}

/**
 * Serialize a list of CRDT lines to LF-separated UTF-8 text where every line
 * except the final line carries a trailing `|` and the file has NO trailing LF
 * (matching verified real EasyEDA / JLCEDA Pro v4.1.126 `.epcb2` streams so the
 * final record is never dropped on headless/GUI load).
 */
export function serializeCrdtLines(lines: Array<{ outer: CrdtEnvelope; inner: Record<string, unknown> | null }>): string {
  return lines
    .map((item, idx) => formatCrdtLine(item.outer, item.inner, idx < lines.length - 1))
    .join('\n');
}

/**
 * Parse EasyEDA JSON-array atom IDs such as `["PAD_NET","e10","1","e1"]` or `["RULE","SOLDER","solderMaskExpansion"]`.
 */
export function parseTupleId(id: string | undefined): unknown[] | null {
  if (!id || !id.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(id);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
