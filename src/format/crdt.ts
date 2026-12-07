import fs from 'node:fs';
import { parseCrdtStream } from './crdt-core.js';
import type { CrdtStream } from './types.js';

export {
  computePouredSha256,
  formatCrdtLine,
  getLiveAtoms,
  parseCrdtStream,
  parseTupleId,
  serializeCrdtLines,
  sha256Hex,
} from './crdt-core.js';

export function parseCrdtFile(filePath: string): CrdtStream {
  const content = fs.readFileSync(filePath, 'utf8');
  return parseCrdtStream(content, filePath);
}
