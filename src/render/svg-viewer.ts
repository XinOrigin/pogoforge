import fs from 'node:fs';
import path from 'node:path';
import { buildInteractiveViewerHtml, type ViewerRenderOptions } from './svg-viewer-core.js';

export { buildInteractiveViewerHtml, type ViewerRenderOptions } from './svg-viewer-core.js';

export function renderInteractiveViewer(
  opts: ViewerRenderOptions & { outputHtmlPath: string },
): string {
  const html = buildInteractiveViewerHtml(opts);
  fs.mkdirSync(path.dirname(opts.outputHtmlPath), { recursive: true });
  fs.writeFileSync(opts.outputHtmlPath, html, 'utf8');
  return opts.outputHtmlPath;
}
