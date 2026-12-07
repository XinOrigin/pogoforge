import fs from 'node:fs';
import path from 'node:path';
import { mapDutToCarrier, milToMm, round3 } from '../format/geometry.js';
import { LAYER, type ParsedPcb, type Point2D } from '../format/types.js';
import type { EmittedFixtureResult } from '../patch/emitter.js';
import type { CarrierLayoutPlan } from '../router/escape-router.js';
import type { DftPlanResult } from '../solver/dft-solver.js';
import type { DualGateReport } from '../validate/validator.js';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layerColor(layerId: number): string {
  switch (layerId) {
    case LAYER.TOP:
      return '#ff5555';
    case LAYER.BOTTOM:
      return '#4dabf7';
    case LAYER.INNER1:
      return '#fcc419';
    case LAYER.INNER2:
      return '#51cf66';
    default:
      return '#ced4da';
  }
}

/**
 * Pure TypeScript, zero-Chrome interactive single-file HTML + inline SVG 3-layer microscope viewer:
 * - Layer 1: Carrier PCB (outline, mirrored pogo receptacles, 2.54mm headers, multi-layer tracks/vias, M3 holes)
 * - Layer 2: 1.6 mm FR4 Locating Plate (milled DUT cavity with +0.20mm slip-fit & D2.0mm dogbone reliefs)
 * - Layer 3: Mirrored DUT overlay (board outline, MLCC IPC-9704 strain keepouts, support posts, force-centroid vector)
 */
export function renderInteractiveViewer(opts: {
  dutPcb: ParsedPcb;
  projectName: string;
  plan: DftPlanResult;
  layout: CarrierLayoutPlan;
  emitted: EmittedFixtureResult;
  carrierGate: DualGateReport;
  guideGate: DualGateReport;
  outputHtmlPath: string;
}): string {
  const { dutPcb, projectName, plan, layout, emitted, carrierGate, guideGate, outputHtmlPath } = opts;
  const pad = 160; // mil margin around SVG canvas
  const W = layout.carrierWidthMil;
  const H = layout.carrierHeightMil;
  const vbX = -pad;
  const vbY = -pad;
  const vbW = W + pad * 2;
  const vbH = H + pad * 2;

  // Flip Y for SVG screen space (PCB is Y-UP, SVG is Y-DOWN)
  const sy = (yMil: number) => round3(H - yMil);
  const sx = (xMil: number) => round3(xMil);

  const boardSide: 'bottom' | 'top' = plan.selectedSide === 'top' ? 'top' : 'bottom';
  const dutMirroredOutline = dutPcb.outlinePoly
    .map((pt) => {
      const m = mapDutToCarrier(
        pt,
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      return `${sx(m.x)},${sy(m.y)}`;
    })
    .join(' ');

  // Carrier copper tracks
  const tracksSvg = layout.tracks
    .map(
      (t) =>
        `<line x1="${sx(t.x1)}" y1="${sy(t.y1)}" x2="${sx(t.x2)}" y2="${sy(t.y2)}" stroke="${layerColor(t.layerId)}" stroke-width="${round3(t.widthMil)}" stroke-linecap="round" opacity="0.9"><title>${esc(t.netName)} (L${t.layerId})</title></line>`,
    )
    .join('\n');

  // Carrier vias
  const viasSvg = layout.vias
    .map(
      (v) =>
        `<g><circle cx="${sx(v.x)}" cy="${sy(v.y)}" r="${round3(v.viaDiameterMil / 2)}" fill="#e9ecef" stroke="#212529" stroke-width="2"/><circle cx="${sx(v.x)}" cy="${sy(v.y)}" r="${round3(v.holeDiameterMil / 2)}" fill="#0b0f17"/></g>`,
    )
    .join('\n');

  // Pogo probes (mirrored 1:1 on carrier) with adaptive density-aware label sizing & radial offsets
  const denseProbes = layout.probes.length > 30;
  const labelFontSize = denseProbes ? 24 : 34;
  const probesSvg = layout.probes
    .map((p, idx) => {
      const rPad = round3(p.padDiameterMil / 2);
      const rDrill = round3(p.drillMil / 2);
      // Alternate label quadrant to minimize collisions in tight pitch clusters
      const ox = idx % 2 === 0 ? rPad + 10 : -(rPad + 10);
      const oy = idx % 4 < 2 ? -rPad - 8 : rPad + labelFontSize;
      const anchor = idx % 2 === 0 ? 'start' : 'end';
      return `<g class="probe" data-ref="${esc(p.probeRef)}" data-net="${esc(p.netName)}">
        <circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="${rPad}" fill="#ffd43b" stroke="#f08c00" stroke-width="4"/>
        <circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="${rDrill}" fill="#0b0f17"/>
        ${
          denseProbes && idx % 2 === 1
            ? ''
            : `<text class="probe-label" x="${round3(sx(p.x) + ox)}" y="${round3(sy(p.y) + oy)}" text-anchor="${anchor}" font-size="${labelFontSize}" fill="#ffe066" font-family="monospace">${esc(p.probeRef)}</text>`
        }
        <title>${esc(p.probeRef)} | ${esc(p.netName)} | Carrier (${round3(milToMm(p.x))}, ${round3(milToMm(p.y))}) mm</title>
      </g>`;
    })
    .join('\n');

  // 2.54mm Headers
  const headersSvg = layout.headers
    .map((h) =>
      h.pins
        .map((pin) => {
          const r = 32;
          return `<g>
            ${
              pin.pinNum === 1
                ? `<rect x="${sx(pin.x) - r}" y="${sy(pin.y) - r}" width="${r * 2}" height="${r * 2}" fill="#69db7c" stroke="#2b8a3e" stroke-width="3"/>`
                : `<circle cx="${sx(pin.x)}" cy="${sy(pin.y)}" r="${r}" fill="#69db7c" stroke="#2b8a3e" stroke-width="3"/>`
            }
            <circle cx="${sx(pin.x)}" cy="${sy(pin.y)}" r="19" fill="#0b0f17"/>
            <title>${esc(pin.headerRef)}.${pin.pinNum} -> ${esc(pin.probeRef)} (${esc(pin.netName)})</title>
          </g>`;
        })
        .join('\n'),
    )
    .join('\n');

  // 4x M3 Mounting holes
  const m3Svg = layout.mountingHoles
    .map(
      (m) =>
        `<g><circle cx="${sx(m.x)}" cy="${sy(m.y)}" r="${round3(m.padMil / 2)}" fill="none" stroke="#adb5bd" stroke-width="5" stroke-dasharray="14 8"/><circle cx="${sx(m.x)}" cy="${sy(m.y)}" r="${round3(m.drillMil / 2)}" fill="#0b0f17" stroke="#f8f9fa" stroke-width="4"/><text x="${sx(m.x) + 75}" y="${sy(m.y) + 12}" font-size="34" fill="#ced4da" font-family="monospace">${esc(m.id)}</text></g>`,
    )
    .join('\n');

  // FR4 Locating Plate Cavity with dogbone corner circles visualization
  const slipMil = 0.2 / 0.0254;
  const dutW = layout.dutBBoxMil.maxX - layout.dutBBoxMil.minX;
  const dutH = layout.dutBBoxMil.maxY - layout.dutBBoxMil.minY;
  const cx0 = layout.apronOffsetXMil - slipMil;
  const cy0 = layout.apronOffsetYMil - slipMil;
  const cw = dutW + slipMil * 2;
  const ch = dutH + slipMil * 2;
  const dogR = round3(1.0 / 0.0254);
  const dogCorners: Point2D[] = [
    { x: cx0, y: cy0 },
    { x: cx0 + cw, y: cy0 },
    { x: cx0 + cw, y: cy0 + ch },
    { x: cx0, y: cy0 + ch },
  ];
  const guidePlateSvg = `
    <rect x="${sx(0)}" y="${sy(H)}" width="${round3(W)}" height="${round3(H)}" fill="rgba(46, 204, 113, 0.08)" stroke="#2ecc71" stroke-width="10" stroke-dasharray="28 14"/>
    <rect x="${sx(cx0)}" y="${sy(cy0 + ch)}" width="${round3(cw)}" height="${round3(ch)}" fill="rgba(11, 15, 23, 0.45)" stroke="#20c997" stroke-width="8"/>
    ${dogCorners.map((c) => `<circle cx="${sx(c.x)}" cy="${sy(c.y)}" r="${dogR}" fill="rgba(32, 201, 151, 0.28)" stroke="#20c997" stroke-width="5"/>`).join('\n')}
  `;

  // MLCC Strain Keepouts & Support Posts & Force Centroid
  const mlccKeepoutsSvg = plan.keepoutModel.keepouts
    .filter((k) => k.reason === 'MLCC_STRAIN_IPC9704')
    .slice(0, 60)
    .map((k) => {
      const p1 = mapDutToCarrier(
        { x: k.keepoutBBoxMil.minX, y: k.keepoutBBoxMil.minY },
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      const p2 = mapDutToCarrier(
        { x: k.keepoutBBoxMil.maxX, y: k.keepoutBBoxMil.maxY },
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.max(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);
      return `<rect x="${sx(rx)}" y="${sy(ry)}" width="${round3(rw)}" height="${round3(rh)}" fill="rgba(255, 107, 107, 0.14)" stroke="#ff6b6b" stroke-width="4" stroke-dasharray="12 8"><title>IPC-9704 MLCC keepout: ${esc(k.designator)} (${esc(k.packageName)})</title></rect>`;
    })
    .join('\n');

  const supportSvg = plan.supportPosts
    .map((sp) => {
      const mp = mapDutToCarrier(
        { x: sp.x, y: sp.y },
        layout.dutBBoxMil,
        boardSide,
        layout.apronOffsetXMil,
        layout.apronOffsetYMil,
      );
      const r = round3((sp.diameterMm / 2) / 0.0254);
      return `<g><circle cx="${sx(mp.x)}" cy="${sy(mp.y)}" r="${r}" fill="rgba(116, 192, 252, 0.35)" stroke="#74c0fc" stroke-width="6"/><text x="${sx(mp.x) + r + 10}" y="${sy(mp.y) + 12}" font-size="34" fill="#74c0fc" font-family="monospace">${esc(sp.id)}</text><title>${esc(sp.id)}: ${esc(sp.reason)}</title></g>`;
    })
    .join('\n');

  const bc = mapDutToCarrier(
    plan.mechanics.boardCenterMil,
    layout.dutBBoxMil,
    boardSide,
    layout.apronOffsetXMil,
    layout.apronOffsetYMil,
  );
  const fc = mapDutToCarrier(
    plan.mechanics.forceCentroidMil,
    layout.dutBBoxMil,
    boardSide,
    layout.apronOffsetXMil,
    layout.apronOffsetYMil,
  );
  const centroidSvg = `
    <line x1="${sx(bc.x)}" y1="${sy(bc.y)}" x2="${sx(fc.x)}" y2="${sy(fc.y)}" stroke="#ff922b" stroke-width="10" stroke-dasharray="18 10"/>
    <circle cx="${sx(bc.x)}" cy="${sy(bc.y)}" r="26" fill="none" stroke="#ffffff" stroke-width="6"><title>DUT Board Center</title></circle>
    <circle cx="${sx(fc.x)}" cy="${sy(fc.y)}" r="24" fill="#ff922b" stroke="#fff" stroke-width="5"><title>Probe Force Centroid (${plan.mechanics.totalSpringForceKgf} kgf, drift ${plan.mechanics.centroidDriftMm} mm)</title></circle>
  `;

  const probeRowsHtml = layout.probes
    .map((cp) => {
      const sp = plan.probes.find((p) => p.probeRef === cp.probeRef);
      const isUnrouted = layout.unroutedNets.some((u) => u.probeRef === cp.probeRef);
      const catShort = (sp?.category ?? 'SIG').replace('SWD_JTAG', 'SWD').replace('RESET_BOOT', 'RST').replace('UART_DEBUG', 'UART').replace('GROUND', 'GND').replace('POWER', 'PWR');
      return `<tr>
        <td><b>${esc(cp.probeRef)}</b></td>
        <td class="net-cell" title="${esc(cp.netName)}"><code>${esc(cp.netName)}</code></td>
        <td>${esc(catShort)}</td>
        <td class="coord-cell">${milToMm(cp.x).toFixed(1)}, ${milToMm(cp.y).toFixed(1)}</td>
        <td><span class="pill ${isUnrouted ? 'warn' : 'ok'}">${isUnrouted ? 'UNRT' : 'ROUTED'}</span></td>
      </tr>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<title>PogoForge 2.0 Microscope — ${esc(projectName)}</title>
<style>
  * { box-sizing: border-box; }
  :root { color-scheme: dark; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f17; color: #e9ecef; display: grid; grid-template-columns: minmax(0, 1fr) 440px; height: 100vh; width: 100vw; overflow: hidden; }
  .stage { display: flex; flex-direction: column; border-right: 1px solid #212a3a; min-width: 0; min-height: 0; height: 100vh; }
  .toolbar { padding: 10px 16px; background: #111827; border-bottom: 1px solid #212a3a; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; flex-shrink: 0; }
  .toolbar h1 { font-size: 15px; margin: 0; color: #f8f9fa; }
  .toolbar label { font-size: 12px; display: inline-flex; align-items: center; gap: 5px; cursor: pointer; background: #1e293b; padding: 4px 10px; border-radius: 6px; }
  .canvas-wrap { flex: 1; min-height: 0; min-width: 0; display: flex; align-items: center; justify-content: center; padding: 14px; overflow: hidden; }
  svg { width: 100%; height: 100%; max-width: 100%; max-height: 100%; display: block; background: #0d1320; border: 1px solid #1f2937; border-radius: 8px; }
  .sidebar { padding: 14px; overflow-y: auto; overflow-x: hidden; background: #0f1623; font-size: 12px; min-height: 0; height: 100vh; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
  .card { background: #172133; border: 1px solid #26344d; border-radius: 8px; padding: 8px 10px; }
  .card .k { color: #94a3b8; font-size: 11px; }
  .card .v { font-size: 15px; font-weight: 700; margin-top: 2px; color: #f8fafc; }
  .pill { display: inline-block; padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; white-space: nowrap; }
  .pill.ok { background: rgba(32, 201, 151, 0.2); color: #63e6be; border: 1px solid #20c997; }
  .pill.warn { background: rgba(255, 146, 43, 0.2); color: #ffc078; border: 1px solid #ff922b; }
  table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 8px; font-size: 11.5px; }
  th, td { text-align: left; padding: 5px 4px; border-bottom: 1px solid #1f2a3d; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  th { color: #94a3b8; font-weight: 600; position: sticky; top: 0; background: #0f1623; }
  .net-cell { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .coord-cell { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #cbd5e1; }
</style>
</head>
<body>
  <div class="stage">
    <div class="toolbar">
      <h1>PogoForge 2.0 · ${esc(projectName)} (${esc(plan.profile.toUpperCase())} / ${esc(plan.pogoSpec.series)})</h1>
      <label><input type="checkbox" checked onchange="toggle('layer-carrier', this.checked)"/> Carrier PCB (${layout.layerCount}L)</label>
      <label><input type="checkbox" checked onchange="toggle('layer-guide', this.checked)"/> FR4 Locating Plate</label>
      <label><input type="checkbox" checked onchange="toggle('layer-dut', this.checked)"/> DUT Outline &amp; MLCC Keepouts</label>
      <label><input type="checkbox" checked onchange="toggle('layer-mech', this.checked)"/> Force Centroid &amp; Support Posts</label>
    </div>
    <div class="canvas-wrap">
      <svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
        <g id="layer-carrier">
          <rect x="0" y="0" width="${round3(W)}" height="${round3(H)}" fill="#111b2e" stroke="#e599f7" stroke-width="10"/>
          ${tracksSvg}
          ${viasSvg}
          ${headersSvg}
          ${probesSvg}
          ${m3Svg}
        </g>
        <g id="layer-guide">
          ${guidePlateSvg}
        </g>
        <g id="layer-dut">
          <polygon points="${dutMirroredOutline}" fill="none" stroke="#38d9a9" stroke-width="8" stroke-dasharray="20 10"/>
          ${mlccKeepoutsSvg}
        </g>
        <g id="layer-mech">
          ${supportSvg}
          ${centroidSvg}
        </g>
      </svg>
    </div>
  </div>
  <div class="sidebar">
    <div class="cards">
      <div class="card"><div class="k">CAD Mirror Residual</div><div class="v">${emitted.mirrorResidualMaxMm.toFixed(3)} mm</div></div>
      <div class="card"><div class="k">Carrier Size</div><div class="v">${layout.carrierWidthMm}×${layout.carrierHeightMm} mm</div></div>
      <div class="card"><div class="k">Probes / Coverage</div><div class="v">${plan.probedNetsCount}/${plan.targetNetsCount} (${plan.coveragePct}%)</div></div>
      <div class="card"><div class="k">Spring Force / Drift</div><div class="v">${plan.mechanics.totalSpringForceKgf} kgf / ${plan.mechanics.centroidDriftPct}%</div></div>
      <div class="card"><div class="k">Routed / Unrouted</div><div class="v">${layout.routedNets.length} / ${layout.unroutedNets.length}</div></div>
      <div class="card"><div class="k">Dual-Gate Verify</div><div class="v"><span class="pill ${carrierGate.ok && guideGate.ok ? 'ok' : 'warn'}">${carrierGate.ok && guideGate.ok ? 'PASS (0 ERR)' : 'CHECK'}</span></div></div>
    </div>
    <div style="margin-bottom:10px; color:#94a3b8; line-height:1.5;">
      <b>Probed Side:</b> ${esc(plan.selectedSide)} · <b>IPC Stackup:</b> ±${plan.mechanics.ipcToleranceStackupMm} mm<br/>
      <b>DUT POURED SHA-256:</b> <code>${esc(emitted.pouredImmutabilityReceipt.dutOriginalPouredSha256.slice(0, 16))}</code> (Locked)<br/>
      <b>JLCPCB ≤100×100mm:</b> ${layout.fitsJlc100x100Cap ? 'YES (¥5 tier)' : 'NO (standard tier)'}
    </div>
    <h3 style="margin:8px 0 4px; font-size:13px;">Probe Registration Table (${layout.probes.length})</h3>
    <table>
      <colgroup><col style="width:46px"/><col style="width:142px"/><col style="width:52px"/><col style="width:98px"/><col style="width:72px"/></colgroup>
      <thead><tr><th>Ref</th><th>Net</th><th>Cat</th><th>Carrier (mm)</th><th>Route</th></tr></thead>
      <tbody>${probeRowsHtml}</tbody>
    </table>
  </div>
<script>
function toggle(id, on) {
  const el = document.getElementById(id);
  if (el) el.style.display = on ? '' : 'none';
}
</script>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(outputHtmlPath), { recursive: true });
  fs.writeFileSync(outputHtmlPath, html, 'utf8');
  return outputHtmlPath;
}
